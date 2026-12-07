// Today's study time can be changed for today only, from the home screen: the plan follows,
// the usual weekday times stay, and tomorrow is back to normal.
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const settings = async (page) => (await page.waitForTimeout(300), page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).settings));
const planned = async (page) => Number((await page.textContent('.hero-card')).match(/(\d+) (zadanie|zadania|zadań) w planie/)?.[1] ?? 0);

const b = await chromium.launch();
const page = await phone(b, errors, 'T');
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.goto(`${BASE}#z=chemia-atom`);
await page.click('text=Dodaj do moich');
await page.waitForSelector('.course-hero');
// Little time every day, so the plan is limited by it.
// Changed through the app's own store, so its next save does not undo it.
const store = (fn) => page.evaluate(`import('./js/store.js').then((m) => { (${fn})(m.state); m.flush(); })`);
await store((s) => { s.settings.minutesByDay = [5, 5, 5, 5, 5, 5, 5]; });
await page.goto(`${BASE}?home`);
await page.waitForSelector('.today-time');
check(/Dziś 5 min/.test(await page.textContent('.today-time')) && !(await page.$('.today-reset')), 'home shows today\'s time');
const usual = await planned(page);

for (let i = 0; i < 4; i++) await page.click('[data-act="todayMin:5"]');
await page.waitForSelector('.today-time:has-text("25 min")');
check(/tylko dziś, zwykle 5 min/.test(await page.textContent('.today-time')), 'a change is marked as for today only');
const more = await planned(page);
check(more > usual, `more time today, more in today's plan (${usual} → ${more} tasks)`);
let st = await settings(page);
check(st.minutesByDay.every((m) => m === 5) && st.dayMinutes.minutes === 25, 'the usual weekday times are untouched');
await page.screenshot({ path: `${OUT}/t01-today-time.png` });

await page.goto(`${BASE}?s#/settings`);
await page.goto(`${BASE}?back`);
await page.waitForSelector('.today-time:has-text("25 min")');
check(true, 'the change stays for the rest of the day');

for (let i = 0; i < 8; i++) if (await page.$('[data-act="todayMin:-5"]:not([disabled])')) await page.click('[data-act="todayMin:-5"]');
await page.waitForSelector('.today-time:has-text("wolne")');
check(await page.$eval('[data-act="todayMin:-5"]', (e) => e.disabled), 'down to a day off, not below');
check(/Dziś masz wolne/.test(await page.textContent('.hero-card')), 'a day off today has nothing planned');

await page.click('[data-act="todayMin:usual"]');
await page.waitForSelector('.today-time:not(:has(.today-reset))');
check(/Dziś 5 min/.test(await page.textContent('.today-time')) && (await planned(page)) === usual && (await settings(page)).dayMinutes === null, '"Jak zwykle" goes back to the usual time');

// A change made yesterday does not apply today.
await page.click('[data-act="todayMin:5"]');
await store((s) => { s.settings.dayMinutes.day = '2000-01-01'; });
await page.goto(`${BASE}?tomorrow`);
await page.waitForSelector('.today-time');
check(/Dziś 5 min/.test(await page.textContent('.today-time')), 'the next day is back to the usual time');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
