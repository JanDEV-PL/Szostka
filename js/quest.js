// "Wyprawa": run through bright levels, pick up coins, fight the monsters that roam there.
// A monster is hit by a right answer (a quick one is a critical hit). A wrong answer costs a
// heart, and the monster then waits for that same question: its answer is on a scroll hidden
// in a chest or somewhere on the ground. Find it, read it, come back and answer. Beating every
// monster opens the door; levels unlock one by one, five to a world, the fifth with a boss.

import { state, save } from './store.js';
import { render, go, topbar } from './ui.js';
import { esc, shuffle } from './util.js';
import { confetti } from './lesson.js';
import {
  games, scopeCourses, quickQuestions, deck, sfx, tone, popup, shake, later, frame, ask, starsHtml, awardXp, MIN_QUESTIONS,
} from './games.js';

export const questRoutes = [
  [/^#\/quest\/([\w-]+)$/, viewMap],
  [/^#\/game\/quest\/([\w-]+)\/(\d+)$/, viewLevel],
];

const WORLDS = [
  { name: 'Zaczarowany las', icon: '🌲', theme: 'forest', wall: '🌳', decor: ['🌼', '🍄', '🌷', '🌿'], monsters: ['🐛', '🐍', '🦔', '🕷️'], boss: '🐻' },
  { name: 'Kryształowa jaskinia', icon: '💎', theme: 'cave', wall: '🪨', decor: ['💎', '🍄', '🔮'], monsters: ['🦂', '🐌', '🦇', '👾'], boss: '🐲' },
  { name: 'Nawiedzony zamek', icon: '🏰', theme: 'castle', wall: '🧱', decor: ['🕯️', '🗝️', '🕸️'], monsters: ['👻', '💀', '🧟', '🦇'], boss: '🧛' },
  { name: 'Ognisty wulkan', icon: '🌋', theme: 'lava', wall: '🪨', decor: ['🔥', '🌵', '🦴'], monsters: ['🦎', '🐊', '👹', '🦂'], boss: '🐉' },
  { name: 'Stacja kosmiczna', icon: '🚀', theme: 'space', wall: '🛰️', decor: ['⭐', '✨', '🌙'], monsters: ['👾', '👽', '🤖', '🛸'], boss: '🐙' },
];
const PER_WORLD = 5;
const HEARTS = 3;
const STEP_MS = 140;
const CRIT_MS = 4000; // a right answer this quick hits twice as hard
const W = 9;
const H = 11;
const POINTS = { hit: 100, crit: 200, coin: 20, kill: 100, level: 300 };
// Moving monsters are motion; those who asked for less of it get monsters that stand still.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const quest = () => games().quest;
const worldOf = (n) => WORLDS[Math.floor((n - 1) / PER_WORLD) % WORLDS.length];

/** What a level holds: monsters with their hit points. Harder each level and each world. */
export function levelPlan(n) {
  const i = (n - 1) % PER_WORLD;
  const tier = Math.floor((n - 1) / PER_WORLD);
  const boss = i === PER_WORLD - 1;
  const base = [[2], [2, 2], [2, 3], [2, 2, 3], [6]][i];
  const hps = base.map((hp) => Math.min(boss ? 10 : 5, hp + Math.min(2, tier)));
  return { world: worldOf(n), boss, hps };
}

/** A small seeded random generator, so a level looks the same every time. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const key = (x, y) => y * W + x;
const NEAR = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const same = (a, b) => a.x === b.x && a.y === b.y;

/** Breadth-first distances from a tile over tiles that pass(). */
function distances(from, pass) {
  const dist = new Map([[key(from.x, from.y), 0]]);
  const prev = new Map();
  const queue = [from];
  while (queue.length) {
    const p = queue.shift();
    for (const [dx, dy] of NEAR) {
      const q = { x: p.x + dx, y: p.y + dy };
      const k = key(q.x, q.y);
      if (q.x < 0 || q.y < 0 || q.x >= W || q.y >= H || dist.has(k) || !pass(q)) continue;
      dist.set(k, dist.get(key(p.x, p.y)) + 1);
      prev.set(k, p);
      queue.push(q);
    }
  }
  return { dist, prev };
}

function pathTo(prev, from, to) {
  const path = [];
  for (let p = to; p && !same(p, from); p = prev.get(key(p.x, p.y))) path.unshift(p);
  return path;
}

/** An open board with trees or rocks about, the hero bottom left and the door top right. */
export function makeLevel(n) {
  const rnd = seeded(n * 7919 + 17);
  const int = (k) => Math.floor(rnd() * k);
  const wall = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => x === 0 || y === 0 || x === W - 1 || y === H - 1));
  const start = { x: 1, y: H - 2 };
  const door = { x: W - 2, y: 1 };
  const floor = (p) => !wall[p.y][p.x];
  const keep = new Set([[1, H - 2], [2, H - 2], [1, H - 3], [W - 2, 1], [W - 3, 1], [W - 2, 2]].map(([x, y]) => key(x, y)));
  const floorTiles = () => {
    const out = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (!wall[y][x]) out.push({ x, y });
    return out;
  };
  const connected = () => distances(start, floor).dist.size === floorTiles().length;
  // Obstacles, often in pairs, never cutting a part of the board off.
  const want = 14 + Math.min(8, n);
  for (let placed = 0, tries = 0; placed < want && tries < 400; tries++) {
    const p = { x: 1 + int(W - 2), y: 1 + int(H - 2) };
    const [dx, dy] = NEAR[int(4)];
    const group = rnd() < 0.5 ? [p] : [p, { x: p.x + dx, y: p.y + dy }];
    if (group.some((q) => q.x < 1 || q.y < 1 || q.x > W - 2 || q.y > H - 2 || wall[q.y][q.x] || keep.has(key(q.x, q.y)))) continue;
    group.forEach((q) => { wall[q.y][q.x] = true; });
    if (connected()) placed += group.length;
    else group.forEach((q) => { wall[q.y][q.x] = false; });
  }

  const { dist, prev } = distances(start, floor);
  const far = (p) => dist.get(key(p.x, p.y)) ?? 0;
  const route = pathTo(prev, start, door);
  const taken = new Set([key(start.x, start.y), key(door.x, door.y), ...[...keep]]);
  const take = (p) => (taken.add(key(p.x, p.y)), p);
  const free = (p) => !taken.has(key(p.x, p.y));

  // Monsters on the way to the door, spread out; the boss right before it.
  const plan = levelPlan(n);
  const monsters = plan.hps.map((hp, i) => {
    let at = plan.boss ? route.length - 3 : Math.round(((i + 1) * route.length) / (plan.hps.length + 1));
    while (!free(route[at]) && at < route.length - 2) at++;
    const emoji = plan.boss ? plan.world.boss : plan.world.monsters[(n + i) % plan.world.monsters.length];
    const p = take({ ...route[at] });
    return { id: i, ...p, home: { ...p }, hp, max: hp, emoji, boss: plan.boss, locked: null };
  });

  // Chests in nooks, far from the start and from each other.
  const walls = (p) => NEAR.filter(([dx, dy]) => wall[p.y + dy][p.x + dx]).length;
  const nooks = floorTiles().filter(free).sort((a, b) => walls(b) - walls(a) || far(b) - far(a));
  const chests = [];
  for (const p of nooks) {
    if (chests.length === 3) break;
    if (chests.every((c) => Math.abs(c.x - p.x) + Math.abs(c.y - p.y) >= 4)) chests.push({ ...take(p), open: false, gift: chests.length === 1 && n > 1 ? 'heart' : 'coin', scroll: null });
  }
  const rest = () => floorTiles().filter(free);
  const coins = pickSome(rest(), 10, int).map(take);
  const decor = pickSome(rest(), 10, int).map((p) => ({ ...p, emoji: plan.world.decor[int(plan.world.decor.length)] }));
  return { n, plan, wall, start, door, monsters, chests, coins, decor };
}

