// Editing tasks: fix an answer (progress resets), edit a choice task, write new tasks
// of several types, merge two concepts, and keep a past test editable.
import { readFileSync } from 'fs';
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const course = async (page) => (await page.waitForTimeout(300), page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses[0]));

const b = await chromium.launch();
const page = await phone(b, errors, 'E');
page.on('dialog', (d) => d.accept());
await page.goto(BASE);
await welcome(page, 'Ola', 1);
await page.goto(`${BASE}#/new`);
await page.fill('input[name=subject]', 'Chemia');
await page.fill('input[name=topic]', 'Wiązania');
await page.click('text=Dalej');
await page.fill('textarea.paste', readFileSync(new URL('./fixtures/chemia.json', import.meta.url), 'utf8'));
await page.click('text=Wczytaj zadania');
await page.click('[data-act=done]');
await page.waitForSelector('.course-hero');
let c = await course(page);
const water = c.items.find((it) => /wody/.test(it.q));

// Pretend the water task was already practiced, then fix its answer.
// Change data through the app's own store: it saves its state when the page is left.
const mutate = (fn, arg) => page.evaluate(async ([src, a]) => {
  const store = await import('./js/store.js');
  new Function('state', 'a', src)(store.state, a);
  store.flush();
}, [fn, arg]);
await mutate("state.courses[0].items.find((it) => it.id === a).srs = { S: 3, last: Date.now(), due: Date.now() + 864e5, first: '2026-12-07', reps: 1 };", water.id);
await page.goto(`${BASE}?a#/c/${c.id}`);
await page.click('text=Zadania (3)');
await page.waitForSelector('.concept-group');
await page.screenshot({ path: `${OUT}/e01-list.png`, fullPage: true });
await page.click(`a[href$="/t/${water.id}"]`);
await page.waitForSelector('.task-form');
await page.fill('textarea[name=explain]', 'H₂O: dwa wodory, jeden tlen.');
await page.click('text=Zapisz');
await page.waitForSelector('.concept-group');
c = await course(page);
check(c.items.find((it) => it.id === water.id).srs, 'changing only the explanation keeps progress');
await page.click(`a[href$="/t/${water.id}"]`);
await page.fill('textarea[name=accept]', 'H₂O\nwoda');
await page.click('text=Zapisz');
await page.waitForSelector('.toast:has-text("wróci jak nowe")');
c = await course(page);
const w2 = c.items.find((it) => it.id === water.id);
check(!w2.srs && w2.accept.join('|') === 'H₂O|woda' && w2.explain.startsWith('H₂O'), 'fixed answer saved and progress reset');

// Cloze without a gap is refused with a clear message.
await page.click(`a[href$="/t/${water.id}"]`);
await page.fill('textarea[name=q]', 'Wzór wody to');
await page.click('text=Zapisz');
await page.waitForSelector('.form-result .error');
check(/___/.test(await page.textContent('.form-result')), 'cloze without ___ is refused');
await page.goto(`${BASE}?b#/c/${c.id}/tasks`);

// New choice task: 3 options (one added, one removed), correct = the added one.
await page.click('text=Napisz własne zadanie');
await page.waitForSelector('.task-form');
await page.selectOption('select[name=type]', 'choice');
await page.fill('textarea[name=q]', 'Który atom jest najbardziej elektroujemny?');
const opts = page.locator('[data-rows=options] input[name=opt]');
await opts.nth(0).fill('Tlen');
await opts.nth(1).fill('Chlor');
await page.click('[data-rows=options] .row >> nth=3 >> [data-act=delRow]');
await page.click('[data-rows=options] .row >> nth=2 >> [data-act=delRow]');
await page.click('text=＋ Odpowiedź');
await opts.nth(2).fill('Fluor');
await page.check('[data-rows=options] .row >> nth=2 >> input[type=radio]');
await page.fill('input[name=concept]', 'Elektroujemność');
await page.click('.seg-control label:has(input[name=difficulty][value="2"])');
await page.screenshot({ path: `${OUT}/e02-new-choice.png`, fullPage: true });
await page.click('text=Zapisz');
await page.waitForSelector('.toast:has-text("Dodano")');

