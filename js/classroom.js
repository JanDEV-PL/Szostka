// Class features (leaderboard, sets sent to the class) on a Firebase Realtime
// Database, used through plain REST: no SDK and no server of ours.
//
// Security lives in firebase/database.rules.json; this client only has to play
// by those rules:
//  - every device signs in anonymously and may write only its own member record;
//  - XP may only grow, at a believable rate (see `allowedXp`), so the client
//    reports XP earned *since joining the class* and catches up gradually;
//  - sets are write-once, rate-limited (one a minute) and tied to the sender;
//  - the class owner can remove sets and ban members.
// The database URL and the (public) web API key travel inside the invite link,
// so classmates configure nothing.

import { state, save, profileStats } from './store.js';
import { dayKey } from './util.js';
import { clampTier, settle, standings } from './tiers.js';

const TIMEOUT_MS = 12_000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
const TS = { '.sv': 'timestamp' };
// Must mirror the limits in database.rules.json.
const XP_BURST = 60;
const XP_PER_SECOND = 1;
const XP_MAX_STEP = 3000;
const WEEK_XP_MAX = 7000;

export class ClassError extends Error {
  constructor(message, kind = 'other') {
    super(message);
    this.kind = kind;
  }
}

// ---------------------------------------------------------------------------
// Connection settings

const isLocal = (host) => host === 'localhost' || host === '127.0.0.1';

/** Accepts Firebase RTDB URLs only (plus the local emulator). Keeps `?ns=` for the emulator. */
export function normalizeDbUrl(input) {
  let url;
  try {
    url = new URL(readFirebaseConfig(input).databaseURL || String(input).trim());
  } catch {
    throw new ClassError('To nie wygląda na adres. Skopiuj go z konsoli Firebase (zaczyna się od https://).');
  }
  if (isLocal(url.hostname)) {
    const ns = url.searchParams.get('ns');
    return ns ? `${url.origin}?ns=${encodeURIComponent(ns)}` : url.origin;
  }
  if (url.protocol !== 'https:' || !/\.(firebaseio\.com|firebasedatabase\.app)$/.test(url.hostname)) {
    throw new ClassError('Adres musi być adresem Realtime Database z Firebase, np. https://twoja-baza-default-rtdb.europe-west1.firebasedatabase.app');
  }
  return url.origin;
}

/**
 * Pulls apiKey and databaseURL out of the firebaseConfig snippet the Firebase console shows,
 * so the founder can paste the whole block instead of picking values out on a phone.
 */
export function readFirebaseConfig(text) {
  const pick = (name) => String(text || '').match(new RegExp(`["']?${name}["']?\\s*:\\s*["']([^"']+)["']`))?.[1]?.trim() ?? '';
  return { apiKey: pick('apiKey'), databaseURL: pick('databaseURL') };
}

export function normalizeApiKey(input, db) {
  const raw = String(input || '').trim();
  const key = readFirebaseConfig(raw).apiKey || raw;
  if (isLocal(new URL(db).hostname) && key) return key;
  if (!/^AIza[0-9A-Za-z_-]{35}$/.test(key)) {
    throw new ClassError('Klucz API wygląda inaczej: zaczyna się od „AIza” i ma 39 znaków. Znajdziesz go w ustawieniach projektu Firebase.');
  }
  return key;
}

const authBase = (db) => {
  const u = new URL(db);
  return isLocal(u.hostname) ? `http://${u.hostname}:9099/` : 'https://';
};

// ---------------------------------------------------------------------------
// Anonymous sign-in (one identity per Firebase project, kept across leave/join
// so a ban survives leaving and rejoining)

const authStore = () => (state.fbAuth ||= {});