/** k distinct items, chosen with the level's own random numbers. */
function pickSome(list, k, int) {
  const a = [...list];
  const out = [];
  while (out.length < k && a.length) out.push(a.splice(int(a.length), 1)[0]);
  return out;
}

// ---------------------------------------------------------------------------
// Card on the games list and the map

export function questCard(scope, ready) {
  const q = quest();
  const stars = Object.values(q.stars).reduce((s, x) => s + x, 0);
  return `
    <a class="game-card game-quest ${ready ? '' : 'off'}" ${ready ? `href="#/quest/${scope}"` : 'aria-disabled="true"'}>
      <span class="game-icon" aria-hidden="true">🗺️</span>
      <span class="game-text">
        <b>Wyprawa</b>
        <span>Biegaj po planszach, zbieraj monety i pokonuj potwory dobrymi odpowiedziami.</span>
        <span class="game-best">${ready ? (q.level > 1 ? `Poziom ${q.level} · ${starsHtml(1, 1)} ${stars}` : 'Zacznij od poziomu 1') : 'Przeczytaj pierwszą lekcję, a wyprawa się odblokuje.'}</span>
      </span>
    </a>`;
}

const SWAY = [0, 1, 2, 1, 0, -1, -2, -1];

function viewMap(scope) {
  if (!scopeCourses(scope).length) return go('#/games', { replace: true });
  const q = quest();
  const last = Math.max(q.level + 2, PER_WORLD * Math.ceil(q.level / PER_WORLD));
  const me = state.profile.avatar || '🙂';
  let html = '';
  for (let n = 1; n <= last; n++) {
    const world = worldOf(n);
    if ((n - 1) % PER_WORLD === 0) html += `<h2 class="world-name world-${world.theme}">${world.icon} ${world.name}</h2>`;
    const plan = levelPlan(n);
    const open = n <= q.level;
    const stars = q.stars[n] ?? 0;
    html += `
      <div class="q-step" style="--x:${SWAY[(n - 1) % SWAY.length]}">
        ${n === q.level ? `<span class="q-me" aria-hidden="true">${esc(me)}</span>` : ''}
        <a class="q-node theme-${world.theme} ${plan.boss ? 'boss' : ''} ${open ? '' : 'locked'} ${n === q.level ? 'current' : ''}"
           ${open ? `href="#/game/quest/${scope}/${n}"` : 'aria-disabled="true"'} aria-label="Poziom ${n}${open ? '' : ', zablokowany'}">
          ${open ? (plan.boss ? plan.world.boss : n) : '🔒'}
        </a>
        ${stars ? starsHtml(stars) : ''}
      </div>`;
  }
  render(`
    ${topbar('🗺️ Wyprawa', '#/games')}
    <main class="page quest-map">
      <p class="muted center">Szybka dobra odpowiedź to cios krytyczny. Za złą tracisz serce, a odpowiedzi trzeba poszukać na planszy.</p>
      <div class="q-path">${html}</div>
    </main>`);
  document.querySelector('.q-node.current')?.scrollIntoView({ block: 'center' });
}

