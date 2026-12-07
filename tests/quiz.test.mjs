// Practice test: mostly written answers, a grade and a percentage at the end; and the
// five-minute review on the day of the test.
import { chromium, phone, welcome, playLesson, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const b = await chromium.launch();
const page = await phone(b, errors, 'Z');
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.click('text=Wypróbuj na przykładzie');
await page.waitForSelector('.ex');
const cid = await page.evaluate(() => import('./js/store.js').then(({ state }) => state.courses[0].id));
await page.goto(`${BASE}#/c/${cid}`);
await page.click('text=📝 Sprawdzian próbny');
await page.waitForSelector('.ex');
await playLesson(page, 0.7, 3);
await page.waitForSelector('.exam-done', { timeout: 20000 });
const res = await page.textContent('.exam-done');
check(/Ocena: [1-6] \(/.test(res) && /\d+%/.test(res) && /pkt/.test(res), `grade and percentage: ${res.replace(/\s+/g, ' ').trim().slice(0, 140)}`);
check(!(await page.$('.lesson [data-type=choice]')), 'choice tasks with a short answer are asked as written ones');
await page.screenshot({ path: `${OUT}/q01-quiz.png` });
const saved = await page.evaluate(() => import('./js/store.js').then(({ state }) => state.courses[0].quizzes));
check(saved?.length === 1 && saved[0].pct >= 0, 'the result is kept');

// Test day: a five-minute review.
await page.evaluate(() => import('./js/store.js').then(({ state, flush }) => { state.courses[0].testDate = new Date().toISOString().slice(0, 10); flush(); }));
await page.goto(`${BASE}?d#/`);

await page.click('text=5 min przed sprawdzianem');
await page.waitForSelector('.ex');
check(/#\/learn\/.+\/last/.test(page.url()), 'the review starts from home on the test day');
console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
