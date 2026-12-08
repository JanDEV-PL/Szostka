// Attacks a class the way a curious classmate would, against the real security
// rules running in the Firebase emulator (firebase emulators:start --only auth,database).
// Every case states whether the database must allow or deny it.

const DB = process.env.FB_DB || 'http://127.0.0.1:9000';
const NS = process.env.FB_NS || 'demo-kujon-default-rtdb';
const AUTH = process.env.FB_AUTH || 'http://127.0.0.1:9099';
const TS = { '.sv': 'timestamp' };

async function signUp() {
  const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  const j = await res.json();
  return { uid: j.localId, token: j.idToken };
}

async function req(user, method, path, body) {
  const url = new URL(`${DB}/${path}.json`);
  url.searchParams.set('ns', NS);
  if (user) url.searchParams.set('auth', user.token);
  const res = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return res.ok;
}

let failures = 0;
async function expect(label, allowed, promise) {
  const ok = await promise;
  const pass = ok === allowed;
  if (!pass) failures++;
  console.log(`${pass ? 'OK  ' : 'FAIL'} ${allowed ? 'allow' : 'deny '}  ${label}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const C = `classes/${code}`;
const member = (name, xp, weekXp = xp, extra = {}) => ({ name, avatar: '🦊', xp, week: '2026-12-07', weekXp, streak: 1, level: 1, updated: TS, ...extra });

const owner = await signUp();
const ola = await signUp();
const hacker = await signUp();

console.log(`class ${code}\n-- setup`);
await expect('owner creates the class', true, req(owner, 'PUT', `${C}/info`, { name: '7b', owner: owner.uid, createdAt: TS }));
await expect('Ola joins with 0 XP', true, req(ola, 'PUT', `${C}/members/${ola.uid}`, member('Ola', 0)));

console.log('-- reading');
await expect('anonymous (not signed in) reads the class', false, req(null, 'GET', C));
await expect('signed-in user lists all classes', false, req(hacker, 'GET', 'classes'));
await expect('signed-in user reads a class by code', true, req(hacker, 'GET', C));

console.log('-- taking over the class');
await expect('hacker overwrites class info', false, req(hacker, 'PUT', `${C}/info`, { name: 'hacked', owner: hacker.uid, createdAt: TS }));
await expect('hacker deletes the whole class', false, req(hacker, 'DELETE', C));
await expect('hacker creates a class owned by someone else', false, req(hacker, 'PUT', 'classes/ZZZZZ9/info', { name: 'x', owner: ola.uid, createdAt: TS }));
await expect('hacker writes junk next to the class data', false, req(hacker, 'PUT', `${C}/junk`, 'x'));
await expect('hacker writes to the database root', false, req(hacker, 'PUT', 'hack', 'x'));

console.log('-- other people\'s scores');
await expect('hacker sets Ola\'s XP to 0', false, req(hacker, 'PUT', `${C}/members/${ola.uid}`, member('Ola', 0)));
await expect('hacker renames Ola', false, req(hacker, 'PATCH', `${C}/members/${ola.uid}`, { name: 'Głupia' }));
await expect('hacker deletes Ola from the class', false, req(hacker, 'DELETE', `${C}/members/${ola.uid}`));

console.log('-- faking own score');
await expect('hacker joins with 99999 XP', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 99999)));
await expect('hacker joins with an extra "admin" field', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 0, 0, { admin: true })));
await expect('hacker joins with a 200-char name', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H'.repeat(200), 0)));
await expect('hacker joins with a forged timestamp', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 0, 0, { updated: 9e12 })));
await expect('hacker joins normally', true, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 40)));
await expect('hacker jumps to 5000 XP a second later', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 5000)));
await expect('hacker lowers own XP (to reset limits)', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 10)));
await expect('hacker claims week XP he did not gain', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 50, 500)));
await sleep(2000);
await expect('hacker gains a believable +60 XP', true, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 100, 100)));
await expect('Ola gains +55 XP after a lesson', true, req(ola, 'PUT', `${C}/members/${ola.uid}`, member('Ola', 55)));
// The class league: a tier moves only one step, only when a week ends.
await expect('class league: hacker jumps to a high tier', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 100, 100, { tier: 4 })));
await expect('class league: tier 1 mid-week', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 100, 100, { tier: 1 })));
await expect('class league: tier 0 is fine', true, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 100, 100, { tier: 0 })));
await expect('class league: a new week, tier +2', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 100, 0, { week: '2026-12-14', tier: 2, lastWeek: '2026-12-07', lastWeekXp: 100 })));
await expect('class league: a new week, a made-up last week', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 100, 0, { week: '2026-12-14', tier: 1, lastWeek: '2026-12-07', lastWeekXp: 900 })));
await expect('class league: a new week, tier +1', true, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 100, 0, { week: '2026-12-14', tier: 1, lastWeek: '2026-12-07', lastWeekXp: 100 })));

console.log('-- sets');
const set = (by, uid) => ({ subject: 'Biologia', topic: 'Krew', count: 3, uid, by, createdAt: TS, data: 'zABC', testDate: '2026-12-20' });
await expect('Ola posts a set without the rate-limit stamp', false, req(ola, 'PUT', `${C}/sets/s1`, set('Ola', ola.uid)));
await expect('Ola posts a set', true, req(ola, 'PATCH', C, { 'sets/s1': set('Ola', ola.uid), [`limits/${ola.uid}`]: TS }));
await expect('Ola posts another set right away (spam)', false, req(ola, 'PATCH', C, { 'sets/s2': set('Ola', ola.uid), [`limits/${ola.uid}`]: TS }));
await expect('hacker posts a set pretending to be Ola', false, req(hacker, 'PATCH', C, { 'sets/s3': set('Ola', hacker.uid), [`limits/${hacker.uid}`]: TS }));
await expect('hacker posts a set with Ola\'s uid', false, req(hacker, 'PATCH', C, { 'sets/s3': set('H', ola.uid), [`limits/${hacker.uid}`]: TS }));
await expect('hacker replaces Ola\'s set', false, req(hacker, 'PUT', `${C}/sets/s1`, set('H', hacker.uid)));
await expect('hacker deletes Ola\'s set', false, req(hacker, 'DELETE', `${C}/sets/s1`));
await expect('hacker resets Ola\'s rate limit', false, req(hacker, 'PUT', `${C}/limits/${ola.uid}`, TS));
await expect('hacker posts a 300 kB set', false, req(hacker, 'PATCH', C, { 'sets/s4': { ...set('H', hacker.uid), data: 'x'.repeat(300000) }, [`limits/${hacker.uid}`]: TS }));
await expect('hacker posts his own set', true, req(hacker, 'PATCH', C, { 'sets/s5': set('H', hacker.uid), [`limits/${hacker.uid}`]: TS }));

console.log('-- owner moderation');
await expect('hacker bans Ola', false, req(hacker, 'PUT', `${C}/banned/${ola.uid}`, true));
await expect('owner deletes the hacker\'s set', true, req(owner, 'DELETE', `${C}/sets/s5`));
await expect('owner bans the hacker', true, req(owner, 'PUT', `${C}/banned/${hacker.uid}`, true));
await expect('owner removes the hacker from the ranking', true, req(owner, 'DELETE', `${C}/members/${hacker.uid}`));
await expect('banned hacker rejoins', false, req(hacker, 'PUT', `${C}/members/${hacker.uid}`, member('H', 0)));
await expect('banned hacker unbans himself', false, req(hacker, 'DELETE', `${C}/banned/${hacker.uid}`));
await expect('Ola deletes her own set', true, req(ola, 'DELETE', `${C}/sets/s1`));
await expect('Ola leaves the class', true, req(ola, 'DELETE', `${C}/members/${ola.uid}`));

console.log('-- device sync (one person, a secret key)');
const SK = `sync/${'k'.repeat(8)}${Math.random().toString(36).slice(2).padEnd(24, 'x')}`;
const copy = (extra = {}) => ({ data: '{}', updated: TS, device: 'telefon', ...extra });
await expect('Ola saves her data under her key', true, req(ola, 'PUT', SK, copy()));
await expect('Ola reads it back', true, req(ola, 'GET', SK));
await expect('anonymous (not signed in) reads it', false, req(null, 'GET', SK));
await expect('signed-in user lists everyone\'s sync data', false, req(hacker, 'GET', 'sync'));
await expect('a short, guessable key', false, req(hacker, 'PUT', 'sync/abc', copy()));
await expect('junk next to the data', false, req(ola, 'PUT', SK, copy({ junk: 1 })));
await expect('a made-up save time', false, req(ola, 'PUT', SK, copy({ updated: 1 })));
await expect('data that is not text', false, req(ola, 'PUT', SK, copy({ data: { a: 1 } })));

console.log('-- friends and their league');
const rcode = () => Array.from({ length: 8 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
const kasia = await signUp();
const tomek = await signUp();
const [KC, TC, HC] = [rcode(), rcode(), rcode()];
const player = (name, code, xp, extra = {}) => ({ name, avatar: '🐱', code, xp, week: '2026-12-07', weekXp: xp, streak: 1, level: 1, tier: 0, updated: TS, ...extra });
const P = (u) => `players/${u.uid}`;
const F = (a, b) => `friends/${a.uid}/${b.uid}`;
await expect('Kasia claims a friend code', true, req(kasia, 'PUT', `codes/${KC}`, kasia.uid));
await expect('Tomek claims a friend code', true, req(tomek, 'PUT', `codes/${TC}`, tomek.uid));
await expect('hacker claims a code for someone else', false, req(hacker, 'PUT', `codes/${HC}`, kasia.uid));
await expect('hacker takes over Kasia\'s code', false, req(hacker, 'PUT', `codes/${KC}`, hacker.uid));
await expect('hacker deletes Kasia\'s code', false, req(hacker, 'DELETE', `codes/${KC}`));
await expect('a short code', false, req(hacker, 'PUT', 'codes/ABC', hacker.uid));
await expect('hacker lists all codes', false, req(hacker, 'GET', 'codes'));
await expect('anyone signed in looks up a code', true, req(hacker, 'GET', `codes/${TC}`));
await expect('hacker claims his code', true, req(hacker, 'PUT', `codes/${HC}`, hacker.uid));
await expect('Kasia starts with 0 XP', true, req(kasia, 'PUT', P(kasia), player('Kasia', KC, 0)));
await expect('Tomek starts with 0 XP', true, req(tomek, 'PUT', P(tomek), player('Tomek', TC, 0)));
await expect('hacker starts with 0 XP', true, req(hacker, 'PUT', P(hacker), player('H', HC, 0)));
await expect('a record with someone else\'s code', false, req(hacker, 'PUT', P(hacker), player('H', KC, 0)));
await expect('starting with a high tier', false, req(hacker, 'PUT', P(hacker), player('H', HC, 0, { tier: 3 })));
await expect('starting with 5000 XP', false, req(hacker, 'PUT', P(hacker), player('H', HC, 5000)));
await expect('a made-up last week', false, req(hacker, 'PUT', P(hacker), player('H', HC, 0, { lastWeek: '2026-11-30', lastWeekXp: 5000 })));
await expect('hacker writes Kasia\'s record', false, req(hacker, 'PUT', P(kasia), player('Kasia', KC, 0)));
await expect('hacker lists all players', false, req(hacker, 'GET', 'players'));
await expect('a stranger reads Kasia\'s record', false, req(tomek, 'GET', P(kasia)));
await expect('Kasia reads her own', true, req(kasia, 'GET', P(kasia)));
console.log('   becoming friends');
await expect('Kasia adds Tomek with his code', true, req(kasia, 'PUT', F(kasia, tomek), TC));
await expect('and puts herself on his list with her code', true, req(kasia, 'PUT', F(tomek, kasia), KC));
await expect('now Tomek reads Kasia\'s record', true, req(tomek, 'GET', P(kasia)));
await expect('and Kasia reads Tomek\'s', true, req(kasia, 'GET', P(tomek)));
await expect('Kasia reads her friend list', true, req(kasia, 'GET', `friends/${kasia.uid}`));
await expect('hacker reads Kasia\'s friend list', false, req(hacker, 'GET', `friends/${kasia.uid}`));
await expect('hacker adds Kasia without her code', false, req(hacker, 'PUT', F(hacker, kasia), 'AAAAAAAA'));
await expect('hacker puts himself on Kasia\'s list without her code', false, req(hacker, 'PUT', F(kasia, hacker), HC));
await expect('hacker puts Tomek on Kasia\'s list', false, req(hacker, 'PUT', F(kasia, tomek), TC));
await expect('hacker removes Tomek from Kasia\'s list', false, req(hacker, 'DELETE', F(kasia, tomek)));
await expect('hacker befriends himself', false, req(hacker, 'PUT', F(hacker, hacker), HC));
console.log('   sets sent to a friend');
const gift = (by, uid, extra = {}) => ({ subject: 'Fizyka', topic: 'Rzuty', count: 5, uid, by, avatar: '🐱', createdAt: TS, data: 'abc', ...extra });
const inbox = (to, id) => `inbox/${to.uid}/${id}`;
await expect('Kasia sends Tomek a set', true, req(kasia, 'PATCH', '', { [inbox(tomek, 'gift0000001')]: gift('Kasia', kasia.uid), [`sendLimits/${kasia.uid}`]: TS }));
await expect('right away another one (spam)', false, req(kasia, 'PATCH', '', { [inbox(tomek, 'gift0000002')]: gift('Kasia', kasia.uid), [`sendLimits/${kasia.uid}`]: TS }));
await expect('hacker, not a friend, sends Tomek a set', false, req(hacker, 'PATCH', '', { [inbox(tomek, 'gift0000003')]: gift('H', hacker.uid), [`sendLimits/${hacker.uid}`]: TS }));
await expect('a set under someone else\'s name', false, req(tomek, 'PATCH', '', { [inbox(kasia, 'gift0000004')]: gift('Kasia', tomek.uid), [`sendLimits/${tomek.uid}`]: TS }));
await expect('hacker reads Tomek\'s inbox', false, req(hacker, 'GET', `inbox/${tomek.uid}`));
await expect('Tomek reads his inbox', true, req(tomek, 'GET', `inbox/${tomek.uid}`));
await expect('Kasia changes the set she sent', false, req(kasia, 'PUT', `${inbox(tomek, 'gift0000001')}/topic`, 'Inne'));
await expect('Tomek removes it', true, req(tomek, 'DELETE', inbox(tomek, 'gift0000001')));
console.log('   the public bank');
const card = (uid, extra = {}) => ({ subject: 'Fizyka', topic: 'Rzuty', count: 5, lessons: 2, about: 'LO', uid, by: 'Kasia', avatar: '🐱', createdAt: TS, ...extra });
await expect('Kasia publishes a set', true, req(kasia, 'PATCH', '', { 'bank/bank00000001': card(kasia.uid), 'bankData/bank00000001': 'abc', [`bankLimits/${kasia.uid}`]: TS }));
await expect('right away another one (spam)', false, req(kasia, 'PATCH', '', { 'bank/bank00000002': card(kasia.uid), 'bankData/bank00000002': 'abc', [`bankLimits/${kasia.uid}`]: TS }));
await expect('a card without its tasks', false, req(tomek, 'PATCH', '', { 'bank/bank00000003': card(tomek.uid), [`bankLimits/${tomek.uid}`]: TS }));
await expect('a set in someone else\'s name', false, req(hacker, 'PATCH', '', { 'bank/bank00000004': card(kasia.uid), 'bankData/bank00000004': 'abc', [`bankLimits/${hacker.uid}`]: TS }));
await expect('anyone signed in reads the bank', true, req(hacker, 'GET', 'bank'));
await expect('and a set\'s tasks', true, req(hacker, 'GET', 'bankData/bank00000001'));
await expect('hacker swaps Kasia\'s tasks', false, req(hacker, 'PUT', 'bankData/bank00000001', 'evil'));
await expect('hacker deletes Kasia\'s set', false, req(hacker, 'PATCH', '', { 'bank/bank00000001': null, 'bankData/bank00000001': null }));
await expect('hacker reports it', true, req(hacker, 'PUT', `bankReports/bank00000001/${hacker.uid}`, true));
await expect('and reports in Tomek\'s name', false, req(hacker, 'PUT', `bankReports/bank00000001/${tomek.uid}`, true));
await expect('hacker makes himself a moderator', false, req(hacker, 'PUT', `bankMods/${hacker.uid}`, true));
await expect('Kasia deletes her set', true, req(kasia, 'PATCH', '', { 'bank/bank00000001': null, 'bankData/bank00000001': null }));
await expect('a friend entry that is not a code', false, req(hacker, 'PUT', F(hacker, tomek), true));
await expect('hacker still cannot read Kasia', false, req(hacker, 'GET', P(kasia)));
console.log('   scores and tiers');
await sleep(1100);
await expect('Kasia gains 40 XP', true, req(kasia, 'PUT', P(kasia), player('Kasia', KC, 40)));
await expect('Kasia sets a colour, frame and motto', true, req(kasia, 'PUT', P(kasia), player('Kasia', KC, 40, { color: 'night', frame: 'gold', motto: 'Szóstka!' })));
await expect('a 100-letter motto', false, req(kasia, 'PUT', P(kasia), player('Kasia', KC, 40, { motto: 'x'.repeat(100) })));
await expect('Kasia jumps 3000 XP at once', false, req(kasia, 'PUT', P(kasia), player('Kasia', KC, 3040)));
await expect('Kasia lowers her XP', false, req(kasia, 'PUT', P(kasia), player('Kasia', KC, 10)));
await expect('Kasia raises her tier mid-week', false, req(kasia, 'PUT', P(kasia), player('Kasia', KC, 40, { tier: 1 })));
await expect('a new week: tier +2', false, req(kasia, 'PUT', P(kasia), player('Kasia', KC, 40, { week: '2026-12-14', weekXp: 0, tier: 2, lastWeek: '2026-12-07', lastWeekXp: 40 })));
await expect('a new week with a bigger last week', false, req(kasia, 'PUT', P(kasia), player('Kasia', KC, 40, { week: '2026-12-14', weekXp: 0, tier: 1, lastWeek: '2026-12-07', lastWeekXp: 400 })));
await expect('a new week: last week kept, tier +1', true, req(kasia, 'PUT', P(kasia), player('Kasia', KC, 40, { week: '2026-12-14', weekXp: 0, tier: 1, lastWeek: '2026-12-07', lastWeekXp: 40 })));
await expect('last week changed later', false, req(kasia, 'PUT', P(kasia), player('Kasia', KC, 40, { week: '2026-12-14', weekXp: 0, tier: 1, lastWeek: '2026-12-07', lastWeekXp: 90 })));
console.log('   leaving');
await expect('Tomek removes Kasia from his list', true, req(tomek, 'DELETE', F(tomek, kasia)));
await expect('and himself from hers', true, req(tomek, 'DELETE', F(kasia, tomek)));
await expect('Tomek no longer reads Kasia', false, req(tomek, 'GET', P(kasia)));
await expect('Kasia deletes her record', true, req(kasia, 'DELETE', P(kasia)));
await expect('Kasia gives her code back', true, req(kasia, 'DELETE', `codes/${KC}`));

console.log(failures ? `\n${failures} FAILED` : '\nall security checks passed');
process.exit(failures ? 1 : 0);
