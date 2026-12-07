// A new test is only a draft until its first tasks arrive: cancelling it in any way
// leaves nothing on the list, and old empty tests left by earlier versions are cleaned up.
import fs from 'fs';
import { chromium, phone, welcome, BASE } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const set = JSON.parse(fs.readFileSync(new URL('../sets/chemia-atom.json', import.meta.url), 'utf8'));
const KEY = 'szostka.state.v1';
// Saves are debounced by 150 ms.
const courses = async (page) => (await page.waitForTimeout(300), page.evaluate((k) => JSON.parse(localStorage.getItem(k)).courses, KEY));

let n = 0;
async function startNew(page, topic) {
  await page.goto(`${BASE}?n${++n}#/new`);
  await page.fill('input[name=subject]', 'Chemia');
  await page.fill('input[name=topic]', topic);
  await page.click('text=Dalej');
  await page.waitForSelector('textarea.paste');
}

const b = await chromium.launch();
const page = await phone(b, errors, 'D');
await page.goto(BASE);
await welcome(page, 'Ola', 5);

// Cancelled from the add-tasks page: back to its form, then "Anuluj".
await startNew(page, 'Atom');
check((await courses(page)).length === 1, 'the new test exists while its tasks are being added');
await page.reload();
await page.waitForSelector('textarea.paste');
check((await courses(page)).length === 1, 'it survives the app being reopened on that page');
await page.click('.topbar .icon-btn');
await page.waitForSelector('form[data-form=course]');
check(await page.inputValue('input[name=topic]') === 'Atom' && /Nowy sprawdzian/.test(await page.textContent('.topbar h1')), 'back shows the filled form of the new test');
await page.fill('input[name=topic]', 'Atom i wiązania');
await page.click('text=Dalej');
await page.waitForSelector('textarea.paste');
const list = await courses(page);
check(list.length === 1 && list[0].topic === 'Atom i wiązania', 'going forward again reuses it, with the corrected topic');
await page.click('.topbar .icon-btn');
await page.click('text=Anuluj');
await page.waitForSelector('.appbar');
check((await courses(page)).length === 0, 'cancelling leaves nothing on the list');

// Leaving any other way (bottom navigation, home) cancels it too.
await startNew(page, 'Porzucony');
await page.goto(`${BASE}?away#/stats`);
await page.waitForSelector('main');
check((await courses(page)).length === 0, 'leaving the add-tasks page drops the empty test');
await startNew(page, 'Zamknięty');
await page.goto(`${BASE}?home`);
await page.waitForSelector('.appbar');
check((await courses(page)).length === 0 && !/Zamknięty/.test(await page.textContent('main')), 'reopening the app on home drops it as well');

// With tasks it is a real test and stays.
await startNew(page, 'Atom z zadaniami');
await page.fill('textarea.paste', JSON.stringify({ tasks: set.tasks.slice(0, 5) }));
await page.click('text=Wczytaj zadania');
await page.waitForSelector('.parse-ok');
await page.goto(`${BASE}?kept`);
await page.waitForSelector('.appbar');
let saved = await courses(page);
check(saved.length === 1 && saved[0].items.length === 5 && !saved[0].draft, 'a test with tasks stays after leaving');
await page.click('text=Atom z zadaniami');
await page.waitForSelector('.course-hero');
await page.goto(`${BASE}?edit#/c/${saved[0].id}/edit`);
check(/Edytuj sprawdzian/.test(await page.textContent('.topbar h1')) && !!(await page.$('[data-act=delete]')), 'its form is the usual edit form');

// Empty tests left by older versions are removed once.
await page.evaluate((k) => {
  const s = JSON.parse(localStorage.getItem(k));
  s.schema = 1;
  s.courses.push({ ...s.courses[0], id: 'old-empty', topic: 'Stary pusty', items: [], lessons: [] });
  localStorage.setItem(k, JSON.stringify(s));
}, KEY);
await page.goto(`${BASE}?migrated`);
await page.waitForSelector('.appbar');
saved = await courses(page);
check(saved.length === 1 && saved[0].topic === 'Atom z zadaniami', 'old empty tests are cleaned up, real ones kept');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
