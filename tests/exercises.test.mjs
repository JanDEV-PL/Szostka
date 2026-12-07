// New kinds of tasks (several right answers, groups, find the error), typing on flashcards,
// and "I was right" for a typed answer the key did not foresee (CHNOPS for CHONPS).
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const C = 'Pierwiastki';
const tasks = [
  { type: 'flashcard', q: 'Wymień sześć najważniejszych pierwiastków biogennych.', answer: 'Węgiel, wodór, tlen, azot, fosfor i siarka.', difficulty: 1, concept: C },
  { type: 'multi', q: 'Które z nich to makroelementy?', options: ['Wapń', 'Żelazo', 'Magnez', 'Jod', 'Potas'], answers: [0, 2, 4], difficulty: 2, concept: C },
  { type: 'error', q: 'Szkielet związków organicznych tworzy azot.', wrong: 'azot.', fix: 'węgiel', difficulty: 2, concept: C, explain: 'Węgiel tworzy długie łańcuchy.' },
  { type: 'sort', q: 'Podziel na makro- i mikroelementy', groups: [{ name: 'Makroelementy', items: ['Wapń', 'Sód'] }, { name: 'Mikroelementy', items: ['Żelazo', 'Jod', 'Fluor'] }], difficulty: 2, concept: C },
  { type: 'cloze', q: 'Zbiór sześciu najważniejszych pierwiastków biogennych określa się skrótem ___.', accept: ['CHONPS'], difficulty: 1, concept: C },
];
const state = async (page) => (await page.waitForTimeout(300), page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses[0]));

const b = await chromium.launch();
const page = await phone(b, errors, 'E');
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.goto(`${BASE}#/new`);
await page.fill('input[name=subject]', 'Biologia');
await page.fill('input[name=topic]', 'Pierwiastki');
await page.click('text=Dalej');
await page.waitForSelector('textarea.paste');
await page.fill('textarea.paste', JSON.stringify({ tasks }));
await page.click('text=Wczytaj zadania');
await page.waitForSelector('.parse-ok:has-text("Dodano 5 zadań")');
check(true, 'new kinds of tasks are read from a chat answer');
const cid = (await state(page)).id;

await page.goto(`${BASE}?l#/learn/${cid}/k0`);
const seen = new Map();
let shot = 0;
for (let step = 0; step < 20; step++) {
  await page.waitForSelector('.ex, .done');
  if (await page.$('.done')) break;
  const type = await page.$eval('.ex', (e) => e.dataset.type);
  if (await page.$('[data-l="rate:2"]:has-text("Zapamiętane")')) { await page.click('[data-l="rate:2"]'); continue; }
  seen.set(type, (seen.get(type) ?? 0) + 1);
  if (type === 'flashcard') {
    await page.fill('.recall-input', 'wegiel wodor tlen, azotu i coś jeszcze');
    check((await page.textContent('[data-l="check"]')) === 'Sprawdź', 'typing turns "show the answer" into "check"');
    await page.click('[data-l="check"]');
    await page.waitForSelector('.rate');
    const marked = await page.$$eval('.card-back mark', (m) => m.map((x) => x.textContent));
    check(marked.join(',') === 'Węgiel,wodór,tlen,azot', `recalled words are marked: ${marked.join(', ')}`);
    check(/Trafione ważne słowa: 4 z 6/.test(await page.textContent('.recall-mine')), 'and counted, with the typed answer shown');
    if (shot++ < 5) await page.screenshot({ path: `${OUT}/e-${type}.png` });
    await page.click('[data-l="rate:1"]');
    continue;
  }
  if (type === 'multi') {
    for (const i of [0, 2, 4]) await page.click(`.option[data-i="${i}"]`);
  } else if (type === 'error') {
    await page.click('.word[data-bad="1"]');
  } else if (type === 'sort') {
    // The first item is picked already; each group tap places it and picks the next.
    while (await page.$('.sort-pool .tile')) {
      const g = await page.$eval('.tile.picked', (t) => t.dataset.g);
      await page.click(`.sort-group[data-g="${g}"]`);
    }
  } else if (type === 'cloze') {
    await page.fill('.cloze-input', 'CHNOPS');
  }
  if (shot++ < 5) await page.screenshot({ path: `${OUT}/e-${type}.png` });
  await page.click('[data-l="check"]');
  await page.waitForSelector('[data-l="next"]');
  if (type === 'cloze') {
    check(!!(await page.$('.lesson-foot.fb-bad')) && !!(await page.$('[data-l="mine"]')), 'an unforeseen typed answer is marked wrong, with "I was right" offered');
    await page.screenshot({ path: `${OUT}/e-cloze-wrong.png` });
    await page.click('[data-l="mine"]');
    await page.waitForSelector('.lesson-foot.fb-ok:has-text("Uznane")');
  } else {
    check(!!(await page.$('.lesson-foot.fb-ok')), `${type}: a right answer is accepted`);
  }
  await page.click('[data-l="next"]');
}
check(['multi', 'error', 'sort', 'cloze', 'flashcard'].every((t) => seen.get(t) === 1), `each task asked once, none came back as a retry (${[...seen].map(([t, n]) => `${t}×${n}`).join(', ')})`);
const c = await state(page);
const cloze = c.items.find((it) => it.type === 'cloze');
check(cloze.accept.includes('CHNOPS') && cloze.srs.S > 0.5 && cloze.srs.lapses === 0, 'the accepted answer is kept and counted as right');

