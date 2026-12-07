// Memory model + deadline-aware planner.
//
// Model: every task has a stability S (days). Probability of recalling it t days
// after the last review is R(t) = 0.9^(t / S), so S is "days until recall drops
// to 90%". Reviews grow S (more when made closer to forgetting), failures shrink it.
// Unlike classic spaced repetition the goal is not long-term retention but being
// ready on a fixed test date, so intervals are clamped to the test and the
// required recall level depends on the grade the student is aiming for.

import { state, todayLog, minutesOn } from './store.js';
import { DAY_MS, dayKey, dayStart, addDays, daysBetween, shuffle } from './util.js';

const TEST_HOUR = 8;
const MAX_SIM_DAYS = 90;

/** Rough seconds a task takes, used to turn minutes into a number of tasks. */
export const TASK_SECONDS = { flashcard: 12, choice: 15, truefalse: 8, cloze: 20, match: 40, order: 35, multi: 22, sort: 40, error: 18 };
const NEW_COST = 1.6; // first contact: reading + likely retry
const REVIEW_COST = 1.15; // average overhead of lapses and re-asks

const DIFF_WEIGHT = { 1: 1, 2: 1.3, 3: 1.6 };
const DIFF_GROWTH = { 1: 1.15, 2: 1, 3: 0.85 };

/** Share of the material (weighted) needed for a grade on a typical Polish scale. */
export const GRADE_THRESHOLD = { 2: 0.4, 3: 0.55, 4: 0.72, 5: 0.87, 6: 0.95 };
/** Recall level an item is kept above, by target grade. */
const TARGET_RETENTION = { 2: 0.75, 3: 0.8, 4: 0.85, 5: 0.9, 6: 0.93 };
const PRIORITY_WEIGHT = { 1: 1, 2: 1.7, 3: 2.8 };

export const GRADE_NAMES = { 1: 'niedostateczny', 2: 'dopuszczający', 3: 'dostateczny', 4: 'dobry', 5: 'bardzo dobry', 6: 'celujący' };
export const PRIORITY_NAMES = { 1: 'Niski', 2: 'Normalny', 3: 'Wysoki' };

// Personal memory speed, learned from this student's reviews: >1 remembers longer than the
// model assumes, <1 forgets faster. It stretches every interval, so it never compounds.
const FACTOR_MIN = 0.5;
const FACTOR_MAX = 2;
const CALIB_RATE = 0.03;
const CALIB_MIN_GAP = 2 * 3_600_000; // re-asks within one sitting say little about memory

const clampFactor = (f) => (Number.isFinite(f) ? Math.min(FACTOR_MAX, Math.max(FACTOR_MIN, f)) : 1);
export const memoryFactor = () => clampFactor(state.memory?.factor);

export const recall = (S, days) => Math.pow(0.9, Math.max(0, days) / (S * memoryFactor()));

/** Chance of a right answer without knowing it: picking an option proves less than typing it. */
export function guessChance(item) {
  if (item.type === 'truefalse') return 0.5;
  if (item.type === 'choice') return 1 / Math.max(2, item.options?.length ?? 4);
  if (item.type === 'multi') return 1 / (2 ** Math.max(2, item.options?.length ?? 4) - 1);
  if (item.type === 'error') return 1 / Math.max(4, item.q.split(/\s+/).length);
  return 0;
}

export const testTime = (course) => dayStart(course.testDate).getTime() + TEST_HOUR * 3_600_000;
const lastPrepStart = (course) => dayStart(addDays(course.testDate, -1)).getTime();

export const isActive = (course, today = dayKey()) => daysBetween(today, course.testDate) > 0;

/** Lower targets don't require the hardest material. */
export const isRequired = (course, item) => course.targetGrade >= 5 || item.difficulty <= 2;

export const taskCost = (item) => TASK_SECONDS[item.type] ?? 15;

// ---------------------------------------------------------------------------
// Single review

