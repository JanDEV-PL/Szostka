// Class features (leaderboard, sets sent to the class) on top of a Firebase
// Realtime Database used purely through its REST API: no SDK, no server of ours.
// The database URL travels inside the invite link, so classmates set up nothing.
//
// Layout:
//   classes/{code}/info              { name, createdAt }            (write-once)
//   classes/{code}/members/{id}      { name, avatar, xp, week, weekXp, streak, level, updated }
//   classes/{code}/sets/{pushId}     { subject, topic, testDate, by, avatar, count, createdAt, data } (write-once)

import { state, save, profileStats } from './store.js';

const TIMEOUT_MS = 10_000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I

/** Accepts Firebase RTDB hosts only (plus localhost for development). */
export function normalizeDbUrl(input) {
  let url;
  try {
    url = new URL(String(input).trim());
  } catch {
    throw new Error('To nie wygląda na adres. Skopiuj go z konsoli Firebase (zaczyna się od https://).');
  }
  const okHost = /\.(firebaseio\.com|firebasedatabase\.app)$/.test(url.hostname);
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (!(okHost && url.protocol === 'https:') && !local) {
    throw new Error('Adres musi być adresem Realtime Database z Firebase, np. https://twoja-baza-default-rtdb.europe-west1.firebasedatabase.app');
  }
  return url.origin;
}

async function fb(db, path, { method = 'GET', body } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${db}/${path}.json`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (res.status === 401 || res.status === 403) throw new Error('Baza odrzuciła zapis. Sprawdź reguły bezpieczeństwa w Firebase.');
    if (!res.ok) throw new Error(`Błąd bazy (${res.status}).`);
    return await res.json();
  } catch (err) {
    if (err.name === 'AbortError' || err instanceof TypeError) throw new Error('Brak połączenia z bazą klasy. Sprawdź internet.');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const cls = () => state.classroom;
const base = () => `classes/${cls().code}`;

// ---------------------------------------------------------------------------
// Invite links

const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export const inviteLink = () => `${location.origin}${location.pathname}#k=${b64(`${cls().db}|${cls().code}`)}`;

export function parseInvite(token) {
  const [db, code] = unb64(token).split('|');
  if (!db || !/^[A-Z0-9]{6}$/.test(code || '')) throw new Error('Link zaproszenia jest uszkodzony.');
  return { db: normalizeDbUrl(db), code };
}

// ---------------------------------------------------------------------------
// Joining

export async function classInfo(db, code) {
  const info = await fb(db, `classes/${code}/info`);
  if (!info) throw new Error('Nie ma takiej klasy. Poproś o nowy link.');
  return info;
}

export async function createClass(dbInput, name) {
  const db = normalizeDbUrl(dbInput);
  // Probe first, so a wrong URL fails with a clear message instead of a half-made class.
  await fb(db, 'classes/__probe__/info');
  let code;
  for (let i = 0; i < 5; i++) {
    code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
    if (!(await fb(db, `classes/${code}/info`))) break;
  }
  await fb(db, `classes/${code}/info`, { method: 'PUT', body: { name: name.trim().slice(0, 40), createdAt: Date.now() } });
  await joinClass(db, code, name.trim());
  return code;
}

export async function joinClass(db, code, name) {
  state.classroom = { db, code, name, seenSets: [], importedSets: {} };
  save();
  await syncMe();
}

export async function leaveClass() {
  const c = cls();
  state.classroom = null;
  save();
  try {
    await fb(c.db, `classes/${c.code}/members/${state.profile.id}`, { method: 'DELETE' });
  } catch { /* leaving locally is what matters */ }
}

// ---------------------------------------------------------------------------
// Scores

let syncTimer = null;
/** Pushes this student's current stats. Safe to call often; failures are silent. */
export function syncSoon() {
  if (!cls()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncMe().catch((err) => console.warn('sync', err)), 800);
}

export async function syncMe() {
  if (!cls() || !state.profile.name) return;
  const s = profileStats();
  await fb(cls().db, `${base()}/members/${state.profile.id}`, {
    method: 'PUT',
    body: {
      name: state.profile.name,
      avatar: state.profile.avatar,
      xp: s.xp,
      week: s.week,
      weekXp: s.weekXp,
      streak: s.streak,
      level: s.level,
      updated: Date.now(),
    },
  });
}

export async function fetchBoard() {
  const members = (await fb(cls().db, `${base()}/members`)) || {};
  const week = profileStats().week;
  return Object.entries(members)
    .filter(([, m]) => m && typeof m.name === 'string')
    .map(([id, m]) => ({
      id,
      me: id === state.profile.id,
      name: m.name.slice(0, 24),
      avatar: typeof m.avatar === 'string' ? [...m.avatar].slice(0, 2).join('') : '🙂',
      xp: Number(m.xp) || 0,
      // Last week's points don't count once a new week starts.
      weekXp: m.week === week ? Number(m.weekXp) || 0 : 0,
      streak: Number(m.streak) || 0,
      level: Number(m.level) || 1,
      updated: Number(m.updated) || 0,
    }));
}

// ---------------------------------------------------------------------------
// Sets sent to the class

export async function sendSet(course, data) {
  await fb(cls().db, `${base()}/sets`, {
    method: 'POST',
    body: {
      subject: course.subject,
      topic: course.topic,
      testDate: course.testDate,
      count: course.items.length,
      by: state.profile.name,
      avatar: state.profile.avatar,
      createdAt: Date.now(),
      data,
    },
  });
}

export async function fetchSets() {
  const sets = (await fb(cls().db, `${base()}/sets`)) || {};
  return Object.entries(sets)
    .filter(([, s]) => s && typeof s.data === 'string')
    .map(([id, s]) => ({ id, ...s }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function markSetsSeen(ids) {
  const c = cls();
  c.seenSets = [...new Set([...(c.seenSets || []), ...ids])];
  save();
}

export function markImported(setId, courseId) {
  cls().importedSets[setId] = courseId;
  markSetsSeen([setId]);
}

/** Security rules to paste into Firebase (shown in the in-app setup guide). */
export const RULES = `{
  "rules": {
    "classes": {
      "$code": {
        ".read": true,
        "info": {
          ".write": "!data.exists()",
          ".validate": "newData.child('name').isString() && newData.child('name').val().length <= 40"
        },
        "members": {
          "$member": {
            ".write": true,
            ".validate": "!newData.exists() || (newData.child('name').isString() && newData.child('name').val().length <= 24 && newData.child('xp').isNumber())"
          }
        },
        "sets": {
          "$set": {
            ".write": "!data.exists()",
            ".validate": "newData.child('data').isString() && newData.child('data').val().length < 300000"
          }
        }
      }
    }
  }
}`;
