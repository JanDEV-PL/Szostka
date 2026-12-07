// Shared helpers for the end-to-end tests (Playwright).
import { createRequire } from 'module';
export const { chromium, devices } = createRequire(import.meta.url)('playwright');
const { DEMO } = await import(new URL('../js/demo.js', import.meta.url));
const byQ = new Map(DEMO.tasks.map((t) => [t.q, t]));
export const BASE = process.env.BASE || 'http://localhost:8765/';
export const OUT = process.env.OUT || new URL('./out/', import.meta.url).pathname;

export async function phone(browser, errors, tag, opts = {}) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, ...opts });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('Failed to load resource') && errors.push(`${tag}: ${m.text()}`));
  return page;
}

/** Answers an easier form (a few options, one right) right or wrong. */
export async function pickVariant(page, rightText, right) {
  const texts = await page.$$eval('.option', (os) => os.map((o) => o.textContent.replace(/^\d/, '').trim()));
  const i = right ? texts.indexOf(rightText) : texts.findIndex((t) => t !== rightText);
  if (i < 0) throw new Error(`no option ${rightText} in ${texts.join(' | ')}`);
  await page.click(`.option >> nth=${i}`);
}

export async function welcome(page, name, avatarIdx = 0) {
  await page.waitForSelector('form[data-form=welcome]');
  await page.fill('input[name=name]', name);
  await page.click(`.avatars label >> nth=${avatarIdx}`);
  await page.click('text=Zaczynamy');
  await page.waitForSelector('.appbar');
}

/** Plays a lesson of demo tasks; `accuracy` 0..1, deterministic. */
export async function playLesson(page, accuracy = 0.85, seed = 7) {
  let rnd = seed;
  const coin = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);
  let n = 0;
  for (let step = 0; step < 150; step++) {
    if (await page.$('.done')) return n;
    await page.waitForSelector('.ex');
    const type = await page.$eval('.ex', (e) => e.dataset.type);
    if (type === 'theory') { await page.click('[data-l="theory"]'); continue; }
    const intro = await page.$('[data-l="rate:2"]:has-text("Zapamiętane")');
    if (intro) { await intro.click(); continue; }
    const qText = await page.$eval('.ex', (e) => (e.querySelector('.ex-q') || e.querySelector('.card-front') || e.querySelector('.ex-kicker')).textContent.trim());
    const clozeText = type.startsWith('cloze') ? await page.$eval('.cloze', (e) => e.childNodes[0].textContent + '___' + e.childNodes[2].textContent) : '';
    const task = byQ.get(type.startsWith('cloze') ? clozeText : qText);
    if (!task) throw new Error('unknown task ' + type + ' ' + qText + clozeText);
    const right = coin() < accuracy; n++;
    if (type === 'flashcard') { await page.click('[data-l="check"]'); await page.click(right ? '[data-l="rate:2"]' : '[data-l="rate:0"]'); continue; }
    if (type === 'choice') await page.locator('.option', { hasText: right ? task.options[task.answer] : task.options[(task.answer + 1) % task.options.length] }).first().click();
    else if (type === 'truefalse') await page.click(`.option[data-v="${right ? task.answer : !task.answer}"]`);
    else if (type === 'cloze') await page.fill('.cloze-input', right ? task.accept[0] : 'xyz');
    else if (type === 'cloze-bank' || type === 'flash-pick') await pickVariant(page, type === 'cloze-bank' ? task.accept[0] : task.answer, right);
    else if (type === 'order') for (const s of right ? task.sequence : [...task.sequence].reverse()) await page.locator('.order-pool .tile', { hasText: s }).first().click();
    else if (type === 'match') for (const [l, r] of task.pairs) { await page.locator('[data-side=l] .tile', { hasText: l }).click(); await page.locator('[data-side=r] .tile', { hasText: r }).click(); }
    if (await page.$('[data-l="check"]:not([disabled])')) await page.click('[data-l="check"]');
    await page.waitForSelector('[data-l="next"]');
    await page.click('[data-l="next"]');
  }
  throw new Error('lesson too long');
}
