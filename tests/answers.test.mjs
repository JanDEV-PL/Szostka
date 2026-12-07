// Answers that are right but look different from the key: a repeated tile text in
// "match" and plain digits typed instead of ² / ₂ in "cloze".
import { readFileSync } from 'fs';
import { chromium, phone, welcome, BASE } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const b = await chromium.launch();
const page = await phone(b, errors, 'A');
await page.goto(BASE);
await welcome(page, 'Ala', 4);
await page.goto(`${BASE}#/new`);
await page.fill('input[name=subject]', 'Chemia');
await page.fill('input[name=topic]', 'Budowa atomu i wiązania');
await page.click('text=Dalej');
await page.fill('textarea.paste', readFileSync(new URL('./fixtures/chemia.json', import.meta.url), 'utf8'));
await page.click('text=Wczytaj zadania');
await page.click('[data-act=done]');
await page.waitForSelector('.course-hero');
await page.waitForTimeout(300);
const cid = await page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses[0].id);

const tile = (side, text) => page.locator(`[data-side=${side}] .tile:not([disabled])`, { hasText: new RegExp(`^${text}$`) }).first();
// One lesson per concept (k0, k1, k2), so each task is asked for sure.
for (let n = 0; n < 3; n++) {
  await page.goto(`${BASE}?k${n}#/learn/${cid}/k${n}`);
  await page.waitForSelector('.ex');
  const type = await page.$eval('.ex', (e) => e.dataset.type);
  const q = await page.textContent('.ex');
  if (type === 'match') {
    for (const [l, r] of [['NaCl', 'Jonowe'], ['MgO', 'Jonowe'], ['H₂', 'Kowalencyjne niespolaryzowane'], ['O₂', 'Kowalencyjne niespolaryzowane'], ['HCl', 'Kowalencyjne spolaryzowane']]) {
      // Take the LAST free tile with that text, so NaCl gets MgO's "Jonowe" when both are free.
      const rights = page.locator('[data-side=r] .tile:not([disabled])', { hasText: new RegExp(`^${r}$`) });
      await tile('l', l).click();
      await rights.nth((await rights.count()) - 1).click();
    }
  } else if (/powłoce/.test(q)) {
    await page.fill('.cloze-input', '2n2');
  } else {
    await page.fill('.cloze-input', 'H2O');
  }
  if (await page.$('[data-l="check"]:not([disabled])')) await page.click('[data-l="check"]');
  await page.waitForSelector('.lesson-foot.fb');
  const ok = await page.$('.lesson-foot.fb-ok');
  const note = await page.textContent('.lesson-foot');
  check(ok && !/Pomyłki/.test(note), `${type} accepted: ${note.replace(/\s+/g, ' ').trim().slice(0, 90)}`);
  await page.click('[data-l="next"]');
  await page.waitForSelector('.done');
}
check(true, 'lessons finished with all answers right');
console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