// New match task with a repeated right side, and a new order task.
await page.click('text=Napisz własne zadanie');
await page.selectOption('select[name=type]', 'match');
const L = page.locator('[data-rows=pairs] input[name=left]');
const R = page.locator('[data-rows=pairs] input[name=right]');
for (const [i, [l, r]] of [['NaCl', 'Jonowe'], ['KBr', 'Jonowe'], ['Cl₂', 'Kowalencyjne']].entries()) {
  await L.nth(i).fill(l);
  await R.nth(i).fill(r);
}
await page.fill('input[name=concept]', 'Rodzaje wiązań');
await page.click('text=Zapisz');
await page.waitForSelector('.toast:has-text("Dodano")');
await page.click('text=Napisz własne zadanie');
await page.selectOption('select[name=type]', 'order');
await page.fill('textarea[name=sequence]', 'Odczytaj Z\nOdczytaj A\nOblicz N = A − Z');
await page.fill('input[name=concept]', 'Budowa atomu');
await page.click('text=Zapisz');
await page.waitForSelector('.toast:has-text("Dodano")');

c = await course(page);
const choice = c.items.find((it) => it.type === 'choice');
check(choice && choice.options.join('|') === 'Tlen|Chlor|Fluor' && choice.answer === 2 && choice.difficulty === 2, 'new choice task with the right answer');
check(c.items.some((it) => it.type === 'match' && it.pairs.length === 3 && it.q === 'Połącz w pary'), 'new match task with a repeated answer');
check(c.items.some((it) => it.type === 'order' && it.sequence.length === 3), 'new order task');
check(c.items.length === 6, 'six tasks in total');

// Merge "Wzory" into "Budowa atomu".
page.removeAllListeners('dialog');
page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('Budowa atomu') : d.accept()));
await page.click('.concept-head:has-text("Wzory") [data-act^=rename]');
await page.waitForSelector('.toast:has-text("Połączono")');
c = await course(page);
const names = [...new Set(c.items.map((it) => it.concept))];
check(!names.includes('Wzory') && c.items.filter((it) => it.concept === 'Budowa atomu').length === 2, `concepts merged: ${names.join(', ')}`);
await page.screenshot({ path: `${OUT}/e03-merged.png`, fullPage: true });

// Delete from the list.
await page.click(`li:has(a[href$="/t/${choice.id}"]) [data-act^=del]`);
await page.click('.ask [data-ask=yes]');
await page.waitForFunction((id) => !document.querySelector(`a[href$="/t/${id}"]`), choice.id);
check((await course(page)).items.length === 5, 'task deleted');

// A past test stays editable (e.g. moving it to a retake date).
await mutate("state.courses[0].testDate = '2026-11-20';");
await page.goto(`${BASE}?c#/c/${c.id}/edit`);
await page.check('input[name=targetGrade][value="4"]');
await page.click('button:has-text("Zapisz")');
await page.waitForSelector('.course-hero');
c = await course(page);
check(c.targetGrade === 4 && c.testDate === '2026-11-20', 'past test edited without forcing a new date');

// Home screen: ⋯ on a test card changes the date or deletes the test.
await mutate("state.courses[0].testDate = '2026-12-20';");
await page.goto(`${BASE}?h#/`);
await page.waitForSelector('.course-menu');
await page.click('.course-menu');
await page.waitForSelector('dialog.sheet[open]');
await page.screenshot({ path: `${OUT}/e04-sheet.png` });
await page.fill('dialog.sheet input[name=testDate]', '2026-12-28');
await page.click('dialog.sheet >> text=Zapisz datę');
await page.waitForSelector('.toast:has-text("28 grudnia")');
check((await course(page)).testDate === '2026-12-28', 'date changed from the home screen');
check(!(await page.$('dialog.sheet')), 'sheet closed after saving');
await page.click('.course-menu');
await page.click('dialog.sheet >> text=Usuń sprawdzian');
await page.click('.ask [data-ask=yes]');
await page.waitForSelector('.toast:has-text("Usunięto")');
check(await page.evaluate(() => (new Promise((r) => setTimeout(r, 300))).then(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.length)) === 0, 'test deleted from the home screen');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
