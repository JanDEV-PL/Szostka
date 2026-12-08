// Games made of the student's tasks: Meteory and Tunel on a canvas, played here with keys
// 1–3 (a place from the left), and Arena, a ladder of bosses. Records, stars, capped XP and
// coins for the pet are kept; the study plan and the memory model are not touched.
import { chromium, phone, welcome, gameKey, answerGame, learn, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const { key } = gameKey('chemia-atom');
const saved = async (page) => (await page.waitForTimeout(300), page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1'))));
const xpToday = (page) => page.evaluate(() => import('./js/store.js').then(({ state }) => Object.values(state.log).reduce((s, d) => s + (d.xp || 0), 0)));
const freeze = async (page) => page.clock.pauseAt(await page.evaluate(() => Date.now() + 20));
const stats = async (page) => (await page.textContent('.game-stats')).trim();
const score = async (page) => Number((await stats(page)).replace(/^\D+/, '').replace(/\D.*$/, ''));
const hearts = async (page) => ((await stats(page)).match(/❤️/g) ?? []).length;
const stars = (page) => page.$eval('.big-stars .stars', (e) => e.getAttribute('aria-label'));
const petCoins = (page) => page.evaluate(() => import('./js/store.js').then(({ state }) => state.pet.coins));

/** Canvas games: the question and its answers by place from the left (0–2). */
async function arcade(page) {
  const q = (await page.textContent('.arc-q h3')).trim();
  const answer = key.get(q);
  if (!answer) throw new Error(`no key for ${q}`);
  const places = await page.$$eval('.arc-opt', (bs) => bs.map((b) => ({ at: Number(b.dataset.at), text: b.lastChild.textContent.trim() })));
  return { q, right: places.find((p) => p.text === answer).at, wrong: places.find((p) => p.text !== answer).at, places };
}
/** Runs the clock in small steps until the question changes or the game ends. */
async function nextQuestion(page, prev, ms = 15_000) {
  for (let t = 0; t < ms; t += 250) {
    await page.clock.runFor(250);
    if (await page.$('.game-result')) return null;
    const q = (await page.textContent('.arc-q h3').catch(() => '')).trim();
    if (q && q !== prev) return q;
  }
  throw new Error(`the question did not change: ${prev}`);
}

const b = await chromium.launch();
const page = await phone(b, errors, 'G');
await page.clock.install();
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.goto(`${BASE}#z=chemia-atom`);
await page.click('text=Dodaj do moich');
await page.waitForSelector('.course-hero');

// Games ask only about what lessons already covered.
await page.goto(`${BASE}?g0#/`);
await page.click('.tabbar a:has-text("Gry")');
await page.waitForSelector('.game-cards');
check((await page.$$('.game-card[href]')).length === 0 && /Przeczytaj pierwszą lekcję/.test(await page.textContent('.game-cards')), 'before any lesson the games wait for one');
// A pet, to be paid in coins.
await page.click('.pet-card');
await page.click('[data-act="kind:dog"]');
await page.fill('input[name=petname]', 'Burek');
await page.click('[data-act=adopt]');
await page.waitForSelector('.pet-room');

await learn(page, 3);
const fromLearned = await page.evaluate(() => Promise.all([import('./js/games.js'), import('./js/arcade.js'), import('./js/store.js')]).then(([g, a, { state }]) => {
  const ids = new Set(state.courses[0].items.filter((it) => it.srs).map((it) => it.id));
  const qs = g.quickQuestions(g.scopeCourses('all'));
  const short = a.arcadeQuestions(g.scopeCourses('all'));
  return {
    n: qs.length,
    all: [...qs, ...short].every((q) => ids.has(q.id)),
    fit: short.length > 0 && short.every((q) => q.options.length <= 3 && q.options.every((o) => o.length <= a.SHORT_OPTION) && q.options[q.answer] !== undefined),
  };
}));
check(fromLearned.n > 0 && fromLearned.all, `with a third of the tasks met, games ask only about those (${fromLearned.n} questions)`);
check(fromLearned.fit, 'the canvas games get short answers, three at most, the right one among them');
await learn(page);
const srsBefore = JSON.stringify((await saved(page)).courses[0].items.map((it) => it.srs));

await page.goto(`${BASE}?g#/`);
await page.click('.tabbar a:has-text("Gry")');
await page.waitForSelector('.game-cards');
check((await page.$$('.game-card[href]')).length === 3, 'three games are ready from the test\'s tasks');
await page.screenshot({ path: `${OUT}/g01-games.png`, fullPage: true });

// Meteory: shoot the meteor with the right answer, a wrong one costs a shield.
let coinsBefore = await petCoins(page);
await page.click('.game-meteors');
await freeze(page); // time moves only when the test says so
await page.waitForSelector('.countdown');
await page.clock.runFor(2250);
await page.waitForSelector('.arc-q h3');
let right = 0;
let q = null;
for (let n = 0; n < 4; n++) {
  await page.clock.runFor(1500); // the meteors come into view
  const a = await arcade(page);
  const ok = n !== 2;
  const before = await score(page);
  await page.keyboard.press(String((ok ? a.right : a.wrong) + 1));
  await page.clock.runFor(700);
  if (ok) {
    right++;
    check(await score(page) > before, `meteor ${n + 1}: the right one shot down, ${await score(page)} pkt`);
  } else check(await hearts(page) === 2, 'a wrong meteor costs a shield');
  if (n === 1) await page.screenshot({ path: `${OUT}/g02-meteors.png` });
  q = ok ? await nextQuestion(page, a.q) : a.q;
}
const meteorScore = await score(page);
// Not shooting: the right meteor gets through, two more times and the base is lost.
await nextQuestion(page, q, 60_000).catch(() => null);
for (let t = 0; t < 120 && !(await page.$('.game-result')); t++) await page.clock.runFor(500);
await page.waitForSelector('.game-result');
let text = await page.textContent('.game-result');
check(Number(await page.textContent('.game-score b')) === meteorScore, `meteors: ${meteorScore} pkt`);
check(/Zestrzelone dobre meteory: 3/.test(text), 'the result counts the meteors shot down');
check((await page.$$('.mistakes li')).length >= 2, 'the wrong and the missed ones are listed with the answer');
check(await stars(page) === '0 z 3 gwiazdek', `${meteorScore} pkt is below the first star`);
const paid = Math.floor(meteorScore / 100);
check(new RegExp(`\\+${paid} 🪙`).test(text) && await petCoins(page) === coinsBefore + paid, `the pet gets a coin per 100 points (${paid})`);
check(await xpToday(page) === right * 2, `2 XP for each right answer (${right * 2})`);
await page.screenshot({ path: `${OUT}/g03-meteors-done.png`, fullPage: true });
let st = await page.evaluate(() => import('./js/store.js').then(({ state }) => JSON.parse(JSON.stringify(state))));
check(st.games.best['meteors|all'].score === meteorScore, 'the record is saved');

// Tunel: the legend lists the answers by lane; key 1–3 moves to that lane. Close to the
// daily XP cap, only what is left is given.
await page.evaluate(() => import('./js/store.js').then(({ state, flush }) => {
  state.games.xpDay.xp = 58;
  flush();
}));
const xpBeforeCap = await xpToday(page);
await page.goto(`${BASE}?t#/game/tunnel/all`);
await freeze(page);
await page.evaluate(() => { Math.random = () => 0.99; }); // no blocks on the road
await page.clock.runFor(2250);
await page.waitForSelector('.arc-q h3');
let a = await arcade(page);
check((await page.$$('.arc-legend:not(.sr-only) .arc-opt')).length === a.places.length, 'the answers are listed under the road');
check(a.places.every((p, i) => i === 0 || p.at > a.places[i - 1].at), 'in lane order, left to right');
let tunnelRight = 0;
for (let n = 0; n < 4; n++) {
  const ok = n !== 3;
  await page.keyboard.press(String((ok ? a.right : a.wrong) + 1));
  if (n === 1) {
    await page.clock.runFor(2500);
    await page.screenshot({ path: `${OUT}/g04-tunnel.png` });
  }
  const nq = await nextQuestion(page, a.q);
  if (ok) tunnelRight++;
  check(await hearts(page) === (ok ? 3 : 2), ok ? `gate ${n + 1}: the right lane, ${await score(page)} pkt` : 'the wrong gate costs a life');
  a = { ...(await arcade(page)), q: nq };
}
// Two more wrong gates end the run.
for (let n = 0; n < 2; n++) {
  await page.keyboard.press(String(a.wrong + 1));
  const nq = await nextQuestion(page, a.q);
  if (nq) a = { ...(await arcade(page)), q: nq };
}
await page.waitForSelector('.game-result');
check(new RegExp(`Bramy: ${tunnelRight} z 6`).test(await page.textContent('.game-result')), 'the result counts the gates');
check(/\+2 XP/.test(await page.textContent('.game-xp')) && /dzienny limit/.test(await page.textContent('.game-xp')), 'only 2 XP left of the daily 60');
check(await xpToday(page) === xpBeforeCap + 2, 'and only that is logged');
await page.click('text=Inne gry');
await page.waitForSelector('.game-cards');
check(/XP z gier dziś: 60 \/ 60/.test(await page.textContent('.games')), 'the games screen shows the cap');
check(/Rekord/.test(await page.textContent('.game-tunnel')), 'the tunnel card shows the record');

// Arena: a ladder; only the first boss is open.
await page.click('.game-arena');
await page.waitForSelector('.boss-list');
check((await page.$$('.boss-card:not([disabled])')).length === 1 && /2\. \?\?\?/.test(await page.textContent('.boss-list')), 'only the first boss is open');
await page.click('.boss-card >> nth=0');
await freeze(page);
await page.clock.runFor(2250);
const hp = async (sel) => Number((await page.textContent(`${sel} span`)).match(/(\d+)\//)[1]);
const answerArena = async (ok) => {
  await page.waitForSelector('.game-option:not([disabled])');
  await answerGame(page, key, ok);
};
await answerArena(true); // quick: a critical hit
check(await hp('.boss-hp') === 30, 'a quick right answer hits for 30 (a critical)');
await page.clock.runFor(700);
await page.clock.runFor(5000);
await answerArena(true); // slow, in a streak: 13 × 1.25
check(await hp('.boss-hp') === 14, 'a slow one hits for less (16)');
check(await page.$$eval('.energy i.on', (e) => e.length) === 2, 'two right answers, two energy');
await page.click('[data-move=shield]');
check(/🛡️/.test(await page.textContent('.hero-hp span')) && await page.$$eval('.energy i.on', (e) => e.length) === 0, 'the shield costs two energy');
await page.screenshot({ path: `${OUT}/g05-arena.png` });
// The boss's own blow comes (its clock waits while each question is read, so step until it does).
for (let i = 0; i < 40 && /🛡️/.test(await page.textContent('.hero-hp span')); i++) await page.clock.runFor(500);
check(await hp('.hero-hp') === 100 && !/🛡️/.test(await page.textContent('.hero-hp span')), 'the shield blocks the boss\'s blow');
await answerArena(false);
check(await hp('.hero-hp') === 94, 'a wrong answer lets the boss strike back (6)');
await page.clock.runFor(1600);
await answerArena(true);
await page.clock.runFor(1500);
await page.waitForSelector('.game-result');
text = await page.textContent('.game-result');
check(/Glutek pokonany/.test(text) && /Odblokowano: Kamlot/.test(text), 'the boss is beaten and the next one opens');
check(await stars(page) === '3 z 3 gwiazdek', 'with 94 health left: three stars');
check(/Walcz: Kamlot/.test(await page.textContent('.row-btns')), 'the next fight is one tap away');
await page.screenshot({ path: `${OUT}/g06-arena-won.png`, fullPage: true });
await page.click('text=Lista bossów');
await page.waitForSelector('.boss-list');
check((await page.$$('.boss-card:not([disabled])')).length === 2 && /3 \/ 24/.test(await page.textContent('.game-stats')), 'the ladder: two open, 3 of 24 stars');

// Kamlot wins when nobody answers.
await page.click('.boss-card >> nth=1');
await freeze(page);
await page.clock.runFor(2250);
for (let t = 0; t < 100 && !(await page.$('.game-result')); t++) await page.clock.runFor(1000);
await page.waitForSelector('.game-result.game-lost');
check(/Kamlot tym razem wygrał/.test(await page.textContent('.game-result')) && /Spróbuj jeszcze raz/.test(await page.textContent('.row-btns')), 'lost to Kamlot, a retry offered');
await page.click('text=Lista bossów');
await page.waitForSelector('.boss-list');
check((await page.$$('.boss-card:not([disabled])')).length === 2, 'a lost fight opens nothing');

// Links to games that no longer exist lead to the list.
await page.goto(`${BASE}?old#/game/sprint/all`);
await page.waitForSelector('.game-cards');
check(page.url().endsWith('#/games'), 'an old game link opens the games list');

st = await saved(page);
check(JSON.stringify(st.courses[0].items.map((it) => it.srs)) === srsBefore, 'games leave the study plan and memory model alone');
check(Object.values(st.log).every((d) => !d.answers), 'and do not count as study (streak, accuracy)');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