async function authRequest(db, path, apiKey, body, form = false) {
  let res;
  try {
    res = await fetch(`${authBase(db)}${path}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
      body: form ? new URLSearchParams(body) : JSON.stringify(body),
    });
  } catch {
    throw new ClassError('Brak połączenia z Firebase. Sprawdź internet.', 'network');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.message || '';
    if (msg.includes('ADMIN_ONLY_OPERATION') || msg.includes('OPERATION_NOT_ALLOWED')) {
      throw new ClassError('W Firebase nie jest włączone logowanie anonimowe (Authentication → Sign-in method → Anonimowe).', 'setup');
    }
    if (msg.includes('API_KEY') || msg.includes('API key')) throw new ClassError('Klucz API jest nieprawidłowy.', 'setup');
    throw new ClassError(`Firebase odrzucił logowanie (${msg || res.status}).`, 'auth');
  }
  return json;
}

/**
 * A signed-in token for a project. `own`: a sign-in kept by the caller (the friends league
 * keeps one that travels with sync); without it, this device's sign-in for the project.
 */
async function token(db, apiKey, own) {
  const store = authStore();
  let a = own ? (own.refreshToken ? own : null) : store[apiKey];
  if (!a) {
    const j = await authRequest(db, 'identitytoolkit.googleapis.com/v1/accounts:signUp', apiKey, { returnSecureToken: true });
    a = { uid: j.localId, idToken: j.idToken, refreshToken: j.refreshToken, expiresAt: Date.now() + Number(j.expiresIn || 3600) * 1000 };
  } else if (!a.idToken || !(Date.now() < a.expiresAt - 120_000)) { // also one that came by sync, without a token
    const j = await authRequest(db, 'securetoken.googleapis.com/v1/token', apiKey, { grant_type: 'refresh_token', refresh_token: a.refreshToken }, true);
    a = { uid: j.user_id, idToken: j.id_token, refreshToken: j.refresh_token, expiresAt: Date.now() + Number(j.expires_in || 3600) * 1000 };
  } else {
    return a;
  }
  if (own) Object.assign(own, a);
  else store[apiKey] = a;
  save();
  return own ?? a;
}

/** This device's id in a group (its Firebase uid in that group's project). */
export const myUid = (g) => authStore()[g?.apiKey]?.uid ?? null;

// ---------------------------------------------------------------------------
// REST

export async function fb(cfg, path, { method = 'GET', body, query = {} } = {}) {
  const a = await token(cfg.db, cfg.apiKey, cfg.auth);
  const url = new URL(cfg.db);
  url.pathname = `/${path}.json`;
  url.searchParams.set('auth', a.idToken);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal });
  } catch {
    throw new ClassError('Brak połączenia z bazą klasy. Sprawdź internet.', 'network');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 || res.status === 403) throw new ClassError('Baza odmówiła dostępu.', 'denied');
  if (res.status === 404) throw new ClassError('Nie znaleziono bazy. Sprawdź adres.', 'setup');
  if (!res.ok) throw new ClassError(`Błąd bazy (${res.status}).`);
  return res.json();
}

// Groups (the database calls them classes): one person can be in any number of them. Each one
// keeps its own XP base, sync and league state, so joining one never touches the others.
export const groups = () => (state.groups ||= []);
export const groupBy = (code) => groups().find((g) => g.code === code) ?? null;
const base = (c) => `classes/${c.code}`;

// ---------------------------------------------------------------------------
// Invite links

export const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export const inviteLink = (c) => {
  return `${location.origin}${location.pathname}#k=${b64(`${c.db}|${c.apiKey}|${c.code}`)}`;
};

export function parseInvite(tokenStr) {
  let parts;
  try {
    parts = unb64(tokenStr).split('|');
  } catch {
    parts = [];
  }
  const [dbRaw, keyRaw, code] = parts;
  if (!dbRaw || !keyRaw || !/^[A-Z0-9]{6}$/.test(code || '')) throw new ClassError('Link zaproszenia jest uszkodzony albo nieaktualny. Poproś o nowy.');
  const db = normalizeDbUrl(dbRaw);
  return { db, apiKey: normalizeApiKey(keyRaw, db), code };
}

// ---------------------------------------------------------------------------
// Creating / joining / leaving

export async function classInfo(cfg) {
  const info = await fb(cfg, `${base(cfg)}/info`);
  if (!info) throw new ClassError('Nie ma takiej klasy. Poproś o nowy link.');
  return info;
}

export async function createClass(dbInput, keyInput, name) {
  const db = normalizeDbUrl(dbInput);
  const apiKey = normalizeApiKey(keyInput, db);
  let code;
  let cfg;
  for (let i = 0; i < 5; i++) {
    code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
    cfg = { db, apiKey, code };
    try {
      if (!(await fb(cfg, `${base(cfg)}/info`))) break;
    } catch (err) {
      if (err.kind === 'denied') throw new ClassError('Baza odmówiła dostępu. Czy wkleiłeś reguły z instrukcji i kliknąłeś „Opublikuj”?', 'setup');
      throw err;
    }
  }
  try {
    await fb(cfg, `${base(cfg)}/info`, { method: 'PUT', body: { name: name.trim().slice(0, 40), owner: myUidFor(apiKey), createdAt: TS } });
  } catch (err) {
    if (err.kind === 'denied') throw new ClassError('Baza odmówiła zapisu. Sprawdź, czy reguły z instrukcji są opublikowane.', 'setup');
    throw err;
  }
  return joinClass(cfg, name.trim());
}

const myUidFor = (apiKey) => authStore()[apiKey]?.uid;
/** This device's Firebase uid for a project (after the first request to it). */
export const uidFor = myUidFor;

export async function joinClass(cfg, name) {
  const info = await classInfo(cfg);
  if (await fb(cfg, `${base(cfg)}/banned/${myUidFor(cfg.apiKey)}`)) {
    throw new ClassError('Zostałeś usunięty z tej klasy przez jej założyciela.', 'banned');
  }
  const group = {
    ...cfg,
    name: name || info.name,
    owner: info.owner === myUidFor(cfg.apiKey),
    base: profileStats().xp, // the class ranking counts XP earned after joining
    synced: null,
    seenSets: [],
    importedSets: {},
  };
  state.groups = [...groups().filter((g) => g.code !== cfg.code), group];
  save();
  await syncMe(group);
  return group;
}

export async function leaveClass(c) {
  state.groups = groups().filter((g) => g.code !== c.code);
  save();
  try {
    await fb(c, `${base(c)}/members/${myUidFor(c.apiKey)}`, { method: 'DELETE' });
  } catch { /* leaving locally is what matters */ }
}

// ---------------------------------------------------------------------------
// Scores

let syncTimer = null;
const scoreListeners = [];
/** Others that publish scores (the friends league) hear of every change too. */
export const onScores = (fn) => scoreListeners.push(fn);

/** Pushes this student's stats soon. Safe to call often; failures are silent. */
export function syncSoon() {
  for (const fn of scoreListeners) fn();
  if (!groups().length) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => groups().forEach((g) => syncMe(g).catch((err) => console.warn('sync', err.message))), 800);
}

/** The limits the rules put on XP (see firebase/database.rules.json). */
export const XP_LIMITS = { burst: XP_BURST, perSecond: XP_PER_SECOND, step: XP_MAX_STEP, week: WEEK_XP_MAX };

/** How much XP the rules will accept right now on top of the last sync. */
export function allowedXp(synced) {
  if (!synced) return XP_BURST;
  // A few seconds of margin for the difference between our clock and the server's.
  const elapsed = Math.max(0, (Date.now() - synced.at) / 1000 - 5);
  return Math.min(XP_MAX_STEP, Math.floor(elapsed * XP_PER_SECOND) + XP_BURST - 1);
}

export async function syncMe(c, retry = true) {
  if (!c || !state.profile.name || c.banned) return;
  const stats = profileStats();
  // A new week: settle the one that ended (places in the class, the move up or down).
  if (c.synced && c.synced.week !== stats.week && c.leagueResult?.week !== c.synced.week) {
    await settleClassWeek(c, c.synced).catch((err) => console.warn('class league', err.message));
  }
  const earned = Math.max(0, stats.xp - c.base);
  const prev = c.synced;
  // Never below the last sync: the other device may have XP that has not come here yet.
  const xp = Math.max(prev?.xp ?? 0, Math.min(earned, (prev?.xp ?? 0) + allowedXp(prev)));
  const gained = xp - (prev?.xp ?? 0);
  const weekXp = Math.min(WEEK_XP_MAX, prev && prev.week === stats.week ? prev.weekXp + gained : Math.min(gained, stats.weekXp));
  const record = {
    name: state.profile.name.slice(0, 24),
    avatar: state.profile.avatar,
    xp,
    week: stats.week,
    weekXp,
    streak: Math.min(3650, stats.streak),
    level: stats.level,
    updated: TS,
  };
  const prevWeek = prev && prev.week !== stats.week ? { week: prev.week, xp: prev.weekXp } : null;
  const last = prevWeek ?? c.last ?? null;
  // The league's fields: left out for a day when the database still has rules from before.
  // The friends-league id, so classmates can see who my friends are (same database only).
  const fid = state.friends?.db === c.db ? state.friends.auth?.uid : null;
  const league = c.leagueOff === dayKey() ? {} : { tier: clampTier(c.tier), ...(last ? { lastWeek: last.week, lastWeekXp: last.xp } : {}), ...(fid && { fid }) };
  const put = (body) => fb(c, `${base(c)}/members/${myUid(c)}`, { method: 'PUT', body });
  try {
    try {
      await put({ ...record, ...league });
    } catch (err) {
      if (err.kind !== 'denied' || !Object.keys(league).length) throw err;
      await put(record); // old rules: no league fields allowed yet
      c.leagueOff = dayKey();
    }
    c.synced = { xp, weekXp, week: stats.week, at: Date.now() };
    if (Object.keys(league).length) {
      c.last = last;
      delete c.leagueOff;
    }
    save();
  } catch (err) {
    if (err.kind !== 'denied') throw err;
    await recover(c);
    if (retry && !c.banned) await syncMe(c, false);
  }
}

/** The week in `prev` ended: my place in the class, and my new tier. */
async function settleClassWeek(c, prev) {
  const members = await fetchBoard(c); // offline: throws, and the week is settled next time
  const people = [{ id: 'me', week: prev.week, weekXp: prev.weekXp }, ...members.filter((m) => !m.me).map((m) => m.raw)];
  c.leagueResult = settle(people, prev.week, clampTier(c.tier));
  c.tier = c.leagueResult.tier;
  save();
}

/** Class members in this week's league: places, moves and tiers, best first. */
export async function fetchClassLeague(c) {
  const week = profileStats().week;
  const members = await fetchBoard(c);
  const people = members.map((m) => ({
    ...m, ...m.raw, id: m.id,
    // Mine as this device knows it, which can be ahead of the last write.
    ...(m.me && { tier: clampTier(c.tier), week, weekXp: c.synced?.week === week ? c.synced.weekXp : 0 }),
  }));
  return standings(people, week);
}

/** A write was refused: find out why (ban, removal, out-of-sync counters) and fix our state. */
async function recover(c) {
  const uid = myUid(c);
  if (await fb(c, `${base(c)}/banned/${uid}`)) {
    c.banned = true;
    save();
    return;
  }
  const server = await fb(c, `${base(c)}/members/${uid}`);
  if (server) {
    // Our idea of the last sync drifted; continue from what the server holds.
    c.synced = { xp: Number(server.xp) || 0, weekXp: Number(server.weekXp) || 0, week: server.week, at: Date.now() };
    if (c.leagueResult?.week !== server.week) c.tier = clampTier(server.tier);
    c.last = server.lastWeek ? { week: server.lastWeek, xp: Number(server.lastWeekXp) || 0 } : null;
  } else {
    // Removed from the ranking: start over from zero.
    c.base = profileStats().xp;
    c.synced = null;
    c.tier = 0;
    c.last = null;
  }
  save();
}

export async function fetchBoard(c) {
  const [members, banned, info] = await Promise.all([
    fb(c, `${base(c)}/members`),
    fb(c, `${base(c)}/banned`),
    fb(c, `${base(c)}/info`),
  ]);
  if (info) {
    c.owner = info.owner === myUid(c);
    c.name = info.name;
  }
  if (banned?.[myUid(c)] && !c.banned) {
    c.banned = true;
    save();
  }
  const week = profileStats().week;
  const me = myUid(c);
  return Object.entries(members || {})
    .filter(([id, m]) => m && typeof m.name === 'string' && !banned?.[id])
    .map(([id, m]) => ({
      id,
      me: id === me,
      owner: id === info?.owner,
      name: m.name.slice(0, 24),
      avatar: typeof m.avatar === 'string' ? [...m.avatar].slice(0, 2).join('') : '🙂',
      xp: Number(m.xp) || 0,
      // Last week's points don't count once a new week starts.
      weekXp: m.week === week ? Number(m.weekXp) || 0 : 0,
      streak: Number(m.streak) || 0,
      level: Number(m.level) || 1,
      updated: Number(m.updated) || 0,
      tier: clampTier(m.tier),
      fid: typeof m.fid === 'string' ? m.fid : null,
      // What the record says, for the league's week by week standings.
      raw: { id, week: m.week, weekXp: Number(m.weekXp) || 0, lastWeek: m.lastWeek, lastWeekXp: Number(m.lastWeekXp) || 0 },
    }));
}

/** Owner only: removes a member from the ranking and blocks them from rejoining. */
export async function banMember(c, uid) {
  await fb(c, `${base(c)}/banned/${uid}`, { method: 'PUT', body: true });
  await fb(c, `${base(c)}/members/${uid}`, { method: 'DELETE' });
}

// ---------------------------------------------------------------------------
// Sets sent to the class

export const pushId = () => Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => CODE_ALPHABET[b % 32]).join('');

