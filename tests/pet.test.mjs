// "Zwierzaczek": adopt a pet and look after it room by room. Kitchen (tap or drag food to it),
// bathroom (rub, then rinse), bedroom (lights out), playroom (balloons, catching, a question),
// wardrobe (colours, hats, wallpapers, kind). Needs drop with real time, a gift comes once a day.
import { chromium, phone, welcome, gameKey, answerGame, learn, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const pet = (page) => page.evaluate(() => import('./js/store.js').then(({ state }) => structuredClone(state.pet)));
const setPet = (page, patch) => page.evaluate((patch) => import('./js/store.js').then(({ state, flush }) => {
  Object.assign(state.pet, typeof patch === 'string' ? JSON.parse(patch) : patch);
  flush();
}), patch);
const coins = async (page) => Number(await page.textContent('.pet-coins b'));
const box = (page, sel) => page.$eval(sel, (e) => {
  e.scrollIntoView({ block: 'center' });
  const b = e.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
});
/** Drags across the middle of the pet, back and forth. */
const rub = async (page, times = 6) => {
  const r = await box(page, '.pet-stage');
  await page.mouse.move(r.x + r.w * 0.25, r.y + r.h * 0.5);
  await page.mouse.down();
  for (let i = 0; i < times; i++) {
    await page.mouse.move(r.x + r.w * 0.75, r.y + r.h * 0.45, { steps: 8 });
    await page.mouse.move(r.x + r.w * 0.25, r.y + r.h * 0.55, { steps: 8 });
  }
  await page.mouse.up();
};
const room = async (page, id) => {
  await page.click(`[data-act="room:${id}"]`);
  await page.waitForSelector(`.pet-room.room-${id}`);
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
check((await page.$$('.adopt-kind')).length === 7, 'seven kinds to choose from');
await page.click('[data-act="kind:dog"]');
await page.click('[data-act="color:sky"]');
await page.fill('input[name=petname]', 'Burek');
await page.click('[data-act="kind:bunny"]');
check(await page.inputValue('input[name=petname]') === 'Burek', 'the name stays while choosing');
await page.click('[data-act="kind:dog"]');
check(!!(await page.$('.adopt-hero .pet-svg.kind-dog')), 'the preview shows the choice');
await page.screenshot({ path: `${OUT}/p01-adopt.png`, fullPage: true });
await page.click('[data-act=adopt]');
await page.waitForSelector('.pet-room.room-kitchen');
check(/Burek/.test(await page.textContent('.topbar')) && await coins(page) === 20, 'adopted: a name and 20 coins to start, in the kitchen');
check(!!(await page.$('.pet-stage .pet-svg.kind-dog')), 'the chosen animal is drawn');
check((await page.$$('.pet-tabs button')).length === 5, 'five rooms');
await page.screenshot({ path: `${OUT}/p02-kitchen.png` });

// Kitchen: a carousel of food; tap the cookie (2 coins) and it flies into the mouth.
for (let i = 0; i < 3; i++) await page.click('[data-act="food:1"]');
check(await page.getAttribute('.food-card', 'data-food') === 'cookie', 'the carousel goes to the cookie');
await page.click('.food-card');
await page.clock.runFor(300);
check(!!(await page.$('.flying-food')), 'the food flies to the pet');
await page.clock.runFor(2000);
let p = await pet(page);
check(p.coins === 18 && Math.round(p.food) === 88 && p.love >= 2, `fed: food ${p.food}, coins ${p.coins}`);
// Dragged onto the pet: a banana for 1 coin.
await page.click('[data-act="food:-1"]');
const to = await box(page, '.pet-stage');
let from = await page.$eval('.food-card', (e) => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
await page.mouse.move(from.x + from.w / 2, from.y + from.h / 2);
await page.mouse.down();
await page.mouse.move(to.x + to.w / 2, to.y + to.h * 0.6, { steps: 10 });
check(!!(await page.$('.dragged-food')) && !!(await page.$('.pet-stage .mouth ellipse')), 'dragging the food, the mouth opens');
await page.mouse.up();
await page.clock.runFor(2000);
p = await pet(page);
check(p.coins === 17 && p.food === 100 && !(await page.$('.dragged-food')), `dropped on the pet and eaten: food ${p.food}, coins ${p.coins}`);
// Dropped beside the pet nothing happens.
from = await box(page, '.food-card');
await page.mouse.move(from.x + from.w / 2, from.y + from.h / 2);
await page.mouse.down();
await page.mouse.move(from.x + from.w / 2, from.y + from.h + 80, { steps: 5 });
await page.mouse.up();
await page.clock.runFor(2000);
check((await pet(page)).coins === 17, 'dropped beside the pet: not eaten');
await page.click('.food-card');
await page.clock.runFor(2000);
check((await pet(page)).coins === 17 && /pełny/.test(await page.textContent('.pet-tip')), 'a full pet does not eat');
// Nothing is bought without the coins.
await setPet(page, { food: 30, coins: 1, foodAt: 0 });
await page.click('[data-act="room:kitchen"]');
for (let i = 0; i < 3; i++) await page.click('[data-act="food:1"]');
await page.click('.food-card');
await page.clock.runFor(2000);
check((await pet(page)).coins === 1 && /Za mało monet/.test(await page.textContent('.pet-tip')), 'too few coins for a cookie');
await setPet(page, { coins: 17 });

// Stroking makes hearts and a happier pet.
await page.click('[data-act="room:kitchen"]');
await setPet(page, { fun: 40 });
await rub(page);
p = await pet(page);
check(p.fun > 40, `stroking: fun 40 → ${p.fun}`);

// Arrows go round the rooms.
await page.click('[data-act="step:-1"]');
await page.waitForSelector('.pet-room.room-closet');
await page.click('[data-act="step:1"]');
await page.waitForSelector('.pet-room.room-kitchen');
check(true, 'the arrows go round the rooms');

// Bath: rub to make foam, then rinse it off.
await setPet(page, { clean: 30, fun: 40 });
await room(page, 'bath');
check(await page.isDisabled('[data-rinse]'), 'nothing to rinse yet');
for (let n = 0; n < 8 && Math.round((await pet(page)).clean) < 100; n++) await rub(page, 4);
check(Math.round((await pet(page)).clean) === 100 && (await page.$$('.bubble')).length > 3, 'rubbed clean, foam on the pet');
check(!(await page.isDisabled('[data-rinse]')), 'the shower is ready');
await page.screenshot({ path: `${OUT}/p03-bath.png` });
await page.click('[data-rinse]');
await page.clock.runFor(1200);
check((await page.$$('.bubble')).length === 0 && (await pet(page)).fun > 40, 'rinsed: the foam is gone, a happier pet');

// Wardrobe: a bow for 40 coins, worn at once; tapping again takes it off. Wallpaper, colour, kind.
await setPet(page, { coins: 100 });
await room(page, 'closet');
await page.click('[data-item=bow]');
await page.waitForSelector('.pet-stage .wear-hat');
p = await pet(page);
check(p.coins === 60 && p.wear.hat === 'bow' && p.owned.includes('bow'), 'bought a bow and put it on');
check((await page.textContent('.pet-stage .wear-hat')) === '🎀', 'the pet wears it');
await page.click('[data-item=bow]');
p = await pet(page);
check(!p.wear.hat && p.coins === 60 && !(await page.$('.pet-stage .wear-hat')), 'taken off, not paid again');
await page.click('[data-item=bow]');
// The star wallpaper opens at the third growth stage.
await page.click('[data-item=stars]');
check(!(await pet(page)).owned.includes('stars') && /od etapu/.test(await page.textContent('.pet-tip')) && (await pet(page)).coins === 60, 'locked until the pet grows');
await setPet(page, { wisdom: 100, coins: 300 });
await room(page, 'closet');
await page.click('[data-item=stars]');
await page.waitForSelector('.pet-room.wall-stars');
check((await pet(page)).wall === 'stars' && (await pet(page)).coins === 50, 'star wallpaper for 250 coins');
await page.click('[data-act="set:color:mint"]');
await page.click('[data-act="set:eyes:green"]');
await page.click('[data-act="set:kind:cat"]');
await page.waitForSelector('.pet-stage .pet-svg.kind-cat');
p = await pet(page);
check(p.color === 'mint' && p.eyes === 'green' && p.kind === 'cat' && p.coins === 50 && p.wear.hat === 'bow', 'colour, eyes and kind are free; the bow stays');
await page.screenshot({ path: `${OUT}/p04-closet.png`, fullPage: true });
await setPet(page, { coins: 5, wisdom: 900 });
await page.click('[data-act="room:closet"]');
await page.click('[data-item=crown]');
check(!(await pet(page)).owned.includes('crown') && /Za mało monet/.test(await page.textContent('.pet-tip')), 'the crown needs more coins');
// Room ornaments: up to four at once, shown in every room; drawn wings on the back.
await setPet(page, { coins: 5000 });
await page.click('[data-act="room:closet"]');
for (const id of ['plant', 'teddy', 'sofa', 'guitar', 'globe']) await page.click(`[data-item=${id}]`);
p = await pet(page);
check(p.decor.join() === 'plant,teddy,sofa,guitar' && p.owned.includes('globe') && /ozdoby/.test(await page.textContent('.pet-tip')), 'four ornaments, the fifth waits');
await page.click('[data-item=wings]');
await page.waitForSelector('.pet-stage .wings-flap');
await page.click('[data-act="room:kitchen"]');
check((await page.$$('.room-item')).length === 4, 'the ornaments stand in the kitchen too');
await page.screenshot({ path: `${OUT}/p04c-decor.png` });

// Learning feeds the pet: right answers and lessons bring coins and knowledge, knowledge grows it.
await setPet(page, { coins: 0, wisdom: 20, study: { right: 0, lessons: 0 }, brain: 10 });
await page.evaluate(() => import('./js/store.js').then(({ state, flush }) => {
  state.log['2026-12-01'] = { ...(state.log['2026-12-01'] ?? {}), correct: 12 };
  state.history.push({ at: Date.now(), sec: 60, n: 12, ok: 12, xp: 0, courses: {} }, { at: Date.now(), sec: 60, n: 1, ok: 1, xp: 0, courses: {} });
  flush();
}));
const seen = await page.evaluate(() => import('./js/store.js').then(({ state }) => ({ right: Object.values(state.log).reduce((n, d) => n + (d.correct || 0), 0), lessons: state.history.length })));
await setPet(page, { study: { right: seen.right - 12, lessons: seen.lessons - 2 } });
await page.goto(`${BASE}?p2#/pet`);
await page.waitForSelector('.pet-growth');
p = await pet(page);
check(p.wisdom === 20 + 12 + 10 && p.coins === 12 * 2 + 2 * 10 + 50 && p.brain > 10, `paid for learning and grew: wisdom ${p.wisdom}, coins ${p.coins}`);
check(/Brzdąc/.test(await page.textContent('.pet-growth')) && /rośnie/.test(await page.textContent('.pet-tip')), 'the new stage is shown and celebrated');
await page.reload();
await page.waitForSelector('.pet-growth');
check((await pet(page)).coins === 94, 'paid once');
await page.screenshot({ path: `${OUT}/p04b-growth.png` });

// Bed: lights out, night in the room, the other rooms wait; energy comes back with time.
await setPet(page, { energy: 30, coins: 30 });
await room(page, 'bed');
await page.click('[data-act=lamp]');
await page.waitForSelector('.pet-room.night');
check(!!(await page.$('.pet-svg.mood-sleep')) && await page.isDisabled('[data-act="room:kitchen"]'), 'asleep; the other rooms wait');
await page.screenshot({ path: `${OUT}/p05-sleep.png` });
await page.reload();
await page.waitForSelector('.pet-room.night.room-bed');
check(true, 'still asleep after a reload');
await setPet(page, JSON.stringify({ updated: Date.now() - 2 * 3.6e6 }));
await page.click('[data-act=lamp]');
await page.waitForSelector('.pet-room:not(.night)');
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
check(!(await page.$('.pet-wish[hidden]')) && await page.textContent('.pet-wish') !== '', 'a thought bubble says what it needs');
check(!!(await page.$('.pet-stage .pet-svg.mood-sad')), 'and it looks sad');
check(await page.$eval('.need-food', (e) => e.style.getPropertyValue('--v')) === '5%', 'the gauge shows it');
await page.screenshot({ path: `${OUT}/p06-sad.png` });

// Playroom: too tired to play, then balloons and catching for coins.
await room(page, 'play');
check(!(await page.$('.g-quiz[data-act]')), 'no question without tasks');
await setPet(page, { energy: 10 });
await page.click('[data-act="game:balloons"]');
check(!(await page.$('.catch-game')) && /energii/.test(await page.textContent('.pet-tip')), 'too tired to play');
await setPet(page, { energy: 80, fun: 40 });
let before = (await pet(page)).coins;
await page.click('[data-act="game:balloons"]');
await page.waitForSelector('.sky-balloons');
for (let t = 0; t < 26_000; t += 250) {
  const at = await page.evaluate(() => {
    const sky = document.querySelector('.catch-sky')?.getBoundingClientRect();
    const b = [...document.querySelectorAll('.balloon:not(.pop)')].map((e) => e.getBoundingClientRect())
      .find((r) => r.top > sky.top + 10 && r.bottom < sky.bottom - 10);
    return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null;
  });
  if (at) await page.mouse.click(at.x, at.y);
  await page.clock.runFor(250);
  if (t === 8000) await page.screenshot({ path: `${OUT}/p07-balloons.png` });
}
await page.waitForSelector('.catch-done');
let won = Number((await page.textContent('.catch-done .game-score b')).replace(/\D/g, ''));
p = await pet(page);
check(won >= 10 && p.coins >= before + won && p.fun > 40 && p.energy < 80, `popped balloons for ${won} coins; fun ${Math.round(p.fun)}, energy ${Math.round(p.energy)}`);
await page.click('[data-back]');
await page.waitForSelector('.pet-room.room-play');

await setPet(page, { energy: 80 });
before = (await pet(page)).coins;
await page.click('[data-act="game:catch"]');
await page.waitForSelector('.sky-catch');
const sky = await box(page, '.catch-sky');
// Follow the lowest falling treat.
for (let t = 0; t < 31_000; t += 200) {
  const x = await page.evaluate(() => {
    const drops = [...document.querySelectorAll('.drop-item')].filter((d) => d.textContent !== '🪨');
    const low = drops.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top)[0];
    return low ? low.getBoundingClientRect().x + low.getBoundingClientRect().width / 2 : null;
  });
  if (x !== null) await page.mouse.move(x, sky.y + sky.h * 0.9);
  await page.clock.runFor(200);
  if (t === 10_000) await page.screenshot({ path: `${OUT}/p08-catch.png` });
}
await page.waitForSelector('.catch-done');
won = Number((await page.textContent('.catch-done .game-score b')).replace(/\D/g, ''));
check(won > 0 && (await pet(page)).coins >= before + won, `caught treats for ${won} coins`);
await page.click('[data-again]');
await page.waitForSelector('.sky-catch');
await page.click('[data-quit]');
await page.waitForSelector('.pet-room.room-play');
check(!(await page.$('.catch-game')), 'play again, or quit back to the room');

// With tasks there is a question for coins.
await page.goto(`${BASE}#z=chemia-atom`);
await page.click('text=Dodaj do moich');
await page.waitForSelector('.course-hero');
await page.goto(`${BASE}#/pet`);
await page.waitForSelector('.pet-room.room-play');
check(!(await page.$('.g-quiz[data-act]')), 'no question before the tasks were met in a lesson');
await learn(page);
await page.click('[data-act="room:play"]');
await page.waitForSelector('.g-quiz[data-act]');
await page.click('[data-act="game:quiz"]');
await page.waitForSelector('.pet-quiz .game-q h3');
const { key } = gameKey('chemia-atom');
before = (await pet(page)).coins;
await answerGame(page, key, true);
check((await pet(page)).coins >= before + 8 && /Brawo/.test(await page.textContent('.pet-tip')), 'a right answer: 8 coins');
await page.clock.runFor(1000);
before = (await pet(page)).coins;
await answerGame(page, key, false);
check((await pet(page)).coins === before + 1 && /Prawie/.test(await page.textContent('.pet-tip')), 'a wrong one: the right answer and 1 coin');
await page.clock.runFor(2500);
check(!!(await page.$('.pet-quiz .game-q h3')), 'and the next question');

// A pet from the first version gets the new settings.
await page.evaluate(() => import('./js/store.js').then(({ state, flush }) => {
  state.pet = { kind: 'bunny', color: 'blue', name: 'Stary', food: 50, fun: 50, clean: 50, energy: 50, coins: 7, love: 3, owned: ['bow'], wear: { hat: 'bow' }, room: 'garden', asleep: false, gift: '2000-01-01', updated: Date.now() };
  flush();
}));
await page.reload();
await page.waitForSelector('.pet-room.room-kitchen');
p = await pet(page);
check(p.color === 'peach' && p.eyes === 'brown' && p.wear.hat === 'bow' && p.coins >= 17 && p.coins <= 17 + 150 && !!p.study && !!(await page.$('.pet-stage .kind-bunny')), 'an old pet is moved over with its things');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
