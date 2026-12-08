// Friends and a weekly league among them, on a Firebase database (the class's, the sync's or
// one set up for this). Everyone has a friend code; adding a code makes two people friends
// both ways, and only friends can read each other's scores (see firebase/database.rules.json).
// The league is you and your friends, ranked by this week's XP. When a week ends, the top
// third moves up a tier and the bottom third (and anyone with no XP) moves down.
//
// The league has its own Firebase sign-in, kept in state.friends.auth, which travels with the
// computer ↔ phone sync: both devices are one player. Each write starts from what the server
// holds, so the devices never undo each other's XP.

import { state, save, profileStats, weekId, nextWeekId } from './store.js';
import { fb, b64, unb64, uidFor, allowedXp, normalizeDbUrl, normalizeApiKey, ClassError, XP_LIMITS, onScores } from './classroom.js';
import { addDays, daysBetween, dayKey } from './util.js';
import { lookOf } from './profile.js';
import { TIERS, weekMoves, xpIn, clampTier } from './tiers.js';

export { TIERS, weekMoves };

export const MAX_FRIENDS = 50;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
const CODE_LENGTH = 8;
const TS = { '.sv': 'timestamp' };

const cfg = () => state.friends;
const me = (c = cfg()) => c.auth?.uid ?? uidFor(c.apiKey);

// Leagues joined before the sign-in was their own: keep using this device's sign-in.
if (state.friends && !state.friends.auth) {
  state.friends.auth = { ...(state.fbAuth?.[state.friends.apiKey] ?? {}) };
  state.friends.joined ??= 0;
  save();
}

