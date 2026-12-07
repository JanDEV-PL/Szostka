// Device sync against the Firebase emulator with the real rules: the computer turns it on,
// the phone opens the link and gets everything, both learn, and both end up with all of it.
import { chromium, phone, welcome, playLesson, BASE, OUT } from './lib.mjs';
const DB = process.env.DB || 'http://127.0.0.1:9000/?ns=demo-kujon-default-rtdb';
const KEY = 'emulator-key';
const check = (ok, msg) => { if (!ok) throw new Error(`FAIL: ${msg}`); console.log('ok:', msg); };
const errors = [];
const b = await chromium.launch();
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')));
const practised = (st) => st.courses.flatMap((c) => c.items).filter((it) => it.srs).length;

// The computer: a test, a lesson, then sync on.
const pc = await phone(b, errors, 'PC');
await pc.goto(BASE);
await welcome(pc, 'Ola', 5);
await pc.click('text=Wypróbuj na przykładzie');
await playLesson(pc, 1, 1);
await pc.click('[data-l="home"]');
await pc.waitForSelector('.hero-card');
await pc.goto(`${BASE}#/settings`);
await pc.click('.sync-row');
await pc.waitForSelector('form[data-form=enable]');
await pc.fill('input[name=db]', DB);
await pc.fill('input[name=key]', KEY);
await pc.click('button:has-text("Włącz synchronizację")');
await pc.waitForSelector('.sync-url', { timeout: 15000 });
const link = await pc.$eval('.sync-url', (i) => i.value);
check(/#d=/.test(link), 'the computer gets a link for the phone');
await pc.screenshot({ path: `${OUT}/s01-sync-on.png`, fullPage: true });
const pcStart = await saved(pc);

// The phone: a fresh one, its own pet, straight from the link.
const ph = await phone(b, errors, 'PH');
await ph.goto(link);
await ph.waitForSelector('[data-act=join]');
await ph.screenshot({ path: `${OUT}/s02-join.png`, fullPage: true });
await ph.click('[data-act=join]');
await ph.waitForSelector('.hero-card', { timeout: 15000 });
let st = await saved(ph);
check(st.profile.name === 'Ola' && st.courses.length === pcStart.courses.length && practised(st) === practised(pcStart), 'the phone has the name, the test and the progress');
check(st.profile.id !== pcStart.profile.id && st.sync?.key === pcStart.sync.key, 'each device keeps its own id, both share the key');

// The phone learns; the computer picks it up when it comes back to the home screen.
const lesson = async (page) => {
  const id = (await saved(page)).courses[0].id;
  await page.goto(`${BASE}?l${Math.random()}#/learn/${id}/extra`);
  await page.waitForSelector('.ex');
};
const syncedAt = (await saved(ph)).sync.at;
await lesson(ph);
await playLesson(ph, 1, 2);
await ph.click('[data-l="home"]');
await ph.waitForSelector('.course-hero, .hero-card');
// Back from the lesson, the phone syncs by itself.
await ph.waitForFunction((t) => JSON.parse(localStorage.getItem('szostka.state.v1')).sync.at > t, syncedAt, { timeout: 15000 });
const phAfter = await saved(ph);
check(practised(phAfter) > practised(pcStart), 'the phone practised more');
await pc.goto(`${BASE}#/sync`);
await pc.click('[data-act=now]');
await pc.waitForSelector('text=Zsynchronizowano', { timeout: 15000 });
st = await saved(pc);
check(practised(st) === practised(phAfter), `the computer has the phone's practice: ${practised(st)}`);
const day = Object.keys(phAfter.log).at(-1);
check(st.log[day].answers === phAfter.log[day].answers && st.history.length === phAfter.history.length, 'and its answers and lessons, counted once');

// Learning on both between syncs adds up.
const pcSynced = (await saved(pc)).sync.at;
await lesson(pc);
await playLesson(pc, 1, 3);
await pc.click('[data-l="home"]');
await pc.waitForSelector('.course-hero, .hero-card');
await pc.waitForFunction((t) => JSON.parse(localStorage.getItem('szostka.state.v1')).sync.at > t, pcSynced, { timeout: 15000 });
const pcAnswers = (await saved(pc)).log[day].answers;
await ph.goto(`${BASE}?again#/sync`);
await ph.click('[data-act=now]');
await ph.waitForSelector('text=Zsynchronizowano', { timeout: 15000 });
await pc.goto(`${BASE}?again#/sync`);
await pc.click('[data-act=now]');
await pc.waitForSelector('text=Zsynchronizowano', { timeout: 15000 });
const [a, c] = [await saved(pc), await saved(ph)];
check(a.log[day].answers === c.log[day].answers && a.log[day].answers === pcAnswers, `both show all answers: ${a.log[day].answers} = ${c.log[day].answers} = ${pcAnswers}`);

// A link with the wrong rules is explained, not silent.
await pc.evaluate(() => import('./js/store.js').then(({ state, flush }) => { state.sync.key = 'krotki'; flush(); }));
await pc.goto(`${BASE}?bad#/sync`);
await pc.click('[data-act=now]');
await pc.waitForSelector('.error', { timeout: 15000 });
check(/Reguły/.test(await pc.textContent('.error')), 'a refused key says what to fix');
await pc.screenshot({ path: `${OUT}/s03-error.png`, fullPage: true });

console.log('errors', JSON.stringify(errors));
await b.close();
