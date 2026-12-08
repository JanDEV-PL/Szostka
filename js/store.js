// Persistent app state. Everything lives in localStorage; there is no server.

import { uid, dayKey, addDays, weekdayIdx } from './util.js';
import { groupsOf } from './merge.js';

const KEY = 'szostka.state.v1';
const OLD_KEYS = ['kujon.state.v1']; // the app's previous name; data moves over on first start
const SCHEMA = 2;

export const COURSE_COLORS = 8; // number of categorical slots in CSS (--c1 … --c8)

function defaults() {
  return {
    schema: SCHEMA,
    settings: {
      minutesByDay: [30, 30, 30, 30, 30, 20, 20], // Mon … Sun
      dayMinutes: null, // { day, minutes }: a change for one day only, see minutesOn()
      sessionMinutes: 5,
      sound: true,
      reminder: { time: '17:00', notify: false },
    },
    profile: { id: uid() + uid(), name: '', avatar: '🦊' },
    courses: [],
    log: {}, // dayKey -> { xp, answers, correct, seconds, sessions }
    history: [], // finished lessons, oldest first: see recordSession()
    groups: [], // [{ db, apiKey, code, name, seenSets: [], importedSets: { setId: courseId }, … }], see classroom.js
    friends: null, // the friends league, see friends.js
    memory: { factor: 1, reviews: 0 }, // personal memory speed, see calibrate() in srs.js
    games: { scope: 'all', best: {}, beaten: {}, played: 0, xpDay: null }, // see games.js; best: { 'mode|scope': { score, stars } }
    pet: null, // the pet game, see pet.js
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
    const oldKey = OLD_KEYS.find((k) => localStorage.getItem(k));
    if (!oldKey) return defaults();
    const data = migrate(JSON.parse(localStorage.getItem(oldKey)));
    localStorage.setItem(KEY, JSON.stringify(data));
    localStorage.removeItem(oldKey);
    return data;
  } catch (err) {
    console.error('Nie udało się wczytać danych, startuję od zera', err);
    return defaults();
  }
}

function migrate(data) {
  const base = defaults();
  // Shallow-merge so new settings get defaults without touching user data.
  return {
    ...base,
    ...data,
    settings: {
      ...base.settings,
      ...(data.settings || {}),
      reminder: { ...base.settings.reminder, ...(data.settings?.reminder || {}) },
    },
    history: Array.isArray(data.history) ? data.history : [],
    groups: groupsOf(data),
    profile: { ...base.profile, ...(data.profile || {}) },
    memory: { ...base.memory, ...(data.memory || {}) },
    games: { ...base.games, ...(data.games || {}) },
    // Before drafts (schema 2) a cancelled new test stayed on the list, empty.
    courses: (data.courses || []).filter((c) => (data.schema ?? 1) >= 2 || c.items?.length || c.lessons?.length),
    schema: SCHEMA,
    classroom: undefined, // moved into groups
  };
}

export const state = load();

let saveTimer = null;
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 150);
}
export function flush() {
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (err) {
    console.error(err);
    alert('Brak miejsca w pamięci przeglądarki — zrób kopię zapasową i usuń stare kursy.');
  }
}
addEventListener('pagehide', flush);

// Ask the browser not to evict our data under storage pressure.
navigator.storage?.persist?.().catch(() => {});

// ---- Study time ----

/** Minutes planned for a day: the usual time for its weekday, unless changed for that day. */
export function minutesOn(key) {
  const once = state.settings.dayMinutes;
  return once?.day === key ? once.minutes : state.settings.minutesByDay[weekdayIdx(key)];
}

/** Changes the time for one day only (null: back to the usual time). */
export function setDayMinutes(key, minutes) {
  const usual = state.settings.minutesByDay[weekdayIdx(key)];
  state.settings.dayMinutes = minutes == null || minutes === usual ? null : { day: key, minutes };
  save();
}

// ---- Courses ----

export const getCourse = (id) => state.courses.find((c) => c.id === id);

/**
 * A draft is a new test with nothing in it yet: it becomes a real one with its first task
 * or lesson, and is dropped if the student leaves without adding any (see dropDrafts).
 */
export function createCourse({ subject, topic, testDate, targetGrade, priority }, { draft = false } = {}) {
  const used = new Set(state.courses.map((c) => c.color));
  let color = 0;
  while (used.has(color) && color < COURSE_COLORS - 1) color++;
  if (used.has(color)) color = state.courses.length % COURSE_COLORS;
  const course = {
    id: uid(),
    subject: subject.trim(),
    topic: topic.trim(),
    testDate,
    targetGrade: Number(targetGrade),
    priority: Number(priority),
    color,
    createdAt: Date.now(),
    items: [],
    ...(draft && { draft: true }),
  };
  state.courses.push(course);
  save();
  return course;
}

export function updateCourse(id, patch) {
  Object.assign(getCourse(id), patch);
  save();
}

export function deleteCourse(id) {
  state.courses = state.courses.filter((c) => c.id !== id);
  save();
}

