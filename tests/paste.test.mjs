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
/** Taps "Wczytaj z pliku" and answers the system file picker, like a person would. */
async function pickFile(page, name, mimeType, body, meanwhile = async () => {}) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act=file]')]);
  await meanwhile();
  await chooser.setFiles({ name, mimeType, buffer: Buffer.from(body) });
}
/** What Android does around the file picker: the app goes to the background and back. */
const leaveAndComeBack = (page) => page.evaluate(() => {
  const set = (v) => {
    Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  set('hidden');
  set('visible');
});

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
check(/najwyżej 4,/.test(prompt) && /zadania po najwyżej 12/.test(prompt), 'prompt asks for short parts');
check(/NIE twórz plików/.test(prompt) && /KILKU KRÓTKICH WIADOMOŚCIACH/.test(prompt) && /"parts": N/.test(prompt) && /NIE skracaj/.test(prompt) && /Napisz DALEJ/.test(prompt) && !/napisz mniej zadań/.test(prompt), 'prompt forbids files, never a cut set, and to go on after "dalej"');

// Parts pasted one by one load at once.
for (const [i, part] of parts.entries()) {
  await paste(page, part);
  await page.waitForFunction(() => document.querySelector('.parse-ok') && document.querySelector('textarea.paste').value === '');
  check(true, `part ${i + 1} loaded on paste`);
}
let c = await courseOf(page, 0);
check(c.items.length === 82 && c.lessons.length === 8, `all ${parts.length} parts loaded: ${c.items.length} tasks, ${c.lessons.length} lessons`);
check(/Razem w sprawdzianie: 82 zadania, 8 lekcji/.test(await page.textContent('.parse-ok')), 'running total is shown');

// The same part again adds nothing.
await paste(page, parts.at(-1));
await page.waitForSelector('.parse-ok:has-text("nic nowego")');
check((await courseOf(page, 0)).items.length === 82, 'a part pasted twice is not duplicated');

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
check(c.items.length === 82 && c.lessons.length === 8, 'all parts in one paste are merged');

// Without the clipboard: a file saved from the chat.
await newCourse(page, 'Atom z pliku');
await pickFile(page, 'odpowiedz.txt', 'text/plain', parts.join('\n\n'));
await page.waitForSelector('.parse-ok');
c = await courseOf(page, 2);
check(c.items.length === 82 && c.lessons.length === 8, 'answer loaded from a file');

// Files a chat saves: parts one after another without fences, or a list of parts.
// The picker has no type filter, since Android greys out .json files it cannot classify.
check(await page.$eval('input.file-picker', (i) => !i.accept && getComputedStyle(i).display !== 'none' && !document.querySelector('#app').contains(i)), 'one picker, outside the app screens, accepting any file');

// The bug seen on Android: the app went to the background for the picker and re-rendered
// on return, so the picked file landed on a detached input and nothing happened.
await newCourse(page, 'Atom po powrocie');
await page.fill('textarea.paste', 'tekst wpisany przed wyjściem');
await leaveAndComeBack(page);
check(await page.inputValue('textarea.paste') === 'tekst wpisany przed wyjściem', 'a short trip out of the app does not re-render the page');
await page.fill('textarea.paste', '');
await pickFile(page, 'odpowiedz.json', 'application/json', parts.join('\n\n'), async () => {
  await leaveAndComeBack(page);
  // Even a full re-render while the picker is open must not lose the file.
  await page.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
  await page.waitForSelector('textarea.paste');
});
await page.waitForSelector('.parse-ok');
c = await courseOf(page, 3);
check(c.items.length === 82 && c.lessons.length === 8, 'a file picked while the app was in the background and re-rendered still loads');
// Other screens are not re-rendered on return either (only home, and only on a new day).
for (const hash of [`#/c/${c.id}`, '#/stats', '#/settings']) {
  await page.goto(`${BASE}?r${hash.length}${hash}`);
  await page.waitForSelector('main');
  await page.evaluate(() => { document.querySelector('main').dataset.mark = '1'; });
  await leaveAndComeBack(page);
  check(await page.$eval('main', (m) => m.dataset.mark === '1'), `${hash.split('/')[1]} is kept as it was after coming back`);
}
const raw = (obj) => JSON.stringify(obj, null, 2);
const files = {
  'czesci.json': [raw({ lessons: set.lessons }), ...chunk(set.tasks, 12).map((tasks) => raw({ tasks }))].join('\n\n'),
  'lista.json': JSON.stringify([{ lessons: set.lessons }, ...chunk(set.tasks, 12).map((tasks) => ({ tasks }))]),
};
for (const [name, text] of Object.entries(files)) {
  await newCourse(page, `Plik ${name}`);
  await pickFile(page, name, 'application/octet-stream', text);
  await page.waitForSelector('.parse-ok');
  const n = await page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.length - 1);
  c = await courseOf(page, n);
  check(c.items.length === 82 && c.lessons.length === 8, `${name}: ${c.items.length} tasks, ${c.lessons.length} lessons`);
}

// Files that cannot work say why instead of doing nothing.
for (const [name, body, why] of [
  ['pusty.json', '', /pusty/],
  ['odpowiedz.pdf', '%PDF-1.7 ...', /nie jest plik tekstowy/],
  ['notatki.docx', 'PK\u0003\u0004...', /nie jest plik tekstowy/],
  ['tekst.txt', 'Oto twoje zadania, ale bez JSON-a.', /Nie widzę tu żadnego JSON-a/],
]) {
  await pickFile(page, name, 'application/octet-stream', body);
  await page.waitForSelector('.parse-result .error');
  const msg = await page.textContent('.parse-result .error');
  check(why.test(msg), `${name || 'empty'}: ${msg}`);
}

await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
// One tap: the whole chat answer, copied with the chat's own copy button, read from the clipboard.
await newCourse(page, 'Atom ze schowka');
await page.evaluate((t) => navigator.clipboard.writeText(t), 'Oto zestaw:\n\n' + parts.join('\n\n'));
await page.click('[data-act=clip]');
await page.waitForSelector('.parse-ok');
await page.waitForTimeout(300);
const fromClip = await page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.find((x) => x.topic === 'Atom ze schowka'));
check(fromClip.items.length === 82 && fromClip.lessons.length === 8, 'the whole answer loads from the clipboard in one tap');

// The answer as separate short messages, numbered: the app counts them and copies "dalej".
await newCourse(page, 'Atom w częściach');
const numbered = [
  { part: 1, parts: 3, lessons: set.lessons.slice(0, 4) },
  { part: 2, parts: 3, tasks: set.tasks.slice(0, 12) },
  { part: 3, parts: 3, tasks: set.tasks.slice(12, 24) },
].map((p) => block(p) + (p.part < 3 ? '\n\nNapisz DALEJ' : '\n\nKONIEC'));
const tapPaste = async (text) => {
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await page.click('[data-act=clip]');
  await page.waitForTimeout(400);
  return page.textContent('.parse-result');
};
check(/Część 1 z 3/.test(await tapPaste(numbered[0])), 'part 1 of 3 is counted');
check(/^Dalej\./.test(await page.evaluate(() => navigator.clipboard.readText())), '"dalej" waits in the clipboard for the chat');
check(/Brakuje części: 2/.test(await tapPaste(numbered[2])), 'a skipped part is named');
check(/Wszystkie 3 części wczytane/.test(await tapPaste(numbered[1])), 'all parts in, the set is done');
await page.waitForTimeout(300);
const inParts = await page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.find((x) => x.topic === 'Atom w częściach'));
check(inParts.items.length === 24 && inParts.lessons.length === 4, 'every part landed in the set');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
