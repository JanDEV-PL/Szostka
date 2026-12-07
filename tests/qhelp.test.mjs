// "?" on a task explains the topic: the task's own hint and its concept's lesson, without
// the answer. A right answer after reading it counts as "hard", not as known by heart.
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const set = {
  lessons: [{ concept: 'Gęstość', title: 'Ile masy w objętości', text: 'Gęstość to **masa** podzielona przez **objętość**.', points: ['ρ = m / V'], example: 'Woda: 1 g/cm³' }],
  tasks: [
    { type: 'choice', q: 'Co pływa po wodzie?', options: ['Lód', 'Żelazo', 'Kamień', 'Ołów'], answer: 0, difficulty: 1, concept: 'Gęstość', explain: 'Lód ma mniejszą gęstość.', hint: 'Pływa to, co ma mniejszą gęstość niż woda.' },
    { type: 'truefalse', q: 'Gęstość wody to 1 g/cm³.', answer: true, difficulty: 1, concept: 'Gęstość' },
  ],
};
const b = await chromium.launch();
const page = await phone(b, errors, 'Q');
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.goto(`${BASE}#/new`);
await page.fill('input[name=subject]', 'Fizyka');
await page.fill('input[name=topic]', 'Gęstość');
await page.click('text=Dalej');
await page.waitForSelector('textarea.paste');
await page.fill('textarea.paste', JSON.stringify(set));
await page.click('text=Wczytaj zadania');
await page.waitForSelector('.parse-ok');
const cid = await page.evaluate(() => import('./js/store.js').then(({ state }) => state.courses[0].id));
check(await page.evaluate(() => import('./js/store.js').then(({ state }) => state.courses[0].items.find((i) => i.type === 'choice').hint)) === set.tasks[0].hint, 'the hint is kept when tasks are pasted');

await page.goto(`${BASE}?q#/learn/${cid}/k0`);
let helpedRight = false;
for (let step = 0; step < 8 && !helpedRight; step++) {
  await page.waitForSelector('.ex, .done');
  if (await page.$('.done')) break;
  const type = await page.$eval('.ex', (e) => e.dataset.type);
  if (type === 'theory') { await page.click('[data-l="theory"]'); continue; }
  check(await page.$('.q-help'), `"?" is on a ${type} task`);
  if (type !== 'choice') {
    await page.click('.ex button:has-text("Prawda")');
    await page.click('[data-l="check"]');
    await page.click('[data-l="next"]');
    continue;
  }
  await page.click('.q-help');
  await page.waitForSelector('.q-sheet[open]');
  const text = await page.textContent('.q-sheet');
  check(text.includes(set.tasks[0].hint) && /Ile masy w objętości/.test(text), 'the sheet shows the hint and the lesson');
  check(!text.includes('Lód ma mniejszą gęstość'), 'the explanation after the answer is not given away');
  await page.screenshot({ path: `${OUT}/qh01-sheet.png` });
  await page.click('[data-l="help-close"]');
  await page.waitForSelector('.q-sheet', { state: 'detached', timeout: 2000 });
  console.log('ok: the sheet closes');
  await page.click('.options button:has-text("Lód")');
  await page.click('[data-l="check"]');
  const fb = await page.textContent('.fb-text');
  check(/podpowiedzią/.test(fb) && !/Idealnie/.test(fb), `feedback says it was with help: ${fb.replace(/\s+/g, ' ').trim()}`);
  helpedRight = true;
}
check(helpedRight, 'the choice task was answered after "?"');
const srs = await page.evaluate(() => import('./js/store.js').then(({ state }) => state.courses[0].items.find((i) => i.type === 'choice').srs));
check(srs && srs.reps === 1 && srs.S < 2, `rated as hard, not as known (S ${srs?.S?.toFixed(2)})`);
console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
