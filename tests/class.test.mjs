// Class features against the Firebase emulator with the real security rules:
// create, invite, join, leaderboard, send a set, owner bans a member and deletes a set.
import { chromium, phone, welcome, playLesson, BASE, OUT } from './lib.mjs';
const DB = process.env.DB || 'http://127.0.0.1:9000/?ns=demo-kujon-default-rtdb';
const KEY = 'emulator-key';
const check = (ok, msg) => { if (!ok) throw new Error(msg); console.log('ok:', msg); };
const out = OUT;
const errors = [];
const b = await chromium.launch();
const A = await phone(b, errors, 'A');
await A.goto(BASE);
await welcome(A, 'Janek', 3);
await A.screenshot({ path: `${out}/c01-home-empty.png`, fullPage: true });
await A.click('text=Wypróbuj na przykładzie');
await playLesson(A, 1, 1);
await A.screenshot({ path: `${out}/c02-done.png` });
await A.click('[data-l="home"]');
await A.waitForSelector('.hero-card');
await A.screenshot({ path: `${out}/c03-home.png`, fullPage: true });
// create class
await A.click('.tabbar >> text=Liga');
await A.click('.league-tabs >> text=Grupy');
await A.waitForSelector('text=Załóż grupę');
await A.screenshot({ path: `${out}/c04-noclass.png`, fullPage: true });
await A.click('a:has-text("Załóż grupę")');
await A.fill('input[name=db]', 'https://zla-baza.example.com');
await A.fill('input[name=key]', KEY);
await A.fill('input[name=name]', '7b');
await A.click('button:has-text("Utwórz grupę")');
await A.waitForSelector('.form-result .error');
console.log('bad url msg:', await A.textContent('.form-result'));
await A.fill('input[name=db]', 'https://kujon-test-default-rtdb.europe-west1.firebasedatabase.app');
await A.fill('input[name=key]', 'nie-klucz');
await A.click('button:has-text("Utwórz grupę")');
await A.waitForSelector('.form-result .error:has-text("AIza")');
console.log('bad key msg:', await A.textContent('.form-result'));
await A.fill('input[name=db]', DB);
await A.fill('input[name=key]', KEY);
await A.click('button:has-text("Utwórz grupę")');
await A.waitForSelector('.invite .share-url', { timeout: 15000 });
const invite = await A.$eval('.invite .share-url', (i) => i.value);
const G = `#/class/${A.url().split('#/class/')[1]}`;
console.log('invite', invite);
await A.screenshot({ path: `${out}/c05-class-alone.png`, fullPage: true });

// B joins (fresh phone, straight from the link)
const B = await phone(b, errors, 'B');
await B.goto(invite);
await B.waitForSelector('form[data-form=join]');
await B.screenshot({ path: `${out}/c06-join.png`, fullPage: true });
await B.fill('input[name=name]', 'Ola');
await B.click('.avatars label >> nth=1');
await B.click('button:has-text("Dołącz")');
await B.waitForSelector('.ranking', { timeout: 15000 });
// B studies a lot
await B.goto(BASE + '#/');
await B.click('text=Wypróbuj na przykładzie');
await playLesson(B, 0.9, 3); await B.click('[data-l="again"]'); await B.waitForSelector('.ex'); await playLesson(B, 0.9, 4); await B.click('[data-l="home"]');
// C joins, studies a little
const C = await phone(b, errors, 'C', { colorScheme: 'dark' });
await C.goto(invite);
await C.fill('input[name=name]', 'Kuba');
await C.click('.avatars label >> nth=6');
await C.click('button:has-text("Dołącz")');
await C.waitForSelector('.ranking', { timeout: 15000 });
await C.goto(BASE + '#/'); await C.click('text=Wypróbuj na przykładzie'); await playLesson(C, 0.5, 9); await C.click('[data-l="home"]');
await new Promise((r) => setTimeout(r, 1500)); // let debounced syncs land

// A sends its course to the class
const cid = await A.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses[0].id);
await A.goto(BASE + '#/c/' + cid);
await A.waitForSelector('.path');
await A.screenshot({ path: `${out}/c07-course.png`, fullPage: true });
await A.click('button:has-text("Wyślij do grupy")');
await A.click('.ask [data-ask=yes]');
await A.waitForSelector('.toast:has-text("Wysłano")');
// A looks at the board
await A.goto(BASE + '?r' + G);
await A.waitForSelector('.league-list');
await A.waitForTimeout(800);
await A.screenshot({ path: `${out}/c08-board.png`, fullPage: true });
const order = await A.$$eval('.ranking li', (li) => li.map((l) => l.querySelector('.r-main b').textContent + '=' + l.querySelector('.r-xp').textContent));
console.log('board', order);
check(order.length === 3, 'three people in the class league');
check(await A.$$eval('.r-ban', (x) => x.length) === 2, 'owner sees ban buttons for the two others');
check(/Liga Brązowa/.test(await A.textContent('.league-head')) && /całą grupą, z każdej ligi/.test(await A.textContent('.league-head')), 'everyone starts in the bronze class league');
// Where I stand, who learned today, the zones.
const meRank = await A.textContent('.league-stand');
check(/Twoje miejsce/.test(meRank) && /(awansu|spadku|Prowadzisz|spadasz)/.test(meRank), `your place card: ${meRank.replace(/\s+/g, ' ').trim()}`);
check(await A.$$eval('.ranking .online', (x) => x.length) === 3 && await A.$$eval('.r-bar i', (x) => x.length) === 3, 'everyone who learned today is marked, with bars against the leader');
check(await A.$$eval('.zone-up', (x) => x.length) === 1 && await A.$$eval('.zone-down', (x) => x.length) === 1, 'one goes up, one goes down');
check(!(await A.$('.warn')), 'the database has the league rules');
const leader = order[0].split(' ')[0];

