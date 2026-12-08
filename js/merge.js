// Three-way merge of one person's data from two devices (see sync.js).
//
// Each device remembers a "base": what the shared copy held at its last sync, as hashes plus
// the activity counters. Against it a change on one side is told apart from a change on the
// other, so a task practised on the phone and a test added on the computer both survive, a
// test deleted on one device stays deleted, and the day's counters add up.
// Pure functions: no storage, no network.

/** State fields that stay on their device. */
export const LOCAL_FIELDS = ['schema', 'sync', 'leagueTab'];
/** Of the friends league, what is the same player on every device (see friends.js). */
export const FRIENDS_SHARED = ['db', 'apiKey', 'code', 'joined', 'base', 'result'];
const HISTORY_MAX = 500;
const LOG_FIELDS = ['xp', 'answers', 'correct', 'seconds', 'sessions'];

export function hash(value) {
  const s = JSON.stringify(value ?? null);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36) + s.length.toString(36);
}

const byId = (list) => new Map((list ?? []).map((x) => [x.id, x]));
const hashesById = (list) => Object.fromEntries((list ?? []).map((x) => [x.id, hash(x)]));
const meta = ({ items, lessons, ...rest }) => rest;

/** The part of the state that travels between devices; the profile id stays per device. */
export function syncable(state) {
  const out = {};
  for (const [k, v] of Object.entries(state)) if (!LOCAL_FIELDS.includes(k)) out[k] = v;
  if (out.profile) {
    const { name, avatar, color, frame, motto, updated } = out.profile;
    out.profile = { name, avatar, color, frame, motto, updated };
  }
  if (out.settings?.reminder) out.settings = { ...out.settings, reminder: { ...out.settings.reminder, notify: undefined } };
  // Sign-ins travel (so both devices are one person in the class), their short-lived tokens do not.
  if (out.fbAuth) out.fbAuth = Object.fromEntries(Object.entries(out.fbAuth).map(([k, a]) => [k, { uid: a?.uid, refreshToken: a?.refreshToken }]));
  if (out.friends) {
    const f = out.friends;
    out.friends = Object.fromEntries(FRIENDS_SHARED.filter((k) => k in f).map((k) => [k, f[k]]));
    out.friends.auth = { uid: f.auth?.uid, refreshToken: f.auth?.refreshToken };
  }
  return JSON.parse(JSON.stringify(out));
}

/** What a device keeps of the shared copy after a sync. */
export function baseOf(data) {
  const groups = {};
  for (const [k, v] of Object.entries(data)) if (!['courses', 'log', 'history'].includes(k)) groups[k] = hash(v);
  return {
    groups,
    courses: Object.fromEntries((data.courses ?? []).map((c) => [c.id, { meta: hash(meta(c)), items: hashesById(c.items), lessons: hashesById(c.lessons) }])),
    log: JSON.parse(JSON.stringify(data.log ?? {})),
  };
}

/**
 * Merges lists of things with ids. With a base: what one side left untouched and the other
 * changed takes the change, what one side removed and the other left untouched goes, and
 * when both changed `pick` decides. Without a base (first sync) everything is kept.
 */
function mergeList(local = [], remote = [], base = null, pick = (l) => l, nested = null) {
  const L = byId(local);
  const R = byId(remote);
  const out = [];
  const ids = [...L.keys(), ...[...R.keys()].filter((id) => !L.has(id))];
  for (const id of ids) {
    const l = L.get(id);
    const r = R.get(id);
    const b = base?.[id];
    const untouched = (x) => (nested ? nested.same(x, b) : hash(x) === b);
    if (l && r) {
      if (hash(l) === hash(r)) out.push(l);
      else if (nested) out.push(nested.merge(l, r, b));
      else if (b && untouched(l)) out.push(r);
      else if (b && untouched(r)) out.push(l);
      else out.push(pick(l, r));
    } else {
      const x = l ?? r;
      if (b && untouched(x)) continue; // removed on the other device
      out.push(x);
    }
  }
  return out;
}

const later = (key) => (l, r) => ((r[key] ?? '') > (l[key] ?? '') ? r : l);
const pickItem = (l, r) => ((r.srs?.last ?? 0) > (l.srs?.last ?? 0) ? r : l);

const courseMerge = {
  same: (c, b) => !!b && hash(meta(c)) === b.meta
    && Object.keys(b.items).length === c.items.length && c.items.every((it) => hash(it) === b.items[it.id])
    && Object.keys(b.lessons).length === (c.lessons ?? []).length && (c.lessons ?? []).every((l) => hash(l) === b.lessons[l.id]),
  merge(l, r, b) {
    const lm = meta(l);
    const rm = meta(r);
    const m = hash(lm) === hash(rm) || !b || hash(rm) === b.meta ? lm : rm;
    return {
      ...m,
      items: mergeList(l.items, r.items, b?.items ?? null, pickItem),
      lessons: mergeList(l.lessons, r.lessons, b?.lessons ?? null, later('read')),
    };
  },
};