/** Removes cancelled new tests: drafts other than keepId. */
export function dropDrafts(keepId) {
  if (!state.courses.some((c) => c.draft && c.id !== keepId)) return;
  state.courses = state.courses.filter((c) => !c.draft || c.id === keepId);
  save();
}

const itemSignature = (it) => `${it.type}|${it.q}`.toLowerCase();

/** Adds parsed tasks to a course, skipping duplicates. Returns number added. */
export function addItems(courseId, items) {
  const course = getCourse(courseId);
  const seen = new Set(course.items.map(itemSignature));
  let added = 0;
  for (const it of items) {
    const sig = itemSignature(it);
    if (seen.has(sig)) continue;
    seen.add(sig);
    course.items.push({ ...it, id: uid(), srs: null });
    added++;
  }
  if (added) delete course.draft;
  save();
  return added;
}

const conceptKey = (s) => String(s || '').trim().toLowerCase();

/**
 * Adds lessons to a course. A lesson's concept is matched to the tasks' spelling
 * (chatbots are not always consistent with case); a lesson with the same concept and
 * title replaces the old one. Returns the number added or updated.
 */
export function addLessons(courseId, lessons) {
  const course = getCourse(courseId);
  course.lessons ||= [];
  const spelling = new Map(course.items.map((it) => [conceptKey(it.concept || 'Ogólne'), it.concept || 'Ogólne']));
  let n = 0;
  for (const l of lessons) {
    const concept = spelling.get(conceptKey(l.concept)) ?? l.concept;
    const same = course.lessons.find((x) => conceptKey(x.concept) === conceptKey(concept) && conceptKey(x.title) === conceptKey(l.title));
    if (same) Object.assign(same, l, { concept });
    else course.lessons.push({ ...l, concept, id: uid(), read: null });
    n++;
  }
  if (n) delete course.draft;
  save();
  return n;
}

/** Lessons of one concept, in the order they were added. */
export const lessonsFor = (course, concept) => (course.lessons || []).filter((l) => conceptKey(l.concept) === conceptKey(concept));

// ---- Activity log ----

export function logToday(delta) {
  const k = dayKey();
  const entry = (state.log[k] ||= { xp: 0, answers: 0, correct: 0, seconds: 0, sessions: 0 });
  for (const [field, v] of Object.entries(delta)) entry[field] = (entry[field] || 0) + v;
  save();
}

export const todayLog = () => state.log[dayKey()] || { xp: 0, answers: 0, correct: 0, seconds: 0, sessions: 0 };

// ---- Profile, levels, streak ----

/** XP needed to reach a level: 0, 50, 150, 300, 500, … */
export const xpForLevel = (n) => 25 * n * (n - 1);

export function levelInfo(xp) {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  return { level, from, to, progress: (xp - from) / (to - from) };
}

export function streak() {
  const today = dayKey();
  const did = (k) => (state.log[k]?.answers ?? 0) > 0;
  let k = did(today) ? today : addDays(today, -1);
  let n = 0;
  while (did(k)) {
    n++;
    k = addDays(k, -1);
  }
  return n;
}

// A week starts on Sunday and is named by that day. Weeks used to start on Monday: the
// week that was running at the switch keeps its Monday name and ends on the first Sunday.
const SUNDAY_WEEKS = '2026-12-13';
export const weekId = (key = dayKey()) => (key < SUNDAY_WEEKS ? addDays(key, -weekdayIdx(key)) : addDays(key, -(weekdayIdx(key) + 1) % 7));
/** The first day of the next week. */
export const nextWeekId = (key = dayKey()) => {
  const next = addDays(weekId(key), 7);
  return key < SUNDAY_WEEKS && next > SUNDAY_WEEKS ? SUNDAY_WEEKS : next;
};

export function profileStats() {
  const week = weekId();
  let xp = 0;
  let weekXp = 0;
  for (const [k, v] of Object.entries(state.log)) {
    xp += v.xp || 0;
    if (k >= week) weekXp += v.xp || 0;
  }
  return { xp, week, weekXp, streak: streak(), level: levelInfo(xp).level };
}

// ---- Study journal ----

const HISTORY_MAX = 500;

/**
 * One finished lesson: when it happened and what it covered, so the app can show
 * "you learned X on Monday, next review on Thursday".
 * { at, sec, n, ok, xp, courses: { [courseId]: { n, ok, fresh, concepts: [] } } }
 */
export function recordSession(session) {
  state.history.push(session);
  if (state.history.length > HISTORY_MAX) state.history.splice(0, state.history.length - HISTORY_MAX);
  save();
}

// ---- Backup ----

export function exportBackup() {
  return JSON.stringify({ format: 'szostka-backup', ...state }, null, 1);
}

export function importBackup(text) {
  const data = JSON.parse(text);
  if (!['szostka-backup', 'kujon-backup'].includes(data.format) || !Array.isArray(data.courses)) {
    throw new Error('To nie jest plik kopii zapasowej Szóstki.');
  }
  delete data.format;
  const next = migrate(data);
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, next);
  flush();
}

export function resetAll() {
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, defaults());
  flush();
}
