// Picking from a list is not knowing: once the app reckons a choice task is known, it asks
// to type the answer; that counts in full, and a flashcard stops being offered as a pick.
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const tasks = [
  { type: 'choice', q: 'Jednostka gęstości w układzie SI?', options: ['kg/m3', 'N', 'Pa', 'J'], answer: 0, difficulty: 1, concept: 'Gęstość' },
  { type: 'choice', q: 'Wzór chemiczny wody?', options: ['H₂O', 'CO₂', 'O₂', 'NaCl'], answer: 0, difficulty: 1, concept: 'Gęstość' },
];
const b = await chromium.launch();
const page = await phone(b, errors, 'T');
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.goto(`${BASE}#/new`);
await page.fill('input[name=subject]', 'Fizyka');
await page.fill('input[name=topic]', 'Gęstość');
await page.click('text=Dalej');
await page.waitForSelector('textarea.paste');
await page.fill('textarea.paste', JSON.stringify({ tasks }));
await page.click('text=Wczytaj zadania');
await page.waitForSelector('.parse-ok');
// Both known: right a few times, memory holds for days.
const cid = await page.evaluate(() => import('./js/store.js').then(({ state, flush }) => {
  const c = state.courses[0];
  for (const it of c.items) it.srs = { S: 3, lapses: 0, reps: 3, last: Date.now() - 4 * 864e5, first: '2026-01-01', due: Date.now() - 1000 };
  flush();
  return c.id;
}));
const before = await page.evaluate(() => import('./js/store.js').then(({ state }) => state.courses[0].items[0].srs.S));
await page.goto(`${BASE}?l#/learn/${cid}/k0`);
const seen = {};
for (let step = 0; step < 6; step++) {
  await page.waitForSelector('.ex, .done');
  if (await page.$('.done')) break;
  const type = await page.$eval('.ex', (e) => e.dataset.type);
  if (type === 'theory') { await page.click('[data-l="theory"]'); continue; }
  const q = await page.textContent('.ex-q');
  seen[q] ??= type;
  if (type === 'type-in') {
    check(/Wpisz odpowiedź/.test(await page.textContent('.ex-kicker')) && !(await page.$('.option')), 'a known choice task asks to type, with no options to pick');
    await page.fill('.cloze-input', 'kg/m3');
    await page.press('.cloze-input', 'Enter');
    await page.waitForSelector('[data-l="next"]');
    await page.screenshot({ path: `${OUT}/ti01-typed.png` });
    check(Boolean(await page.$('.cloze-input.right')), 'the typed answer is graded right');
  } else {
    await page.click('.option >> nth=0');
    await page.click('[data-l="check"]');
    await page.waitForSelector('[data-l="next"]');
  }
  await page.click('[data-l="next"]');
}
check(seen['Jednostka gęstości w układzie SI?'] === 'type-in', 'the short answer is typed');
check(seen['Wzór chemiczny wody?'] === 'choice', 'H₂O cannot be typed on a phone keyboard: it stays a choice');
const after = await page.evaluate(() => import('./js/store.js').then(({ state }) => state.courses[0].items[0].srs.S));
check(after > before * 1.5, `a typed answer counts in full (S ${before} → ${after.toFixed(2)})`);
console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
