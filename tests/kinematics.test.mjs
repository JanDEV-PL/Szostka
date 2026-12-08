// The high-school kinematics set: it loads whole, its figures draw, and numbers are graded as numbers.
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';
import { readFileSync } from 'fs';

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failed++; };
const errors = [];
const set = JSON.parse(readFileSync(new URL('../sets/fizyka-lo-rzuty.json', import.meta.url), 'utf8'));

const browser = await chromium.launch();
const page = await phone(browser, errors, 'kin');
await page.goto(BASE);
await welcome(page, 'Ola');

const r = await page.evaluate(async () => {
  const { parseTasks } = await import('./js/tasks.js');
  const { gradeTyped } = await import('./js/lesson.js');
  const { hasDiagram } = await import('./js/diagrams.js');
  const parsed = parseTasks(await fetch('sets/fizyka-lo-rzuty.json').then((x) => x.text()));
  const g = (given, acc) => gradeTyped(given, acc).rating;
  return {
    tasks: parsed.tasks.length, lessons: parsed.lessons.length, errors: parsed.errors.length,
    diagrams: [...parsed.tasks, ...parsed.lessons].filter((t) => t.diagram).length,
    missing: [...parsed.tasks, ...parsed.lessons].map((t) => t.diagram).filter((d) => d && !hasDiagram(d)),
    grades: [g('34,6', ['34,64']), g('34.64 m', ['34,64']), g('≈ 34,64', ['34,64']), g('346', ['34,64']),
      g('125', ['12,5']), g('12,5', ['12,5']), g('-30', ['30']), g('abc', ['30']), g('zanurzeniowa', ['zanurzeniową'])],
  };
});
const wantDiagrams = set.tasks.filter((t) => t.diagram).length + set.lessons.filter((l) => l.diagram).length;
check(r.tasks === set.tasks.length && r.lessons === set.lessons.length && !r.errors, `every task and lesson is valid (${r.tasks} + ${r.lessons})`);
check(r.diagrams === wantDiagrams && !r.missing.length, `every named figure exists (${r.diagrams})`);
check(r.grades.join() === '2,2,2,0,0,2,0,0,2', `numbers graded with rounding, never by spelling (${r.grades.join()})`);

// The set is offered in the app and its first lesson draws its figure.
await page.goto(`${BASE}?k#z=fizyka-lo-rzuty`);
await page.waitForSelector('form[data-form=import]');
await page.click('text=Dodaj do moich');
await page.waitForSelector('.course-hero');
const course = await page.evaluate(() => new Promise((res) => setTimeout(res, 300)).then(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses.at(-1)));
check(course.items.length === set.tasks.length && course.lessons.every((l) => l.diagram), 'added with figures on every lesson');
check(course.items.filter((i) => i.diagram).length > 0, 'tasks keep their figures once added');

await page.click('.course-hero a.btn-primary');
const fig = await page.waitForSelector('.diagram svg', { timeout: 8000 }).catch(() => null);
check(Boolean(fig), 'a lesson or task in the set shows a figure');
await page.screenshot({ path: `${OUT}/kin-01-figure.png`, fullPage: true });

check(!errors.length, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
await browser.close();
process.exit(failed ? 1 : 0);
