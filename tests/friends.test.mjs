// Friends and their weekly league against the Firebase emulator with the real rules: one
// person sets it up, a friend joins from the link, another adds a typed code; scores, removal
// and the end of a week with a move up a tier.
import { chromium, phone, welcome, playLesson, BASE, OUT } from './lib.mjs';
const DB = process.env.DB || 'http://127.0.0.1:9000/?ns=demo-kujon-default-rtdb';
const KEY = 'emulator-key';
const check = (ok, msg) => { if (!ok) throw new Error(`FAIL: ${msg}`); console.log('ok:', msg); };
const errors = [];
const b = await chromium.launch();
const rows = (page) => page.$$eval('.league-list li', (ls) => ls.map((l) => ({
  name: l.querySelector('.r-main b').textContent.replace(/\s*\(ty\).*/, '').replace(/\s+\S+$/, '').trim(),
  xp: Number(l.querySelector('.r-xp').textContent.replace(/\D/g, '')),
  me: l.classList.contains('me'),
  up: l.classList.contains('zone-up'),
  tier: l.querySelector('.tier')?.className.match(/tier-(\d)/)?.[1],
})));
const openLeague = async (page, tag) => {
  await page.goto(`${BASE}?${tag}#/league`);
  await page.waitForSelector('.league-head, .league .error', { timeout: 15000 });
};
const lesson = async (page) => {
  await page.goto(`${BASE}?l${Math.random()}#/`);
  await page.click('a:has-text("Zacznij lekcję"), a:has-text("Dodatkowa powtórka")');
  await playLesson(page, 1, 3);
  await page.click('[data-l="home"]');
};

