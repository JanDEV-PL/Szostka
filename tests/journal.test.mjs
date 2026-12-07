// Study journal, review calendar and reminders (calendar export + notifications),
// plus moving data over from the app's previous name.
import fs from 'fs';
import { chromium, phone, welcome, playLesson, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const KEY = 'szostka.state.v1';
// Saves are debounced by 150 ms.
const stateOf = async (page) => (await page.waitForTimeout(300), page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY));

// New headless mode: the old one refuses service-worker notifications.
const b = await chromium.launch({ channel: 'chromium' });
const page = await phone(b, errors, 'J');
await page.context().grantPermissions(['notifications'], { origin: new URL(BASE).origin });
await page.goto(BASE);
await welcome(page, 'Zosia', 2);
await page.click('text=Wypróbuj na przykładzie');
await playLesson(page, 0.8, 5);
await page.click('[data-l="home"]');
await page.waitForSelector('.hero-card');
await page.waitForTimeout(300);

// The lesson is in the journal with what it covered.
let st = await stateOf(page);
check(st.history.length === 1, 'lesson recorded in the journal');
const s0 = st.history[0];
const c0 = Object.values(s0.courses)[0];
check(s0.n > 0 && c0.n === s0.n && c0.concepts.length > 0 && c0.fresh > 0, `session has tasks, new items and concepts (${c0.concepts.join(', ')})`);

// Home: last session and next study day, plus the reminder nudge.
const memo = await page.textContent('.memo-card');
check(/Ostatnia nauka: dziś/.test(memo) && /Następna: jutro/.test(memo), `home memo: ${memo.replace(/\s+/g, ' ').trim()}`);
check(!!(await page.$('.memo-nudge')), 'home suggests setting a reminder');
await page.screenshot({ path: `${OUT}/j01-home.png`, fullPage: true });

// Course page: per-concept first/last/next.
const cid = Object.keys(s0.courses)[0];
await page.goto(`${BASE}#/c/${cid}`);
await page.waitForSelector('.memo-list');
const rows = await page.$$eval('.memo-list li', (li) => li.map((l) => l.textContent.replace(/\s+/g, ' ').trim()));
check(rows.some((r) => /📖 Dziś/.test(r)), 'learned concepts show when they were learned');
check(rows.some((r) => /🔁 Powtórka (jutro|pojutrze|\p{L}+)/u.test(r)), 'learned concepts show the next review');
check(rows.some((r) => /Jeszcze nie poznane/.test(r) && /✨ Nauka/.test(r)), 'unseen concepts show when they will be introduced');
await page.locator('.memo-list').scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/j02-course-memory.png`, fullPage: true });

// Leaving a lesson early still records it.
await page.goto(`${BASE}#/learn/all/extra`);
await page.waitForSelector('.ex');
await playOne(page);
await page.click('[data-l="exit"]');
await page.click('.ask [data-ask=yes]');
await page.waitForSelector('.hero-card');
await page.waitForTimeout(300);
st = await stateOf(page);
check(st.history.length === 2 && st.history[1].n >= 1, 'an interrupted lesson is recorded too');

// Journal view.
await page.goto(`${BASE}#/journal`);
await page.waitForSelector('.cal-list');
const calDays = await page.$$eval('.cal-list > li', (li) => li.length);
check(calDays >= 3, `review calendar lists ${calDays} upcoming days`);
check((await page.$$eval('.journal-day .journal-list > li', (li) => li.length)) === 2, 'journal lists both lessons');
await page.screenshot({ path: `${OUT}/j03-journal.png`, fullPage: true });

// Reminders: time, Google Calendar link, .ics file, notifications.
await page.click('a:has-text("Przypomnienia")');
await page.waitForSelector('input[type=time]');
await page.fill('input[type=time]', '18:30');
await page.dispatchEvent('input[type=time]', 'change');
await page.waitForFunction(() => document.querySelector('input[type=time]').value === '18:30');
st = await stateOf(page);
check(st.settings.reminder.time === '18:30', 'reminder time saved');