// The editor knows the new kinds.
const errorTask = c.items.find((it) => it.type === 'error');
await page.goto(`${BASE}?ed#/c/${cid}/t/${errorTask.id}`);
await page.fill('input[name=wrong]', 'tlen');
await page.click('text=Zapisz');
check(/skopiowany dokładnie/.test(await page.textContent('.form-result')), 'editor: the mistake must be in the sentence');
await page.goto(`${BASE}?new#/c/${cid}/t/new`);
await page.selectOption('select[name=type]', 'sort');
await page.fill('textarea[name=q]', 'Organiczne czy nieorganiczne?');
await page.fill('textarea[name=groups]', 'Organiczne: glukoza, białka\nNieorganiczne: woda, sole mineralne');
await page.click('text=Zapisz');
await page.waitForSelector('.task-list');
const sorted = (await state(page)).items.find((it) => it.q === 'Organiczne czy nieorganiczne?');
check(sorted?.groups.length === 2 && sorted.groups[1].items.join('|') === 'woda|sole mineralne', 'editor: a group task written by hand');

// A test made from a ready set gets the set's later changes, keeping progress.
await page.goto(`${BASE}?z#z=biologia-dzial-2`);
await page.click('text=Dodaj do moich');
await page.waitForSelector('.course-hero');
await page.evaluate(() => import('./js/store.js').then(({ state, flush }) => {
  const c = state.courses.at(-1);
  // As if made from the set's first version: the old name, no new kinds yet, CHONPS alone,
  // one task practised and filed under the old topic, a task and a lesson since taken out,
  // a lesson since rewritten.
  c.topic = 'Dział 2: Skład chemiczny i budowa komórki';
  c.items = c.items.filter((it) => !['multi', 'sort', 'error'].includes(it.type));
  for (const it of c.items) delete it.hint; // made before "?" had anything to say
  c.items.find((it) => it.accept?.includes('CHNOPS')).accept = ['CHONPS'];
  c.items[0].srs = { S: 3, last: Date.now(), lapses: 0, reps: 2, first: '2026-12-01', due: Date.now() + 864e5 };
  c.items[0].concept = 'Chemiczne podstawy życia';
  c.items.push({ id: 'old1', type: 'flashcard', q: 'Wymień sześć najważniejszych pierwiastków biogennych.', answer: 'C, H, O, N, P, S', concept: 'Chemiczne podstawy życia', difficulty: 1, srs: null });
  c.lessons.push({ id: 'oldL', concept: 'Woda i sole mineralne', title: 'Życie zaczyna się od wody', text: 'Stara lekcja.', points: [], example: '', read: null });
  c.lessons[0].text = 'Stara, krótsza lekcja.';
  c.lessons[0].read = '2026-12-01';
  flush();
}));
await page.reload();
await page.waitForSelector('.set-news', { timeout: 15000 });
const news = (await page.textContent('.set-news')).replace(/\s+/g, ' ');
check(/23 nowe zadania/.test(news) && /poprawione odpowiedzi w 1 zadaniu/.test(news) && /znajdź błąd/.test(news), `the set's changes are put in by themselves and shown: ${news.trim().slice(0, 200)}`);
check(/nowa nazwa: „Dział 2: Chemiczne podstawy życia”/.test(news) && /1 lekcja napisana od nowa/.test(news) && /1 zadanie przeniesione/.test(news)
  && /bez 1 zadania, których nie ma już/.test(news) && /bez 1 starej lekcji/.test(news) && /wytłumaczenia pod „\?” w \d+ zadaniach/.test(news), 'hints under "?" added, renamed, a lesson rewritten, a task moved, a task and a lesson taken out');
