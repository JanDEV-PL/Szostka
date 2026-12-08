// Reminders without a server. Three channels, from most to least reliable:
// 1. the phone's own calendar (Google Calendar link or an .ics file with alarms),
// 2. system notifications from the service worker (periodic background sync,
//    Chrome on Android with the app installed),
// 3. a notification while the app is still open in the background.

import { state, save, todayLog } from './store.js';
import { dayKey, addDays, dayStart } from './util.js';

const DATA_CACHE = 'szostka-data';
const DATA_URL = './reminder.json';
const SYNC_TAG = 'szostka-reminder';
const APP_NAME = 'Inkready';

export const appUrl = () => `${location.origin}${location.pathname}`;

const reminderTime = () => {
  const [h, m] = (state.settings.reminder.time || '17:00').split(':').map(Number);
  return { h: h || 0, m: m || 0 };
};

/** Planned study days from a simulate() result: [{ key, min, subjects: [] }]. */
export function plannedDays(plan) {
  const byId = new Map(state.courses.map((c) => [c.id, c]));
  return plan.days
    .map((d) => {
      const ids = Object.keys(d.perCourse).filter((id) => d.perCourse[id] >= 0.5);
      const min = Math.round(ids.reduce((s, id) => s + d.perCourse[id], 0));
      return { key: d.key, min, subjects: ids.map((id) => byId.get(id)?.subject).filter(Boolean), detail: d.detail };
    })
    .filter((d) => d.min >= 1);
}

const upcomingTests = (today = dayKey()) =>
  state.courses.filter((c) => c.testDate >= today && c.items.length).sort((a, b) => a.testDate.localeCompare(b.testDate));

// ---------------------------------------------------------------------------
// Calendar

const compact = (key) => key.replaceAll('-', '');
const hhmm = ({ h, m }) => `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}00`;

/**
 * Google Calendar "add event" link: one event repeating on study days until the last test.
 * Opens in the Calendar app on Android, so it works without downloading anything.
 */
export function googleCalendarUrl(plan) {
  const days = plannedDays(plan);
  if (!days.length) return null;
  const t = reminderTime();
  const start = days[0].key;
  const until = days[days.length - 1].key;
  const end = { h: t.h, m: t.m + 15 };
  if (end.m >= 60) Object.assign(end, { h: (end.h + 1) % 24, m: end.m - 60 });
  const byday = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'].filter((_, i) => state.settings.minutesByDay[i] > 0);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `📚 ${APP_NAME}: powtórka`,
    dates: `${compact(start)}T${hhmm(t)}/${compact(start)}T${hhmm(end)}`,
    ctz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Warsaw',
    recur: `RRULE:FREQ=DAILY;UNTIL=${compact(until)}T235959${byday.length < 7 ? `;BYDAY=${byday.join(',')}` : ''}`,
    details: `Czas na dzisiejszy plan nauki: ${appUrl()}`,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

const icsText = (s) => String(s).replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');

/** RFC 5545 lines are at most 75 octets; longer ones continue after CRLF + space. */
function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '';
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      len = 0;
    }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const utcStamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

/**
 * Calendar file: one event per planned study day (with what to review) and one per test.
 * Stable UIDs plus a growing SEQUENCE let a re-import update events instead of duplicating them.
 */
