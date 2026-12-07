// Theory lessons: shown once before the first new task of a concept, always at the start of
// practice of one chosen concept; readable and editable; travel with a shared set; lessons can
// be added later to a set that has none; a truncated chatbot answer still loads what arrived.
import { chromium, phone, welcome, pickVariant, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const course = async (page, i = 0) => (await page.waitForTimeout(300), page.evaluate((n) => JSON.parse(localStorage.getItem('szostka.state.v1')).courses[n], i));

const b = await chromium.launch();
const page = await phone(b, errors, 'L');
page.on('dialog', (d) => d.accept());
await page.goto(BASE);
await welcome(page, 'Kasia', 3);

// Demo: the first card is a lesson, before any task.
await page.click('text=Wypróbuj na przykładzie');
await page.waitForSelector('.ex');
check(await page.$eval('.ex', (e) => e.dataset.type) === 'theory', 'lesson comes before the first task');
await page.screenshot({ path: `${OUT}/t01-theory.png`, fullPage: true });
const firstTitle = await page.textContent('.theory h2');
check(/<b>/.test(await page.$eval('.theory', (e) => e.innerHTML)) && (await page.$$('.theory-points li')).length >= 2, `lesson has bold words and key points (${firstTitle})`);

// Go through the lesson; each concept's lesson must be shown only once.
const seen = [];
for (let step = 0; step < 80; step++) {
  if (await page.$('.done')) break;
  await page.waitForSelector('.ex');
  const type = await page.$eval('.ex', (e) => e.dataset.type);
  if (type === 'theory') {
    // Wrong answers here may also bring a lesson back as a refresher; count first showings.
    if (!(await page.$('.chip:has-text("Przypomnienie")'))) seen.push(await page.textContent('.theory .ex-kicker'));
    await page.click('[data-l="theory"]');
    continue;
  }
  if (await page.$('[data-l="rate:2"]:has-text("Zapamiętane")')) { await page.click('[data-l="rate:2"]'); continue; }
  if (type === 'flashcard') { await page.click('[data-l="check"]'); await page.click('[data-l="rate:2"]'); continue; }
  if (['choice', 'truefalse', 'cloze-bank', 'flash-pick'].includes(type)) await page.click('.option >> nth=0');
  else if (type === 'cloze' || type === 'type-in') await page.fill('.cloze-input', 'x');
  else if (type === 'order') while (await page.$('.order-pool .tile')) await page.click('.order-pool .tile >> nth=0');
  else if (type === 'match') {
    // Tiles carry their pair index, so matching them up is enough to finish the task.
    for (const i of await page.$$eval('[data-side=l] .tile', (x) => x.map((t) => t.dataset.i))) {
      await page.click(`[data-side=l] .tile[data-i="${i}"]`);
      await page.click(`[data-side=r] .tile[data-i="${i}"]`);
    }
  }
  if (await page.$('[data-l="check"]:not([disabled])')) await page.click('[data-l="check"]');
  await page.waitForSelector('[data-l="next"]');
  await page.click('[data-l="next"]');
}
await page.waitForSelector('.done');
check(seen.length >= 1 && new Set(seen).size === seen.length, `each lesson shown once (${seen.join(', ')})`);
let c = await course(page);
check(c.lessons.length === 7 && c.lessons.filter((l) => l.read).length === seen.length, 'read lessons are remembered');

// Practice of one concept starts with its lesson, even when already read.
await page.goto(`${BASE}?k#/c/${c.id}`);
await page.waitForSelector('.path');
await page.click('.node >> nth=0');
await page.waitForSelector('.ex');
check(await page.$eval('.ex', (e) => e.dataset.type) === 'theory' && (await page.textContent('.theory .ex-kicker')) === 'Budowa serca', 'concept practice starts with its lesson');

// Lessons view and editing.
await page.goto(`${BASE}?v#/c/${c.id}/lessons`);
await page.waitForSelector('.lesson-read');
check((await page.$$('.lesson-read')).length === 7, 'all lessons readable on one page');
await page.screenshot({ path: `${OUT}/t02-lessons.png`, fullPage: true });
await page.click('.lesson-read >> nth=0 >> text=Popraw');
await page.waitForSelector('form[data-form=lesson]');
await page.fill('textarea[name=text]', 'Serce ma **cztery** jamy.\nDrugi akapit.');
await page.fill('textarea[name=points]', 'Punkt A\nPunkt B');
await page.click('button:has-text("Zapisz")');
await page.waitForSelector('.toast:has-text("Zapisano lekcję")');
c = await course(page);
const edited = c.lessons.find((l) => l.concept === 'Budowa serca');
check(edited.text.startsWith('Serce ma **cztery**') && edited.points.join('|') === 'Punkt A|Punkt B', 'lesson edited');

// Renaming a concept carries its lesson along.
page.removeAllListeners('dialog');
page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('Serce') : d.accept()));
await page.click('.concept-head:has-text("Budowa serca") [data-act^=rename]');
await page.waitForSelector('.toast:has-text("Zmieniono")');
c = await course(page);
check(c.lessons.some((l) => l.concept === 'Serce') && !c.lessons.some((l) => l.concept === 'Budowa serca'), 'renamed concept keeps its lesson');

