// Games made of the student's tasks: a time attack scored for speed and streaks, a tug of war
// against a robot and a memory board that grows. Records, stars and capped XP are kept; the
// study plan and the memory model are not touched.
import { chromium, phone, welcome, gameKey, answerGame, learn, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const { key, partners } = gameKey('chemia-atom');
// The same scoring as the game: base for the answer, a bonus for speed, times the streak.
const points = (options, ms, streak) => {
  const base = options === 2 ? 50 : 100;
  return Math.round((base + Math.round(base * Math.max(0, 1 - ms / 6000))) * (1 + Math.min(4, Math.floor(streak / 3)) * 0.5));
};
const saved = async (page) => (await page.waitForTimeout(300), page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1'))));
const xpToday = async (page) => Object.values((await saved(page)).log).reduce((s, d) => s + (d.xp || 0), 0);
const question = async (page) => (await page.textContent('.game-q h3')).trim();
const answerNow = async (page, right) => (await answerGame(page, key, right)).options;
const stars = (page) => page.$eval('.big-stars .stars', (e) => e.getAttribute('aria-label'));
const freeze = async (page) => page.clock.pauseAt(await page.evaluate(() => Date.now() + 20));
const score = async (page) => Number((await page.textContent('.game-stats')).replace(/\D/g, ''));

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
await learn(page, 3);
const fromLearned = await page.evaluate(() => Promise.all([import('./js/games.js'), import('./js/store.js')]).then(([g, { state }]) => {
  const met = state.courses[0].items.filter((it) => it.srs);
  const ids = new Set(met.map((it) => it.id));
  const texts = new Set(met.flatMap((it) => [it.q.replace('___', '…'), it.answer, it.wrong, it.fix, it.accept?.[0], ...(it.pairs ?? []).flat()]).filter((x) => typeof x === 'string'));
  const qs = g.quickQuestions(g.scopeCourses('all'));
  const pairs = g.memoryPairs(g.scopeCourses('all'));
  return { n: qs.length, all: qs.every((q) => ids.has(q.id)), pairs: pairs.every((p) => texts.has(p.a) && texts.has(p.b)) };
}));
check(fromLearned.n > 0 && fromLearned.all && fromLearned.pairs, `with a third of the tasks met, games ask only about those (${fromLearned.n} questions)`);
await learn(page);
const srsBefore = JSON.stringify((await saved(page)).courses[0].items.map((it) => it.srs));
// Records from the first version of games are dropped, not shown as scores.
await page.evaluate(() => import('./js/store.js').then(({ state, flush }) => {
  state.games.best = { 'pairs|all': 9, 'sprint|all': 120 };
  flush();
}));

await page.goto(`${BASE}?g#/`);
await page.click('.tabbar a:has-text("Gry")');
await page.waitForSelector('.game-cards');
check((await page.$$('.game-card[href]')).length === 4, 'four games are ready from the test\'s tasks');
check(!/Rekord/.test(await page.textContent('.game-cards')), 'old records counted the old way are gone');
await page.screenshot({ path: `${OUT}/g01-games.png`, fullPage: true });

// Sprint: a countdown, then points for each right answer, more when quick and in a streak.
await freeze(page); // time moves only when the test says so
await page.click('.game-sprint');
await page.waitForSelector('.countdown');
await page.clock.runFor(2250);
await page.waitForSelector('.game-q h3');
let expected = 0;
let streak = 0;
let right = 0;
for (let n = 0; n < 6; n++) {
  const wait = n === 3 ? 3000 : 0; // one slow answer earns half the speed bonus
  if (wait) await page.clock.runFor(wait);
  const q = await question(page);
  const ok = n !== 5;
  const options = await answerNow(page, ok);
  if (ok) {
    expected += points(options, wait, streak);
    streak++;
    right++;
  }
  check(await score(page) === expected, `answer ${n + 1}: ${ok ? `+${points(options, wait, streak - 1)}` : 'no points'} (${expected} pkt)`);
  if (n === 3) {
    await page.waitForSelector('.combo:not([hidden])');
    check((await page.textContent('.combo')).includes('×1.5'), 'three right in a row raise the multiplier');
    await page.screenshot({ path: `${OUT}/g02-sprint.png` });
  }
  await page.clock.runFor(ok ? 220 : 800);
  await page.waitForFunction((prev) => document.querySelector('.game-q h3')?.textContent.trim() !== prev, q);
}
check(await page.$('.combo[hidden]'), 'a wrong answer ends the streak');
await page.clock.runFor(60_000);
await page.waitForSelector('.game-result');
check(Number(await page.textContent('.game-score b')) === expected, `sprint score: ${expected}`);
check((await page.$$('.mistakes li')).length === 1, 'the wrong answer is listed with the right one');
await page.screenshot({ path: `${OUT}/g03-sprint-done.png`, fullPage: true });
let st = await saved(page);
check(st.games.best['sprint|all'].score === expected, 'the record is saved');
check(await xpToday(page) === right * 2, `2 XP for each right answer (${right * 2})`);

// Memory: a look at the cards first, then pairs; a cleared board brings a bigger one.
await page.goto(`${BASE}?m#/game/memory/all`);
await freeze(page);
await page.clock.runFor(2500);
await page.waitForSelector('.mem-card');
const faces = () => page.$$eval('.mem-face', (f) => f.map((x) => x.textContent));
let texts = await faces();
check(texts.length === 8 && (await page.$$('.mem-card.up')).length === 8, 'board 1: 4 pairs, all shown to remember');
await page.screenshot({ path: `${OUT}/g04-memory-peek.png` });
await page.clock.runFor(4000);
check((await page.$$('.mem-card.up')).length === 8, 'still shown 4 s later, the clock stopped');
check(/90 s/.test(await page.textContent('.timer-s')), 'the game clock waits while looking');
await page.click('.mem-ready');
check((await page.$$('.mem-card.up')).length === 0, '"Ready" turns them over');
const readyBonus = await score(page);
check(readyBonus > 0 && readyBonus % 20 === 0, `with a bonus for the seconds left: ${readyBonus} pkt`);
const solve = async (texts, wrongFirst) => {
  const done = new Set();
  for (let i = 0; i < texts.length; i++) {
    if (done.has(i)) continue;
    const j = texts.findIndex((t, k) => k !== i && !done.has(k) && partners.get(texts[i])?.has(t));
    if (j < 0) throw new Error(`no partner for ${texts[i]}`);
    if (wrongFirst && !done.size) {
      const k = texts.findIndex((t, k) => k !== i && k !== j);
      await page.click(`.mem-card[data-i="${i}"]`);
      await page.click(`.mem-card[data-i="${k}"]`);
      await page.clock.runFor(800);
    }
    await page.click(`.mem-card[data-i="${i}"]`);
    await page.click(`.mem-card[data-i="${j}"]`);
    done.add(i).add(j);
  }
};
await solve(texts, false);
// 100, 150, 200, 250 for the streak, 300 for the board.
check(await score(page) === readyBonus + 1000, `board 1 cleared in a streak: ${await score(page)} pkt`);
await page.clock.runFor(800);
texts = await faces();
check(texts.length === 12, 'board 2: 6 pairs');
await page.clock.runFor(10_000); // 10 s to look at 6 pairs, then it starts by itself
check((await page.$$('.mem-card.up')).length === 0, 'without "Ready" the cards turn over after 10 s');
await solve(texts, true);
check(await score(page) === readyBonus + 1000 + 100 + 150 + 200 + 250 + 300 + 300 + 600, `board 2 after a miss: ${await score(page)} pkt`);
await page.clock.runFor(800);
await page.screenshot({ path: `${OUT}/g05-memory.png` });
await page.clock.runFor(140_000);
await page.waitForSelector('.game-result');
check(/Pary: 10 · plansze: 2 · chybione: 1/.test(await page.textContent('.game-result')), 'the result counts pairs, boards and misses');
check(await stars(page) === '2 z 3 gwiazdek', 'over 2800 points are worth two stars');
await page.screenshot({ path: `${OUT}/g06-memory-done.png`, fullPage: true });

// Tug of war: an easy robot that keeps missing is pulled over in five right answers.
const xpBeforeRope = await xpToday(page);
await page.goto(`${BASE}?r#/game/rope/all`);
await freeze(page);
await page.waitForSelector('.bot-btn');
await page.screenshot({ path: `${OUT}/g07-rope-pick.png` });
await page.evaluate(() => { Math.random = () => 0.99; }); // the robot is always wrong and slow
await page.click('[data-bot=easy]');
await page.clock.runFor(2500);
for (let n = 0; n < 5; n++) {
  await page.waitForSelector('.game-option:not([disabled])');
  await answerNow(page, true);
  if (n === 2) await page.screenshot({ path: `${OUT}/g08-rope.png` });
  await page.clock.runFor(500);
}
await page.clock.runFor(1000);
await page.waitForSelector('.game-result');
let text = await page.textContent('.game-result');
check(/Wygrana z: Łatwy/.test(text) && /bonus za wygraną: 500/.test(text), 'five pulls win, with a bonus');
check(await stars(page) === '1 z 3 gwiazdek', 'the easy robot is worth one star');
await page.screenshot({ path: `${OUT}/g09-rope-won.png`, fullPage: true });
check(await xpToday(page) === xpBeforeRope + 10, 'XP for the five right answers');

// A hard robot that is always right wins when the student does not answer.
await page.goto(`${BASE}?r2#/game/rope/all`);
await freeze(page);
await page.waitForSelector('.bot-btn');
check(/pokonany/.test(await page.textContent('[data-bot=easy]')), 'the beaten robot is marked');
await page.evaluate(() => { Math.random = () => 0; });
await page.click('[data-bot=hard]');
await page.clock.runFor(2500);
for (let n = 0; n < 5 && !(await page.$('.game-result')); n++) await page.clock.runFor(2400 + 1200);
await page.clock.runFor(1000);
await page.waitForSelector('.game-result.game-lost');
text = await page.textContent('.game-result');
check(/tym razem wygrał/.test(text) && (await page.$$('.mistakes li')).length === 5, 'lost to the hard robot, its five answers listed');

// The daily cap: games give at most 60 XP a day.
await page.evaluate(() => import('./js/store.js').then(({ state, flush }) => {
  state.games.xpDay.xp = 58;
  flush();
}));
await page.goto(`${BASE}?r3#/game/rope/all`);
await freeze(page);
await page.waitForSelector('.bot-btn');
await page.evaluate(() => { Math.random = () => 0.99; });
const xpBeforeCap = await xpToday(page);
await page.click('[data-bot=easy]');
await page.clock.runFor(2500);
for (let n = 0; n < 5; n++) {
  await page.waitForSelector('.game-option:not([disabled])');
  await answerNow(page, true);
  await page.clock.runFor(500);
}
await page.clock.runFor(1000);
await page.waitForSelector('.game-result');
check(/\+2 XP/.test(await page.textContent('.game-xp')) && /dzienny limit/.test(await page.textContent('.game-xp')), 'only 2 XP left of the daily 60');
check(await xpToday(page) === xpBeforeCap + 2, 'and only that is logged');
await page.click('text=Inne gry');
await page.waitForSelector('.game-cards');
check(/XP z gier dziś: 60 \/ 60/.test(await page.textContent('.games')), 'the games screen shows the cap');

// Links to games that no longer exist lead to the list.
await page.goto(`${BASE}?old#/game/rain/all`);
await page.waitForSelector('.game-cards');
check(page.url().endsWith('#/games'), 'an old game link opens the games list');

st = await saved(page);
check(JSON.stringify(st.courses[0].items.map((it) => it.srs)) === srsBefore, 'games leave the study plan and memory model alone');
check(Object.values(st.log).every((d) => !d.answers), 'and do not count as study (streak, accuracy)');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
