// A chatbot answer too long for a phone's clipboard: the prompt asks for short ```json
// parts, each part loads as soon as it is pasted, and a file works without the clipboard.
import fs from 'fs';
import { chromium, phone, welcome, BASE } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const set = JSON.parse(fs.readFileSync(new URL('../sets/chemia-atom.json', import.meta.url), 'utf8'));
const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
const block = (obj) => '```json\n' + JSON.stringify(obj, null, 2) + '\n```';
// The answer as the prompt asks for it: lessons by 4, tasks by 12.
const parts = [...chunk(set.lessons, 4).map((lessons) => block({ lessons })), ...chunk(set.tasks, 12).map((tasks) => block({ tasks }))];
const longest = Math.max(...parts.map((p) => p.length));
console.log(`answer: ${parts.length} parts, longest ${longest} chars instead of ${parts.join('\n\n').length}`);

const courseOf = async (page, i) => (await page.waitForTimeout(300), page.evaluate((n) => JSON.parse(localStorage.getItem('szostka.state.v1')).courses[n], i));
async function newCourse(page, topic) {
  await page.goto(`${BASE}?${topic.length}#/new`);
  await page.fill('input[name=subject]', 'Chemia');
  await page.fill('input[name=topic]', topic);
  await page.click('text=Dalej');
  await page.waitForSelector('textarea.paste');
}
async function paste(page, text) {
  await page.fill('textarea.paste', text);
  await page.dispatchEvent('textarea.paste', 'paste');
}

const b = await chromium.launch();
const page = await phone(b, errors, 'P');
await page.goto(BASE);
await welcome(page, 'Ola', 5);

// The prompt asks for parts.
await newCourse(page, 'Atom');
const prompt = await page.textContent('.prompt-preview pre');
check(/PODZIEL odpowiedź na kilka bloków/.test(prompt) && /najwyżej 12 zadań/.test(prompt), 'prompt asks for short parts');

// Parts pasted one by one load at once.
for (const [i, part] of parts.entries()) {
  await paste(page, part);
  await page.waitForFunction(() => document.querySelector('.parse-ok') && document.querySelector('textarea.paste').value === '');
  check(true, `part ${i + 1} loaded on paste`);
}
let c = await courseOf(page, 0);
check(c.items.length === 72 && c.lessons.length === 8, `all ${parts.length} parts loaded: ${c.items.length} tasks, ${c.lessons.length} lessons`);
check(/Razem w sprawdzianie: 72 zadania, 8 lekcji/.test(await page.textContent('.parse-ok')), 'running total is shown');

// The same part again adds nothing.
await paste(page, parts.at(-1));
await page.waitForSelector('.parse-ok:has-text("nic nowego")');
check((await courseOf(page, 0)).items.length === 72, 'a part pasted twice is not duplicated');

// A broken part explains itself and keeps the way forward.
await paste(page, '```json\n{"tasks": [ {"type": "cloze"');
await page.waitForSelector('.parse-result .error');
check(!!(await page.$('[data-act=done]')), 'after an error the loaded parts can still be finished');
await page.click('[data-act=done]');
await page.waitForSelector('.course-hero');

// The whole answer pasted at once (when the clipboard can take it) still works.
await newCourse(page, 'Atom naraz');
await page.fill('textarea.paste', parts.join('\n\nTu część następna:\n\n'));
await page.click('text=Wczytaj zadania');
await page.waitForSelector('.parse-ok');
c = await courseOf(page, 1);
check(c.items.length === 72 && c.lessons.length === 8, 'all parts in one paste are merged');

// Without the clipboard: a file saved from the chat.
await newCourse(page, 'Atom z pliku');
await page.setInputFiles('input[type=file]', { name: 'odpowiedz.txt', mimeType: 'text/plain', buffer: Buffer.from(parts.join('\n\n')) });
await page.waitForSelector('.parse-ok');
c = await courseOf(page, 2);
check(c.items.length === 72 && c.lessons.length === 8, 'answer loaded from a file');

// Files a chat saves: parts one after another without fences, or a list of parts.
// The picker has no type filter, since Android greys out .json files it cannot classify.
check(await page.$eval('input[type=file]', (i) => !i.accept && getComputedStyle(i).display !== 'none'), 'file picker accepts any file and is tappable');
const raw = (obj) => JSON.stringify(obj, null, 2);
const files = {
  'czesci.json': [raw({ lessons: set.lessons }), ...chunk(set.tasks, 12).map((tasks) => raw({ tasks }))].join('\n\n'),
  'lista.json': JSON.stringify([{ lessons: set.lessons }, ...chunk(set.tasks, 12).map((tasks) => ({ tasks }))]),
};
for (const [name, text] of Object.entries(files)) {
  await newCourse(page, `Plik ${name}`);
  await page.setInputFiles('input[type=file]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
  await page.waitForSelector('.parse-ok');
  const n = await page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.length - 1);
  c = await courseOf(page, n);
  check(c.items.length === 72 && c.lessons.length === 8, `${name}: ${c.items.length} tasks, ${c.lessons.length} lessons`);
}

// Files that cannot work say why instead of doing nothing.
for (const [name, body, why] of [
  ['pusty.json', '', /pusty/],
  ['odpowiedz.pdf', '%PDF-1.7 ...', /nie jest plik tekstowy/],
  ['notatki.docx', 'PK\u0003\u0004...', /nie jest plik tekstowy/],
  ['tekst.txt', 'Oto twoje zadania, ale bez JSON-a.', /Nie widzę tu żadnego JSON-a/],
]) {
  await page.setInputFiles('input[type=file]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(body) });
  await page.waitForSelector('.parse-result .error');
  const msg = await page.textContent('.parse-result .error');
  check(why.test(msg), `${name || 'empty'}: ${msg}`);
}

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