// Janek: learns a bit first (that XP does not count), then sets up the league.
const A = await phone(b, errors, 'A');
await A.goto(BASE);
await welcome(A, 'Janek', 3);
await A.click('text=Wypróbuj na przykładzie');
await playLesson(A, 1, 1);
await A.click('[data-l="home"]');
await A.click('.tabbar >> text=Liga');
await A.waitForSelector('.league-tabs a.on:has-text("Znajomi")');
check(/Liga znajomych/.test(await A.textContent('main')), 'with no class, the Liga tab opens the friends league');
await A.screenshot({ path: `${OUT}/f01-start.png`, fullPage: true });
await A.click('text=Połącz z bazą');
await A.fill('input[name=db]', DB);
await A.fill('input[name=key]', KEY);
await A.click('button:has-text("Dołącz do ligi")');
await A.waitForSelector('.add-box:not([hidden]) .my-code', { timeout: 15000 });
const codeA = (await A.textContent('.my-code b')).trim();
check(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(codeA), `Janek gets a friend code (${codeA}), the add box open`);
check(/jesteś tu sam/.test(await A.textContent('.league')), 'alone, the league asks for friends');
check(/Liga Brązowa/.test(await A.textContent('.league-head')), 'everyone starts in the bronze league');
await A.screenshot({ path: `${OUT}/f02-alone.png`, fullPage: true });
const link = await A.evaluate(() => import('./js/friends.js').then((m) => m.inviteLink()));
check(/#f=/.test(link), 'and a link for friends');

// Ola: opens the link on her phone.
const B = await phone(b, errors, 'B');
await B.goto(BASE);
await welcome(B, 'Ola', 5);
await B.click('text=Wypróbuj na przykładzie');
await B.waitForSelector('.lesson');
await B.goto(link);
await B.waitForSelector('form[data-form=accept]');
check(/Janek zaprasza cię/.test(await B.textContent('h1')), 'the link says who invites');
await B.screenshot({ path: `${OUT}/f03-invite.png`, fullPage: true });
await B.click('button:has-text("Dodaj do znajomych")');
await B.waitForSelector('.league-list', { timeout: 15000 });
let r = await rows(B);
check(r.length === 2 && r.some((x) => x.name === 'Janek') && r.some((x) => x.me && x.name === 'Ola'), 'Ola and Janek are in one league');
check(r.every((x) => x.xp === 0), 'XP from before joining does not count');

// Ola learns: she leads, Janek sees it.
await lesson(B);
await openLeague(B, 'b1');
r = await rows(B);
check(r[0].name === 'Ola' && r[0].xp > 0 && r[0].up, `Ola leads with ${r[0].xp} XP, in the promotion zone`);
await openLeague(A, 'a1');
r = await rows(A);
check(r[0].name === 'Ola' && r[1].me && r[1].xp === 0, 'Janek sees Ola ahead');
await B.evaluate(() => Promise.all([import('./js/store.js'), import('./js/friends.js')]).then(([{ state }, f]) => { Object.assign(state.profile, { color: 'night', motto: 'Do boju!' }); return f.pushMe(); }));
await openLeague(A, 'a1m');
check(/Do boju!/.test(await A.textContent('.league-list li:has-text("Ola")')), 'Janek sees Ola\'s motto');
await A.screenshot({ path: `${OUT}/f04-league.png`, fullPage: true });

// Kuba: sets up on the same base and types Janek's code (any case, with or without the dash).
const C = await phone(b, errors, 'C');
await C.goto(BASE);
await welcome(C, 'Kuba', 1);
await C.goto(`${BASE}#/friends/setup`);
await C.fill('input[name=db]', DB);
await C.fill('input[name=key]', KEY);
await C.click('button:has-text("Dołącz do ligi")');
await C.waitForSelector('.code-form', { timeout: 15000 });
const codeC = (await C.textContent('.my-code b')).trim();
await C.fill('.code-form input', codeC);
await C.click('.code-form button');
await C.waitForSelector('.code-form .error');
check(/twój własny kod/.test(await C.textContent('.code-form .error')), 'his own code is refused');
await C.fill('.code-form input', 'ZZZZ-ZZZZ');
await C.click('.code-form button');
await C.waitForSelector('.code-form .error:has-text("Nie ma takiego kodu")');
check(true, 'an unknown code is refused');
await C.fill('.code-form input', codeA.toLowerCase().replace('-', ' '));
await C.click('.code-form button');
await C.waitForSelector('.code-form .ok-text', { timeout: 15000 });
await C.waitForSelector('.league-list');
r = await rows(C);
check(r.length === 2 && r.some((x) => x.name === 'Janek'), 'Kuba and Janek are friends now');
check(!r.some((x) => x.name === 'Ola'), 'Ola is not Kuba\'s friend: each has their own league');
await openLeague(A, 'a2');
check((await rows(A)).length === 3, 'Janek\'s league has three people');

// Kuba taps Janek: his profile, the comparison, and the people Janek plays with.
await openLeague(C, 'cp');
await C.click('.league-list li:has-text("Janek") .r-main');
await C.waitForSelector('.person-sheet[open] .versus');
check(/Janek/.test(await C.textContent('.person-card h2')) && (await C.$$('.vs-row')).length === 4, 'a tap opens the profile with the comparison');
await C.click('[data-p="friends"]');
await C.waitForSelector('.person-list');
const fof = await C.$$eval('.person-list b', (x) => x.map((e) => e.textContent));
check(fof.some((n) => n.startsWith('Ola')) && fof.some((n) => /Kuba \(ty\)/.test(n)), `Janek's friends are listed: ${fof.join(', ')}`);
await C.click('.person-list button:has-text("Ola")');
await C.waitForSelector('.person-motto');
check(/Do boju!/.test(await C.textContent('.person-card')) && Boolean(await C.$('.person-back')), 'a friend of a friend opens too, with a way back');
await C.screenshot({ path: `${OUT}/f04b-person.png` });
await C.click('[data-p="close"]');
await C.waitForSelector('.person-sheet', { state: 'detached' });

// Janek removes Kuba: gone from both sides.
const kuba = await A.$('.league-list li:has-text("Kuba") [data-act^=unfriend]');
await kuba.click();
await A.click('.ask [data-ask=yes]');
await A.waitForFunction(() => document.querySelectorAll('.league-list li').length === 2);
check(!(await rows(A)).some((x) => x.name === 'Kuba'), 'Janek removed Kuba');
await openLeague(C, 'c1');
check(/jesteś tu sam/.test(await C.textContent('.league')), 'and Kuba no longer sees Janek');

// Ola's computer joined the league on its own and added Kuba. Then the phone turns on sync
// and the computer opens its link: one Ola everywhere, Kuba carried over.
const PC = await phone(b, errors, 'PC');
await PC.goto(BASE);
await welcome(PC, 'Ola', 5);
await PC.goto(`${BASE}#/friends/setup`);
await PC.fill('input[name=db]', DB);
await PC.fill('input[name=key]', KEY);
await PC.click('button:has-text("Dołącz do ligi")');
await PC.waitForSelector('.code-form', { timeout: 15000 });
await PC.fill('.code-form input', codeC);
await PC.click('.code-form button');
await PC.waitForSelector('.code-form .ok-text', { timeout: 15000 });
await PC.waitForSelector('.league-list');
check((await rows(PC)).some((x) => x.name === 'Kuba'), 'the computer, on its own, befriended Kuba');
await B.goto(`${BASE}?s#/settings`);
await B.click('.sync-row');
await B.waitForSelector('form[data-form=enable]');
await B.fill('input[name=db]', DB);
await B.fill('input[name=key]', KEY);
await B.click('button:has-text("Włącz synchronizację")');
await B.waitForSelector('.sync-url', { timeout: 15000 });
const syncLink = await B.$eval('.sync-url', (i) => i.value);
const leagueCode = (page) => page.evaluate(() => import('./js/store.js').then(({ state }) => state.friends?.code));
const codeB = await leagueCode(B);
await PC.goto(syncLink);
await PC.waitForSelector('[data-act=join]');
await PC.click('[data-act=join]');
await PC.waitForSelector('.hero-card', { timeout: 15000 });
check(await leagueCode(PC) === codeB, 'after sync the computer is the phone\'s player');
let kubaSees = [];
for (let i = 0; i < 10; i++) {
  await openLeague(C, `c${i + 2}`);
  kubaSees = (await C.$('.league-list')) ? (await rows(C)).filter((x) => x.name === 'Ola') : [];
  if (kubaSees.length === 1 && (await rows(C)).length === 2) break;
  await C.waitForTimeout(500);
}
check(kubaSees.length === 1, 'Kuba sees one Ola: the computer\'s own player handed him over and left');
await openLeague(PC, 'pc1');
r = await rows(PC);
check(r.some((x) => x.name === 'Janek') && r.some((x) => x.name === 'Kuba') && r.filter((x) => x.me).length === 1, 'on the computer: Janek and Kuba, one league');
await openLeague(A, 'a4');
const olaBefore = (await rows(A)).find((x) => x.name === 'Ola').xp;
await lesson(PC);
await openLeague(PC, 'pc2');
await openLeague(A, 'a5');
r = await rows(A);
check(r.filter((x) => x.name === 'Ola').length === 1 && r.find((x) => x.name === 'Ola').xp > olaBefore, `a lesson on the computer counts for the same Ola (${olaBefore} → ${r.find((x) => x.name === 'Ola').xp} XP)`);
await openLeague(B, 'b-pc');
check((await rows(B)).find((x) => x.me).xp === r.find((x) => x.name === 'Ola').xp, 'and the phone shows the same score');

// A week later on Ola's phone: the week is settled, Ola moves up to silver.
await B.clock.install({ time: Date.now() + 7 * 86_400_000 });
await openLeague(B, 'b2');
await B.waitForSelector('.week-result');
const result = await B.textContent('.week-result');
check(/Awans! Liga Srebrna/.test(result) && /1\. miejsce na 3/.test(result), 'end of week: 1st of 3, up to the silver league');
check(/Liga Srebrna/.test(await B.textContent('.league-head')) && (await rows(B)).every((x) => x.xp === 0), 'a new week starts from zero');
await B.screenshot({ path: `${OUT}/f05-promoted.png`, fullPage: true });
await B.click('.week-result [data-act=seen]');
await openLeague(B, 'b3');
check(!(await B.$('.week-result')), 'the result is shown once');
await openLeague(A, 'a3');
r = await rows(A);
check(r.find((x) => x.name === 'Ola').tier === '1', 'Janek sees Ola\'s silver badge');

// The class tab still works from the switch.
await A.click('.league-tabs >> text=Klasa');
await A.waitForSelector('text=Załóż klasę');
await A.click('.tabbar >> text=Liga');
await A.waitForSelector('.league-tabs a.on:has-text("Klasa")');
check(true, 'the Liga tab remembers the last switch');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