// ---------------------------------------------------------------------------
// A level

function viewLevel(scope, num) {
  const n = Number(num);
  const courses = scopeCourses(scope);
  if (!courses.length || n > quest().level) return go(`#/quest/${scope}`, { replace: true });
  const questions = quickQuestions(courses);
  if (questions.length < MIN_QUESTIONS) return go('#/games', { replace: true });
  render('');
  playLevel(document.querySelector('#app'), scope, makeLevel(n), deck(questions));
}

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

function playLevel(app, scope, level, nextQuestion) {
  const { n, plan, wall, door, monsters, chests, coins } = level;
  const world = plan.world;
  const mapHref = `#/quest/${scope}`;
  const { screen, body, stats } = frame(app, { title: `${world.icon} Poziom ${n}`, stats: '', quit: mapHref });
  const me = state.profile.avatar || '🙂';
  const coinsTotal = coins.length;
  let hero = { ...level.start };
  let hearts = HEARTS;
  let score = 0;
  let right = 0;
  let mistakes = 0;
  let coinRun = 0; // coins picked one after another sound higher and higher
  let mode = 'free'; // free | walk | fight | read | end
  let walkPath = [];
  const scrolls = []; // scrolls on the ground, not visible: { x, y, monster }

  const tileHtml = (x, y) => {
    const deco = level.decor.find((d) => d.x === x && d.y === y);
    return `<i class="t ${wall[y][x] ? 'wall' : 'floor'}" data-x="${x}" data-y="${y}">${wall[y][x] ? world.wall : deco ? `<s>${deco.emoji}</s>` : ''}</i>`;
  };
  let tiles = '';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) tiles += tileHtml(x, y);
  body.innerHTML = `
    <p class="quest-msg" aria-live="polite"></p>
    <div class="quest-board theme-${world.theme}" style="--w:${W};--h:${H}">
      <div class="q-tiles">${tiles}</div>
      <div class="q-things"></div>
      <div class="q-mobs">${monsters.map((m) => `<span class="q-mob ${m.boss ? 'boss' : ''}" data-id="${m.id}">${m.emoji}<b></b></span>`).join('')}</div>
      <span class="q-hero"><span>${esc(me)}</span></span>
    </div>
    <p class="quest-hint" aria-live="polite"></p>
    <div class="dpad" aria-label="Sterowanie">
      ${Object.entries({ up: '▲', left: '◀', down: '▼', right: '▶' }).map(([d, a]) => `<button class="dpad-${d}" data-dir="${d}" aria-label="${{ up: 'W górę', left: 'W lewo', down: 'W dół', right: 'W prawo' }[d]}">${a}</button>`).join('')}
    </div>`;
  const board = body.querySelector('.quest-board');
  const things = body.querySelector('.q-things');
  const heroEl = body.querySelector('.q-hero');
  const msg = body.querySelector('.quest-msg');
  const hint = body.querySelector('.quest-hint');
  const mobEl = (m) => body.querySelector(`.q-mob[data-id="${m.id}"]`);

  const floor = (p) => p.x >= 0 && p.y >= 0 && p.x < W && p.y < H && !wall[p.y][p.x];
  const at = (list, p) => list.find((t) => same(t, p));
  const alive = () => monsters.filter((m) => m.hp > 0);
  const doorOpen = () => !alive().length;
  const isDoor = (p) => same(p, door);
  const place = (el, p) => {
    el.style.left = `${(p.x / W) * 100}%`;
    el.style.top = `${(p.y / H) * 100}%`;
  };
  const say = (text) => {
    msg.innerHTML = text;
    msg.classList.remove('flash');
    void msg.offsetWidth;
    msg.classList.add('flash');
  };
  const showStats = () => {
    stats.innerHTML = `${'❤️'.repeat(hearts)}${'<i class="lost">🤍</i>'.repeat(HEARTS - hearts)} · ${score} pkt`;
  };

  /** Steps to the nearest hidden scroll, along the ground. */
  const scrollDistance = () => {
    const targets = [...scrolls, ...chests.filter((c) => c.scroll && !c.open)];
    if (!targets.length) return null;
    const { dist } = distances(hero, floor);
    return Math.min(...targets.map((t) => dist.get(key(t.x, t.y)) ?? 99));
  };

  const thing = (p, kind, text) => `<span class="q-thing ${kind}" data-kind="${kind}" data-x="${p.x}" data-y="${p.y}" style="left:${(p.x / W) * 100}%;top:${(p.y / H) * 100}%">${text}</span>`;
  const drawThings = () => {
    things.innerHTML = [
      thing(door, `door ${doorOpen() ? 'open' : ''}`, doorOpen() ? '🚪' : '🚪<b>🔒</b>'),
      ...coins.map((c) => thing(c, 'coin', '🪙')),
      ...chests.filter((c) => !c.open).map((c) => thing(c, 'chest', '🎁')),
      // A scroll on the ground shows only to someone standing right next to it.
      ...scrolls.map((s) => thing(s, `scroll ${Math.abs(s.x - hero.x) + Math.abs(s.y - hero.y) <= 1 ? 'near' : 'buried'}`, '📜')),
    ].join('');
  };
  const drawMobs = () => {
    for (const m of monsters) {
      const el = mobEl(m);
      if (!el) continue;
      if (m.hp <= 0) {
        el.remove();
        continue;
      }
      place(el, m);
      el.classList.toggle('locked', !!m.locked);
      el.querySelector('b').textContent = m.locked ? (m.locked.found ? '⚔️' : '❓') : '';
      el.dataset.at = `${m.x},${m.y}`;
    }
  };
  const drawHero = () => {
    place(heroEl, hero);
    heroEl.dataset.at = `${hero.x},${hero.y}`;
  };
  const drawHint = () => {
    const d = scrollDistance();
    hint.innerHTML = d !== null
      ? `<span class="hot hot-${d <= 1 ? 4 : d <= 3 ? 3 : d <= 6 ? 2 : 1}">📜 Zwój: ${d <= 1 ? '🔥 parzy!' : d <= 3 ? '♨️ gorąco' : d <= 6 ? '🌤️ ciepło' : '❄️ zimno'}</span>`
      : doorOpen() ? '🚪 Drzwi otwarte, biegnij do wyjścia!' : `Potwory: ${alive().map((m) => m.emoji).join(' ')} · 🪙 ${coinsTotal - coins.length}/${coinsTotal}`;
  };
  const draw = () => {
    drawThings();
    drawMobs();
    drawHero();
    drawHint();
    showStats();
  };

  // --- moving -------------------------------------------------------------------

  const stop = () => {
    walkPath = [];
    if (mode === 'walk') mode = 'free';
  };

  /** One step of the hero. False when something stopped it. */
  const stepTo = (p) => {
    if (!floor(p)) return false;
    const m = at(alive(), p);
    if (m) {
      stop();
      meet(m);
      return false;
    }
    if (isDoor(p) && !doorOpen()) {
      stop();
      say(`🔒 Drzwi otworzą się, gdy pokonasz wszystkie potwory (zostało: ${alive().length}).`);
      return false;
    }
    if (p.x !== hero.x) heroEl.classList.toggle('left', p.x < hero.x);
    hero = { x: p.x, y: p.y };
    drawHero();
    if (isDoor(p)) {
      mode = 'end';
      later(app, win, 300);
      return false;
    }
    const coin = at(coins, p);
    if (coin) {
      coins.splice(coins.indexOf(coin), 1);
      score += POINTS.coin;
      coinRun++;
      tone([880 * 2 ** (Math.min(coinRun, 12) / 12), 1320 * 2 ** (Math.min(coinRun, 12) / 12)], { step: 0.05, length: 0.1, gain: 0.08 });
      popup(heroEl, `+${POINTS.coin}`);
      if (!coins.length) {
        score += 100;
        say('🪙 Wszystkie monety zebrane! +100 pkt');
      }
    } else coinRun = 0;
    const chest = at(chests, p);
    if (chest && !chest.open) {
      stop();
      draw();
      openChest(chest);
      return false;
    }
    const scroll = at(scrolls, p);
    if (scroll) {
      stop();
      scrolls.splice(scrolls.indexOf(scroll), 1);
      draw();
      readScroll(scroll.monster);
      return false;
    }
    draw();
    return true;
  };

  const walk = () => {
    if (mode !== 'walk') return;
    const p = walkPath.shift();
    if (!p) return stop();
    if (stepTo(p) && walkPath.length) later(app, walk, STEP_MS);
    else stop();
  };

  const walkTo = (target) => {
    if ((mode !== 'free' && mode !== 'walk') || !floor(target) || same(target, hero)) return;
    const pass = (p) => floor(p) && (same(p, target) || (!at(alive(), p) && !isDoor(p)));
    const { prev, dist } = distances(hero, pass);
    if (!dist.has(key(target.x, target.y))) return;
    const wasWalking = mode === 'walk';
    walkPath = pathTo(prev, hero, target);
    mode = 'walk';
    if (!wasWalking) walk();
  };

  /** Runs in a straight line until something is in the way. */
  const run = (dir) => {
    const [dx, dy] = DIRS[dir];
    let p = { ...hero };
    const path = [];
    for (;;) {
      const q = { x: p.x + dx, y: p.y + dy };
      if (!floor(q)) break;
      path.push(q);
      if (at(alive(), q) || isDoor(q) || at(chests, q)) break;
      p = q;
    }
    if (!path.length || (mode !== 'free' && mode !== 'walk')) return;
    const wasWalking = mode === 'walk';
    walkPath = path;
    mode = 'walk';
    if (!wasWalking) walk();
  };

  const stepDir = (dir) => {
    if (mode !== 'free' && mode !== 'walk') return;
    stop();
    const [dx, dy] = DIRS[dir];
    stepTo({ x: hero.x + dx, y: hero.y + dy });
  };

  board.onclick = (e) => {
    if (swiped) return;
    const el = e.target.closest('[data-x]');
    if (el) walkTo({ x: Number(el.dataset.x), y: Number(el.dataset.y) });
  };
  // A swipe on the board runs that way.
  let swipe = null;
  let swiped = false;
  board.onpointerdown = (e) => {
    swipe = { x: e.clientX, y: e.clientY };
    swiped = false;
  };
  board.onpointerup = (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    swiped = true;
    setTimeout(() => { swiped = false; }, 50);
    run(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  };
  // The arrows step once, and keep stepping while held.
  let hold = null;
  const release = () => {
    clearInterval(hold);
    hold = null;
  };
  body.querySelector('.dpad').onpointerdown = (e) => {
    const dir = e.target.closest('[data-dir]')?.dataset.dir;
    if (!dir) return;
    e.preventDefault();
    release();
    stepDir(dir);
    hold = setInterval(() => (board.isConnected ? stepDir(dir) : release()), STEP_MS + 40);
  };
  body.querySelector('.dpad').onclick = (e) => {
    // Keyboard and assistive "clicks" come without a pointer.
    const dir = e.target.closest('[data-dir]')?.dataset.dir;
    if (e.detail === 0 && dir) stepDir(dir);
  };
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) body.querySelector('.dpad').addEventListener(ev, release);
  const onKey = (e) => {
    if (!board.isConnected) return removeEventListener('keydown', onKey);
    const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
    if (!dir || screen.querySelector('.q-overlay')) return;
    e.preventDefault();
    stepDir(dir);
  };
  addEventListener('keydown', onKey);

  // Monsters wander about their spot, and attack when they run into the hero.
  const roam = (m) => {
    if (calm()) return;
    later(app, () => {
      if (m.hp <= 0) return;
      if (mode === 'free' || mode === 'walk') {
        const options = NEAR.map(([dx, dy]) => ({ x: m.x + dx, y: m.y + dy })).filter((p) => floor(p)
          && Math.abs(p.x - m.home.x) + Math.abs(p.y - m.home.y) <= 2
          && !isDoor(p) && !at(chests, p) && !at(alive(), p));
        const p = options[Math.floor(Math.random() * options.length)];
        if (p && same(p, hero)) {
          if (!m.locked || m.locked.found) {
            stop();
            hit(mobEl(m), 'lunge');
            meet(m);
          }
        } else if (p) {
          m.x = p.x;
          m.y = p.y;
          drawMobs();
        }
      }
      roam(m);
    }, 900 + Math.random() * 900);
  };

  const openChest = (chest) => {
    chest.open = true;
    tone([523, 659, 784], { step: 0.06 });
    if (chest.scroll) {
      const m = chest.scroll;
      chest.scroll = null;
      draw();
      return readScroll(m);
    }
    if (chest.gift === 'heart' && hearts < HEARTS) {
      hearts++;
      popup(heroEl, '+❤️');
      say('🎁 W skrzyni było serce! ❤️');
    } else {
      score += 5 * POINTS.coin;
      popup(heroEl, `+${5 * POINTS.coin} 🪙`);
      say(`🎁 W skrzyni był skarb: ${5 * POINTS.coin} punktów!`);
    }
    draw();
  };

  /** Hide the answer to a monster's question where the hero can get without passing a monster. */
  const hideScroll = (m) => {
    const { dist } = distances(hero, (p) => floor(p) && !at(alive(), p) && !isDoor(p));
    const far = (p) => dist.get(key(p.x, p.y)) ?? -1;
    const closed = chests.filter((c) => !c.open && !c.scroll && far(c) > 0).sort((a, b) => far(b) - far(a));
    if (closed.length) {
      closed[0].scroll = m;
      return;
    }
    const spots = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (far({ x, y }) >= 3 && !at(scrolls, { x, y })) spots.push({ x, y });
    const pool = spots.length ? spots : [hero]; // boxed in: step off and back
    scrolls.push({ ...pool[Math.floor(Math.random() * pool.length)], monster: m });
  };

  // --- overlays -----------------------------------------------------------------

  const overlay = (cls, html) => {
    screen.querySelector('.q-overlay')?.remove();
    const el = document.createElement('div');
    el.className = `q-overlay ${cls}`;
    el.innerHTML = html;
    screen.append(el);
    return el;
  };
  const closeOverlay = () => {
    screen.querySelector('.q-overlay')?.remove();
    mode = 'free';
    draw();
  };
  const hit = (el, cls) => {
    if (!el) return;
    el.classList.remove('lunge', 'hurt');
    void el.offsetWidth;
    el.classList.add(cls);
  };

  const readScroll = (m) => {
    mode = 'read';
    m.locked.found = true;
    tone([784, 988, 1175, 1568], { step: 0.08, length: 0.2 });
    const q = m.locked.q;
    const box = overlay('q-scroll', `
      <div class="scroll-card">
        <p class="hero-kicker">📜 Znaleziony zwój!</p>
        ${q.kicker ? `<p class="ex-kicker">${esc(q.kicker)}</p>` : ''}
        <h3>${esc(q.q)}</h3>
        <p class="scroll-answer">Odpowiedź: <b>${esc(q.options[q.answer])}</b></p>
        ${q.explain ? `<p class="muted">${esc(q.explain)}</p>` : ''}
        <button class="btn btn-primary btn-wide" data-close>Zapamiętane! Wracam do ${m.emoji}</button>
      </div>`);
    box.querySelector('[data-close]').onclick = () => {
      closeOverlay();
      say(`Wróć do ${m.emoji} i odpowiedz! ⚔️`);
    };
  };

  const meet = (m) => {
    if (m.locked && !m.locked.found) {
      sfx.wrong();
      hit(mobEl(m), 'hurt');
      say(`${m.emoji} czeka na odpowiedź. Najpierw znajdź zwój 📜!`);
      return;
    }
    fight(m);
  };

  const fight = (m) => {
    mode = 'fight';
    tone([220, 330, 440], { type: 'square', step: 0.07, gain: 0.05 });
    const box = overlay(`q-fight theme-${world.theme}`, `
      <div class="duel">
        <div class="duelist me"><span>${esc(me)}</span><small class="hp-hearts"></small></div>
        <span class="vs">⚔️</span>
        <div class="duelist foe ${m.boss ? 'boss' : ''}"><span>${m.emoji}</span><small class="hp-bar"><i></i></small></div>
      </div>
      <div class="fight-card">
        <div class="crit-bar"><i></i><span>⚡ Cios krytyczny</span></div>
        <div class="game-q"></div>
        <div class="options game-options"></div>
        <div class="fight-note" aria-live="polite"></div>
      </div>`);
    const meEl = box.querySelector('.duelist.me');
    const foeEl = box.querySelector('.duelist.foe');
    const crit = box.querySelector('.crit-bar');
    const showHp = () => {
      box.querySelector('.hp-hearts').textContent = '❤️'.repeat(hearts) + '🤍'.repeat(HEARTS - hearts);
      box.querySelector('.hp-bar i').style.width = `${(m.hp / m.max) * 100}%`;
      box.querySelector('.hp-bar').dataset.hp = `${m.hp}/${m.max}`;
    };
    showHp();
    let streak = 0;
    const round = () => {
      // A monster waiting for an answer asks the same question again, options in a new order.
      let q = m.locked?.q ?? nextQuestion();
      if (m.locked) {
        const options = shuffle(q.options);
        q = { ...q, options, answer: options.indexOf(q.options[q.answer]) };
      }
      box.querySelector('.fight-note').innerHTML = '';
      // The bar empties while a critical hit is still possible.
      crit.classList.remove('run', 'gone');
      void crit.offsetWidth;
      crit.style.setProperty('--crit', `${CRIT_MS}ms`);
      crit.classList.add('run');
      const shown = performance.now();
      ask(box, q, streak, ({ ok }) => {
        crit.classList.add('gone');
        if (ok) {
          const critical = performance.now() - shown < CRIT_MS;
          const damage = Math.min(m.hp, critical ? 2 : 1);
          right++;
          streak++;
          m.locked = null;
          m.hp -= damage;
          score += critical ? POINTS.crit : POINTS.hit;
          showStats();
          sfx.right(streak);
          if (critical) tone([1047, 1568], { type: 'square', step: 0.04, gain: 0.05 });
          hit(meEl, 'lunge');
          hit(foeEl, 'hurt');
          const slash = document.createElement('span');
          slash.className = `slash ${critical ? 'crit' : ''}`;
          foeEl.append(slash);
          later(app, () => slash.remove(), 500);
          popup(foeEl, critical ? `⚡ KRYTYK! −${damage}` : `−${damage}`, critical ? 'pop-combo' : '');
          showHp();
          if (m.hp > 0) return later(app, round, 800);
          score += POINTS.kill * m.max;
          showStats();
          foeEl.classList.add('defeated');
          box.querySelector('.fight-note').innerHTML = `<b>${m.emoji} pokonany! +${POINTS.kill * m.max} pkt</b>`;
          later(app, () => {
            closeOverlay();
            if (doorOpen()) {
              sfx.win();
              say('🚪 Wszystkie potwory pokonane! Drzwi są otwarte.');
            } else say(`Pokonany! Zostało potworów: ${alive().length}.`);
          }, 1100);
          return;
        }
        // Wrong: the monster strikes, and its question waits for the answer from a scroll.
        mistakes++;
        streak = 0;
        hearts--;
        sfx.wrong();
        shake(screen);
        hit(foeEl, 'lunge');
        hit(meEl, 'hurt');
        popup(meEl, '−❤️', 'pop-bad');
        showHp();
        showStats();
        if (hearts <= 0) return later(app, lose, 1100);
        const known = m.locked?.found;
        m.locked = { q: m.locked?.q ?? q, found: false };
        hideScroll(m);
        const note = box.querySelector('.fight-note');
        note.innerHTML = `
          <p><b>${m.emoji} odpiera atak!</b> ${known ? 'To nie to. Zwój przeniósł się w inne miejsce, poszukaj go jeszcze raz.' : 'Odpowiedź jest na zwoju 📜 ukrytym na tej planszy. Podpowiedź pod planszą powie ci, czy jest blisko.'}</p>
          <button class="btn btn-primary btn-wide" data-search>Szukam zwoju 🔍</button>`;
        note.querySelector('[data-search]').onclick = () => {
          closeOverlay();
          say('📜 Szukaj zwoju: zajrzyj do skrzyń 🎁 i patrz na podpowiedź pod planszą.');
        };
      });
    };
    round();
  };

  // --- end of the level ---------------------------------------------------------

  const win = () => {
    mode = 'end';
    const stars = mistakes === 0 ? 3 : mistakes === 1 ? 2 : 1;
    score += POINTS.level;
    const q = quest();
    const firstTime = !q.stars[n];
    q.stars[n] = Math.max(stars, q.stars[n] ?? 0);
    q.level = Math.max(q.level, n + 1);
    const xp = awardXp(right);
    save();
    sfx.win();
    const nextWorld = n % PER_WORLD === 0 ? worldOf(n + 1) : null;
    const box = overlay('q-end', `
      <section class="hero-card game-result">
        <div class="done-burst" aria-hidden="true">${confetti(18)}</div>
        <p class="hero-kicker">${world.icon} ${world.name}</p>
        <h2>Poziom ${n} ukończony!</h2>
        <p class="big-stars">${starsHtml(stars)}</p>
        <p class="game-score"><b>${score}</b> pkt</p>
        <p>${mistakes ? `Pomyłki: ${mistakes}. Bez pomyłek są 3 gwiazdki.` : 'Bez jednej pomyłki!'} · 🪙 ${coinsTotal - coins.length}/${coinsTotal}</p>
        ${nextWorld && firstTime ? `<p><b>Odkryty nowy świat: ${nextWorld.icon} ${nextWorld.name}</b></p>` : ''}
        ${xp}
      </section>
      <div class="row-btns">
        <button class="btn btn-ghost" data-map>Mapa</button>
        <button class="btn btn-primary" data-next>Dalej: poziom ${n + 1} ▶</button>
      </div>`);
    box.querySelector('[data-map]').onclick = () => go(mapHref, { replace: true });
    box.querySelector('[data-next]').onclick = () => go(`#/game/quest/${scope}/${n + 1}`, { replace: true });
  };

  const lose = () => {
    mode = 'end';
    const xp = awardXp(right);
    sfx.lose();
    const box = overlay('q-end', `
      <section class="hero-card game-result game-lost">
        <p class="hero-kicker">${world.icon} Poziom ${n}</p>
        <h2>Potwory tym razem wygrały</h2>
        <p class="big-stars">💔</p>
        <p>Przeczytane zwoje mówią, czego się douczyć. Spróbuj jeszcze raz!</p>
        ${xp}
      </section>
      <div class="row-btns">
        <button class="btn btn-ghost" data-map>Mapa</button>
        <button class="btn btn-primary" data-again>Jeszcze raz</button>
      </div>`);
    box.querySelector('[data-map]').onclick = () => go(mapHref, { replace: true });
    box.querySelector('[data-again]').onclick = () => go(`#/game/quest/${scope}/${n}`);
  };

  draw();
  monsters.forEach(roam);
  say(plan.boss
    ? `${world.boss} Szef świata czeka przy wyjściu! Zbierz monety 🪙 i ruszaj.`
    : `Dotrzyj do drzwi 🚪 i pokonaj potwory: ${monsters.map((m) => m.emoji).join(' ')}. Steruj strzałkami, przesunięciem palca albo dotknij pola.`);
}