await page.context().route('https://calendar.google.com/**', (r) => r.fulfill({ body: 'calendar' }));
const [popup] = await Promise.all([
  page.context().waitForEvent('page'),
  page.click('text=Dodaj do Kalendarza Google'),
]);
await popup.waitForURL(/calendar\.google\.com/);
const gcal = new URL(popup.url());
await popup.close();
check(gcal.hostname === 'calendar.google.com' && /^RRULE:FREQ=DAILY;UNTIL=\d{8}T235959/.test(gcal.searchParams.get('recur')), `Google Calendar link repeats daily (${gcal.searchParams.get('recur')})`);
check(/T183000\//.test(gcal.searchParams.get('dates')), 'Google Calendar event starts at the reminder time');

const [download] = await Promise.all([page.waitForEvent('download'), page.click('text=Pobierz plan do kalendarza')]);
const ics = fs.readFileSync(await download.path(), 'utf8');
fs.writeFileSync(`${OUT}/plan.ics`, ics);
const events = ics.match(/BEGIN:VEVENT/g)?.length ?? 0;
const longest = Math.max(...ics.split('\r\n').map((l) => Buffer.byteLength(l)));
check(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.trimEnd().endsWith('END:VCALENDAR'), '.ics is a calendar');
check(events >= calDays && /DTSTART:\d{8}T183000/.test(ics) && /TRIGGER:PT0M/.test(ics), `.ics has ${events} events with alarms at 18:30`);
check(/SUMMARY:📝 Sprawdzian: Biologia/.test(ics) && /TRIGGER:-PT6H/.test(ics), '.ics has the test with an evening-before alarm');
check(longest <= 75, `.ics lines are folded (longest ${longest} bytes)`);

await page.click('text=Włącz powiadomienia');
await page.waitForSelector('text=Włączone');
check((await stateOf(page)).settings.reminder.notify === true, 'notifications enabled');
await page.screenshot({ path: `${OUT}/j04-reminders.png`, fullPage: true });

// Service worker decides on its own: set the time to the past and ask it to check.
await page.evaluate(() => navigator.serviceWorker.ready);
await page.fill('input[type=time]', '00:05');
await page.dispatchEvent('input[type=time]', 'change');
await page.waitForTimeout(500);
// The plan for today is done, so no nudge is expected today; pretend there is work left.
await page.evaluate(async () => {
  const cache = await caches.open('szostka-data');
  const data = await (await cache.match('./reminder.json')).json();
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  data.days[today] = { min: 12, subjects: ['Biologia'] };
  data.studied = { [today]: 0 };
  data.notified = null;
  await cache.put('./reminder.json', new Response(JSON.stringify(data)));
  (await navigator.serviceWorker.ready).active.postMessage({ type: 'check-reminder' });
});
await page.waitForTimeout(1500);
const shown = await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => `${n.title} | ${n.body}`));
check(shown.length === 1 && /Czas na powtórkę/.test(shown[0]) && /12 min/.test(shown[0]), `service worker shows the reminder: ${shown[0]}`);
await page.evaluate(() => (navigator.serviceWorker.ready).then((r) => r.active.postMessage({ type: 'check-reminder' })));
await page.waitForTimeout(800);
const notified = await page.evaluate(async () => (await (await caches.open('szostka-data')).match('./reminder.json').then((r) => r.json())).notified);
check(!!notified, 'reminder is not repeated the same day');

// Old installs: data saved under the previous name moves over.
const old = await phone(b, errors, 'old');
await old.addInitScript((json) => {
  if (!localStorage.getItem('szostka.state.v1')) localStorage.setItem('kujon.state.v1', json);
}, JSON.stringify({ ...st, history: undefined }));
await old.goto(BASE);
await old.waitForSelector('.hero-card');
await old.waitForTimeout(300);
const moved = await old.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1') || 'null'));
check(moved?.courses?.length === 1 && Array.isArray(moved.history), 'data from the old name is kept');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);

async function playOne(p) {
  // Any answer will do: the point is that something was answered.
  const type = await p.$eval('.ex', (e) => e.dataset.type);
  if (type === 'theory') return p.click('[data-l="theory"]').then(() => p.waitForSelector('.ex')).then(() => playOne(p));
  if (await p.$('[data-l="rate:2"]:has-text("Zapamiętane")')) return p.click('[data-l="rate:2"]').then(() => playOne(p));
  if (type === 'flashcard') {
    await p.click('[data-l="check"]');
    return p.click('[data-l="rate:2"]');
  }
  if (['choice', 'truefalse', 'cloze-bank', 'flash-pick'].includes(type)) await p.click('.option >> nth=0');
  else if (type === 'cloze' || type === 'type-in') await p.fill('.cloze-input', 'x');
  else if (type === 'order') for (const t of await p.$$('.order-pool .tile')) await t.click();
  else if (type === 'match') {
    // Tiles carry their pair index, so matching them up is enough to finish the task.
    for (const i of await p.$$eval('[data-side=l] .tile', (x) => x.map((t) => t.dataset.i))) {
      await p.click(`[data-side=l] .tile[data-i="${i}"]`);
      await p.click(`[data-side=r] .tile[data-i="${i}"]`);
    }
  }
  if (await p.$('[data-l="check"]:not([disabled])')) await p.click('[data-l="check"]');
  await p.waitForSelector('[data-l="next"]');
  await p.click('[data-l="next"]');
}
