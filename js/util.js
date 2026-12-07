// Small, dependency-free helpers shared across modules.

const DAY_MS = 86_400_000;
export { DAY_MS };

/** Escapes text for safe interpolation into HTML (all task content is untrusted). */
export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---- Dates: the app reasons in local calendar days ("YYYY-MM-DD"). ----

export function dayKey(date = new Date()) {
  const d = new Date(date);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Local midnight of a day key. */
export function dayStart(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, n) {
  const d = dayStart(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** Whole calendar days from a to b (b - a). DST-safe because it rounds. */
export function daysBetween(aKey, bKey) {
  return Math.round((dayStart(bKey) - dayStart(aKey)) / DAY_MS);
}

/** Monday-based weekday index: 0 = Mon … 6 = Sun. */
export const weekdayIdx = (key) => (dayStart(key).getDay() + 6) % 7;

export const WEEKDAYS_SHORT = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb', 'Nd'];
const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca',
  'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

export function formatDay(key) {
  const d = dayStart(key);
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
}

const WEEKDAYS_LONG = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'];

/** "dziś", "jutro", "wczoraj", "środa" (within the coming week) or "9 grudnia". */
export function relDay(key, today = dayKey()) {
  const d = daysBetween(today, key);
  if (d === 0) return 'dziś';
  if (d === 1) return 'jutro';
  if (d === -1) return 'wczoraj';
  if (d === 2) return 'pojutrze';
  if (d > 2 && d < 7) return WEEKDAYS_LONG[weekdayIdx(key)];
  return formatDay(key);
}

export const clockTime = (ms) => new Date(ms).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });

export function formatShortDay(key) {
  const d = dayStart(key);
  return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Polish plural: plural(5, 'dzień', 'dni', 'dni'). */
export function plural(n, one, few, many) {
  const abs = Math.abs(n);
  if (abs === 1) return one;
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function daysLabel(n) {
  if (n === 0) return 'dziś';
  if (n === 1) return 'jutro';
  return `za ${n} ${plural(n, 'dzień', 'dni', 'dni')}`;
}

export function formatMinutes(min) {
  const m = Math.round(min);
  if (min > 0 && m === 0) return '<1 min';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

// ---- Answer normalization for typed answers ----

export function stripDiacritics(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L');
}

// Phones make ² and ₂ hard to type: "2n2", "2n^2" and "2n²" are the same answer, as are "H2O" and "H₂O".
const SCRIPT_CHARS = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-', '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₊': '+', '₋': '-', '−': '-' };
const SCRIPT_RE = new RegExp(`[${Object.keys(SCRIPT_CHARS).join('')}]`, 'g');

export function normalizeAnswer(s) {
  return String(s ?? '')
    .replace(SCRIPT_RE, (c) => SCRIPT_CHARS[c])
    .replace(/\^/g, '')
    .toLowerCase()
    .trim()
    .replace(/[.,;:!?"'()]/g, '')
    .replace(/\s+/g, ' ');
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export function downloadFile(filename, text, mime = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text) {
  try {
    // Some WebViews never settle the promise; don't hang the UI on them.
    await Promise.race([
      navigator.clipboard.writeText(text),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500)),
    ]);
    return true;
  } catch {
    // Fallback for older WebViews / non-secure contexts.
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

const MAX_TEXT_FILE = 2_000_000;

/**
 * Reads a picked file as text, with readable errors. Phones hand over files from cloud
 * apps or the chat app's downloads that Blob.text() sometimes cannot read, so FileReader
 * gets a second try; Word/PDF/images are recognised and refused with a hint.
 */
export async function readTextFile(file) {
  if (file.size > MAX_TEXT_FILE) throw new Error('ten plik jest za duży jak na tekst z czatu.');
  let text;
  try {
    text = await file.text();
  } catch {
    text = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result ?? ''));
      r.onerror = () => reject(new Error('telefon nie pozwolił go odczytać. Zapisz plik w pamięci telefonu (np. w Pobranych) i wybierz go stamtąd.'));
      r.readAsText(file);
    });
  }
  const head = text.slice(0, 5);
  if (head.startsWith('PK') || head.startsWith('%PDF') || /\.(docx?|pdf|odt|png|jpe?g|heic)$/i.test(file.name)) {
    throw new Error('to nie jest plik tekstowy (np. Word, PDF albo zdjęcie). Poproś czat o plik .json albo .txt.');
  }
  if (!text.trim()) throw new Error('plik jest pusty albo telefon nie dał go odczytać. Zapisz go w pamięci telefonu i wybierz jeszcze raz.');
  return text.replace(/^﻿/, '');
}