await page.screenshot({ path: `${OUT}/e-set-news.png` });
await page.reload();
await page.waitForSelector('.course-hero');
await page.waitForTimeout(3500);
check(!(await page.$('.set-news')), 'the news is shown once');
const bio = await page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.at(-1));
check(bio.items.length === 115 && bio.items.find((it) => it.accept?.includes('CHONPS')).accept.includes('CHNOPS') && bio.items[0].srs?.reps === 2 && bio.items.every((it) => it.hint), 'every task has its hint, new tasks and fixed answers are in, progress kept');
check(bio.topic === 'Dział 2: Chemiczne podstawy życia' && bio.items[0].concept === '2.1 Skład chemiczny organizmów' && !bio.items.some((it) => it.id === 'old1'), 'the new name, the task under its new topic, the old task gone');
check(bio.lessons.length === 7 && !bio.lessons.some((l) => l.id === 'oldL') && bio.lessons[0].text.includes('makroelementy') && bio.lessons[0].read === '2026-12-01', 'lessons: the old one gone, the rewritten one in place');

// A test made from a set's JSON (not from the list) with a task since fixed: the app notices
// on start, wherever the student is, and swaps the task.
await page.goto(`${BASE}?fz#z=fizyka-7-dzial-2`);
await page.click('text=Dodaj do moich');
await page.waitForSelector('.course-hero');
await page.evaluate(() => import('./js/store.js').then(({ state, flush }) => {
  const c = state.courses.at(-1);
  const it = c.items.find((x) => x.type === 'error' && x.q.startsWith('W wyższej temperaturze'));
  Object.assign(it, { q: 'Gdy temperatura spada, cząsteczki poruszają się szybciej.', wrong: 'szybciej', fix: 'wolniej', srs: { S: 2, last: Date.now(), reps: 1, lapses: 0, due: Date.now() } });
  flush();
}));
await page.goto(`${BASE}?fz2#/stats`);
await page.waitForSelector('.toast:has-text("Poprawiono gotowe zestawy")', { timeout: 15000 });
const fiz = await page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.at(-1));
check(!fiz.items.some((x) => x.q.startsWith('Gdy temperatura spada')) && fiz.items.some((x) => x.q.startsWith('W wyższej temperaturze')) && fiz.items.length === 43, 'the faulty task is swapped by itself');
const listed = await page.evaluate(() => fetch('sets/index.json').then((r) => r.json()));
await page.goto(`${BASE}?n#/new`);
await page.waitForSelector('.ready-list');
check(!(await page.$('.ready-list a[href="#z=fizyka-7-dzial-2"]')) && listed.some((x) => x.hidden), 'a hidden set is not offered on the list');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