/** "abcd-efgh 12" → "ABCDEFGH" (null when it cannot be a code). */
export function normalizeCode(input) {
  const code = String(input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === CODE_LENGTH && [...code].every((ch) => CODE_ALPHABET.includes(ch)) ? code : null;
}
export const formatCode = (code) => `${code.slice(0, 4)}-${code.slice(4)}`;

// ---------------------------------------------------------------------------
// The league

export const daysLeft = (today = dayKey()) => Math.max(1, daysBetween(today, nextWeekId(today)));

// ---------------------------------------------------------------------------
// Joining

export const inviteLink = (c = cfg()) => `${location.origin}${location.pathname}#f=${b64(`${c.db}|${c.apiKey}|${c.code}|${state.profile.name}`)}`;

export function parseFriendInvite(token) {
  let parts;
  try {
    parts = unb64(token).split('|');
  } catch {
    parts = [];
  }
  const [dbRaw, keyRaw, codeRaw, name] = parts;
  const code = normalizeCode(codeRaw);
  if (!dbRaw || !keyRaw || !code) throw new ClassError('Link do znajomych jest uszkodzony. Poproś o nowy.');
  const db = normalizeDbUrl(dbRaw);
  return { db, apiKey: normalizeApiKey(keyRaw, db), code, name: String(name || '').slice(0, 24) };
}

/** Joins the friends league on a database: a fresh friend code and a record with 0 XP. */
export async function connectFriends(dbCfg) {
  const c = { db: dbCfg.db, apiKey: dbCfg.apiKey, auth: {} }; // a fresh sign-in, see above
  const noRules = () => new ClassError('Ta baza nie ma jeszcze reguł dla znajomych. W Firebase wklej nowe reguły z instrukcji i kliknij „Opublikuj”.', 'setup');
  let code = null;
  for (let i = 0; i < 5 && !code; i++) {
    const tryCode = Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
    let taken;
    try {
      taken = await fb(c, `codes/${tryCode}`);
    } catch (err) {
      throw err.kind === 'denied' ? noRules() : err;
    }
    if (taken) continue;
    try {
      await fb(c, `codes/${tryCode}`, { method: 'PUT', body: me(c) });
      code = tryCode;
    } catch (err) {
      if (err.kind !== 'denied') throw err;
    }
  }
  if (!code) throw noRules();
  state.friends = { ...c, code, joined: Date.now(), base: profileStats().xp, synced: null, tier: 0, last: null, result: null };
  save();
  await pushMe();
}

export async function leaveFriends(c = cfg()) {
  if (c === cfg()) {
    state.friends = null;
    save();
  }
  try {
    const list = (await fb(c, `friends/${me(c)}`)) ?? {};
    await Promise.all(Object.keys(list).map((id) => fb(c, `friends/${id}/${me(c)}`, { method: 'DELETE' }).catch(() => {})));
    await fb(c, `friends/${me(c)}`, { method: 'DELETE' });
    await fb(c, `players/${me(c)}`, { method: 'DELETE' });
    await fb(c, `codes/${c.code}`, { method: 'DELETE' });
  } catch { /* leaving locally is what matters */ }
}

// ---------------------------------------------------------------------------
// My record

/**
 * Sends this week's XP, streak and tier. On the first push of a new week it settles the week
 * that ended: places among friends, the move up or down, and a result to show once.
 */
let inFlight = null;
export function pushMe() {
  inFlight ??= push().finally(() => { inFlight = null; });
  return inFlight;
}

async function push(retry = true) {
  const c = cfg();
  if (!c || !state.profile.name) return;
  const stats = profileStats();
  // The other device (same player, via sync) may have written since.
  const server = await fb(c, `players/${me(c)}`);
  if (server && String(server.week) > stats.week) return; // the other device is in a newer week already: wait for this clock
  if (server) adopt(c, server);
  else if (c.synced) startOver(c);
  const prev = c.synced;
  if (prev && prev.week !== stats.week && c.result?.week !== prev.week) await settleWeek(prev);
  const earned = Math.max(0, stats.xp - c.base);
  // Never below the server: the other device may have XP that has not come here by sync yet.
  const xp = Math.max(prev?.xp ?? 0, Math.min(earned, (prev?.xp ?? 0) + allowedXp(prev)));
  const gained = xp - (prev?.xp ?? 0);
  const weekXp = Math.min(XP_LIMITS.week, prev && prev.week === stats.week ? prev.weekXp + gained : Math.min(gained, stats.weekXp));
  const last = prev && prev.week !== stats.week ? { week: prev.week, xp: prev.weekXp } : c.last;
  const record = {
    name: state.profile.name.slice(0, 24),
    avatar: state.profile.avatar,
    code: c.code,
    xp,
    week: stats.week,
    weekXp,
    streak: Math.min(3650, stats.streak),
    level: stats.level,
    tier: c.tier,
    ...lookOf(),
    updated: TS,
    ...(last ? { lastWeek: last.week, lastWeekXp: last.xp } : {}),
  };
  try {
    await fb(c, `players/${me(c)}`, { method: 'PUT', body: record });
    c.synced = { xp, weekXp, week: stats.week, at: Date.now() };
    // The card anyone can see, with who my friends are (no code: that one stays for friends).
    const { code, lastWeek, lastWeekXp, ...card } = record;
    publishCard(c, card);
    c.last = last;
    save();
  } catch (err) {
    if (err.kind !== 'denied' || !retry) throw err;
    await push(false); // refused: a write from the other device came in between
  }
}

async function publishCard(c, card) {
  const put = (body) => fb(c, `pub/${me(c)}`, { method: 'PUT', body });
  try {
    const ids = Object.keys((await fb(c, `friends/${me(c)}`)) ?? {}).slice(0, MAX_FRIENDS);
    await put(ids.length ? { ...card, friends: Object.fromEntries(ids.map((id) => [id, true])) } : card);
  } catch {
    await put(card).catch(() => {}); // older rules: no friend list on the card (or no cards at all)
  }
}

/** The week in `prev` ended: where I finished among friends, and the new tier. */
async function settleWeek(prev) {
  const c = cfg();
  const friends = await fetchFriends(); // offline: throws, and the week is settled next time
  const people = [{ id: 'me', xp: prev.weekXp }, ...friends.map((f) => ({ id: f.id, xp: xpIn(f, prev.week) }))];
  const { place, move } = weekMoves(people).get('me');
  const tier = clampTier(c.tier + move);
  c.result = { week: prev.week, place, of: people.length, move: tier - c.tier, tier, seen: false };
  c.tier = tier;
  save();
}

/** Continues from the server's record when it differs from what this device last wrote. */
function adopt(c, server) {
  const s = c.synced;
  if (s && s.xp === server.xp && s.weekXp === server.weekXp && s.week === server.week && c.tier === server.tier) return;
  c.synced = { xp: Number(server.xp) || 0, weekXp: Number(server.weekXp) || 0, week: server.week, at: Date.now() };
  // A move just settled for the week the server still holds goes out with the next write.
  if (c.result?.week !== server.week) c.tier = Number(server.tier) || 0;
  c.last = server.lastWeek ? { week: server.lastWeek, xp: Number(server.lastWeekXp) || 0 } : null;
  save();
}

/** The record is gone (removed from the database): a new one from 0 XP. */
function startOver(c) {
  c.base = profileStats().xp;
  c.synced = null;
  c.tier = 0;
  c.last = null;
  save();
}

/**
 * Sync brought the league of the other device in place of this one's (each had joined on
 * its own): this one's friends are added to the kept player, then this one's player goes.
 */
export async function handOver(old) {
  try {
    const mine = (await fb(old, `friends/${me(old)}`)) ?? {};
    for (const code of Object.values(mine)) {
      if (typeof code === 'string' && code !== cfg()?.code) await addFriend(code).catch((err) => console.warn('friends', err.message));
    }
  } catch (err) {
    console.warn('friends', err.message);
  }
  await leaveFriends(old);
}

let pushTimer = null;
export function pushSoon() {
  if (!cfg()) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => pushMe().catch((err) => console.warn('friends', err.message)), 900);
}
onScores(pushSoon);

// ---------------------------------------------------------------------------
// Friends