// A shared link carries the lessons.
await page.goto(`${BASE}?s#/c/${c.id}`);
await page.click('text=Link do zestawu');
const link = await page.inputValue('.share-url');
const p2 = await phone(b, errors, 'L2');
await p2.goto(BASE);
await welcome(p2, 'Basia', 5);
await p2.goto(link);
await p2.waitForSelector('form[data-form=import]');
check(/7 lekcji/.test(await p2.textContent('form[data-form=import]')), 'shared set announces its lessons');
await p2.click('text=Dodaj do moich');
await p2.waitForSelector('.course-hero');
const imported = await course(p2);
check(imported.lessons.length === 7 && imported.lessons.every((l) => !l.read), 'lessons imported, unread for the new person');

// A set without lessons; its chatbot answer was cut off in the third task.
await p2.goto(`${BASE}#/new`);
await p2.fill('input[name=subject]', 'Chemia');
await p2.fill('input[name=topic]', 'Atom');
await p2.click('text=Dalej');
await p2.fill('textarea.paste', '```json\n{"tasks":['
  + '{"type":"truefalse","q":"Izotopy mają tyle samo protonów.","answer":true,"concept":"Izotopy"},'
  + '{"type":"flashcard","q":"Co to nukleony?","answer":"Protony i neutrony.","concept":"Jądro"},'
  + '{"type":"flashcard","q":"Co to elektron?","answer":"Cząstka o ład');
await p2.click('text=Wczytaj zadania');
check(/ucięta/.test(await p2.textContent('.parse-ok')), 'a truncated part says so');
await p2.click('[data-act=done]');
await p2.waitForSelector('.course-hero');
const chem = await course(p2, 1);
check(chem.items.length === 2, 'truncated answer: complete tasks still loaded');
await p2.waitForSelector('a:has-text("Dodaj krótkie lekcje")');
check(true, 'course without lessons offers to add them');
await p2.click('a:has-text("Dodaj krótkie lekcje")');
await p2.waitForSelector('textarea.paste');
const promptText = await p2.textContent('.prompt-preview pre');
check(/Izotopy/.test(promptText) && /Jądro/.test(promptText), 'lessons prompt lists the concepts');
await p2.fill('textarea.paste', JSON.stringify({ lessons: [
  { concept: 'izotopy', title: 'Izotopy', text: 'Ten sam pierwiastek, inna liczba neutronów.', points: ['Z takie samo', 'A różne'] },
  { concept: 'Jądro', title: 'Jądro atomu', text: 'Protony i neutrony to nukleony.' },
] }));
await p2.click('text=Wczytaj lekcje');
await p2.waitForSelector('.parse-ok:has-text("2 lekcje")');
await p2.click('[data-act=done]');
await p2.waitForSelector('.course-hero');
const chem2 = await course(p2, 1);
check(chem2.lessons.map((l) => l.concept).sort().join('|') === 'Izotopy|Jądro' && chem2.items.length === 2, 'lessons added and matched to the tasks\' spelling');
check(!(await p2.$('a:has-text("Dodaj krótkie lekcje")')), 'offer disappears once every concept has a lesson');

// A set published in sets/ opens from a short link; an unknown name only shows a message.
await p2.goto(`${BASE}?z#z=chemia-atom`);
await p2.waitForSelector('form[data-form=import]');
check(/82 zadania i 8 lekcji/.test(await p2.textContent('form[data-form=import]')), 'short link opens a published set');
check(await p2.inputValue('input[name=topic]') === 'Budowa atomu i wiązania chemiczne', 'published set fills the topic');
await p2.goto(`${BASE}?z2#z=nie-ma-takiego`);
await p2.waitForSelector('.toast:has-text("nie ma takiego zestawu")');
check(true, 'unknown short link explains itself');
await p2.goto(`${BASE}?z3#z=../index`);
await p2.waitForSelector('.toast:has-text("zła nazwa")');
check(true, 'short link refuses paths');

