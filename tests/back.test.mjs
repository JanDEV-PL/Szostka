// The system "back" never starts a finished or abandoned lesson, test or game again;
// those start only from their buttons.
import { chromium, phone, welcome, learn, BASE } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const back = async (page) => {
  await page.goBack({ waitUntil: 'commit' }).catch(() => {});
  await page.waitForTimeout(400);
};
const inLesson = (page) => page.$('.lesson, .game-screen');

const b = await chromium.launch();
const page = await phone(b, errors, 'B');
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.click('text=Wypróbuj na przykładzie');
await page.waitForSelector('.lesson');

// Leave a lesson with ✕, then press back.
page.once('dialog', (d) => d.accept());
if (await page.$('[data-l="theory"]')) await page.click('[data-l="theory"]');
await page.click('[data-l="exit"]');
await page.waitForSelector('.appbar');
await back(page);
check(!(await inLesson(page)), 'back after leaving a lesson does not start it again');

// Start one again from its button: it does start.
await page.goto(`${BASE}?h#/`);
await page.click('text=Zacznij lekcję');
await page.waitForSelector('.lesson');
check(true, 'the start button still starts a lesson');
// Back in the middle of a lesson, then forward: the lesson is not replayed either.
await back(page);
await page.waitForSelector('.appbar');
await page.goForward({ waitUntil: 'commit' }).catch(() => {});
await page.waitForTimeout(400);
check(!(await inLesson(page)), 'forward to a lesson left with back does not restart it');

// A game: finish, go to the games list, press back. Games ask about tasks already met.
await learn(page);
await page.goto(`${BASE}?g#/games`);
await page.click('.game-memory');
await page.waitForSelector('.game-screen');
await page.click('[data-quit]');
await page.waitForSelector('.game-cards');
await back(page);
check(!(await inLesson(page)), 'back after leaving a game does not start it again');

// A new test: back from its add-tasks page skips the filled-in form.
await page.goto(`${BASE}?n#/`);
await page.click('.fab');
await page.fill('input[name=subject]', 'Fizyka');
await page.fill('input[name=topic]', 'Ruch');
await page.click('text=Dalej');
await page.waitForSelector('textarea.paste');
await back(page);
check(!(await page.$('form[data-form=course]')), 'back from adding tasks does not reopen the new-test form');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