/**
 * Applies a review result to a srs record and returns the new record.
 * rating: 0 = wrong, 1 = hard, 2 = good, 3 = easy.
 * Pure: also used by the simulator on copied records.
 */
export function nextSrs(course, item, srs, rating, now, guess = guessChance(item)) {
  let S;
  let lapses = srs?.lapses ?? 0;
  // A right answer counts only as far as it could not have been guessed.
  const sure = 1 - guess;
  if (!srs) {
    S = rating === 0 ? 0.15 : 0.15 + ([0, 0.6, 1.2, 3][rating] - 0.15) * sure;
  } else if (rating === 0) {
    S = Math.max(0.15, srs.S * 0.35);
    lapses++;
  } else {
    const elapsed = (now - srs.last) / DAY_MS;
    const R = recall(srs.S, elapsed);
    const rateF = [0, 0.45, 1, 1.45][rating];
    // Reviewing near the forgetting point and after a real gap is what builds memory;
    // same-day repetition adds little.
    const gain = 9 * (1 - R) + 0.4 * Math.min(1, elapsed) + 0.15;
    S = srs.S * Math.min(4, 1 + (DIFF_GROWTH[item.difficulty] ?? 1) * rateF * gain * sure);
  }
  return {
    S,
    lapses,
    reps: (srs?.reps ?? 0) + 1,
    last: now,
    first: srs?.first ?? dayKey(now),
    due: dueAfter(course, S, now),
  };
}

function dueAfter(course, S, now) {
  const r = TARGET_RETENTION[course.targetGrade] ?? 0.85;
  const intervalDays = (S * memoryFactor() * Math.log(r)) / Math.log(0.9);
  const due = now + intervalDays * DAY_MS;
  const lastPrep = lastPrepStart(course);
  // Guarantee one refresh the day before the test, and nothing after it.
  if (now < lastPrep && due > lastPrep) return lastPrep;
  if (now >= lastPrep && due > testTime(course)) return null;
  return due;
}

/** guess: chance of a lucky right answer when the task was shown in an easier form (see lesson.js). */
export function applyReview(course, item, rating, now = Date.now(), guess = guessChance(item)) {
  calibrate(item, rating, now, guess);
  item.srs = nextSrs(course, item, item.srs, rating, now, guess);
}

/**
 * Nudges the personal memory factor towards what reviews show: remembering more often
 * than predicted stretches intervals, forgetting more often shrinks them. Small steps,
 * so one lucky or bad day barely moves it.
 */
function calibrate(item, rating, now, g) {
  const srs = item.srs;
  if (!srs || now - srs.last < CALIB_MIN_GAP) return;
  const p = recall(srs.S, (now - srs.last) / DAY_MS);
  const expected = p + (1 - p) * g;
  const hit = rating > 0 ? 1 : 0;
  const m = (state.memory ??= { factor: 1, reviews: 0 });
  m.factor = clampFactor(memoryFactor() * Math.exp(CALIB_RATE * (hit - expected)));
  m.reviews = (m.reviews ?? 0) + 1;
}

// ---------------------------------------------------------------------------
// Placement test: skip a concept the student already knows

const PLACEMENT_SIZE = 5;
export const PLACEMENT_PASS = 0.8;

/** Unseen tasks of a concept that a test could cover (self-graded flashcards prove nothing). */
const placementPool = (course, concept) => course.items.filter((it) => (it.concept || 'Ogólne') === concept
  && !it.srs && isRequired(course, it) && it.type !== 'flashcard');

/**
 * Picks a short test for a concept: the hardest tasks that cannot be guessed, so passing it
 * means the concept is really known. Returned easy to hard. Empty when there is too little.
 */
export function placementTest(course, concept) {
  const pool = placementPool(course, concept);
  if (pool.length < 2) return [];
  const picked = [...pool]
    .sort((a, b) => guessChance(a) - guessChance(b) || (b.difficulty ?? 2) - (a.difficulty ?? 2))
    .slice(0, PLACEMENT_SIZE);
  return picked.sort((a, b) => (a.difficulty ?? 2) - (b.difficulty ?? 2));
}

