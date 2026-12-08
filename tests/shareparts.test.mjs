// "Udostępnij → Inkready": numbered parts shared from a chat land in the import going on,
// without the clipboard and without asking where to put them.
import fs from 'fs';
import { chromium, phone, BASE } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const set = JSON.parse(fs.readFileSync(new URL('../sets/chemia-atom.json', import.meta.url), 'utf8'));
const part = (p) => '```json\n' + JSON.stringify(p) + '\n```\n\nNapisz DALEJ';

const b = await chromium.launch();
const page = await phone(b, errors, 'S');
await page.goto(`${BASE}?share#/new`);
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();
await page.waitForFunction(() => navigator.serviceWorker.controller);
await page.fill('input[name=subject]', 'Chemia');
await page.fill('input[name=topic]', 'Atom');
await page.click('text=Dalej');
await page.waitForSelector('.share-tip');

// What Android does on a share: a form POST to the share target, then the app opens.
const share = async (text) => {
  await page.evaluate(async (t) => {
    const form = new FormData();
    form.set('text', t);
    await fetch('./share-target', { method: 'POST', body: form });
  }, text);
  await page.goto(`${BASE}?share#/shared`);
  await page.waitForSelector('.parse-ok');
  return page.textContent('.parse-result');
};
check(/Część 1 z 2/.test(await share(part({ part: 1, parts: 2, lessons: set.lessons.slice(0, 4) }))), 'a shared part goes straight to the import going on');
check(/Wszystkie 2 części wczytane/.test((await share(part({ part: 2, parts: 2, tasks: set.tasks.slice(0, 12) }))).replace(/\s+/g, ' ')), 'the count survives leaving the app');
await page.waitForTimeout(300);
const c = await page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.find((x) => x.topic === 'Atom'));
check(c.items.length === 12 && c.lessons.length === 4 && !c.draft, 'both parts are in the set');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
