// Scheduler rules that need no browser: guessable answers count less, new material comes
// concept by concept from easy to hard, and the personal memory factor follows reviews.
import fs from 'fs';

const mem = {};
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } };

const { state, createCourse, addItems } = await import('../js/store.js');
const { nextSrs, applyReview, introRank, simulate, memoryFactor, recall } = await import('../js/srs.js');
const { parseTasks } = await import('../js/tasks.js');
const { dayKey, addDays, DAY_MS } = await import('../js/util.js');

const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};

const set = parseTasks(fs.readFileSync(new URL('../sets/chemia-atom.json', import.meta.url), 'utf8'));
const course = createCourse({ subject: 'Chemia', topic: 'Atom', testDate: addDays(dayKey(), 10), targetGrade: 5, priority: 2 });
addItems(course.id, set.tasks);
const items = course.items;
const byType = (t) => items.find((it) => it.type === t && it.difficulty === 2);
const now = Date.now();

// 1. Guessable answers are weaker evidence.
const S0 = (it) => nextSrs(course, it, null, 2, now).S;
const tf = byType('truefalse');
const ch = byType('choice');
const cz = byType('cloze');
check(S0(tf) < S0(ch) && S0(ch) < S0(cz), `first right answer: true/false ${S0(tf).toFixed(2)} < choice ${S0(ch).toFixed(2)} < typed ${S0(cz).toFixed(2)} days`);
const later = now + 2 * DAY_MS;
const grow = (it) => nextSrs(course, it, { S: 1, last: now, lapses: 0, reps: 1 }, 2, later).S;
check(grow(tf) < grow(ch) && grow(ch) < grow(cz), `review growth: true/false ×${grow(tf).toFixed(2)} < choice ×${grow(ch).toFixed(2)} < typed ×${grow(cz).toFixed(2)}`);
check(nextSrs(course, tf, null, 0, now).S === nextSrs(course, cz, null, 0, now).S, 'a wrong answer counts the same for every type');

// 2. New material: concept by concept, easy to hard, definitions first.
const rank = introRank(course);
const intro = [...items].sort((a, b) => rank.get(a.id) - rank.get(b.id));
const conceptOrder = [...new Set(intro.map((it) => it.concept))];
const setOrder = [...new Set(items.map((it) => it.concept))];
check(conceptOrder.join('|') === setOrder.join('|'), 'concepts come in the order the set introduces them');
const okWithin = conceptOrder.every((k) => {
  const d = intro.filter((it) => it.concept === k).map((it) => it.difficulty);
  return d.every((x, i) => i === 0 || d[i - 1] <= x);
});
check(okWithin, 'within a concept tasks go from easy to hard');
check(intro[0].type === 'flashcard' && intro[0].concept === setOrder[0], `first new task is a definition: ${intro[0].q}`);

const plan = simulate(now);
const todayNew = plan.today[course.id].newIds.map((id) => rank.get(id));
check(todayNew.length > 0 && todayNew.every((r, i) => r === i), `today's plan takes new tasks in that order (${todayNew.length} tasks)`);

// 3. Personal memory factor.
check(memoryFactor() === 1 && state.memory.reviews === 0, 'memory factor starts neutral');
const review = (it, ok, daysAgo, S = 2) => {
  it.srs = { S, last: Date.now() - daysAgo * DAY_MS, lapses: 0, reps: 1, first: dayKey() };
  applyReview(course, it, ok ? 2 : 0);
};
const typed = items.filter((it) => it.type === 'cloze' || it.type === 'flashcard');
// Remembers things the model expected to be ~59% forgotten-proof: memory is better than assumed.
for (let i = 0; i < 40; i++) review(typed[i % typed.length], true, 10);
const better = memoryFactor();
check(better > 1.3 && state.memory.reviews === 40, `always remembering raises the factor (×${better.toFixed(2)})`);
const intervalAfter = recall(2, 10);
check(intervalAfter > Math.pow(0.9, 5), 'a higher factor means slower forgetting');
for (let i = 0; i < 200; i++) review(typed[i % typed.length], false, 1);
check(memoryFactor() === 0.5, `constant forgetting lowers it, down to a floor (×${memoryFactor()})`);
state.memory.factor = 1;
// Guessing right on true/false when the model expects forgetting is no proof of memory.
const tfs = items.filter((it) => it.type === 'truefalse');
for (let i = 0; i < 40; i++) review(tfs[i % tfs.length], i % 2 === 0, 30, 1);
check(Math.abs(memoryFactor() - 1) < 0.08, `coin-flip true/false answers barely move it (×${memoryFactor().toFixed(2)})`);
const before = state.memory.reviews;
const it0 = typed[0];
it0.srs = { S: 1, last: Date.now() - 60_000, lapses: 0, reps: 1, first: dayKey() };
applyReview(course, it0, 2);
check(state.memory.reviews === before, 'answers within the same sitting are not used for calibration');

// 4. Placement test: skip a concept the student already knows.
const { placementTest, applyPlacement } = await import('../js/srs.js');
const fresh = createCourse({ subject: 'Chemia', topic: 'Atom 2', testDate: addDays(dayKey(), 10), targetGrade: 5, priority: 2 });
addItems(fresh.id, set.tasks);
const concept = 'Wiązanie kowalencyjne';
const test = placementTest(fresh, concept);
check(test.length === 5 && test.every((it) => it.concept === concept && it.type !== 'flashcard' && !it.srs), 'placement test: 5 unseen tasks of the concept, no self-graded flashcards');
check(test.every((it, i) => i === 0 || test[i - 1].difficulty <= it.difficulty), 'placement test goes from easy to hard');
const guessable = test.filter((it) => it.type === 'truefalse').length;
const pool = fresh.items.filter((it) => it.concept === concept && it.type !== 'flashcard');
check(guessable <= Math.max(0, 5 - pool.filter((it) => it.type !== 'truefalse').length), 'placement test prefers tasks that cannot be guessed');

const failed = applyPlacement(fresh, concept, test.map((item, i) => ({ item, rating: i < 3 ? 2 : 0 })));
check(!failed.passed && fresh.items.every((it) => !it.srs), `3/5 fails and changes nothing (${failed.right}/${failed.total})`);
const passed = applyPlacement(fresh, concept, test.map((item, i) => ({ item, rating: i < 4 ? 2 : 0 })));
const inConcept = fresh.items.filter((it) => it.concept === concept);
check(passed.passed && inConcept.every((it) => it.srs) && passed.skipped === inConcept.length - 5, `4/5 passes: the whole concept is met (${passed.skipped} untested marked as skipped)`);
check(fresh.items.filter((it) => it.concept !== concept).every((it) => !it.srs), 'other concepts stay untouched');
const skippedDue = inConcept.filter((it) => it.srs.skipped).map((it) => (it.srs.due - Date.now()) / DAY_MS);
check(skippedDue.every((d) => d > 0 && d < 2), 'skipped tasks come back soon as reviews, to confirm');
const plan2 = simulate(Date.now());
const newToday = plan2.today[fresh.id].newIds.map((id) => fresh.items.find((it) => it.id === id).concept);
check(newToday.length && !newToday.includes(concept), `the plan moves on to other concepts (${[...new Set(newToday)].join(', ')})`);