export const placementPassMark = (total) => Math.ceil(total * PLACEMENT_PASS - 1e-9);

/**
 * Applies a finished placement test. Passed: the tested tasks count as answered and the
 * rest of the concept is marked as met, to be checked soon as ordinary reviews instead of
 * being taught from scratch. Failed: nothing changes, the concept is learned as usual.
 * results: [{ item, rating }]
 */
export function applyPlacement(course, concept, results, now = Date.now()) {
  const right = results.filter((r) => r.rating > 0).length;
  const passed = results.length > 0 && right >= placementPassMark(results.length);
  if (!passed) return { passed, right, total: results.length, skipped: 0 };
  const tested = new Set();
  for (const { item, rating } of results) {
    tested.add(item.id);
    if (!item.srs) applyReview(course, item, rating, now);
  }
  let skipped = 0;
  for (const it of course.items) {
    if ((it.concept || 'Ogólne') !== concept || it.srs || tested.has(it.id)) continue;
    // Known but not shown yet: a cautious first contact, so it comes back soon as a review.
    it.srs = { ...nextSrs(course, it, null, 1, now), skipped: true };
    skipped++;
  }
  return { passed, right, total: results.length, skipped };
}

const TYPE_ORDER = { flashcard: 0, truefalse: 1, choice: 2, multi: 3, error: 3, match: 4, sort: 4, cloze: 5, order: 6 };

/**
 * Order in which new material is met: concept by concept, in the order the set
 * introduces them, and within a concept from easy to hard (definitions first).
 * Returns item id -> rank.
 */
export function introRank(course) {
  const conceptAt = new Map();
  for (const it of course.items) {
    const k = it.concept || 'Ogólne';
    if (!conceptAt.has(k)) conceptAt.set(k, conceptAt.size);
  }
  const sorted = course.items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => conceptAt.get(a.it.concept || 'Ogólne') - conceptAt.get(b.it.concept || 'Ogólne')
      || (a.it.difficulty ?? 2) - (b.it.difficulty ?? 2)
      || (TYPE_ORDER[a.it.type] ?? 9) - (TYPE_ORDER[b.it.type] ?? 9)
      || a.i - b.i);
  return new Map(sorted.map(({ it }, rank) => [it.id, rank]));
}

// ---------------------------------------------------------------------------
// Readiness / predicted grade

export function gradeForScore(score) {
  let grade = 1;
  for (const g of [2, 3, 4, 5, 6]) if (score >= GRADE_THRESHOLD[g] - 1e-9) grade = g;
  return grade;
}

const recallAtTest = (course, srs) => (srs ? recall(srs.S, (testTime(course) - srs.last) / DAY_MS) : 0);

/** Buckets: 0 new, 1 weak (<60% at test), 2 medium (<85%), 3 solid. */
export const bucketOf = (course, srs) => {
  if (!srs) return 0;
  const r = recallAtTest(course, srs);
  return r < 0.6 ? 1 : r < 0.85 ? 2 : 3;
};

function scoreFor(course, srsOf) {
  let w = 0;
  let sum = 0;
  for (const it of course.items) {
    const wi = DIFF_WEIGHT[it.difficulty] ?? 1;
    w += wi;
    sum += wi * recallAtTest(course, srsOf(it));
  }
  return w ? sum / w : 0;
}

/** "If you stopped studying now" snapshot of a course. */
export function courseStatus(course) {
  const score = scoreFor(course, (it) => it.srs);
  const buckets = [0, 0, 0, 0];
  const concepts = new Map();
  for (const it of course.items) {
    buckets[bucketOf(course, it.srs)]++;
    const name = it.concept || 'Ogólne';
    const c = concepts.get(name) || { name, n: 0, recall: 0 };
    c.n++;
    c.recall += recallAtTest(course, it.srs);
    concepts.set(name, c);
  }
  const conceptList = [...concepts.values()].map((c) => ({ ...c, recall: c.recall / c.n }));
  conceptList.sort((a, b) => a.recall - b.recall);
  return { score, grade: gradeForScore(score), buckets, concepts: conceptList };
}

