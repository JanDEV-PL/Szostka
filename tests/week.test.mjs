// A simulated week of daily study with a fake clock: plan, readiness and the test day.
import { chromium, devices, welcome, pickVariant, BASE, OUT } from './lib.mjs';
const { DEMO } = await import(new URL('../js/demo.js', import.meta.url));
const byQ = new Map(DEMO.tasks.map((t) => [t.q, t]));
const out = OUT;
let rnd = 7; const coin = () => ((rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648);

const b = await chromium.launch();
const ctx = await b.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
let t = new Date('2026-12-07T16:00:00');
await page.clock.install({ time: t });
await page.goto(BASE + '');
await welcome(page, 'Tydzien');
await page.click('text=Wypróbuj na przykładzie');
const firstN = await lesson(); await page.click('[data-l="home"]');
console.log('demo lesson answers', firstN);
async function lesson() {
  let n = 0;
  for (let step = 0; step < 120; step++) {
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
    const right = coin() < 0.85; n++;
    if (type === 'flashcard') { await page.click('[data-l="check"]'); await page.click(right ? '[data-l="rate:2"]' : '[data-l="rate:0"]'); continue; }
    if (type === 'cloze-bank' || type === 'flash-pick') {
      await pickVariant(page, type === 'cloze-bank' ? task.accept[0] : task.answer, right);
    } else if (type === 'choice') {
      const target = right ? task.options[task.answer] : task.options[(task.answer + 1) % task.options.length];
      await page.locator('.option', { hasText: target }).first().click();
    } else if (type === 'truefalse') {
      await page.click(`.option[data-v="${right ? task.answer : !task.answer}"]`);
    } else if (type === 'type-in') {
      await page.fill('.cloze-input', right ? task.options[task.answer] : 'xyz');
    } else if (type === 'cloze') {
      await page.fill('.cloze-input', right ? task.accept[0] : 'xyz');
    } else if (type === 'order') {
      const seq = right ? task.sequence : [...task.sequence].reverse();
      for (const s of seq) await page.locator('.order-pool .tile', { hasText: s }).first().click();
    } else if (type === 'match') {
      for (const [l, r] of task.pairs) { await page.locator('[data-side=l] .tile', { hasText: l }).click(); await page.locator('[data-side=r] .tile', { hasText: r }).click(); }
    }
    if (await page.$('[data-l="check"]:not([disabled])')) await page.click('[data-l="check"]');
    await page.waitForSelector('[data-l="next"]'); await page.click('[data-l="next"]');
  }
  throw new Error('lesson too long');
}
for (let day = 0; day < 8; day++) {
  if (day > 0) { t = new Date(t.getTime() + 864e5); await page.clock.setSystemTime(t); await page.goto(BASE + '?d=' + day + '#/'); }
  await page.waitForSelector('.appbar');
  console.log(await page.evaluate(() => new Date().toString().slice(0,21) + ' log=' + Object.entries(JSON.parse(localStorage.getItem('szostka.state.v1')).log).map(([k,v])=>k+':'+v.answers+'/'+Math.round(v.seconds)).join(',')));
  const head = await page.$eval('.luck h2, .hero-card h2', (e) => e.textContent).catch(() => '-');
  const pred = await page.$eval('.course .course-grades', (e) => e.textContent.replace(/\s+/g, ' ')).catch(() => '-');
  let answered = 0, lessons = 0;
  while (await page.$('a:has-text("Zacznij lekcję")') && lessons < 6) {
    await page.click('a:has-text("Zacznij lekcję")'); answered += await lesson(); lessons++;
    if (day === 3 && lessons === 1) await page.screenshot({ path: `${out}/w-done.png` });
    await page.click('[data-l="home"]'); await page.waitForSelector('.appbar');
  }
  const ready = await page.$eval('.course .course-bar', (e) => e.dataset.tip).catch(() => '-');
  console.log(`day ${day} ${t.toDateString()} | start: "${head}" | ${pred} | lessons ${lessons}, answers ${answered} | readiness after ${ready}`);
  if (day === 7) { await page.screenshot({ path: `${out}/w-testday.png`, fullPage: true }); await page.click('text=Powtórka przed sprawdzianem'); console.log('testday lesson answers', await lesson()); await page.click('[data-l="home"]'); }
  if (day === 4) { await page.screenshot({ path: `${out}/w-home.png`, fullPage: true }); }
}
await page.goto(BASE + '#/stats'); await page.screenshot({ path: `${out}/w-stats.png`, fullPage: true });
const cid = await page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses[0].id);
await page.goto(`${BASE}#/c/${cid}`); await page.screenshot({ path: `${out}/w-course.png`, fullPage: true });
console.log('errors', JSON.stringify(errors));
await b.close();