/** Counters: with a base both devices' additions count; without one the larger wins. */
function mergeLog(local = {}, remote = {}, base = null) {
  const out = {};
  for (const day of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const l = local[day] ?? {};
    const r = remote[day] ?? {};
    const b = base?.[day] ?? {};
    const entry = { ...b, ...r, ...l };
    for (const f of new Set([...LOG_FIELDS, ...Object.keys(l), ...Object.keys(r)])) {
      if (typeof (l[f] ?? r[f]) !== 'number') continue;
      entry[f] = base ? Math.max(0, (l[f] ?? 0) + (r[f] ?? 0) - (b[f] ?? 0)) : Math.max(l[f] ?? 0, r[f] ?? 0);
    }
    out[day] = entry;
  }
  return out;
}

function mergeHistory(local = [], remote = []) {
  const seen = new Map();
  for (const s of [...local, ...remote]) seen.set(`${s.at}|${s.n}|${s.sec}`, s);
  return [...seen.values()].sort((a, b) => a.at - b.at).slice(-HISTORY_MAX);
}

/** Both changed: the later change (by its `updated` time), else the same pick on both devices. */
const newer = (l, r) => {
  const lt = l?.updated ?? 0;
  const rt = r?.updated ?? 0;
  if (lt !== rt) return rt > lt ? r : l;
  return hash(r) > hash(l) ? r : l;
};

/** Groups as a list: before there were groups, one could be in a single class (`classroom`). */
export function groupsOf(data) {
  const list = Array.isArray(data.groups) ? data.groups : [];
  const old = data.classroom;
  return old?.code && !list.some((g) => g.code === old.code) ? [...list, old] : list;
}
const withGroups = (data) => {
  if (!('classroom' in data)) return data;
  const { classroom, ...rest } = data;
  return { ...rest, groups: groupsOf(data) };
};

/** Both devices changed a whole group (settings, the pet…): how to settle it. */
const GROUP_PICK = {
  // Both devices joined on their own: the same pick on both (smaller uid, smaller class code).
  fbAuth: (l, r) => {
    const out = { ...(l ?? {}) };
    for (const [k, a] of Object.entries(r ?? {})) if (!out[k] || String(a?.uid) < String(out[k]?.uid)) out[k] = a;
    return out;
  },
  // Groups joined on either device: all of them; one in both, as last synced.
  groups: (l, r) => {
    const out = new Map((l ?? []).map((g) => [g.code, g]));
    for (const g of r ?? []) {
      const mine = out.get(g.code);
      if (!mine || (g.synced?.at ?? 0) > (mine.synced?.at ?? 0)) out.set(g.code, g);
    }
    return [...out.values()];
  },
  // One league: the one joined first (the other device hands its friends over), and the
  // newer week result, seen when seen on either device.
  friends: (l, r) => {
    if (!l || !r) return l ?? r; // sync never takes a league away
    if (l.code !== r.code) return (r.joined ?? 0) < (l.joined ?? 0) || ((r.joined ?? 0) === (l.joined ?? 0) && r.code < l.code) ? r : l;
    const lw = l.result?.week ?? '';
    const rw = r.result?.week ?? '';
    const result = lw === rw ? (l.result ? { ...l.result, seen: !!(l.result.seen || r.result?.seen) } : null) : lw > rw ? l.result : r.result;
    return { ...l, base: Math.min(l.base ?? 0, r.base ?? 0), result };
  },
  pet: (l, r) => (!l ? r : !r ? l : (r.updated ?? 0) > (l.updated ?? 0) ? r : l),
  memory: (l, r) => ((r?.reviews ?? 0) > (l?.reviews ?? 0) ? r : l),
  games: (l, r) => {
    const best = { ...(r?.best ?? {}) };
    for (const [k, v] of Object.entries(l?.best ?? {})) if (!best[k] || (v?.score ?? 0) >= (best[k]?.score ?? 0)) best[k] = v;
    return { ...r, ...l, best, beaten: { ...(r?.beaten ?? {}), ...(l?.beaten ?? {}) }, played: Math.max(l?.played ?? 0, r?.played ?? 0) };
  },
};

/**
 * Merges this device's data with the shared copy. base: from baseOf() at the last sync, or
 * null when this device joins: then the shared copy's settings, profile and pet win.
 */
export function mergeData(localIn, remoteIn, base) {
  const local = withGroups(localIn);
  const remote = withGroups(remoteIn);
  const out = {};
  for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const l = local[k];
    const r = remote[k];
    if (k === 'courses') out[k] = mergeList(l, r, base?.courses ?? null, null, courseMerge);
    else if (k === 'log') out[k] = mergeLog(l, r, base?.log ?? null);
    else if (k === 'history') out[k] = mergeHistory(l, r);
    else if (!(k in remote)) out[k] = l;
    else if (!(k in local)) out[k] = r;
    else if (hash(l) === hash(r)) out[k] = l;
    else if (!base || !(k in (base.groups ?? {}))) out[k] = k === 'games' || (['friends', 'fbAuth', 'groups'].includes(k) && l && r) ? GROUP_PICK[k](l, r) : r ?? l;
    else if (hash(l) === base.groups?.[k]) out[k] = r;
    else if (hash(r) === base.groups?.[k]) out[k] = l;
    else out[k] = (GROUP_PICK[k] ?? newer)(l, r);
  }
  return out;
}