/** Average recall from now until the test if no more studying happens. */
export function forgettingCurve(course, now = Date.now(), steps = 40) {
  const end = testTime(course);
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = now + ((end - now) * i) / steps;
    let w = 0;
    let sum = 0;
    for (const it of course.items) {
      const wi = DIFF_WEIGHT[it.difficulty] ?? 1;
      w += wi;
      if (it.srs) sum += wi * recall(it.srs.S, (t - it.srs.last) / DAY_MS);
    }
    points.push({ t, value: w ? sum / w : 0 });
  }
  return points;
}

// ---------------------------------------------------------------------------
// Planner

const priorityWeight = (course, daysLeft) => (PRIORITY_WEIGHT[course.priority] ?? 1.7) * (1 + 5 / Math.max(1, daysLeft));

/** Splits `budget` between demands proportionally to weight, never granting more than asked. */
function waterfill(demands, weights, budget) {
  const grant = demands.map(() => 0);
  let open = demands.map((d, i) => (d > 0 ? i : -1)).filter((i) => i >= 0);
  let left = budget;
  while (open.length && left > 1e-6) {
    const wSum = open.reduce((s, i) => s + weights[i], 0);
    const next = [];
    let used = 0;
    for (const i of open) {
      const share = (left * weights[i]) / wSum;
      const need = demands[i] - grant[i];
      const g = Math.min(share, need);
      grant[i] += g;
      used += g;
      if (need - g > 1e-6) next.push(i);
    }
    left -= used;
    if (next.length === open.length) break; // everyone took their full share
    open = next;
  }
  return grant;
}

function studyDaysUntil(fromKey, toKey) {
  let n = 0;
  for (let k = fromKey; daysBetween(k, toKey) >= 0; k = addDays(k, 1)) if (minutesOn(k) > 0) n++;
  return n;
}

/**
 * Simulates following the plan from today until the last test, sharing the daily
 * time budget between courses. Day 0 of the simulation *is* today's plan.
 *
 * Returns:
 *  days:    [{ key, available (min), perCourse: { [id]: minutes },
 *             detail: { [id]: { review, fresh, reviewConcepts, newConcepts } } }]
 *  today:   { [courseId]: { reviewIds: [], newIds: [], seconds } }
 *  outlook: { [courseId]: { score, grade, missing } }  — result if the plan is followed
 */
const conceptsOf = (items) => [...new Set(items.map((it) => it.concept || 'Ogólne'))];

