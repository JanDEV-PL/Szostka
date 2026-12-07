// Flashcards of a test: flip, "again" brings a card back, swipe, finish the deck; and the
// printable sheet: fronts and mirrored backs for two-sided printing, or folded strips.
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const b = await chromium.launch();
const page = await phone(b, errors, 'K');
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.click('text=Wypróbuj na przykładzie');
await page.waitForSelector('.ex');
const cid = await page.evaluate(() => import('./js/store.js').then(({ state }) => state.courses[0].id));
const n = await page.evaluate(() => import('./js/store.js').then(({ state }) => state.courses[0].items.length));

await page.goto(`${BASE}#/c/${cid}`);
await page.click('text=🃏 Fiszki');
await page.waitForSelector('.fc');
check(/✅ 0 \/ 18/.test(await page.textContent('.fc-bar')) && n === 18, 'every task is a card');
check(await page.$eval('[data-act=know]', (x) => x.disabled), 'answer first, then rate');
await page.click('.fc');
await page.waitForTimeout(600);
check(await page.$eval('.fc', (x) => x.classList.contains('open')), 'a tap flips the card');
await page.screenshot({ path: `${OUT}/fc01-back.png` });
await page.click('[data-act=again]');
// The rest: known, by buttons, keys and a swipe.
await page.click('.fc');
await page.click('[data-act=know]');
const box = await page.$eval('.fc', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await page.mouse.move(box.x, box.y);
await page.mouse.down();
await page.mouse.move(box.x + 160, box.y, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(100);
check(/✅ 2 \/ 18/.test(await page.textContent('.fc-bar')), 'a swipe to the right means "I know it"');
for (let i = 0; i < 40 && await page.$('.fc'); i++) {
  await page.click('.fc');
  await page.click('[data-act=know]');
}
check(/Wszystkie umiesz/.test(await page.textContent('.fc-done')) && /2 rundach/.test(await page.textContent('.fc-done')), 'the card marked "again" came back in a second round');
await page.click('[data-act="which:Budowa serca"]');
await page.waitForSelector('.fc');
check(/0 \/ 4/.test(await page.textContent('.fc-bar')), 'cards of one concept');
await page.click('.fc-flip input');
check(/Odpowiedź|Pytanie/.test(await page.textContent('.fc-back .fc-concept')), 'answer → question mode');

// Printing
await page.goto(`${BASE}#/c/${cid}/print`);
await page.waitForSelector('.pr-page');
check((await page.$$('.pr-page')).length === 6 && (await page.$$('.pr-card.front')).length === 18, 'two-sided: 3 sheets of fronts and 3 of backs');
const mirror = await page.$$eval('.pr-page', (pages) => [pages[0].children[0].querySelector('.pr-n').textContent, pages[1].children[1].querySelector('.pr-n').textContent]);
check(mirror[0] === '1' && mirror[1] === '1', 'card 1 back is mirrored to the right column, to meet its front');
await page.screenshot({ path: `${OUT}/fc02-print.png`, fullPage: true });
await page.click('[data-act="mode:fold"]');
check((await page.$$('.pr-page.pr-fold')).length === 3, 'folded strips: 8 cards a sheet');
await page.emulateMedia({ media: 'print' });
check(await page.$eval('.pr-setup', (e) => getComputedStyle(e).display === 'none'), 'only the cards are printed');
await page.pdf({ path: `${OUT}/fc03-cards.pdf`, format: 'A4', printBackground: true }).catch(() => {});
console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
