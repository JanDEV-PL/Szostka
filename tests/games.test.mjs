// Games made of the student's tasks: sprint with a combo, memory pairs, falling answers.
// Records and XP are kept; the study plan and the memory model are not touched.
import fs from 'fs';
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const set = JSON.parse(fs.readFileSync(new URL('../sets/chemia-atom.json', import.meta.url), 'utf8'));
// The answer key, by the question as a game shows it.
const key = new Map();
const partners = new Map(); // a text can have several partners across tasks
const pair = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) partners.set(x, (partners.get(x) ?? new Set()).add(y)); };
for (const t of set.tasks) {
  if (t.type === 'truefalse') key.set(t.q, t.answer ? 'Prawda' : 'Fałsz');
  if (t.type === 'choice') key.set(t.q, t.options[t.answer]);
  if (t.type === 'flashcard') { key.set(t.q, t.answer); pair(t.q, t.answer); }
  if (t.type === 'cloze') { const q = t.q.replace('___', '…'); key.set(q, t.accept[0]); pair(q, t.accept[0]); }
  if (t.type === 'match') for (const [l, r] of t.pairs) { key.set(l, r); pair(l, r); }
}
const saved = async (page) => (await page.waitForTimeout(300), page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1'))));
const xpToday = async (page) => Object.values((await saved(page)).log).reduce((s, d) => s + (d.xp || 0), 0);

const b = await chromium.launch();
const page = await phone(b, errors, 'G');
await page.clock.install();
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.goto(`${BASE}#z=chemia-atom`);
await page.click('text=Dodaj do moich');
await page.waitForSelector('.course-hero');
const before = await saved(page);
const srsBefore = JSON.stringify(before.courses[0].items.map((it) => it.srs));

await page.goto(`${BASE}?g#/`);
await page.click('.tabbar a:has-text("Gry")');
await page.waitForSelector('.game-cards');
check((await page.$$('.game-card[href]')).length === 3, 'three games are ready from the test\'s tasks');
await page.screenshot({ path: `${OUT}/g01-games.png`, fullPage: true });

// Sprint: right answers build a combo, a wrong one costs time; the end shows what to learn.
await page.click('.game-sprint');
await page.waitForSelector('.game-q h3');
let right = 0;
for (let n = 0; n < 6; n++) {
  const q = (await page.textContent('.game-q h3')).trim();
  const answer = key.get(q);
  if (!answer) throw new Error(`no key for ${q}`);
  const opts = await page.$$eval('.game-option', (os) => os.map((o) => o.textContent));
  const wantWrong = n === 5;
  const i = wantWrong ? opts.findIndex((o) => o !== answer) : opts.indexOf(answer);
  await page.click(`.game-option >> nth=${i}`);
  if (!wantWrong) right++;
  if (n === 2) {
    await page.waitForSelector('.combo:not([hidden])');
    check((await page.textContent('.combo')).includes('×2'), 'three right in a row double the points');
    await page.screenshot({ path: `${OUT}/g02-sprint.png` });
  }
  await page.clock.runFor(800);
  await page.waitForFunction((prev) => document.querySelector('.game-q h3')?.textContent.trim() !== prev, q);
}
check(/^(10|20|30)0? ?pkt|pkt/.test(await page.textContent('.game-stats')), 'score shown while playing');
await page.clock.runFor(61_000);
await page.waitForSelector('.game-result');
const sprintScore = Number(await page.textContent('.game-score b'));
check(sprintScore === 10 + 10 + 20 + 20 + 20, `sprint score with the combo: ${sprintScore}`);
check((await page.$$('.mistakes li')).length === 1, 'the wrong answer is listed with the right one');
await page.screenshot({ path: `${OUT}/g03-sprint-done.png`, fullPage: true });
let st = await saved(page);
check(st.games.best['sprint|all'] === sprintScore, 'the record is saved');
check(await xpToday(page) === right * 2, `XP for right answers (${right * 2})`);

// Memory: a perfect game takes one move per pair.
await page.goto(`${BASE}?m#/game/pairs/all`);
await page.waitForSelector('.memory');
const texts = await page.$$eval('.mem-face', (f) => f.map((x) => x.textContent));
check(texts.length === 12, '12 cards, 6 pairs');
const done = new Set();
for (let i = 0; i < texts.length; i++) {
  if (done.has(i)) continue;
  const j = texts.findIndex((t, k) => k !== i && !done.has(k) && partners.get(texts[i])?.has(t));
  if (j < 0) throw new Error(`no partner for ${texts[i]}`);
  await page.click(`.mem-card[data-i="${i}"]`);
  await page.click(`.mem-card[data-i="${j}"]`);
  done.add(i).add(j);
  if (done.size === 6) await page.screenshot({ path: `${OUT}/g04-memory.png` });
}
await page.clock.runFor(1000);
await page.waitForSelector('.game-result');
check(Number(await page.textContent('.game-score b')) === 6 && /Wszystkie pary/.test(await page.textContent('.game-result')), 'memory solved in 6 moves');

// Rain: catch one, then let three fall.
await page.goto(`${BASE}?r#/game/rain/all`);
await page.waitForSelector('.drop');
// Stop the clock, so the falling answers hold still between steps.
await page.clock.pauseAt(await page.evaluate(() => Date.now() + 50));
const q = (await page.textContent('.rain-q h3')).trim();
// Wait until the right answer has fallen into view, then catch it.
const answer = key.get(q);
const visible = () => page.evaluate((a) => {
  const d = [...document.querySelectorAll('.drop')].find((x) => x.textContent === a);
  return d.getBoundingClientRect().top > document.querySelector('.sky').getBoundingClientRect().top + 10;
}, answer);
for (let n = 0; n < 30 && !(await visible()); n++) await page.clock.runFor(300);
await page.locator('.drop', { hasText: new RegExp(`^${answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).click();
await page.clock.runFor(500);
check(/1 pkt/.test(await page.textContent('.game-stats')), 'catching the right answer scores');
await page.screenshot({ path: `${OUT}/g05-rain.png` });
for (let n = 0; n < 40 && !(await page.$('.game-result')); n++) await page.clock.runFor(2000);
await page.waitForSelector('.game-result');
check(Number(await page.textContent('.game-score b')) === 1 && (await page.$$('.mistakes li')).length === 3, 'three missed answers end the game, each listed');
await page.screenshot({ path: `${OUT}/g06-rain-done.png`, fullPage: true });

st = await saved(page);
check(JSON.stringify(st.courses[0].items.map((it) => it.srs)) === srsBefore, 'games leave the study plan and memory model alone');
check(Object.values(st.log).every((d) => !d.answers), 'and do not count as study (streak, accuracy)');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