export async function sendSet(c, course, data) {
  if (data.length > 200_000) throw new ClassError('Ten zestaw jest za duży, żeby wysłać go klasie. Wyślij go linkiem.');
  await syncMe(c); // the rules check the sender's name against their member record
  const set = {
    subject: course.subject.slice(0, 40),
    topic: course.topic.slice(0, 80),
    testDate: course.testDate,
    count: Math.min(500, course.items.length),
    uid: myUid(c),
    by: state.profile.name.slice(0, 24),
    avatar: state.profile.avatar,
    createdAt: TS,
    data,
  };
  try {
    await fb(c, base(c), { method: 'PATCH', body: { [`sets/${pushId()}`]: set, [`limits/${myUid(c)}`]: TS } });
  } catch (err) {
    if (err.kind === 'denied') throw new ClassError('Można wysłać jeden zestaw na minutę. Spróbuj za chwilę.');
    throw err;
  }
}

export async function fetchSets(c) {
  const sets = (await fb(c, `${base(c)}/sets`)) || {};
  const me = myUid(c);
  return Object.entries(sets)
    .filter(([, s]) => s && typeof s.data === 'string' && typeof s.subject === 'string')
    .map(([id, s]) => ({ ...s, id, mine: s.uid === me, createdAt: Number(s.createdAt) || 0 }))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 40);
}

export async function deleteSet(c, id) {
  await fb(c, `${base(c)}/sets/${id}`, { method: 'DELETE' });
}

export function markSetsSeen(c, ids) {
  c.seenSets = [...new Set([...(c.seenSets || []), ...ids])].slice(-200);
  save();
}

export function markImported(c, setId, courseId) {
  c.importedSets[setId] = courseId;
  markSetsSeen(c, [setId]);
}

/** The rules shown in the setup guide come from the same file Firebase gets. */
export async function loadRules() {
  const res = await fetch('firebase/database.rules.json');
  return res.text();
}