// The same set can be picked inside the app, without any link.
await p2.goto(`${BASE}?z4#/new`);
await p2.click('.ready-sets a:has-text("Budowa atomu i wiązania chemiczne")');
await p2.waitForSelector('form[data-form=import]');
await p2.screenshot({ path: `${OUT}/t03-ready-import.png`, fullPage: true });
await p2.click('text=Dodaj do moich');
await p2.waitForSelector('.course-hero');
const picked = await p2.evaluate(() => (new Promise((r) => setTimeout(r, 300))).then(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.at(-1)));
check(picked.items.length === 82 && picked.lessons.length === 8, 'ready set picked in the app is added with its lessons');

// Two first-try misses in one concept bring its lesson back before the next task.
await p2.goto(`${BASE}?r#/c/${picked.id}`);
await p2.waitForSelector('.path');
await p2.click('.node >> nth=3');
let refresher = false;
for (let step = 0; step < 30 && !refresher; step++) {
  if (await p2.$('.done')) break;
  await p2.waitForSelector('.ex');
  if (await p2.$('.chip:has-text("Przypomnienie")')) { refresher = true; break; }
  const type = await p2.$eval('.ex', (e) => e.dataset.type);
  if (type === 'theory') { await p2.click('[data-l="theory"]'); continue; }
  if (await p2.$('[data-l="rate:2"]:has-text("Zapamiętane")')) { await p2.click('[data-l="rate:2"]'); continue; }
  const q = await p2.$eval('.ex', (e) => (e.querySelector('.ex-q') || e.querySelector('.card-front') || e.querySelector('.ex-kicker')).textContent.trim());
  const item = await p2.evaluate(([cid, text]) => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.find((c) => c.id === cid).items.find((it) => it.q === text), [picked.id, q]);
  if (type === 'flashcard') { await p2.click('[data-l="check"]'); await p2.click('[data-l="rate:0"]'); continue; }
  if (type === 'truefalse') await p2.click(`.option[data-v="${!item.answer}"]`);
  else if (type === 'choice') await p2.click(`.option:not([data-i="${item.answer}"]) >> nth=0`);
  else if (type === 'cloze' || type === 'type-in') await p2.fill('.cloze-input', 'zzz');
  else if (type === 'cloze-bank') await pickVariant(p2, (await p2.evaluate(([cid, text]) => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.find((c) => c.id === cid).items.find((it) => it.q.startsWith(text)), [picked.id, await p2.$eval('.cloze', (e) => e.childNodes[0].textContent)])).accept[0], false);
  else if (type === 'flash-pick') await pickVariant(p2, item.answer, false);
  else if (type === 'error') { await p2.click('.error-text .word >> nth=0'); if (await p2.$('.fix-input, .error-fix input')) await p2.fill('.fix-input, .error-fix input', 'zzz'); }
  else if (type === 'order') for (const t of [...item.sequence].reverse()) await p2.locator('.order-pool .tile').filter({ hasText: new RegExp(`^${t}$`) }).first().click();
  else if (type === 'match') {
    // Two wrong picks make it a miss; then pair them up by index to finish.
    for (let k = 0; k < 2; k++) {
      await p2.click('[data-side=l] .tile[data-i="0"]');
      await p2.click('[data-side=r] .tile[data-i="1"]');
    }
    for (let i = 0; i < item.pairs.length; i++) {
      await p2.click(`[data-side=l] .tile[data-i="${i}"]`);
      await p2.click(`[data-side=r] .tile[data-i="${i}"]`);
    }
  }
  if (await p2.$('[data-l="check"]:not([disabled])')) await p2.click('[data-l="check"]');
  await p2.waitForSelector('[data-l="next"]');
  await p2.click('[data-l="next"]');
}
check(refresher && /Dwa błędy/.test(await p2.textContent('.refresher-note')), 'lesson comes back after two misses in one concept');
await p2.screenshot({ path: `${OUT}/t04-refresher.png`, fullPage: true });

// The progress page says what the app learned about the student's memory.
await p2.goto(`${BASE}?st#/stats`);
check(/poznaje twoją pamięć/.test(await p2.textContent('.memory-speed')), 'progress page explains the memory calibration');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
