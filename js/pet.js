// "Zwierzaczek": a pet to look after. Feed it, bathe it, stroke it, put it to bed, play a
// catching game for coins, dress it up. It needs no tasks, so anyone can play; with tasks
// there is also a question for coins. Needs drop slowly with real time, never below a little,
// and the pet never dies: at worst it is sad until someone comes back.

import { state, save } from './store.js';
import { render, go, topbar } from './ui.js';
import { esc, dayKey } from './util.js';
import { confetti } from './lesson.js';
import { tone, popup, later, ask, scopeCourses, quickQuestions } from './games.js';

export const petRoutes = [[/^#\/pet$/, viewPet]];

export const KINDS = {
  cat: { name: 'Kotek', snack: '🐟' },
  dog: { name: 'Piesek', snack: '🦴' },
  bunny: { name: 'Króliczek', snack: '🥬' },
  bear: { name: 'Miś', snack: '🍯' },
  fox: { name: 'Lisek', snack: '🍇' },
  dragon: { name: 'Smoczek', snack: '🌶️' },
};
// main, light, dark
const COLORS = {
  orange: ['#fb923c', '#ffedd5', '#c2410c'],
  gray: ['#a1a1aa', '#f4f4f5', '#52525b'],
  brown: ['#b45309', '#fde68a', '#78350f'],
  cream: ['#fde7c8', '#fffbeb', '#d6a86c'],
  black: ['#3f3f46', '#a1a1aa', '#18181b'],
  pink: ['#f9a8d4', '#fdf2f8', '#db2777'],
  blue: ['#93c5fd', '#eff6ff', '#2563eb'],
  green: ['#86efac', '#f0fdf4', '#16a34a'],
};
const FOODS = [
  { id: 'apple', icon: '🍎', price: 0, food: 12, fun: 0 },
  { id: 'carrot', icon: '🥕', price: 0, food: 12, fun: 0 },
  { id: 'cookie', icon: '🍪', price: 2, food: 18, fun: 6 },
  { id: 'snack', icon: null, price: 3, food: 30, fun: 10 }, // the kind's favourite
  { id: 'cake', icon: '🍰', price: 5, food: 30, fun: 18 },
];
const SHOP = [
  { id: 'bow', icon: '🎀', slot: 'hat', price: 15 },
  { id: 'cap', icon: '🧢', slot: 'hat', price: 20 },
  { id: 'sunhat', icon: '👒', slot: 'hat', price: 30 },
  { id: 'tophat', icon: '🎩', slot: 'hat', price: 40 },
  { id: 'crown', icon: '👑', slot: 'hat', price: 80 },
  { id: 'glasses', icon: '👓', slot: 'face', price: 15 },
  { id: 'shades', icon: '🕶️', slot: 'face', price: 25 },
  { id: 'garden', icon: '🌳', slot: 'room', price: 35, name: 'Ogród' },
  { id: 'beach', icon: '🏖️', slot: 'room', price: 45, name: 'Plaża' },
  { id: 'space', icon: '🌌', slot: 'room', price: 60, name: 'Kosmos' },
];
// Needs lost per hour; asleep the pet gets its energy back.
const PER_HOUR = { food: 5, fun: 4, clean: 3, energy: 4 };
const SLEEP_PER_HOUR = 15;
const FLOOR = 5;
const NEEDS = [
  ['food', '🍗', 'Jedzenie'],
  ['fun', '💖', 'Radość'],
  ['clean', '🛁', 'Czystość'],
  ['energy', '⚡', 'Energia'],
];
const CATCH_SECONDS = 30;

const pet = () => state.pet;
const clamp = (v) => Math.max(FLOOR, Math.min(100, v));
const level = (love) => 1 + Math.floor(Math.sqrt(love / 15));

/** Needs move on with the time that passed since the last visit. */
function catchUp(p, now = Date.now()) {
  const hours = Math.max(0, (now - p.updated) / 3.6e6);
  p.updated = now;
  if (!hours) return;
  for (const [need, rate] of Object.entries(PER_HOUR)) {
    if (need === 'energy' && p.asleep) p.energy = clamp(p.energy + SLEEP_PER_HOUR * hours);
    else p[need] = clamp(p[need] - rate * hours * (p.asleep && need !== 'food' ? 0.3 : 1));
  }
}

function mood(p) {
  if (p.asleep) return 'sleep';
  const avg = (p.food + p.fun + p.clean + p.energy) / 4;
  return avg >= 65 ? 'happy' : avg >= 38 ? 'ok' : 'sad';
}

/** The need to show in a thought bubble, if one is low. */
function wish(p) {
  if (p.asleep) return null;
  const low = NEEDS.map(([k, icon]) => [k, icon, p[k]]).filter(([, , v]) => v < 35).sort((a, b) => a[2] - b[2])[0];
  return low ? { food: '🍎', fun: '🎾', clean: '🛁', energy: '💤' }[low[0]] : null;
}

// ---------------------------------------------------------------------------
// The pet, drawn

function ears(kind, [main, light, dark]) {
  switch (kind) {
    case 'cat': return `<path d="M56 66 L62 16 L94 46 Z" fill="${main}"/><path d="M144 66 L138 16 L106 46 Z" fill="${main}"/><path d="M64 56 L67 30 L84 46 Z" fill="#f9a8d4"/><path d="M136 56 L133 30 L116 46 Z" fill="#f9a8d4"/>`;
    case 'fox': return `<path d="M52 70 L58 8 L96 44 Z" fill="${main}"/><path d="M148 70 L142 8 L104 44 Z" fill="${main}"/><path d="M58 22 L58 8 L70 20 Z" fill="${dark}"/><path d="M142 22 L142 8 L130 20 Z" fill="${dark}"/><path d="M62 58 L64 28 L84 46 Z" fill="${light}"/><path d="M138 58 L136 28 L116 46 Z" fill="${light}"/>`;
    case 'bunny': return `<g class="ear-l"><ellipse cx="78" cy="30" rx="13" ry="36" fill="${main}"/><ellipse cx="78" cy="32" rx="6" ry="26" fill="#f9a8d4"/></g><g class="ear-r"><ellipse cx="122" cy="30" rx="13" ry="36" fill="${main}"/><ellipse cx="122" cy="32" rx="6" ry="26" fill="#f9a8d4"/></g>`;
    case 'bear': return `<circle cx="58" cy="48" r="18" fill="${main}"/><circle cx="142" cy="48" r="18" fill="${main}"/><circle cx="58" cy="48" r="9" fill="${light}"/><circle cx="142" cy="48" r="9" fill="${light}"/>`;
    case 'dragon': return `<path d="M70 50 L66 12 L86 42 Z" fill="#fde047"/><path d="M130 50 L134 12 L114 42 Z" fill="#fde047"/>`;
    default: return '';
  }
}
// Floppy ears hang over the head, so they are drawn after it.
const frontEars = (kind, [, , dark]) => (kind === 'dog'
  ? `<g class="ear-l"><ellipse cx="52" cy="86" rx="15" ry="32" fill="${dark}" transform="rotate(18 52 86)"/></g><g class="ear-r"><ellipse cx="148" cy="86" rx="15" ry="32" fill="${dark}" transform="rotate(-18 148 86)"/></g>`
  : '');

function tail(kind, [main, light, dark]) {
  switch (kind) {
    case 'cat': return `<path class="tail" d="M146 168 Q192 160 180 112" stroke="${main}" stroke-width="13" fill="none" stroke-linecap="round"/>`;
    case 'dog': return `<ellipse class="tail wag" cx="156" cy="146" rx="8" ry="20" fill="${dark}" transform="rotate(40 156 146)"/>`;
    case 'bunny': return `<circle class="tail" cx="154" cy="168" r="13" fill="${light}"/>`;
    case 'bear': return `<circle class="tail" cx="152" cy="170" r="9" fill="${main}"/>`;
    case 'fox': return `<g class="tail wag"><ellipse cx="166" cy="140" rx="18" ry="34" fill="${main}" transform="rotate(35 166 140)"/><ellipse cx="180" cy="116" rx="9" ry="12" fill="${light}" transform="rotate(35 180 116)"/></g>`;
    case 'dragon': return `<path class="tail" d="M146 170 Q186 172 184 140" stroke="${main}" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M176 140 L184 120 L194 142 Z" fill="#fde047"/><path d="M50 128 Q20 104 34 84 Q48 102 62 112 Z" fill="${dark}" opacity="0.8"/><path d="M150 128 Q180 104 166 84 Q152 102 138 112 Z" fill="${dark}" opacity="0.8"/>`;
    default: return '';
  }
}

const MOUTHS = {
  happy: '<path d="M88 110 Q100 124 112 110" stroke="#1f2937" stroke-width="3.5" fill="#fb7185" stroke-linecap="round"/>',
  ok: '<path d="M91 112 Q100 118 109 112" stroke="#1f2937" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  sad: '<path d="M90 118 Q100 108 110 118" stroke="#1f2937" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  sleep: '<ellipse cx="100" cy="114" rx="4" ry="3" fill="#1f2937"/>',
};

export function petSvg(p, { size = '' } = {}) {
  const c = COLORS[p.color] ?? COLORS.orange;
  const [main, light] = c;
  const m = p.mood ?? mood(p);
  const eye = (x) => `
    <g class="pet-eye">
      <ellipse cx="${x}" cy="84" rx="10.5" ry="12.5" fill="#fff"/>
      <g class="pupil"><circle cx="${x}" cy="86" r="7.5" fill="#1f2937"/><circle cx="${x + 3}" cy="82" r="2.6" fill="#fff"/></g>
      <ellipse class="lid" cx="${x}" cy="84" rx="12" ry="14" fill="${main}"/>
    </g>`;
  const dirt = Math.max(0, (60 - (p.clean ?? 100)) / 60);
  return `
    <svg class="pet-svg ${size} mood-${m} kind-${p.kind}" viewBox="0 0 200 200" aria-hidden="true">
      <ellipse cx="100" cy="190" rx="58" ry="8" fill="rgb(0 0 0 / 0.15)"/>
      <g class="pet-all">
        ${tail(p.kind, c)}
        <g class="pet-body">
          <ellipse cx="100" cy="150" rx="54" ry="40" fill="${main}"/>
          <ellipse cx="100" cy="158" rx="33" ry="26" fill="${light}"/>
          <ellipse cx="72" cy="186" rx="16" ry="9" fill="${main}"/>
          <ellipse cx="128" cy="186" rx="16" ry="9" fill="${main}"/>
        </g>
        <g class="pet-head">
          ${ears(p.kind, c)}
          <circle cx="100" cy="88" r="50" fill="${main}"/>
          <ellipse cx="100" cy="105" rx="29" ry="21" fill="${light}"/>
          ${frontEars(p.kind, c)}
          ${eye(80)}${eye(120)}
          <ellipse cx="66" cy="104" rx="8" ry="5" fill="#f472b6" opacity="0.45"/>
          <ellipse cx="134" cy="104" rx="8" ry="5" fill="#f472b6" opacity="0.45"/>
          <ellipse cx="100" cy="98" rx="6" ry="4.5" fill="#1f2937"/>
          <g class="mouth">${MOUTHS[m] ?? MOUTHS.ok}</g>
          <ellipse class="mouth-open" cx="100" cy="114" rx="9" ry="8" fill="#7f1d1d"/>
          <g class="dirt" opacity="${dirt.toFixed(2)}">
            <circle cx="70" cy="70" r="6" fill="#92400e" opacity="0.5"/><circle cx="128" cy="62" r="4" fill="#92400e" opacity="0.5"/>
            <circle cx="80" cy="150" r="7" fill="#92400e" opacity="0.45"/><circle cx="124" cy="162" r="5" fill="#92400e" opacity="0.45"/>
          </g>
        </g>
        ${p.wear?.hat ? `<text class="wear-hat" x="100" y="${p.kind === 'bunny' ? 30 : 44}" text-anchor="middle" font-size="46">${shopItem(p.wear.hat).icon}</text>` : ''}
        ${p.wear?.face ? `<text class="wear-face" x="100" y="98" text-anchor="middle" font-size="50">${shopItem(p.wear.face).icon}</text>` : ''}
      </g>
    </svg>`;
}

const shopItem = (id) => SHOP.find((s) => s.id === id);
const foodIcon = (f, p) => f.icon ?? KINDS[p.kind].snack;

// ---------------------------------------------------------------------------
// Adoption

function viewAdopt(draft = { kind: 'cat', color: 'orange', name: '' }) {
  render(`
    ${topbar('🐾 Zwierzaczek', state.pet ? '#/pet' : '#/games')}
    <main class="page pet-adopt">
      <h2 class="center">Wybierz swojego zwierzaczka</h2>
      <div class="adopt-kinds">
        ${Object.entries(KINDS).map(([k, info]) => `
          <button class="adopt-kind ${draft.kind === k ? 'on' : ''}" data-act="kind:${k}" aria-pressed="${draft.kind === k}">
            ${petSvg({ kind: k, color: draft.color, food: 90, fun: 90, clean: 100, energy: 90, mood: 'happy' }, { size: 'small' })}
            <b>${info.name}</b>
          </button>`).join('')}
      </div>
      <div class="adopt-colors" role="radiogroup" aria-label="Kolor">
        ${Object.entries(COLORS).map(([k, [main]]) => `<button class="swatch ${draft.color === k ? 'on' : ''}" style="--c:${main}" data-act="color:${k}" role="radio" aria-checked="${draft.color === k}" aria-label="${k}"></button>`).join('')}
      </div>
      <label class="field"><span>Imię</span><input name="petname" maxlength="16" placeholder="${KINDS[draft.kind].name}" value="${esc(draft.name)}" autocomplete="off"></label>
      ${draft.keep ? '<p class="muted small center">Monety i rzeczy ze sklepu zostają.</p>' : ''}
      <button class="btn btn-primary btn-wide btn-big" data-act="adopt">Adoptuj! 💕</button>
    </main>`, {
    kind: (k) => viewAdopt({ ...draft, kind: k, name: nameNow() }),
    color: (k) => viewAdopt({ ...draft, color: k, name: nameNow() }),
    adopt: () => {
      state.pet = {
        kind: draft.kind,
        color: draft.color,
        name: nameNow().trim() || KINDS[draft.kind].name,
        food: 70, fun: 70, clean: 90, energy: 80,
        coins: 20, love: 0, owned: [], wear: {}, room: 'home', asleep: false,
        gift: dayKey(), updated: Date.now(), born: dayKey(),
        ...draft.keep,
      };
      save();
      viewPet({ hello: true });
    },
  });
  const nameNow = () => document.querySelector('input[name=petname]')?.value ?? draft.name;
}

// ---------------------------------------------------------------------------
// The room

function viewPet(opts = {}) {
  const p = pet();
  if (!p) return viewAdopt();
  catchUp(p);
  let gift = 0;
  if (p.gift !== dayKey()) {
    p.gift = dayKey();
    gift = 10;
    p.coins += gift;
  }
  save();
  const questions = quickQuestions(scopeCourses('all'));
  render(`
    ${topbar(`🐾 ${esc(p.name)}`, '#/games', `<span class="pet-coins" aria-label="Monety">🪙 <b>${p.coins}</b></span>`)}
    <main class="page pet-page">
      <section class="pet-room room-${p.room} ${p.asleep ? 'night' : ''}">
        <div class="pet-love"><span>❤️ Przyjaźń: poziom <b>${level(p.love)}</b></span><i style="--p:${((p.love - 15 * (level(p.love) - 1) ** 2) / (15 * level(p.love) ** 2 - 15 * (level(p.love) - 1) ** 2)) * 100}%"></i></div>
        <div class="pet-wish" hidden></div>
        <div class="pet-stage">${petSvg(p)}</div>
        <div class="pet-zzz" aria-hidden="true">${p.asleep ? '<span>z</span><span>Z</span><span>z</span>' : ''}</div>
        <div class="pet-fx" aria-hidden="true"></div>
      </section>
      <div class="pet-needs">
        ${NEEDS.map(([k, icon, label]) => `<div class="need need-${k}" title="${label}"><span>${icon}</span><i><b style="width:${Math.round(p[k])}%"></b></i></div>`).join('')}
      </div>
      <div class="pet-actions">
        ${p.asleep
          ? '<button class="pet-btn wake" data-act="wake"><span>☀️</span>Obudź</button>'
          : `<button class="pet-btn" data-act="feed"><span>🍎</span>Jedzenie</button>
             <button class="pet-btn" data-act="bath"><span>🛁</span>Kąpiel</button>
             <button class="pet-btn" data-act="play"><span>🎾</span>Zabawa</button>
             <button class="pet-btn" data-act="sleep"><span>💤</span>Spanie</button>
             <button class="pet-btn" data-act="shop"><span>🛍️</span>Sklep</button>
             ${questions.length >= 4 ? '<button class="pet-btn" data-act="quiz"><span>📚</span>Zadanie</button>' : ''}`}
      </div>
      <div class="pet-tray"></div>
      <p class="muted small center pet-tip">${p.asleep ? 'Ciii… śpi. Energia rośnie.' : 'Pogłaszcz mnie palcem! 💕'}</p>
      ${!p.asleep ? '<p class="center"><button class="btn btn-ghost btn-small" data-act="change">Zmień zwierzaczka</button></p>' : ''}
    </main>`, {
    feed: () => tray('feed'),
    shop: () => tray('shop'),
    bath: () => startBath(),
    play: () => startCatch(),
    quiz: () => startQuiz(questions),
    sleep: () => {
      p.asleep = true;
      p.updated = Date.now();
      save();
      tone([392, 330, 262], { type: 'triangle', step: 0.18, length: 0.3, gain: 0.06 });
      viewPet();
    },
    wake: () => {
      catchUp(p);
      p.asleep = false;
      save();
      tone([523, 659, 784], { step: 0.1 });
      viewPet();
    },
    change: () => viewAdopt({ kind: p.kind, color: p.color, name: '', keep: { coins: p.coins, owned: p.owned, love: 0 } }),
  });
  wire(p, { gift, hello: opts.hello });
}

/** Everything alive in the room: eyes follow the finger, stroking, the thought bubble. */
function wire(p, { gift, hello }) {
  const room = document.querySelector('.pet-room');
  const stage = room.querySelector('.pet-stage');
  const svg = stage.querySelector('svg');
  const fx = room.querySelector('.pet-fx');
  const page = room.closest('main');

  const showWish = () => {
    const w = wish(p);
    const el = room.querySelector('.pet-wish');
    el.hidden = !w;
    el.textContent = w ?? '';
  };
  showWish();

  // Eyes look at the finger or the mouse.
  const look = (x, y) => {
    if (p.asleep) return;
    for (const g of svg.querySelectorAll('.pet-eye')) {
      const r = g.querySelector('ellipse').getBoundingClientRect();
      const dx = x - (r.left + r.width / 2);
      const dy = y - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(4, d / 30);
      g.querySelector('.pupil').setAttribute('transform', `translate(${(dx / d) * k} ${(dy / d) * k})`);
    }
  };
  const onMove = (e) => {
    if (!room.isConnected) return removeEventListener('pointermove', onMove);
    look(e.clientX, e.clientY);
  };
  addEventListener('pointermove', onMove);

  // Stroking: hearts while a finger moves over the pet; a tap makes it hop.
  let stroke = null;
  stage.onpointerdown = (e) => {
    if (p.asleep || page.dataset.mode) return;
    stroke = { x: e.clientX, y: e.clientY, moved: 0, last: 0 };
    stage.setPointerCapture?.(e.pointerId);
  };
  stage.onpointermove = (e) => {
    if (!stroke) return;
    stroke.moved += Math.hypot(e.clientX - stroke.x, e.clientY - stroke.y);
    stroke.x = e.clientX;
    stroke.y = e.clientY;
    if (stroke.moved - stroke.last > 50) {
      stroke.last = stroke.moved;
      svg.classList.add('purr');
      float(fx, room, e, ['💕', '💖', '❤️'][Math.floor(Math.random() * 3)]);
      tone([150 + Math.random() * 30], { type: 'triangle', length: 0.18, gain: 0.05 });
      care(p, { fun: 1 }, 1);
      updateNeeds(p);
      showWish();
    }
  };
  stage.onpointerup = () => {
    if (!stroke) return;
    if (stroke.moved < 10) {
      hop(svg);
      tone([660, 880], { step: 0.05, length: 0.1, gain: 0.08 });
      care(p, { fun: 1 }, 0);
      updateNeeds(p);
    }
    stroke = null;
    svg.classList.remove('purr');
  };

  if (gift) {
    float(fx, room, null, `🎁 +${gift} 🪙`, 'big');
    tone([523, 659, 784, 1047], { step: 0.1, length: 0.2 });
    say(`Prezent na dziś: ${gift} monet! 🪙`);
  } else if (hello) {
    hop(svg);
    say(`Cześć! Jestem ${p.name}! 💕`);
  }
}

function say(text) {
  const tip = document.querySelector('.pet-tip');
  if (!tip) return;
  tip.textContent = text;
  tip.classList.remove('flash');
  void tip.offsetWidth;
  tip.classList.add('flash');
}

function hop(svg) {
  svg.classList.remove('hop');
  void svg.getBoundingClientRect();
  svg.classList.add('hop');
}

/** Something rising from a point in the room (or its middle). */
function float(fx, room, e, text, cls = '') {
  const r = room.getBoundingClientRect();
  const el = document.createElement('span');
  el.className = `float ${cls}`;
  el.textContent = text;
  el.style.left = `${e ? e.clientX - r.left : r.width / 2}px`;
  el.style.top = `${e ? e.clientY - r.top : r.height / 3}px`;
  fx.append(el);
  setTimeout(() => el.remove(), 1200);
}

/** Care raises needs and friendship; a new friendship level brings coins. */
function care(p, needs, love) {
  for (const [k, v] of Object.entries(needs)) p[k] = clamp(p[k] + v);
  const before = level(p.love);
  p.love += love;
  save();
  if (level(p.love) > before) {
    p.coins += 10;
    save();
    const room = document.querySelector('.pet-room');
    if (room) {
      room.insertAdjacentHTML('beforeend', `<div class="done-burst" aria-hidden="true">${confetti(16)}</div>`);
      float(room.querySelector('.pet-fx'), room, null, `❤️ Poziom ${level(p.love)}! +10 🪙`, 'big');
    }
    tone([523, 659, 784, 1047, 1319], { step: 0.09, length: 0.25 });
    say(`Jesteśmy coraz większymi przyjaciółmi! Poziom ${level(p.love)}.`);
    updateLove(p);
  }
}

function updateNeeds(p) {
  for (const [k] of NEEDS) {
    const b = document.querySelector(`.need-${k} b`);
    if (b) b.style.width = `${Math.round(p[k])}%`;
  }
  const coins = document.querySelector('.pet-coins b');
  if (coins) coins.textContent = p.coins;
  const svg = document.querySelector('.pet-stage svg');
  if (svg) {
    const m = mood(p);
    svg.classList.remove('mood-happy', 'mood-ok', 'mood-sad');
    svg.classList.add(`mood-${m}`);
    svg.querySelector('.mouth').innerHTML = MOUTHS[m];
    svg.querySelector('.dirt').setAttribute('opacity', Math.max(0, (60 - p.clean) / 60).toFixed(2));
  }
}

function updateLove(p) {
  const el = document.querySelector('.pet-love b');
  if (el) el.textContent = level(p.love);
}

// ---------------------------------------------------------------------------
// Food and the shop: a tray under the room

function tray(kind) {
  const p = pet();
  const el = document.querySelector('.pet-tray');
  if (el.dataset.kind === kind) {
    el.dataset.kind = '';
    el.innerHTML = '';
    return;
  }
  el.dataset.kind = kind;
  if (kind === 'feed') {
    el.innerHTML = `<div class="tray-items">${FOODS.map((f) => `
      <button class="tray-item" data-food="${f.id}" ${f.price > p.coins ? 'disabled' : ''}><span>${foodIcon(f, p)}</span><small>${f.price ? `🪙 ${f.price}` : 'za darmo'}</small></button>`).join('')}</div>`;
    el.onclick = (e) => {
      const b = e.target.closest('[data-food]');
      if (b && !b.disabled) feed(FOODS.find((f) => f.id === b.dataset.food), b);
    };
    return;
  }
  const groups = [['hat', 'Czapki'], ['face', 'Okulary'], ['room', 'Pokoje']];
  el.innerHTML = groups.map(([slot, name]) => `
    <h3>${name}</h3>
    <div class="tray-items">
      ${slot === 'room' ? `<button class="tray-item ${p.room === 'home' ? 'on' : ''}" data-item="home"><span>🏠</span><small>Pokoik</small></button>` : ''}
      ${SHOP.filter((s) => s.slot === slot).map((s) => {
        const owned = p.owned.includes(s.id);
        const on = slot === 'room' ? p.room === s.id : p.wear[slot] === s.id;
        return `<button class="tray-item ${on ? 'on' : ''}" data-item="${s.id}" ${!owned && s.price > p.coins ? 'disabled' : ''}><span>${s.icon}</span><small>${owned ? (on ? 'założone' : (s.name ?? 'twoje')) : `🪙 ${s.price}`}</small></button>`;
      }).join('')}
    </div>`).join('');
  el.onclick = (e) => {
    const b = e.target.closest('[data-item]');
    if (!b || b.disabled) return;
    const id = b.dataset.item;
    if (id === 'home') p.room = 'home';
    else {
      const s = shopItem(id);
      if (!p.owned.includes(id)) {
        p.coins -= s.price;
        p.owned.push(id);
        tone([784, 988, 1319], { step: 0.07 });
      }
      if (s.slot === 'room') p.room = p.room === id ? 'home' : id;
      else p.wear[s.slot] = p.wear[s.slot] === id ? null : id;
    }
    save();
    viewPet();
    tray('shop');
  };
}

function feed(f, button) {
  const p = pet();
  const room = document.querySelector('.pet-room');
  const svg = room.querySelector('.pet-stage svg');
  if (p.food >= 95) {
    svg.classList.remove('nope');
    void svg.getBoundingClientRect();
    svg.classList.add('nope');
    say('Brzuszek pełny! Może później 😊');
    return;
  }
  if (document.querySelector('.flying-food')) return;
  p.coins -= f.price;
  // The food flies from the tray to the mouth.
  const from = button.getBoundingClientRect();
  const mouth = svg.querySelector('.mouth-open').getBoundingClientRect();
  const el = document.createElement('span');
  el.className = 'flying-food';
  el.textContent = foodIcon(f, p);
  el.style.left = `${from.left + from.width / 2}px`;
  el.style.top = `${from.top + from.height / 2}px`;
  el.style.setProperty('--dx', `${mouth.left + mouth.width / 2 - (from.left + from.width / 2)}px`);
  el.style.setProperty('--dy', `${mouth.top + mouth.height / 2 - (from.top + from.height / 2)}px`);
  document.body.append(el);
  svg.classList.add('eating');
  setTimeout(() => el.remove(), 600);
  let chews = 0;
  const chew = () => {
    if (!svg.isConnected) return;
    tone([200 + Math.random() * 80], { type: 'square', length: 0.06, gain: 0.04 });
    svg.classList.toggle('chew');
    if (++chews < 6) return setTimeout(chew, 160);
    svg.classList.remove('eating', 'chew');
    care(p, { food: f.food, fun: f.fun }, 2);
    float(room.querySelector('.pet-fx'), room, null, 'Mniam! 😋');
    updateNeeds(p);
    const w = wish(p);
    const bubble = room.querySelector('.pet-wish');
    bubble.hidden = !w;
    bubble.textContent = w ?? '';
    document.querySelectorAll('[data-food]').forEach((b) => { b.disabled = FOODS.find((x) => x.id === b.dataset.food).price > p.coins; });
  };
  setTimeout(chew, 550);
}

// ---------------------------------------------------------------------------
// Bath: rub the pet with the sponge, then rinse

function startBath() {
  const p = pet();
  const page = document.querySelector('.pet-page');
  const room = page.querySelector('.pet-room');
  const stage = room.querySelector('.pet-stage');
  const fx = room.querySelector('.pet-fx');
  page.dataset.mode = 'bath';
  room.classList.add('bath');
  document.querySelector('.pet-tray').innerHTML = '<p class="center"><b>Pocieraj zwierzaczka gąbką 🧽</b></p><button class="btn btn-primary btn-wide" data-rinse disabled>Spłucz 🚿</button>';
  const rinse = document.querySelector('[data-rinse]');
  say('Kąpiel! Pocieraj palcem po zwierzaczku. 🫧');
  const sponge = Object.assign(document.createElement('span'), { className: 'sponge', textContent: '🧽' });
  room.append(sponge);
  let rubbing = false;
  let last = null;
  let travelled = 0;
  room.onpointerdown = (e) => {
    rubbing = true;
    last = { x: e.clientX, y: e.clientY };
  };
  room.onpointerup = () => { rubbing = false; };
  room.onpointermove = (e) => {
    const r = room.getBoundingClientRect();
    sponge.style.left = `${e.clientX - r.left}px`;
    sponge.style.top = `${e.clientY - r.top}px`;
    if (!rubbing) return;
    const s = stage.getBoundingClientRect();
    const over = e.clientX > s.left && e.clientX < s.right && e.clientY > s.top && e.clientY < s.bottom;
    travelled += Math.hypot(e.clientX - last.x, e.clientY - last.y);
    last = { x: e.clientX, y: e.clientY };
    if (!over || travelled < 25) return;
    travelled = 0;
    const b = Object.assign(document.createElement('span'), { className: 'bubble', textContent: '🫧' });
    b.style.left = `${e.clientX - r.left + (Math.random() * 30 - 15)}px`;
    b.style.top = `${e.clientY - r.top + (Math.random() * 30 - 15)}px`;
    fx.append(b);
    tone([900 + Math.random() * 600], { length: 0.05, gain: 0.03 });
    p.clean = clamp(p.clean + 4);
    updateNeeds(p);
    if (p.clean >= 100 && rinse.disabled) {
      rinse.disabled = false;
      say('Czyściutko! Teraz spłucz pianę. ✨');
    }
  };
  rinse.onclick = () => {
    room.classList.add('rinse');
    tone([1200, 900, 700, 500], { type: 'triangle', step: 0.08, gain: 0.04 });
    setTimeout(() => {
      fx.innerHTML = '';
      sponge.remove();
      room.classList.remove('bath', 'rinse');
      room.onpointerdown = room.onpointerup = room.onpointermove = null;
      delete page.dataset.mode;
      care(p, { clean: 100, fun: 8 }, 3);
      viewPet();
      say(`${p.name} aż lśni! ✨`);
    }, 900);
  };
}

// ---------------------------------------------------------------------------
// Catch the treats: the pet runs under falling food. Coins for each one caught.

function startCatch() {
  const p = pet();
  if (p.energy < 15) {
    say('Za mało energii na zabawę. Może drzemka? 💤');
    return;
  }
  const page = document.querySelector('.pet-page');
  page.dataset.mode = 'catch';
  const host = document.querySelector('#app');
  host.insertAdjacentHTML('beforeend', `
    <div class="catch-game">
      <header class="game-top"><b>🎾 Łap smakołyki!</b><span class="game-stats">🪙 <b class="caught">0</b> · <span class="left">${CATCH_SECONDS}</span> s</span></header>
      <div class="catch-sky">
        <div class="catch-pet">${petSvg({ ...p, mood: 'happy' }, { size: 'small' })}</div>
      </div>
      <p class="muted small center">Przesuwaj palcem, żeby łapać. Uwaga na kamienie! 🪨</p>
    </div>`);
  const game = host.querySelector('.catch-game');
  const sky = game.querySelector('.catch-sky');
  const catcher = game.querySelector('.catch-pet');
  let x = 0.5; // 0..1 across the sky
  let caught = 0;
  let left = CATCH_SECONDS;
  let stunned = 0;
  const drops = [];
  const move = (clientX) => {
    const r = sky.getBoundingClientRect();
    x = Math.max(0.08, Math.min(0.92, (clientX - r.left) / r.width));
  };
  sky.onpointerdown = (e) => move(e.clientX);
  sky.onpointermove = (e) => move(e.clientX);
  const onKey = (e) => {
    if (!game.isConnected) return removeEventListener('keydown', onKey);
    if (e.key === 'ArrowLeft') x = Math.max(0.08, x - 0.08);
    if (e.key === 'ArrowRight') x = Math.min(0.92, x + 0.08);
  };
  addEventListener('keydown', onKey);
  const TREATS = ['🍎', '🍪', '🍓', foodIcon(FOODS[3], p), '⭐'];
  let spawnIn = 0;
  let last = performance.now();
  const frame = (t) => {
    if (!game.isConnected) return;
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    left -= dt;
    stunned = Math.max(0, stunned - dt);
    const speed = 0.35 + (1 - left / CATCH_SECONDS) * 0.35; // skies per second
    spawnIn -= dt;
    if (spawnIn <= 0 && left > 1) {
      spawnIn = 0.55 + Math.random() * 0.45;
      const rock = Math.random() < 0.18;
      const el = Object.assign(document.createElement('span'), { className: 'drop-item', textContent: rock ? '🪨' : TREATS[Math.floor(Math.random() * TREATS.length)] });
      sky.append(el);
      drops.push({ el, x: 0.1 + Math.random() * 0.8, y: -0.05, rock, star: el.textContent === '⭐' });
    }
    for (const d of [...drops]) {
      d.y += speed * dt;
      d.el.style.left = `${d.x * 100}%`;
      d.el.style.top = `${d.y * 100}%`;
      const near = d.y > 0.78 && d.y < 0.95 && Math.abs(d.x - x) < 0.12;
      if (near && !stunned) {
        d.el.remove();
        drops.splice(drops.indexOf(d), 1);
        if (d.rock) {
          stunned = 1;
          catcher.classList.add('bonk');
          setTimeout(() => catcher.classList.remove('bonk'), 600);
          tone([160, 120], { type: 'sawtooth', gain: 0.05 });
          navigator.vibrate?.(60);
        } else {
          const n = d.star ? 3 : 1;
          caught += n;
          tone([660 * (d.star ? 1.5 : 1), 990 * (d.star ? 1.5 : 1)], { step: 0.05, length: 0.1, gain: 0.07 });
          popup2(sky, d.x, `+${n}`);
          catcher.classList.remove('gulp');
          void catcher.offsetWidth;
          catcher.classList.add('gulp');
        }
      } else if (d.y > 1.05) {
        d.el.remove();
        drops.splice(drops.indexOf(d), 1);
      }
    }
    catcher.style.left = `${x * 100}%`;
    catcher.classList.toggle('stunned', stunned > 0);
    game.querySelector('.caught').textContent = caught;
    game.querySelector('.left').textContent = Math.max(0, Math.ceil(left));
    if (left > 0) return requestAnimationFrame(frame);
    end();
  };
  const end = () => {
    p.coins += caught;
    care(p, { fun: 25, energy: -15, food: -5 }, 4);
    save();
    tone([523, 659, 784, 1047], { step: 0.1, length: 0.2 });
    game.innerHTML = `
      <section class="hero-card game-result catch-done">
        <div class="done-burst" aria-hidden="true">${confetti(14)}</div>
        <p class="hero-kicker">🎾 Łap smakołyki</p>
        <h2>Super zabawa!</h2>
        <div class="catch-pet-big">${petSvg({ ...p, mood: 'happy' })}</div>
        <p class="game-score"><b>+${caught}</b> 🪙</p>
        <p>${esc(p.name)}: ale radość! 💖</p>
      </section>
      <div class="row-btns">
        <button class="btn btn-ghost" data-back>Do pokoju</button>
        <button class="btn btn-primary" data-again>Jeszcze raz</button>
      </div>`;
    game.querySelector('[data-back]').onclick = () => {
      game.remove();
      viewPet();
    };
    game.querySelector('[data-again]').onclick = () => {
      game.remove();
      viewPet();
      startCatch();
    };
  };
  requestAnimationFrame((t) => {
    last = t;
    frame(t);
  });
}

function popup2(sky, x, text) {
  const el = Object.assign(document.createElement('span'), { className: 'pop-points', textContent: text });
  el.style.left = `${x * 100}%`;
  el.style.top = '72%';
  sky.append(el);
  setTimeout(() => el.remove(), 900);
}

// ---------------------------------------------------------------------------
// A question from the student's own tasks, for coins

function startQuiz(questions) {
  const p = pet();
  const el = document.querySelector('.pet-tray');
  el.dataset.kind = 'quiz';
  const q = questions[Math.floor(Math.random() * questions.length)];
  el.innerHTML = `
    <div class="pet-quiz">
      <p class="muted small">Dobra odpowiedź: 🪙 8</p>
      <div class="game-q"></div>
      <div class="options game-options"></div>
    </div>`;
  ask(el, q, 0, ({ ok }) => {
    if (ok) {
      p.coins += 8;
      care(p, { fun: 5 }, 2);
      tone([523, 784, 1047], { step: 0.08 });
      say('Brawo! +8 monet 🪙');
    } else {
      p.coins += 1;
      say(`Prawie! Dobra odpowiedź: ${q.options[q.answer]}. Za próbę 1 moneta.`);
    }
    save();
    updateNeeds(p);
    later(el, () => startQuiz(questions), ok ? 900 : 2200);
  });
}