export function simulate(now = Date.now()) {
  const today = dayKey(now);
  const courses = state.courses.filter((c) => isActive(c, today) && c.items.length);
  const result = { days: [], today: {}, outlook: {} };
  if (!courses.length) return result;

  // Copy srs so the simulation never touches real data.
  const sim = new Map();
  for (const c of courses) for (const it of c.items) sim.set(it.id, it.srs ? { ...it.srs } : null);

  const lastDay = courses.reduce((m, c) => (c.testDate > m ? c.testDate : m), today);
  const horizon = Math.min(daysBetween(today, lastDay), MAX_SIM_DAYS);
  const ordered = new Map(courses.map((c) => {
    const rank = introRank(c);
    return [c.id, [...c.items].sort((a, b) => rank.get(a.id) - rank.get(b.id))];
  }));
  const introducedToday = new Map(
    courses.map((c) => [c.id, c.items.filter((it) => it.srs?.first === today).length]),
  );

  for (let d = 0; d < horizon; d++) {
    const key = addDays(today, d);
    const dayStartMs = dayStart(key).getTime();
    const dayEnd = dayStart(addDays(key, 1)).getTime();
    // Reviews happen at a nominal time of day; today's start from "now".
    const at = d === 0 ? now : dayStart(key).getTime() + 17 * 3_600_000;
    const available = minutesOn(key);
    let budget = available * 60;
    if (d === 0) budget = Math.max(0, budget - todayLog().seconds);

    const live = courses.filter((c) => daysBetween(key, c.testDate) > 0);
    const plans = live.map((c) => {
      const due = [];
      const unseen = [];
      for (const it of ordered.get(c.id)) {
        const s = sim.get(it.id);
        if (!s) {
          if (isRequired(c, it)) unseen.push(it);
        } else if (s.due != null && s.due < dayEnd && s.last < dayStartMs) {
          // Anything already practiced that day (including mistakes, which the
          // lesson re-asks on the spot) waits until the next day.
          due.push(it);
        }
      }
      // Most-forgotten first.
      due.sort((a, b) => sim.get(a.id).due - sim.get(b.id).due);
      const lastPrep = addDays(c.testDate, -1);
      const days = studyDaysUntil(key, lastPrep) || 1;
      // Meet everything in the first ~60% of the time so several review rounds
      // fit before the test; the last day is reserved for review.
      const spread = days >= 4 ? Math.max(1, Math.ceil((days - 1) * 0.6)) : days;
      const already = d === 0 ? introducedToday.get(c.id) : 0;
      const quota = Math.max(0, Math.ceil((unseen.length + already) / spread) - already);
      const fresh = unseen.slice(0, quota);
      return {
        c,
        due,
        fresh,
        reviewSec: due.reduce((s, it) => s + taskCost(it) * REVIEW_COST, 0),
        newSec: fresh.reduce((s, it) => s + taskCost(it) * NEW_COST, 0),
        weight: priorityWeight(c, daysBetween(key, c.testDate)),
      };
    });

    const weights = plans.map((p) => p.weight);
    const reviewGrant = waterfill(plans.map((p) => p.reviewSec), weights, budget);
    const leftover = budget - reviewGrant.reduce((a, b) => a + b, 0);
    const newGrant = waterfill(plans.map((p) => p.newSec), weights, leftover);

    const perCourse = {};
    const detail = {};
    plans.forEach((p, i) => {
      const chosenReviews = takeWithin(p.due, reviewGrant[i], REVIEW_COST);
      const chosenNew = takeWithin(p.fresh, newGrant[i], NEW_COST);
      let seconds = 0;
      for (const it of chosenReviews) {
        // Assume a struggle when the item was already half-forgotten.
        const s = sim.get(it.id);
        const rating = recall(s.S, (at - s.last) / DAY_MS) < 0.8 ? 1 : 2;
        sim.set(it.id, nextSrs(p.c, it, s, rating, at));
        seconds += taskCost(it) * REVIEW_COST;
      }
      for (const it of chosenNew) {
        sim.set(it.id, nextSrs(p.c, it, null, 1, at));
        seconds += taskCost(it) * NEW_COST;
      }
      perCourse[p.c.id] = seconds / 60;
      if (chosenReviews.length || chosenNew.length) {
        detail[p.c.id] = {
          review: chosenReviews.length,
          fresh: chosenNew.length,
          reviewConcepts: conceptsOf(chosenReviews),
          newConcepts: conceptsOf(chosenNew),
        };
      }
      if (d === 0) {
        result.today[p.c.id] = {
          reviewIds: chosenReviews.map((it) => it.id),
          newIds: chosenNew.map((it) => it.id),
          seconds,
          wantedSeconds: p.reviewSec + p.newSec,
        };
      }
    });
    result.days.push({ key, available, perCourse, detail });
  }

  for (const c of courses) {
    const score = scoreFor(c, (it) => sim.get(it.id));
    const missing = c.items.filter((it) => isRequired(c, it) && !sim.get(it.id)).length;
    result.outlook[c.id] = { score, grade: gradeForScore(score), missing };
  }
  return result;
}