/** Friends' records; someone who removed me (or left) is dropped from my list too. */
export async function fetchFriends() {
  const c = cfg();
  const list = (await fb(c, `friends/${me(c)}`)) ?? {};
  const out = await Promise.all(Object.keys(list).slice(0, MAX_FRIENDS).map(async (id) => {
    let p = null;
    try {
      p = await fb(c, `players/${id}`);
    } catch (err) {
      if (err.kind !== 'denied') throw err;
    }
    if (!p || typeof p.name !== 'string') {
      await fb(c, `friends/${me(c)}/${id}`, { method: 'DELETE' }).catch(() => {});
      return null;
    }
    return clean(id, p);
  }));
  return out.filter(Boolean);
}

const clean = (id, p) => ({
  id,
  name: p.name.slice(0, 24),
  avatar: typeof p.avatar === 'string' ? [...p.avatar].slice(0, 2).join('') : '🙂',
  week: String(p.week ?? ''),
  weekXp: Number(p.weekXp) || 0,
  lastWeek: String(p.lastWeek ?? ''),
  lastWeekXp: Number(p.lastWeekXp) || 0,
  streak: Number(p.streak) || 0,
  level: Number(p.level) || 1,
  tier: clampTier(p.tier),
  xp: Number(p.xp) || 0,
  ...lookOf(p),
  updated: Number(p.updated) || 0,
});

/** This week's league: me and my friends, best first, with where each would move now. */
export async function fetchLeague() {
  const c = cfg();
  await pushMe().catch((err) => console.warn('friends', err.message));
  const friends = await fetchFriends();
  const week = weekId();
  const mine = {
    id: me(c), me: true, name: state.profile.name, avatar: state.profile.avatar, ...lookOf(),
    weekXp: c.synced?.week === week ? c.synced.weekXp : 0, streak: profileStats().streak, level: profileStats().level, tier: c.tier,
  };
  const people = [mine, ...friends.map((f) => ({ ...f, weekXp: xpIn(f, week) }))];
  const moves = weekMoves(people.map((p) => ({ id: p.id, xp: p.weekXp })));
  return people
    .map((p) => ({ ...p, ...moves.get(p.id) }))
    .sort((a, b) => a.place - b.place || Number(b.me ?? 0) - Number(a.me ?? 0) || a.name.localeCompare(b.name, 'pl'));
}

/**
 * The people a friend plays with, as their public cards: { people } or { denied } while the
 * database has rules from before friends could see each other's lists.
 */
/**
 * The friends of anyone: from their public card, or (cards from before the list) from the
 * friends list itself, which only their friends may read. via: a group on the same database,
 * for people opened from a group when I play no friends league.
 */
export async function fetchFriendsOf(uid, via = cfg()) {
  const c = via;
  let list = await fb(c, `pub/${uid}/friends`).catch(() => null);
  if (!list) {
    try {
      list = (await fb(c, `friends/${uid}`)) ?? {};
    } catch (err) {
      if (err.kind === 'denied') return { denied: true };
      throw err;
    }
  }
  const week = weekId();
  const mine = state.friends?.auth?.uid;
  const people = await Promise.all(Object.keys(list).slice(0, MAX_FRIENDS).map(async (id) => {
    if (id === mine) return { id, me: true, name: state.profile.name, avatar: state.profile.avatar, ...lookOf(), tier: state.friends.tier, level: profileStats().level, weekXp: state.friends.synced?.week === week ? state.friends.synced.weekXp : 0, streak: profileStats().streak };
    const p = await fb(c, `pub/${id}`).catch(() => null);
    if (!p || typeof p.name !== 'string') return null;
    const card = clean(id, p);
    return { ...card, weekXp: card.week === week ? card.weekXp : 0 };
  }));
  return { people: people.filter(Boolean).sort((a, b) => b.weekXp - a.weekXp || a.name.localeCompare(b.name, 'pl')) };
}

/** Adds a friend by code, both ways. Returns their uid. */
export async function addFriend(input) {
  const c = cfg();
  const code = normalizeCode(input);
  if (!code) throw new ClassError('Kod znajomego ma 8 znaków, np. ABCD-EF23.');
  if (code === c.code) throw new ClassError('To twój własny kod. Wpisz kod kogoś innego.');
  const uid = await fb(c, `codes/${code}`);
  if (typeof uid !== 'string') throw new ClassError('Nie ma takiego kodu. Sprawdź, czy dobrze przepisany.');
  const mine = (await fb(c, `friends/${me(c)}`)) ?? {};
  if (!mine[uid] && Object.keys(mine).length >= MAX_FRIENDS) throw new ClassError(`Można mieć najwyżej ${MAX_FRIENDS} znajomych.`);
  if (!c.synced) await pushMe();
  await fb(c, `friends/${me(c)}/${uid}`, { method: 'PUT', body: code });
  await fb(c, `friends/${uid}/${me(c)}`, { method: 'PUT', body: c.code });
  return uid;
}

export async function removeFriend(uid) {
  const c = cfg();
  await fb(c, `friends/${me(c)}/${uid}`, { method: 'DELETE' });
  await fb(c, `friends/${uid}/${me(c)}`, { method: 'DELETE' }).catch(() => {});
}
