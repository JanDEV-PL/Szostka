// "Zwierzaczek": adopt a pet, feed it, stroke it, bathe it, dress it, put it to bed, play the
// catching game. Needs drop with real time, a gift comes once a day. No tasks are needed.
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const pet = (page) => page.evaluate(() => import('./js/store.js').then(({ state }) => ({ ...state.pet })));
const setPet = (page, patch) => page.evaluate((patch) => import('./js/store.js').then(({ state, flush }) => {
  Object.assign(state.pet, typeof patch === 'string' ? JSON.parse(patch) : patch);
  flush();
}), patch);
const coins = async (page) => Number(await page.textContent('.pet-coins b'));
/** Drags across the middle of the pet, back and forth. */
const rub = async (page, times = 6) => {
  await page.$eval('.pet-stage', (e) => e.scrollIntoView({ block: 'center' }));
  const r = await page.$eval('.pet-stage', (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  await page.mouse.move(r.x + r.w * 0.25, r.y + r.h * 0.5);
  await page.mouse.down();
  for (let i = 0; i < times; i++) {
    await page.mouse.move(r.x + r.w * 0.75, r.y + r.h * 0.45, { steps: 8 });
    await page.mouse.move(r.x + r.w * 0.25, r.y + r.h * 0.55, { steps: 8 });
  }
  await page.mouse.up();
};

const b = await chromium.launch();
const page = await phone(b, errors, 'P', { hasTouch: false, isMobile: false });
await page.clock.install();
await page.goto(BASE);
await welcome(page, 'Ola', 5);

// Without any tests the pet is there to play with.
await page.click('.tabbar a:has-text("Gry")');
await page.waitForSelector('.pet-card');
check(/Zaadoptuj/.test(await page.textContent('.pet-card')), 'the pet card is on the games list, no tasks needed');
await page.click('.pet-card');
await page.waitForSelector('.adopt-kinds');
check((await page.$$('.adopt-kind')).length === 6, 'six animals to choose from');
await page.click('[data-act="kind:dog"]');
await page.click('[data-act="color:blue"]');
await page.fill('input[name=petname]', 'Burek');
await page.screenshot({ path: `${OUT}/p01-adopt.png`, fullPage: true });
await page.click('[data-act=adopt]');
await page.waitForSelector('.pet-room');
check(/Burek/.test(await page.textContent('.topbar')) && await coins(page) === 20, 'adopted: a name and 20 coins to start');
check(!!(await page.$('.pet-svg.kind-dog')), 'the chosen animal is drawn');
check(!(await page.$('[data-act=quiz]')), 'no question button without tasks');
await page.screenshot({ path: `${OUT}/p02-room.png` });

// Food: a cookie costs 2 coins and fills the tummy.
await page.click('[data-act=feed]');
await page.click('[data-food=cookie]');
await page.clock.runFor(2000);
let p = await pet(page);
check(p.coins === 18 && Math.round(p.food) === 88 && p.love >= 2, `fed: food ${p.food}, coins ${p.coins}`);
await setPet(page, { food: 97 });
await page.click('[data-food=apple]');
await page.clock.runFor(2000);
check((await pet(page)).coins === 18 && /pełny/.test(await page.textContent('.pet-tip')), 'a full pet does not eat');

// Stroking makes hearts and a happier pet.
const funBefore = (await pet(page)).fun;
await rub(page);
p = await pet(page);
check(p.fun > funBefore, `stroking: fun ${funBefore} → ${p.fun}`);

// Bath: rub with the sponge until clean, then rinse.
await setPet(page, { clean: 40 });
await page.click('[data-act=bath]');
await page.waitForSelector('.pet-room.bath');
for (let n = 0; n < 8 && await page.isDisabled('[data-rinse]'); n++) await rub(page, 4);
check(!(await page.isDisabled('[data-rinse]')), 'rubbed clean');
await page.screenshot({ path: `${OUT}/p03-bath.png` });
await page.click('[data-rinse]');
await page.clock.runFor(1200);
await page.waitForSelector('.pet-room:not(.bath)');
check(Math.round((await pet(page)).clean) === 100, 'rinsed: clean 100');

// Shop: a bow for 15 coins, worn at once.
const beforeShop = (await pet(page)).coins;
await page.click('[data-act=shop]');
await page.click('[data-item=bow]');
await page.waitForSelector('.wear-hat');
p = await pet(page);
check(p.coins === beforeShop - 15 && p.wear.hat === 'bow' && p.owned.includes('bow'), 'bought a bow and put it on');
check((await page.textContent('.wear-hat')) === '🎀', 'the pet wears it');
await page.screenshot({ path: `${OUT}/p04-bow.png` });

// Bed: night in the room, energy comes back with time.
await setPet(page, { energy: 30 });
await page.click('[data-act=sleep]');
await page.waitForSelector('.pet-room.night');
check(!!(await page.$('.pet-svg.mood-sleep')) && !!(await page.$('[data-act=wake]')), 'asleep, with a button to wake up');
await page.screenshot({ path: `${OUT}/p05-sleep.png` });
await setPet(page, JSON.stringify({ updated: Date.now() - 2 * 3.6e6 }));
await page.click('[data-act=wake]');
await page.waitForSelector('[data-act=feed]');
p = await pet(page);
check(p.energy >= 55 && !p.asleep, `two hours of sleep: energy ${Math.round(p.energy)}`);

// Time passes without visits: needs drop, never to nothing; a new day brings a gift.
const beforeGift = (await pet(page)).coins;
await setPet(page, JSON.stringify({ updated: Date.now() - 30 * 3.6e6, food: 80, fun: 80, gift: '2000-01-01' }));
await page.reload();
await page.waitForSelector('.pet-room');
p = await pet(page);
check(p.food === 5 && p.fun === 5 && p.clean > 5, `a day and more away: food ${p.food}, fun ${p.fun}, clean ${Math.round(p.clean)}`);
check(await coins(page) === beforeGift + 10 && /Prezent/.test(await page.textContent('.pet-tip')), 'a daily gift of 10 coins');
check(await page.textContent('.pet-wish') !== '' && !(await page.$('.pet-wish[hidden]')), 'a thought bubble says what it needs');
check(!!(await page.$('.pet-svg.mood-sad')), 'and it looks sad');
await page.screenshot({ path: `${OUT}/p06-sad.png` });

// The catching game: coins for what is caught, more fun, less energy.
await setPet(page, { energy: 80, fun: 40 });
const beforeCatch = (await pet(page)).coins;
await page.click('[data-act=play]');
await page.waitForSelector('.catch-sky');
const sky = await page.$eval('.catch-sky', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
// Follow the lowest falling treat.
for (let t = 0; t < 31_000; t += 200) {
  const x = await page.evaluate(() => {
    const drops = [...document.querySelectorAll('.drop-item')].filter((d) => d.textContent !== '🪨');
    const low = drops.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top)[0];
    return low ? low.getBoundingClientRect().x + low.getBoundingClientRect().width / 2 : null;
  });
  if (x !== null) await page.mouse.move(x, sky.y + sky.h * 0.9);
  await page.clock.runFor(200);
  if (t === 10_000) await page.screenshot({ path: `${OUT}/p07-catch.png` });
}
await page.waitForSelector('.catch-done');
const won = Number((await page.textContent('.catch-done .game-score b')).replace(/\D/g, ''));
p = await pet(page);
check(won > 0 && p.coins >= beforeCatch + won && p.fun > 40 && p.energy < 80, `caught ${won} coins; fun ${Math.round(p.fun)}, energy ${Math.round(p.energy)}`);
await page.screenshot({ path: `${OUT}/p08-catch-done.png` });
await page.click('[data-back]');
await page.waitForSelector('.pet-room');

// A new pet keeps the coins and the things bought.
await page.click('[data-act=change]');
await page.click('[data-act="kind:cat"]');
await page.click('[data-act=adopt]');
await page.waitForSelector('.pet-room');
p = await pet(page);
check(p.kind === 'cat' && p.coins >= beforeCatch + won && p.owned.includes('bow'), 'a new pet: coins and things kept');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
