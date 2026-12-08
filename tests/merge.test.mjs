// The three-way merge behind device sync, without a browser.
import { mergeData, baseOf, syncable } from '../js/merge.js';
const check = (ok, msg) => { if (!ok) throw new Error(`FAIL: ${msg}`); console.log('ok:', msg); };
const clone = (x) => JSON.parse(JSON.stringify(x));
const item = (id, last = 0) => ({ id, type: 'flashcard', q: id, answer: 'a', srs: last ? { last, reps: 1 } : null });
const course = (id, items) => ({ id, subject: 'S', topic: id, items, lessons: [{ id: `${id}L`, concept: 'k', title: 't', read: null }] });

const pc = syncable({
  schema: 2, groups: [{ code: 'X' }], sync: { key: 'k' }, fbAuth: {},
  profile: { id: 'pc', name: 'Ola', avatar: '🦊' },
  settings: { sound: true, reminder: { time: '17:00', notify: true } },
  courses: [course('a', [item('a1'), item('a2')]), course('b', [item('b1')])],
  log: { '2026-12-01': { xp: 10, answers: 5, correct: 4, seconds: 60, sessions: 1 } },
  history: [{ at: 1, n: 5, sec: 60 }],
  pet: { name: 'Pimpek', coins: 5, updated: 100 },
  games: { best: { 'sprint|all': { score: 50 } }, played: 1 },
});
check(!('sync' in pc) && !pc.profile.id && pc.settings.reminder.notify === undefined, 'device-only fields stay home');
check(pc.groups[0].code === 'X', 'the group travels to the other device');
const auth = syncable({ fbAuth: { k: { uid: 'u1', refreshToken: 'r', idToken: 'secret', expiresAt: 1 } } }).fbAuth.k;
check(auth.uid === 'u1' && auth.refreshToken === 'r' && !auth.idToken, 'and its sign-in, without the short-lived token');
check(mergeData(syncable({ groups: [], fbAuth: {} }), syncable({ classroom: { code: 'X' }, fbAuth: { k: { uid: 'u1', refreshToken: 'r' } } }), null).groups[0].code === 'X', 'a computer without a group gets the phone\'s (from before groups too)');
check(mergeData(syncable({ groups: [{ code: 'A' }] }), syncable({ groups: [{ code: 'B' }] }), null).groups.map((g) => g.code).join() === 'A,B', 'groups joined on each device: both kept');

// The phone joins with its own pet and a test of its own: nothing is lost, the account's pet wins.
const phone0 = syncable({ profile: { id: 'ph', name: '', avatar: '🐼' }, courses: [course('c', [item('c1')])], log: {}, history: [], pet: { name: 'Inny', updated: 999 }, games: { best: { 'sprint|all': { score: 80 } } } });
const joined = mergeData(phone0, pc, null);
check(joined.courses.map((c) => c.id).join() === 'c,a,b', 'first sync: tests from both devices');
check(joined.profile.name === 'Ola' && joined.pet.name === 'Pimpek' && joined.games.best['sprint|all'].score === 80, 'first sync: the account profile and pet, the best scores');
check(joined.log['2026-12-01'].xp === 10, 'first sync: counters are not doubled');

// Both learn after a sync: the phone practises a1 and deletes b, the computer practises a2 and adds d.
const base = baseOf(clone(joined));
const shared = clone(joined);
const phone = clone(joined);
const comp = clone(joined);
phone.courses.find((c) => c.id === 'a').items[0].srs = { last: 500, reps: 1 };
phone.courses = phone.courses.filter((c) => c.id !== 'b');
phone.log['2026-12-01'].xp += 7;
phone.log['2026-12-02'] = { xp: 3, answers: 1, correct: 1, seconds: 10, sessions: 0 };
phone.history.push({ at: 5, n: 3, sec: 20 });
comp.courses.find((c) => c.id === 'a').items[1].srs = { last: 600, reps: 1 };
comp.courses.push(course('d', [item('d1')]));
comp.log['2026-12-01'].xp += 5;
comp.history.push({ at: 6, n: 2, sec: 30 });
comp.settings.sound = false;

