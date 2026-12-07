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

console.log(failures ? `\n${failures} FAILED` : '\nall security checks passed');
process.exit(failures ? 1 : 0);