function takeWithin(items, seconds, factor) {
  const out = [];
  let used = 0;
  for (const it of items) {
    const cost = taskCost(it) * factor;
    // Allow slight overshoot so a 30 s task isn't dropped for want of 2 s.
    if (used + cost > seconds + 5) break;
    out.push(it);
    used += cost;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Lesson queue

/**
 * Picks the tasks for one lesson.
 * mode 'plan'  — what today's plan asks for (due reviews, then new material);
 * mode 'extra' — beyond the plan: weakest items first, then unseen ones.
 */
export function buildLesson(courseIds, mode, plan, lessonSeconds, concept = null) {
  const today = dayKey();
  const now = Date.now();
  const picked = [];
  let budget = lessonSeconds;
  const byId = new Map();
  // Extra practice is still allowed on the morning of the test.
  const courses = state.courses.filter((c) => courseIds.includes(c.id) && daysBetween(today, c.testDate) >= (mode === 'extra' ? 0 : 1));
  for (const c of courses) {
    for (const it of c.items) if (!concept || (it.concept || 'Ogólne') === concept) byId.set(it.id, { c, it });
  }

  const push = (entry, isNew) => {
    const cost = taskCost(entry.it) * (isNew ? NEW_COST : REVIEW_COST);
    if (picked.length && budget - cost < -5) return false;
    picked.push({ course: entry.c, item: entry.it, isNew });
    budget -= cost;
    return true;
  };

  if (mode === 'plan') {
    // Due reviews interleaved across courses, then new material.
    const reviews = [];
    const fresh = [];
    for (const c of courses) {
      const p = plan.today[c.id];
      if (!p) continue;
      reviews.push(...p.reviewIds.map((id) => byId.get(id)).filter((e) => e?.it.srs));
      fresh.push(...p.newIds.map((id) => byId.get(id)).filter((e) => e && !e.it.srs));
    }
    reviews.sort((a, b) => a.it.srs.due - b.it.srs.due);
    for (const e of reviews) if (!push(e, false)) break;
    for (const e of fresh) if (budget > 0 && !push(e, true)) break;
  } else {
    const seen = [];
    const unseen = [];
    for (const { c, it } of byId.values()) (it.srs ? seen : unseen).push({ c, it });
    // Weakest at test time first, but skip what was just practiced.
    const score = ({ c, it }) => recallAtTest(c, it.srs) + (now - it.srs.last < 20 * 60_000 ? 1 : 0);
    seen.sort((a, b) => score(a) - score(b));
    const ranks = new Map(courses.map((c) => [c.id, introRank(c)]));
    const rankOf = ({ c, it }) => ranks.get(c.id).get(it.id);
    unseen.sort((a, b) => Number(isRequired(b.c, b.it)) - Number(isRequired(a.c, a.it)) || rankOf(a) - rankOf(b));
    const weak = seen.filter((e) => score(e) < 0.85);
    for (const e of weak) if (!push(e, false)) break;
    for (const e of unseen) if (budget > 0 && !push(e, true)) break;
    for (const e of seen.filter((x) => !weak.includes(x))) if (budget > 0 && !push(e, false)) break;
  }
  return interleave(picked);
}

/** Mixes the picked tasks (a different order each time) and spreads new ones among reviews. */
function interleave(entries) {
  const reviews = shuffle(entries.filter((e) => !e.isNew));
  const fresh = shuffle(entries.filter((e) => e.isNew));
  const out = [];
  while (reviews.length || fresh.length) {
    if (reviews.length) out.push(reviews.shift());
    if (reviews.length && out.length % 3 === 0) out.push(reviews.shift());
    if (fresh.length) out.push(fresh.shift());
  }
  return out;
}

/** Remaining planned work today across all courses. */
export function todaySummary(plan) {
  let seconds = 0;
  let tasks = 0;
  let wanted = 0;
  for (const p of Object.values(plan.today)) {
    seconds += p.seconds;
    wanted += p.wantedSeconds;
    tasks += p.reviewIds.length + p.newIds.length;
  }
  return { seconds, tasks, wanted, short: wanted - seconds > 60 };
}

export { streak } from './store.js';