// The phone syncs first (shared copy unchanged), then the computer.
const afterPhone = mergeData(phone, shared, base);
const afterComp = mergeData(comp, afterPhone, base);
const a = afterComp.courses.find((c) => c.id === 'a');
check(a.items[0].srs?.last === 500 && a.items[1].srs?.last === 600, 'practice from both devices is kept');
check(!afterComp.courses.some((c) => c.id === 'b') && afterComp.courses.some((c) => c.id === 'd'), 'deleted on one device stays deleted, added on the other stays');
check(afterComp.log['2026-12-01'].xp === 22 && afterComp.log['2026-12-02'].xp === 3, `counters add up: ${afterComp.log['2026-12-01'].xp}`);
check(afterComp.history.length === 3 && afterComp.settings.sound === false, 'lessons from both, the changed setting');

// The same item practised on both: the later practice wins.
const p2 = clone(joined); const c2 = clone(joined);
p2.courses[1].items[0].srs = { last: 700, reps: 2 };
c2.courses[1].items[0].srs = { last: 650, reps: 2 };
check(mergeData(c2, p2, base).courses[1].items[0].srs.last === 700, 'a clash: the later practice wins');
check(JSON.stringify(mergeData(joined, joined, base)) === JSON.stringify(joined), 'nothing changed: nothing moves');

// The friends league travels as one player: sign-in and code, not what changes on each write.
const league = (code, joined, extra = {}) => ({ db: 'd', apiKey: 'k', code, joined, base: 0, result: null, auth: { uid: `u${code}`, refreshToken: `r${code}`, idToken: 'secret', expiresAt: 1 }, synced: { xp: 5, at: 9 }, tier: 2, last: null, ...extra });
const shared1 = syncable({ friends: league('AAAA', 10) }).friends;
check(shared1.code === 'AAAA' && shared1.auth.refreshToken === 'rAAAA' && !shared1.auth.idToken && !('synced' in shared1) && !('tier' in shared1), 'the league shares its sign-in and code, not tokens or counters');
const pcL = syncable({ friends: league('BBBB', 20) });
const phL = syncable({ friends: league('AAAA', 10) });
check(mergeData(pcL, phL, null).friends.code === 'AAAA' && mergeData(phL, pcL, null).friends.code === 'AAAA', 'both joined on their own: the league joined first wins, on both devices');
check(mergeData(syncable({ friends: null }), phL, null).friends.code === 'AAAA', 'a device without a league gets it');
const fb0 = mergeData(phL, phL, null);
const fBase = baseOf(clone(fb0));
const seenHere = clone(fb0); seenHere.friends.result = { week: '2026-12-07', seen: true };
const there = clone(fb0); there.friends.result = { week: '2026-12-07', seen: false }; there.friends.base = 3;
check(mergeData(seenHere, there, fBase).friends.result.seen === true, 'a week result seen on one device is seen on both');
// A league from before sync carried leagues: the other device's copy and base never had it.
const oldPc = clone(joined); oldPc.friends = null;
const oldBase = baseOf(clone(joined));
const phoneNow = clone(joined); phoneNow.friends = phL.friends;
check(mergeData(oldPc, phoneNow, oldBase).friends?.code === 'AAAA', 'a league the shared copy never had comes to the computer');
check(mergeData(phoneNow, oldPc, oldBase).friends?.code === 'AAAA', 'and the phone keeps it');
const pA = clone(joined); pA.profile = { ...pA.profile, avatar: '🚀', updated: 500 };
const pB = clone(joined); pB.profile = { ...pB.profile, avatar: '🐼', updated: 400 };
check(mergeData(pA, pB, base).profile.avatar === '🚀' && mergeData(pB, pA, base).profile.avatar === '🚀', 'profile changed on both: the later edit wins on both devices');
const sA = clone(joined); sA.settings = { ...sA.settings, sound: false };
const sB = clone(joined); sB.settings = { ...sB.settings, sessionMinutes: 9 };
check(JSON.stringify(mergeData(sA, sB, base).settings) === JSON.stringify(mergeData(sB, sA, base).settings), 'any group changed on both ends the same on both devices');
console.log('errors []');
