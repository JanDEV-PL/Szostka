// "Wyprawa": walk a level, fight a monster with tasks. A quick right answer is a critical hit.
// A wrong answer costs a heart and hides the answer on a scroll somewhere on the level; the
// monster waits for that same question until the scroll is read. Beating every monster opens
// the door to the next level. Monsters stand still here (reduced motion), roam otherwise.
import { chromium, phone, welcome, gameKey, answerGame, BASE, OUT, learn } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const { key } = gameKey('chemia-atom');
const saved = async (page) => (await page.waitForTimeout(300), page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1'))));
const freeze = async (page) => page.clock.pauseAt(await page.evaluate(() => Date.now() + 20));
const hearts = async (page) => [...(await page.textContent('.game-stats'))].filter((c) => c === '❤').length;

/** The board as the page has it: walls, what is seen, things, the hero. */
const board = (page) => page.evaluate(() => {
  const tiles = [...document.querySelectorAll('.t')].map((t) => ({ x: +t.dataset.x, y: +t.dataset.y, wall: t.classList.contains('wall'), seen: !t.classList.contains('fog') }));
  const things = [
    ...[...document.querySelectorAll('.q-thing')].map((t) => ({ x: +t.dataset.x, y: +t.dataset.y, kind: t.dataset.kind })),
    ...[...document.querySelectorAll('.q-mob')].map((m) => {
      const [x, y] = m.dataset.at.split(',').map(Number);
      return { x, y, kind: `monster ${m.className}` };
    }),
  ];
  const [x, y] = document.querySelector('.q-hero').dataset.at.split(',').map(Number);
  return { tiles, things, hero: { x, y }, w: Math.max(...tiles.map((t) => t.x)) + 1 };
});
const tap = (page, p) => page.evaluate(({ x, y }) => document.querySelector(`.t[data-x="${x}"][data-y="${y}"]`).click(), p);

/** Walks to a tile the way a player would: tapping as far as can be seen, step by step through the fog. */
async function goTo(page, target) {
  for (let round = 0; round < 40; round++) {
    if (await page.$('.q-overlay')) return;
    const b = await board(page);
    if (b.hero.x === target.x && b.hero.y === target.y) return;
    const tile = (p) => b.tiles[p.y * b.w + p.x];
    const isTarget = (p) => p.x === target.x && p.y === target.y;
    const blocked = (p) => b.things.some((t) => t.x === p.x && t.y === p.y && /monster|door/.test(t.kind));
    const prev = new Map([[`${b.hero.x},${b.hero.y}`, null]]);
    const queue = [b.hero];
    while (queue.length) {
      const p = queue.shift();
      if (isTarget(p)) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const q = { x: p.x + dx, y: p.y + dy };
        const k = `${q.x},${q.y}`;
        if (!tile(q) || tile(q).wall || prev.has(k) || (blocked(q) && !isTarget(q))) continue;
        prev.set(k, p);
        queue.push(q);
      }
    }
    if (!prev.has(`${target.x},${target.y}`)) throw new Error(`no way to ${target.x},${target.y}`);
    const path = [];
    for (let p = target; p && !(p.x === b.hero.x && p.y === b.hero.y); p = prev.get(`${p.x},${p.y}`)) path.unshift(p);
    let i = 0;
    while (i + 1 < path.length && tile(path[i + 1]).seen) i++;
    await tap(page, path[i]);
    await page.clock.runFor((i + 1) * 120 + 400);
    if (i === path.length - 1) return; // reached, or stopped by what is there
  }
  throw new Error('walked too long');
}
const things = async (page, re) => (await board(page)).things.filter((t) => re.test(t.kind));

/** Opens chests and picks up scrolls until a scroll is read. */
async function findScroll(page) {
  for (let n = 0; n < 6; n++) {
    const [loose] = await things(page, /^scroll/);
    const [chest] = await things(page, /^chest$/);
    const target = loose ?? chest;
    if (!target) throw new Error('nowhere to look for the scroll');
    await goTo(page, target);
    if (await page.$('.q-scroll')) return page.textContent('.scroll-answer b');
  }
  throw new Error('no scroll found');
}

const b = await chromium.launch();
const page = await phone(b, errors, 'Q', { reducedMotion: 'reduce' });
await page.clock.install();
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.goto(`${BASE}#z=chemia-atom`);
await page.click('text=Dodaj do moich');
await page.waitForSelector('.course-hero');
await learn(page);
const srsBefore = JSON.stringify((await saved(page)).courses[0].items.map((it) => it.srs));

await page.goto(`${BASE}?q#/games`);
await page.click('.game-quest');
await page.waitForSelector('.q-path');
check((await page.$$('.q-node[href]')).length === 1 && (await page.$$('.q-node.locked')).length >= 2, 'the map: level 1 open, the next ones locked');
await page.screenshot({ path: `${OUT}/q01-map.png` });

await page.click('.q-node.current');
await page.waitForSelector('.quest-board');
await freeze(page);
check((await things(page, /^coin/)).length === 10 && (await things(page, /^chest/)).length === 3, 'coins and chests on the board');
check((await things(page, /^monster/)).length === 1, 'level 1: one monster');
await page.screenshot({ path: `${OUT}/q02-level.png` });