// B sees the news on home, imports
await B.goto(BASE + '?r#/');
await B.waitForSelector('.news', { timeout: 10000 });
await B.screenshot({ path: `${out}/c09-news.png`, fullPage: true });
await B.click('.news');
await B.waitForSelector('button[data-act^="importSet"]');
await B.screenshot({ path: `${out}/c10-class-sets.png`, fullPage: true });
await B.click('button[data-act^="importSet"]');
await B.waitForSelector('form[data-form=import]');
await B.click('text=Dodaj do moich');
await B.waitForSelector('.course-hero');
const nCourses = await B.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.length);
await B.goto(BASE + '?q' + G); await B.waitForSelector('.sets a:has-text("Otwórz")');
console.log('B courses', nCourses, 'set marked imported ok');
// concept lesson from path on C (dark)
const cc = await C.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses[0].id);
await C.goto(BASE + '#/c/' + cc); await C.waitForSelector('.path');
await C.screenshot({ path: `${out}/c11-course-dark.png`, fullPage: true });
await C.click('.node >> nth=2'); await C.waitForSelector('.ex');
const chips = await C.$eval('.ex', (e) => e.dataset.type);
console.log('concept lesson started with', chips);
await C.goto(BASE + '?z' + G); await C.waitForSelector('.league-list'); await C.waitForTimeout(800);
await C.screenshot({ path: `${out}/c12-board-dark.png`, fullPage: true });
await C.goto(BASE + '#/stats'); await C.screenshot({ path: `${out}/c13-stats-dark.png`, fullPage: true });

// Ola cannot moderate: no ban buttons, and no delete on Janek's set
await B.goto(BASE + '?m' + G); await B.waitForSelector('.league-list'); await B.waitForSelector('.set-card');
check(await B.$$eval('.r-ban', (x) => x.length) === 0, 'member sees no ban buttons');
check(await B.$$eval('[data-act^="delSet"]', (x) => x.length) === 0, 'member cannot delete someone else\'s set');

// A week later on Ola's phone: the week is settled, the class league moves people.
await B.clock.install({ time: Date.now() + 7 * 86_400_000 });
await B.goto(BASE + '?wk' + G);
await B.waitForSelector('.week-result', { timeout: 15000 });
const wk = await B.textContent('.week-result');
console.log('week result', wk.replace(/\s+/g, ' ').trim(), 'leader was', leader);
check(/miejsce na 3/.test(wk) && (leader.startsWith('Ola') ? /Awans! Liga Srebrna/.test(wk) : /Liga Brązowa/.test(wk)), 'end of week: place among 3 and the move');
await B.waitForSelector('.league-list');
check((await B.$$eval('.r-xp', (x) => x.map((e) => parseInt(e.textContent)))).every((x) => x === 0), 'a new week starts from zero');
await B.screenshot({ path: `${out}/c12b-week-result.png`, fullPage: true });
await B.click('.week-result [data-act=seenResult]');
check(!(await B.$('.week-result')), 'the result is shown once');
const tierB = await B.evaluate(() => import('./js/store.js').then(({ state }) => state.groups[0].tier));
check(tierB === (leader.startsWith('Ola') ? 1 : 0), `Ola's tier is saved (${tierB})`);

// Janek bans Kuba; Kuba's next visit shows the banned screen
await A.goto(BASE + '?b' + G); await A.waitForSelector('.league-list');
await A.click('.ranking li:has-text("Kuba") .r-ban');
await A.click('.ask [data-ask=yes]');
await A.waitForSelector('.toast:has-text("Usunięto")');
await A.waitForFunction(() => document.querySelectorAll('.ranking li').length === 2);
check(true, 'banned member removed from the board');
await C.goto(BASE + '?y' + G);
await C.waitForSelector('text=Nie jesteś już w tej grupie', { timeout: 15000 });
await C.screenshot({ path: `${out}/c14-banned-dark.png`, fullPage: true });
const cOk = await C.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.length);
check(cOk >= 1, 'banned member keeps their own courses');

// Janek deletes the set he sent
await A.click('[data-act^="delSet"]');
await A.click('.ask [data-ask=yes]');
await A.waitForFunction(() => !document.querySelector('.set-card'));
check(true, 'owner deleted the set');
await A.screenshot({ path: `${out}/c15-after-moderation.png`, fullPage: true });

// A second group: Ola joins it too and stays in the first one.
await A.goto(BASE + '#/class/setup');
await A.fill('input[name=db]', DB);
await A.fill('input[name=key]', KEY);
await A.fill('input[name=name]', 'Kółko');
await A.click('button:has-text("Utwórz grupę")');
await A.waitForSelector('.invite .share-url', { timeout: 15000 });
const invite2 = await A.$eval('.invite .share-url', (i) => i.value);
await B.goto(invite2);
await B.waitForSelector('form[data-form=join]');
check(/inne grupy zostają/.test(await B.textContent('.welcome-hero')), 'joining says the other groups stay');
await B.click('button:has-text("Dołącz")');
await B.waitForSelector('.ranking', { timeout: 15000 });
await B.goto(BASE + '?g#/class');
await B.waitForSelector('.group-row');
check(await B.$$eval('.group-row', (x) => x.length) === 2, 'Ola is in both groups');
await A.goto(BASE + '?c' + G); await A.waitForSelector('.league-list');
check(await A.$$eval('.ranking li', (x) => x.length) === 2 && /Ola/.test(await A.textContent('.ranking')), 'and still in the first group\'s league');

console.log('errors', JSON.stringify(errors));
if (errors.length) process.exitCode = 1;
await b.close();