export function icsCalendar(plan, now = Date.now()) {
  const t = reminderTime();
  const stamp = utcStamp(now);
  const seq = Math.floor((now - Date.UTC(2026, 0, 1)) / 60_000);
  const byId = new Map(state.courses.map((c) => [c.id, c]));
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${APP_NAME}//PL`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${APP_NAME}`,
  ];
  for (const d of plannedDays(plan)) {
    const what = Object.entries(d.detail).map(([id, x]) => {
      const c = byId.get(id);
      const parts = [];
      if (x.review) parts.push(`powtórka: ${x.reviewConcepts.join(', ')}`);
      if (x.fresh) parts.push(`nowe: ${x.newConcepts.join(', ')}`);
      return `${c?.subject ?? ''} (${c?.topic ?? ''}): ${parts.join('; ')}`;
    });
    lines.push(
      'BEGIN:VEVENT',
      `UID:szostka-${d.key}@szostka`,
      `SEQUENCE:${seq}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${compact(d.key)}T${hhmm(t)}`,
      `DURATION:PT${Math.max(5, d.min)}M`,
      `SUMMARY:${icsText(`📚 Nauka ${d.min} min: ${d.subjects.join(', ')}`)}`,
      `DESCRIPTION:${icsText(`${what.join('\n')}\n\nOtwórz: ${appUrl()}`)}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(`Czas na naukę (${d.min} min)`)}`, 'TRIGGER:PT0M', 'END:VALARM',
      'END:VEVENT',
    );
  }
  for (const c of upcomingTests()) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:szostka-test-${c.id}@szostka`,
      `SEQUENCE:${seq}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(c.testDate)}`,
      `DTEND;VALUE=DATE:${compact(addDays(c.testDate, 1))}`,
      `SUMMARY:${icsText(`📝 Sprawdzian: ${c.subject} (${c.topic})`)}`,
      'TRANSP:TRANSPARENT',
      // Midnight minus 6 h: 18:00 the evening before.
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(`Jutro sprawdzian: ${c.subject}`)}`, 'TRIGGER:-PT6H', 'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------------------
// System notifications

export const notifySupport = () => {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !window.isSecureContext) return 'none';
  return Notification.permission; // 'default' | 'granted' | 'denied'
};

async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.getRegistration();
}

/** Asks for permission and sets up background checks. Returns a status message. */
export async function enableNotifications() {
  if (notifySupport() === 'none') {
    throw new Error('Ta przeglądarka nie pokazuje powiadomień z aplikacji. Użyj kalendarza.');
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    throw new Error('Powiadomienia są zablokowane. Włączysz je w ustawieniach przeglądarki (ikona kłódki obok adresu).');
  }
  state.settings.reminder.notify = true;
  save();
  const reg = await registration();
  let background = false;
  try {
    if (reg?.periodicSync) {
      const status = await navigator.permissions.query({ name: 'periodic-background-sync' });
      if (status.state === 'granted') {
        await reg.periodicSync.register(SYNC_TAG, { minInterval: 60 * 60 * 1000 });
        background = true;
      }
    }
  } catch { /* not available: the calendar is the fallback */ }
  return background;
}

export async function disableNotifications() {
  state.settings.reminder.notify = false;
  save();
  try {
    await (await registration())?.periodicSync?.unregister(SYNC_TAG);
  } catch { /* nothing registered */ }
}

/**
 * Hands the service worker what it needs to decide on its own whether to nudge:
 * the reminder time, minutes planned per day and minutes already done today.
 */
export async function publishReminderData(plan) {
  if (!('caches' in window)) return;
  const { notify, time } = state.settings.reminder;
  const days = {};
  for (const d of plannedDays(plan).slice(0, 30)) days[d.key] = { min: d.min, subjects: d.subjects };
  const today = dayKey();
  const data = {
    notify,
    time,
    days,
    studied: { [today]: Math.round(todayLog().seconds / 60) },
    tests: upcomingTests().slice(0, 10).map((c) => ({ date: c.testDate, subject: c.subject })),
  };
  try {
    const cache = await caches.open(DATA_CACHE);
    const prev = await cache.match(DATA_URL).then((r) => r?.json()).catch(() => null);
    data.notified = prev?.notified ?? null;
    await cache.put(DATA_URL, new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } }));
  } catch { /* storage full or blocked: reminders just stay off */ }
  scheduleInPage();
}

/** Asks the service worker to check right now (used by the in-page timer and by tests). */
export async function checkNow() {
  const reg = await registration();
  reg?.active?.postMessage({ type: 'check-reminder' });
}

// While the app stays open in the background, a plain timer can fire at the reminder time.
let timer = null;
function scheduleInPage() {
  clearTimeout(timer);
  if (!state.settings.reminder.notify) return;
  const t = reminderTime();
  const at = dayStart(dayKey()).getTime() + (t.h * 60 + t.m) * 60_000;
  const wait = at - Date.now();
  if (wait <= 0 || wait > 24 * 3_600_000) return;
  timer = setTimeout(checkNow, wait + 1000);
}
