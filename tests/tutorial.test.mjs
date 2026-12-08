// The first-run tour: right after the welcome form, step by step with something to do in
// each, then into the sample test. Skipping it is remembered; it can be opened again.
import { chromium, phone, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const b = await chromium.launch();
const page = await phone(b, errors, 'U');
await page.goto(BASE);
await page.waitForSelector('form[data-form=welcome]');
await page.fill('input[name=name]', 'Ola');
await page.click('text=Zaczynamy');
await page.waitForSelector('.tutorial');
check(/Cześć, Ola/.test(await page.textContent('.tut-card')), 'a new student lands in the tour');
const shot = async (n) => (await page.waitForTimeout(600), page.screenshot({ path: `${OUT}/tut-${n}.png` }));
const next = async () => {
  await page.click('.tut-next');
  await page.waitForTimeout(150);
};
const blocked = async () => page.$eval('.tut-next', (b) => b.disabled);
await shot('0-hello');
await next();

// 1. The test: the slider and the grade change the minutes a day.
const mins = async () => Number((await page.textContent('.tut-result b')).match(/\d+/)[0]);
const week = await mins();
await page.$eval('.tut-days', (el) => { el.value = 2; el.dispatchEvent(new Event('input', { bubbles: true })); });
check((await mins()) > week && /2 dni/.test(await page.textContent('.tut-days-n')), 'fewer days left, more minutes a day');
await page.click('[data-act="grade:6"]');
await shot('1-test');
await next();

// 2. The chat: copy, the reply arrives, paste.
check(await blocked(), 'the chat step waits for the student');
await page.click('[data-act=chat]');
await page.waitForSelector('.tut-msg.bot .typing');
await page.waitForSelector('[data-act=paste]', { timeout: 4000 });
await page.click('[data-act=paste]');
check(/Dodano 18 zadań/.test(await page.textContent('.tut-chat')) && !(await blocked()), 'pasted, the tasks are in');
await shot('2-chat');
await next();

// 3. A real choice task: a wrong answer explains and lets you try again.
await page.click('[data-act="pick:0"]');
check(/8 nóg/.test(await page.textContent('.tut-oops')) && (await blocked()), 'a wrong pick is explained');
await page.click('[data-act=retry]');
await page.click('[data-act="pick:1"]');
check(/\+10 XP/.test(await page.textContent('.tut-win')), 'the right one pays XP');
await shot('3-pick');
await next();

// 3½. Typing: no Polish letters is fine.
await page.fill('input[name=answer]', 'londyn');
await page.click('form[data-form=typed] button');
check(/Prawie/.test(await page.textContent('.tut-oops')), 'a wrong typed answer gets a hint');
await page.fill('input[name=answer]', 'paryz');
await page.click('form[data-form=typed] button');
check(/Tak jest/.test(await page.textContent('.tut-win')), '"paryz" counts as Paryż');
await shot('4-type');
await next();

// 4. Memory: each review lifts what is left on the test day and the grade.
const left = async () => Number((await page.textContent('.tut-memo b')).replace('%', ''));
const l0 = await left();
for (let i = 0; i < 3; i++) await page.click('[data-act=review]');
check((await left()) > l0 + 40 && (await page.$('.tut-memo .grade.g6')), `reviews keep it in memory (${l0}% → ${await left()}%), up to a 6`);
await shot('5-memory');
await next();

// 5. The fun: open two cards.
await page.click('[data-act="flip:inky"]');
check(await blocked(), 'one card is not enough');
await page.click('[data-act="flip:games"]');
await shot('6-fun');
await next();
await page.waitForSelector('[data-act=demo]');
await shot('7-end');
check(await page.evaluate(() => import('./js/store.js').then(({ state }) => state.settings.tutorial === true)), 'finishing the tour is remembered');
await page.click('[data-act=demo]');
await page.waitForSelector('.ex');
check(true, 'and the sample test starts');

// Seen: the home screen offers it again, and the welcome form does not open it twice.
await page.goto(`${BASE}?h#/`);
await page.waitForSelector('.appbar');
const p2 = await phone(b, errors, 'U2');
await p2.goto(BASE);
await p2.waitForSelector('form[data-form=welcome]');
await p2.fill('input[name=name]', 'Ala');
await p2.click('text=Zaczynamy');
await p2.waitForSelector('.tutorial');
await p2.click('.tut-skip');
await p2.waitForSelector('.appbar');
check(/Samouczek jeszcze raz/.test(await p2.textContent('.hero-card')), 'skipped: the home screen still offers it');
console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
