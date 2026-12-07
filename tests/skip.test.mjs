// Placement test: from the course page a student tests out of a concept they know
// (pass: it is skipped), or fails and simply learns it as usual.
import fs from 'fs';
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const set = JSON.parse(fs.readFileSync(new URL('../sets/chemia-atom.json', import.meta.url), 'utf8'));
const byQ = new Map(set.tasks.map((t) => [t.q, t]));
const course = async (page) => (await page.waitForTimeout(300), page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses[0]));
const exact = (s) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

/** Answers the current task right or wrong, using the set's answer key. */
async function answer(page, right) {
  const type = await page.$eval('.ex', (e) => e.dataset.type);
  const q = await page.$eval('.ex', (e) => {
    const c = e.querySelector('.cloze');
    if (c) return c.childNodes[0].textContent + '___' + c.childNodes[2].textContent;
    const words = [...e.querySelectorAll('.error-text .word')];
    if (words.length) return words.map((w) => w.textContent).join(' ');
    return (e.querySelector('.ex-q') || e.querySelector('.ex-kicker')).textContent.trim();
  });
  const t = byQ.get(q);
  if (!t) throw new Error(`unknown task: ${q}`);
  if (type === 'choice') await page.click(right ? `.option[data-i="${t.answer}"]` : `.option:not([data-i="${t.answer}"]) >> nth=0`);
  else if (type === 'truefalse') await page.click(`.option[data-v="${right ? t.answer : !t.answer}"]`);
  else if (type === 'cloze') await page.fill('.cloze-input', right ? t.accept[0] : 'zzz');
  else if (type === 'type-in') await page.fill('.cloze-input', right ? t.options[t.answer] : 'zzz');
  else if (type === 'multi') {
    if (right) for (const i of t.answers) await page.click(`.option[data-i="${i}"]`);
    else await page.click(`.option[data-i="${t.options.findIndex((_, i) => !t.answers.includes(i))}"]`);
  } else if (type === 'error') await page.click(`.word[data-bad="${right ? 1 : 0}"] >> nth=0`);
  else if (type === 'sort') {
    while (await page.$('.sort-pool .tile')) {
      const g = right ? await page.$eval('.tile.picked', (x) => x.dataset.g) : '0';
      await page.click(`.sort-group[data-g="${g}"]`);
    }
  }
  else if (type === 'order') for (const s of right ? t.sequence : [...t.sequence].reverse()) await page.locator('.order-pool .tile').filter({ hasText: exact(s) }).first().click();
  else if (type === 'match') {
    if (right) {
      for (const [l, r] of t.pairs) {
        await page.locator('[data-side=l] .tile:not([disabled])').filter({ hasText: exact(l) }).first().click();
        await page.locator('[data-side=r] .tile:not([disabled])').filter({ hasText: exact(r) }).first().click();
      }
    } else {
      // Three wrong picks fail a match task.
      for (let k = 0; k < 3; k++) {
        const [l, r] = [t.pairs[0][0], t.pairs[1][1]];
        await page.locator('[data-side=l] .tile:not([disabled])').filter({ hasText: exact(l) }).first().click();
        await page.locator('[data-side=r] .tile:not([disabled])').filter({ hasText: exact(r) }).first().click();
      }
      for (const [l, r] of t.pairs) {
        if (!(await page.$('[data-side=l] .tile:not([disabled])'))) break;
        await page.locator('[data-side=l] .tile:not([disabled])').filter({ hasText: exact(l) }).first().click().catch(() => {});
        await page.locator('[data-side=r] .tile:not([disabled])').filter({ hasText: exact(r) }).first().click().catch(() => {});
      }
    }
  }
  if (await page.$('[data-l="check"]:not([disabled])')) await page.click('[data-l="check"]');
  await page.waitForSelector('[data-l="next"]');
  return type;
}

async function takeTest(page, rightAnswers) {
  const types = [];
  for (let i = 0; !(await page.$('.exam-done')); i++) {
    await page.waitForSelector('.ex, .exam-done');
    if (await page.$('.exam-done')) break;
    check(!(await page.$('.ex[data-type=theory]')), `test question ${i + 1} is a task, not a lesson`);
    types.push(await answer(page, rightAnswers(i)));
    await page.click('[data-l="next"]');
  }
  return types;
}

const b = await chromium.launch();
const page = await phone(b, errors, 'S');
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.goto(`${BASE}#z=chemia-atom`);
await page.click('text=Dodaj do moich');
await page.waitForSelector('.course-hero');
let c = await course(page);

// Course page offers the test; the list explains the rules.
await page.click('.skip-cta');
await page.waitForSelector('.skip-list');
check((await page.$$('.skip-row a')).length === 8, 'every concept offers a placement test');
await page.screenshot({ path: `${OUT}/s01-skip-list.png`, fullPage: true });

// Pass "Liczba atomowa i masowa".
await page.click('.skip-row:has-text("Liczba atomowa i masowa") a');
await page.waitForSelector('.ex');
check(/Test/.test(await page.textContent('.ex-meta')), 'questions are marked as a test');
const types = await takeTest(page, () => true);
check(types.length === 5 && !types.includes('flashcard'), `5 questions without flashcards (${types.join(', ')})`);
check(/Zaliczone/.test(await page.textContent('.exam-done h2')) && /5\/5/.test(await page.textContent('.exam-done')), 'passing shows the result');
await page.screenshot({ path: `${OUT}/s02-passed.png`, fullPage: true });
c = await course(page);
const known = c.items.filter((it) => it.concept === 'Liczba atomowa i masowa');
check(known.every((it) => it.srs) && known.filter((it) => it.srs.skipped).length === known.length - 5, 'the whole concept is marked as met');
check(c.items.filter((it) => it.concept !== 'Liczba atomowa i masowa').every((it) => !it.srs), 'nothing else changed');
check(c.lessons.find((l) => l.concept === 'Liczba atomowa i masowa').read, 'its lesson counts as read');

// Next: the list again; the passed concept is done.
await page.click('[data-l="exam-next"]');
await page.waitForSelector('.skip-list');
check(/Już poznane/.test(await page.textContent('.skip-row:has-text("Liczba atomowa i masowa")')), 'passed concept no longer offers a test');

// Fail "Elektroujemność": nothing changes, the student is sent to learn it.
await page.click('.skip-row:has-text("Elektroujemność") a');
await page.waitForSelector('.ex');
await takeTest(page, (i) => i < 2);
check(/Jeszcze nie/.test(await page.textContent('.exam-done h2')) && /2\/5/.test(await page.textContent('.exam-done')), 'failing shows the result and the pass mark');
await page.screenshot({ path: `${OUT}/s03-failed.png`, fullPage: true });
c = await course(page);
check(c.items.filter((it) => it.concept === 'Elektroujemność').every((it) => !it.srs), 'a failed test changes nothing');
await page.click('[data-l="exam-next"]');
await page.waitForSelector('.ex[data-type=theory]');
check(/Elektroujemność/.test(await page.textContent('.theory .ex-kicker')), 'after failing, learning the concept starts with its lesson');

// Leaving a test halfway changes nothing either.
await page.goto(`${BASE}?x#/c/${c.id}/skip`);
await page.click('.skip-row:has-text("Izotopy") a');
await page.waitForSelector('.ex');
await answer(page, true);
await page.click('[data-l="exit"]');
await page.click('.ask [data-ask=yes]');
await page.waitForSelector('.course-hero');
c = await course(page);
check(c.items.filter((it) => it.concept === 'Izotopy').every((it) => !it.srs), 'an abandoned test changes nothing');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
