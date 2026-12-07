// Smoke test: create a course, paste LLM output, do a lesson, share a set by link.
import { readFileSync } from 'fs';
import { chromium, devices, welcome, BASE, OUT } from './lib.mjs';
const out = OUT;
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
const base = BASE;
await page.goto(base);
await welcome(page, 'Test');
await page.screenshot({ path: `${out}/01-empty.png`, fullPage: true });
await page.click('a.btn:has-text("Dodaj sprawdzian")');
await page.fill('input[name=subject]', 'Biologia');
await page.fill('input[name=topic]', 'Układ krwionośny');
await page.click('text=Dalej');
await page.waitForSelector('textarea.paste');
await page.screenshot({ path: `${out}/02-add.png`, fullPage: true });
await page.fill('textarea.paste', readFileSync(new URL('./fixtures/llm-output.txt', import.meta.url), 'utf8'));
await page.click('text=Wczytaj zadania');
await page.click('[data-act=done]');
await page.waitForSelector('.course-hero');
await page.screenshot({ path: `${out}/03-course.png`, fullPage: true });
// second course for multi-course chart
await page.goto(base + '#/new');
await page.fill('input[name=subject]', 'Historia');
await page.fill('input[name=topic]', 'II wojna światowa');
const d = new Date(Date.now() + 4 * 864e5).toISOString().slice(0, 10);
await page.fill('input[name=testDate]', d);
await page.click('.seg-control label:has-text("Wysoki")');
await page.click('text=Dalej');
await page.fill('textarea.paste', readFileSync(new URL('./fixtures/llm-output.txt', import.meta.url), 'utf8').replaceAll('serca', 'frontu'));
await page.click('text=Wczytaj zadania');
await page.click('[data-act=done]');
await page.waitForSelector('.course-hero');
await page.goto(base + '#/');
await page.waitForSelector('.hero-card');
await page.screenshot({ path: `${out}/04-home.png`, fullPage: true });
// run a lesson, answer whatever
await page.click('text=Zacznij lekcję');
let shots = 0;
for (let step = 0; step < 60; step++) {
  if (await page.$('.done')) break;
  const type = await page.$eval('.ex', (e) => e.dataset.type).catch(() => null);
  if (shots < 7 && type) { await page.screenshot({ path: `${out}/l-${String(step).padStart(2,'0')}-${type}.png` }); shots++; }
  if (await page.$('[data-l="rate:2"]')) { await page.click('[data-l="rate:2"]'); continue; }
  if (await page.$('[data-l="check"]:has-text("Pokaż")')) { await page.click('[data-l="check"]'); await page.click(step % 3 ? '[data-l="rate:2"]' : '[data-l="rate:0"]'); continue; }
  if (['choice', 'truefalse', 'cloze-bank', 'flash-pick'].includes(type)) { await page.click('.option >> nth=0'); }
  else if (type === 'cloze' || type === 'type-in') { await page.fill('.cloze-input', step % 2 ? 'kapilary' : 'nie wiem'); }
  else if (type === 'order') { while (await page.$('.order-pool .tile')) await page.click('.order-pool .tile >> nth=0'); }
  else if (type === 'match') {
    const n = await page.$$eval('[data-side=l] .tile', (x) => x.length);
    for (let i = 0; i < n; i++) {
      const id = await page.$eval(`[data-side=l] .tile:not([disabled])`, (t) => t.dataset.i);
      await page.click(`[data-side=l] .tile[data-i="${id}"]`);
      await page.click(`[data-side=r] .tile[data-i="${id}"]`);
    }
  }
  if (await page.$('[data-l="check"]:not([disabled])')) await page.click('[data-l="check"]');
  if (await page.$('.fb')) { if (shots < 9) { await page.screenshot({ path: `${out}/l-${String(step).padStart(2,'0')}-fb.png` }); shots++; } await page.click('[data-l="next"]'); }
}
await page.screenshot({ path: `${out}/05-done.png` });
await page.click('[data-l="home"]');
await page.waitForSelector('.appbar');
await page.screenshot({ path: `${out}/06-home-after.png`, fullPage: true });
const cid = await page.$eval('.course', (a) => a.getAttribute('href'));
await page.goto(base + cid);
await page.click('text=Link do zestawu');
await page.waitForSelector('.share-url');
const url = await page.$eval('.share-url', (i) => i.value);
await page.screenshot({ path: `${out}/07-course-after.png`, fullPage: true });
await page.goto(base + '#/stats'); await page.screenshot({ path: `${out}/08-stats.png`, fullPage: true });
await page.goto(base + '#/settings'); await page.screenshot({ path: `${out}/09-settings.png`, fullPage: true });
// share link in fresh context
const ctx2 = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
const p2 = await ctx2.newPage();
p2.on('pageerror', (e) => errors.push('P2 ' + e.message));
await p2.goto(url);

await p2.goto(url);
await p2.waitForSelector('form[data-form=import]');
await p2.screenshot({ path: `${out}/10-import.png`, fullPage: true });
await p2.click('text=Dodaj do moich');
await p2.waitForSelector('.course-hero');
console.log('share url length', url.length, 'errors', JSON.stringify(errors));
await browser.close();
