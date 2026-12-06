// Persistent app state. Everything lives in localStorage; there is no server.

import { uid, dayKey, addDays, weekdayIdx } from './util.js';

const KEY = 'kujon.state.v1';
const SCHEMA = 1;

export const COURSE_COLORS = 8; // number of categorical slots in CSS (--c1 … --c8)

function defaults() {
  return {
    schema: SCHEMA,
    settings: {
      minutesByDay: [30, 30, 30, 30, 30, 20, 20], // Mon … Sun
      sessionMinutes: 5,
      sound: true,
    },
    profile: { id: uid() + uid(), name: '', avatar: '🦊' },
    courses: [],
    log: {}, // dayKey -> { xp, answers, correct, seconds, sessions }
    classroom: null, // { db, code, name, seenSets: [], importedSets: { setId: courseId } }
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    return migrate(JSON.parse(raw));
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
    settings: { ...base.settings, ...(data.settings || {}) },
    profile: { ...base.profile, ...(data.profile || {}) },
    schema: SCHEMA,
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

// ---- Courses ----

export const getCourse = (id) => state.courses.find((c) => c.id === id);

export function createCourse({ subject, topic, testDate, targetGrade, priority }) {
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
  save();
  return added;
}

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

/** Monday of the current week identifies it. */
export const weekId = (key = dayKey()) => addDays(key, -weekdayIdx(key));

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

// ---- Backup ----

export function exportBackup() {
  return JSON.stringify({ format: 'kujon-backup', ...state }, null, 1);
}

export function importBackup(text) {
  const data = JSON.parse(text);
  if (data.format !== 'kujon-backup' || !Array.isArray(data.courses)) {
    throw new Error('To nie jest plik kopii zapasowej Kujona.');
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