// Fight: a wrong answer costs a heart and sends the student looking for the answer.
const [monster] = await things(page, /^monster/);
await goTo(page, monster);
await page.waitForSelector('.q-fight .game-option');
await page.screenshot({ path: `${OUT}/q03-fight.png` });
const asked = await answerGame(page, key, false);
await page.waitForSelector('[data-search]');
check(await hearts(page) === 2, 'a wrong answer costs a heart');
await page.screenshot({ path: `${OUT}/q04-wrong.png` });
await page.click('[data-search]');
check(/Zwój: /.test(await page.textContent('.quest-hint')), 'a hint tells how close the scroll is');
check((await things(page, /locked/)).length === 1, 'the monster now waits for the answer');
await goTo(page, monster);
check(!(await page.$('.q-fight')) && /czeka na odpowiedź/.test(await page.textContent('.quest-msg')), 'and will not fight before the scroll is found');

const answer = await findScroll(page);
check(answer === asked.answer, `the scroll gives the answer to the question missed: ${answer}`);
await page.screenshot({ path: `${OUT}/q05-scroll.png` });
await page.click('.q-scroll [data-close]');

// Back to the monster: the same question first, then new ones until it falls.
await goTo(page, monster);
await page.waitForSelector('.q-fight .game-option');
check((await page.textContent('.game-q h3')).trim() === asked.q, 'the monster asks the same question again');
await page.clock.runFor(4500); // too slow for a critical hit
await answerGame(page, key, true);
check((await page.getAttribute('.hp-bar', 'data-hp')) === '1/2', 'a slow right answer hits once');
await page.clock.runFor(800);
await answerGame(page, key, true);
check(/KRYTYK/.test(await page.textContent('.game-screen')), 'a quick one is a critical hit');
await page.clock.runFor(1200);
check(!(await page.$('.q-overlay')) && (await things(page, /^monster/)).length === 0, 'and the monster is gone');
check((await things(page, /door open/)).length === 1, 'the door opens');

const [door] = await things(page, /^door/);
await goTo(page, door);
await page.clock.runFor(400);
await page.waitForSelector('.q-end');
const end = await page.textContent('.q-end');
check(/Poziom 1 ukończony/.test(end) && (await page.getAttribute('.q-end .big-stars .stars', 'aria-label')) === '2 z 3 gwiazdek', 'level done: two stars for one mistake');
check(/\+4 XP/.test(end), 'XP for the two right answers');
await page.screenshot({ path: `${OUT}/q06-done.png` });
await page.click('[data-map]');
await page.waitForSelector('.q-path');
check((await page.$$('.q-node[href]')).length === 2 && !!(await page.$('.q-step .stars')), 'level 2 unlocked, level 1 shows its stars');
await page.screenshot({ path: `${OUT}/q07-map.png` });

// Level 2: keep answering wrong, and the monsters win.
await page.click('.q-node.current');
await page.waitForSelector('.quest-board');
await freeze(page);
check((await things(page, /^monster/)).length === 2, 'level 2: two monsters');
for (let n = 0; n < 30 && !(await page.$('.q-end')); n++) {
  if (await page.$('.q-scroll')) {
    await page.click('.q-scroll [data-close]');
  } else if (await page.$('.q-fight')) {
    if (await page.$('[data-search]')) await page.click('[data-search]');
    else {
      await answerGame(page, key, false);
      await page.clock.runFor(1200);
    }
  } else {
    const [waiting] = await things(page, /locked/);
    const searching = waiting && /Zwój: /.test(await page.textContent('.quest-hint'));
    if (searching) await findScroll(page);
    else await goTo(page, waiting ?? (await things(page, /^monster/))[0]);
  }
}
await page.waitForSelector('.q-end .game-lost');
check(/Potwory tym razem wygrały/.test(await page.textContent('.q-end')), 'out of hearts: the level is lost');
await page.screenshot({ path: `${OUT}/q08-lost.png` });
await page.click('[data-again]');
await page.waitForSelector('.quest-board');
check(await hearts(page) === 3, '"again" starts the level afresh');

// Without reduced motion the monsters roam.
await page.emulateMedia({ reducedMotion: 'no-preference' });
await page.goto(`${BASE}?roam#/game/quest/all/1`);
await page.waitForSelector('.q-mob');
await freeze(page);
const where = () => page.getAttribute('.q-mob', 'data-at');
const first = await where();
let moved = false;
for (let n = 0; n < 10 && !moved; n++) {
  await page.clock.runFor(2000);
  moved = (await where()) !== first;
}
check(moved, 'monsters wander about');

// Every level can be played: monsters and chests on separate floor tiles, all reachable.
const bad = await page.evaluate(() => import('./js/quest.js').then(({ makeLevel }) => {
  const out = [];
  for (let n = 1; n <= 30; n++) {
    const l = makeLevel(n);
    const W = l.wall[0].length;
    const spots = [l.start, l.door, ...l.monsters, ...l.chests];
    const seen = new Set([l.start.y * W + l.start.x]);
    const queue = [l.start];
    while (queue.length) {
      const p = queue.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const q = { x: p.x + dx, y: p.y + dy };
        if (l.wall[q.y]?.[q.x] === false && !seen.has(q.y * W + q.x)) seen.add(q.y * W + q.x) && queue.push(q);
      }
    }
    const unique = new Set(spots.map((p) => p.y * W + p.x)).size === spots.length;
    if (!unique || !spots.every((p) => seen.has(p.y * W + p.x)) || l.chests.length !== 3 || l.monsters.length !== l.plan.hps.length) out.push(n);
  }
  return out;
}));
check(!bad.length, `levels 1–30 are all playable${bad.length ? `, not: ${bad}` : ''}`);

const st = await saved(page);
check(st.games.quest.level === 2 && st.games.quest.stars[1] === 2, 'progress saved: level 2 reached, 2 stars on level 1');
check(JSON.stringify(st.courses[0].items.map((it) => it.srs)) === srsBefore, 'the quest leaves the study plan alone');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
