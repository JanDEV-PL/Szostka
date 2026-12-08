// "Zwierzaczek": a pet to look after, room by room. Kitchen (drag food to its mouth),
// bathroom (rub, then shower), bedroom (lights out), playroom (mini-games for coins) and a
// wardrobe (colours, eyes, ears, hats, wallpapers). Needs drop slowly with real time, never
// below a little, and the pet never dies: at worst it is sad until someone comes back.
// Learning feeds it: right answers in lessons bring coins and knowledge, knowledge makes the
// pet grow through stages, and each stage opens new food and clothes. One of its needs is
// learning itself, so a day without a lesson shows on its face.

import { state, save } from './store.js';
import { render, topbar } from './ui.js';
import { esc, dayKey, plural } from './util.js';
import { confetti } from './lesson.js';
import { decorSvg, fixturesHtml } from './furniture.js';
import { tone, later, ask, scopeCourses, quickQuestions } from './games.js';

export const petRoutes = [[/^#\/pet$/, () => viewPet()]];

export const KINDS = {
  blob: { name: 'Kuleczka', snack: '🍬' },
  cat: { name: 'Kotek', snack: '🐟' },
  bunny: { name: 'Króliczek', snack: '🥬' },
  bear: { name: 'Miś', snack: '🍯' },
  dog: { name: 'Piesek', snack: '🦴' },
  fox: { name: 'Lisek', snack: '🍇' },
  dragon: { name: 'Smoczek', snack: '🌶️' },
};
// main, light, dark, name
const COLORS = {
  peach: ['#ffb38a', '#ffe6d6', '#e0784c', 'Brzoskwinia'],
  pink: ['#ffa8c5', '#ffe6ef', '#de5f8c', 'Róż'],
  lilac: ['#c6b0ff', '#f0eaff', '#8662dd', 'Liliowy'],
  sky: ['#9dd2ff', '#e4f3ff', '#4a92d6', 'Błękit'],
  mint: ['#98e4c0', '#e3fbef', '#38a97a', 'Mięta'],
  lemon: ['#ffe07a', '#fff7d4', '#d2a116', 'Cytryna'],
  cream: ['#f3dcb6', '#fff7ea', '#c3955a', 'Krem'],
  choco: ['#b08a72', '#eedfd3', '#77523f', 'Czekolada'],
  gray: ['#c9cdd8', '#f3f4f8', '#868da0', 'Szary'],
};
const EYES = {
  brown: ['#8a5a36', 'Brązowe'],
  blue: ['#3d8bfd', 'Niebieskie'],
  green: ['#21a46b', 'Zielone'],
  violet: ['#8b5cf6', 'Fioletowe'],
  pink: ['#ec4899', 'Różowe'],
  black: ['#3a2b3f', 'Czarne'],
};
const FOODS = [
  { id: 'apple', icon: '🍎', name: 'Jabłko', price: 0, food: 12, fun: 0 },
  { id: 'carrot', icon: '🥕', name: 'Marchewka', price: 0, food: 12, fun: 0 },
  { id: 'banana', icon: '🍌', name: 'Banan', price: 1, food: 16, fun: 2 },
  { id: 'cookie', icon: '🍪', name: 'Ciastko', price: 2, food: 18, fun: 6 },
  { id: 'snack', icon: null, name: 'Ulubiony przysmak', price: 3, food: 30, fun: 10 }, // the kind's favourite
  { id: 'icecream', icon: '🍦', name: 'Lody', price: 3, food: 14, fun: 16, stage: 2 },
  { id: 'pizza', icon: '🍕', name: 'Pizza', price: 4, food: 38, fun: 8, stage: 3 },
  { id: 'cake', icon: '🍰', name: 'Tort', price: 5, food: 30, fun: 18, stage: 4 },
];
// Everything for sale. Drawn items (draw: true) are SVG made for the pet's shape; the rest
// are emoji. stage: the growth stage that opens it. Prices make the best things goals for weeks.
const SHOP = [
  { id: 'bow', icon: '🎀', slot: 'hat', price: 40 },
  { id: 'flower', icon: '🌸', slot: 'hat', price: 40 },
  { id: 'cap', icon: '🧢', slot: 'hat', price: 80, stage: 2 },
  { id: 'sunhat', icon: '👒', slot: 'hat', price: 120, stage: 2 },
  { id: 'helmet', icon: '⛑️', slot: 'hat', price: 150, stage: 3 },
  { id: 'tophat', icon: '🎩', slot: 'hat', price: 250, stage: 3 },
  { id: 'grad', icon: '🎓', slot: 'hat', price: 400, stage: 4 },
  { id: 'horns', icon: '😈', slot: 'hat', price: 600, stage: 4, draw: true, name: 'Różki' },
  { id: 'halo', icon: '😇', slot: 'hat', price: 900, stage: 5, draw: true, name: 'Aureola' },
  { id: 'crown', icon: '👑', slot: 'hat', price: 2000, stage: 6 },
  { id: 'glasses', icon: '👓', slot: 'face', price: 50, draw: true },
  { id: 'shades', icon: '🕶️', slot: 'face', price: 150, stage: 2, draw: true },
  { id: 'monocle', icon: '🧐', slot: 'face', price: 300, stage: 3, draw: true, name: 'Monokl' },
  { id: 'heartglasses', icon: '😍', slot: 'face', price: 450, stage: 4, draw: true, name: 'Serduszka' },
  { id: 'starglasses', icon: '🤩', slot: 'face', price: 700, stage: 5, draw: true, name: 'Gwiazdki' },
  { id: 'bowtie', icon: '🤵', slot: 'neck', price: 60, draw: true, name: 'Muszka' },
  { id: 'scarf', icon: '🧣', slot: 'neck', price: 120, stage: 2, draw: true, name: 'Szalik' },
  { id: 'medal', icon: '🥇', slot: 'neck', price: 500, stage: 4, draw: true, name: 'Medal' },
  { id: 'chain', icon: '📿', slot: 'neck', price: 1200, stage: 6, draw: true, name: 'Złoty łańcuch' },
  { id: 'cape', icon: '🦸', slot: 'back', price: 350, stage: 3, draw: true, name: 'Peleryna' },
  { id: 'butterfly', icon: '🦋', slot: 'back', price: 800, stage: 4, draw: true, name: 'Motyle skrzydła' },
  { id: 'batwings', icon: '🦇', slot: 'back', price: 900, stage: 5, draw: true, name: 'Skrzydła nietoperza' },
  { id: 'wings', icon: '🕊️', slot: 'back', price: 1500, stage: 6, draw: true, name: 'Skrzydła anioła' },
  { id: 'sparkle', icon: '✨', slot: 'aura', price: 1000, stage: 5, draw: true, name: 'Iskierki' },
  { id: 'rainbow', icon: '🌈', slot: 'aura', price: 3000, stage: 6, draw: true, name: 'Tęczowa aura' },
  { id: 'dots', icon: '⚪', slot: 'wall', price: 60, name: 'Kropki' },
  { id: 'stripes', icon: '〰️', slot: 'wall', price: 100, name: 'Paski', stage: 2 },
  { id: 'checks', icon: '🔲', slot: 'wall', price: 150, name: 'Kratka', stage: 2 },
  { id: 'stars', icon: '⭐', slot: 'wall', price: 250, name: 'Gwiazdki', stage: 3 },
  { id: 'hearts', icon: '💗', slot: 'wall', price: 350, name: 'Serduszka', stage: 4 },
  { id: 'clouds', icon: '☁️', slot: 'wall', price: 500, name: 'Chmurki', stage: 4 },
  { id: 'galaxy', icon: '🌌', slot: 'wall', price: 1200, name: 'Kosmos', stage: 5 },
  { id: 'sunset', icon: '🌅', slot: 'wall', price: 2000, name: 'Zachód słońca', stage: 6 },
  { id: 'plant', icon: '🪴', slot: 'decor', price: 80, name: 'Kwiatek' },
  { id: 'teddy', icon: '🧸', slot: 'decor', price: 120, name: 'Miś' },
  { id: 'sofa', icon: '🛋️', slot: 'decor', price: 200, name: 'Kanapa', stage: 2 },
  { id: 'guitar', icon: '🎸', slot: 'decor', price: 300, name: 'Gitara', stage: 3 },
  { id: 'globe', icon: '🌍', slot: 'decor', price: 350, name: 'Globus', stage: 3 },
  { id: 'aquarium', icon: '🐠', slot: 'decor', price: 500, name: 'Akwarium', stage: 4 },
  { id: 'console', icon: '🎮', slot: 'decor', price: 600, name: 'Konsola', stage: 4 },
  { id: 'telescope', icon: '🔭', slot: 'decor', price: 900, name: 'Teleskop', stage: 5 },
  { id: 'piano', icon: '🎹', slot: 'decor', price: 1100, name: 'Pianino', stage: 5 },
  { id: 'trophy', icon: '🏆', slot: 'decor', price: 1500, name: 'Puchar', stage: 6 },
  { id: 'castle', icon: '🏰', slot: 'decor', price: 2500, name: 'Zamek', stage: 6 },
];
const SLOTS = [
  ['hat', 'Na głowę'], ['face', 'Okulary'], ['neck', 'Na szyję'], ['back', 'Na plecy'], ['aura', 'Aura'],
  ['wall', 'Tapeta'], ['decor', 'Ozdoby pokoju (do 4 naraz)'],
];
const MAX_DECOR = 4;
// Growth: knowledge from learning moves the pet through these stages. Each one is a little
// bigger and opens the food and clothes marked with its number.
const STAGES = [
  { at: 0, name: 'Maluszek', icon: '🥚', scale: 0.74 },
  { at: 30, name: 'Brzdąc', icon: '🌱', scale: 0.8 },
  { at: 100, name: 'Uczniak', icon: '✏️', scale: 0.87 },
  { at: 250, name: 'Bystrzak', icon: '💡', scale: 0.93 },
  { at: 500, name: 'Mądrala', icon: '📚', scale: 0.98 },
  { at: 900, name: 'Profesor', icon: '🎓', scale: 1.03 },
];
// What learning brings: per right answer in a lesson and per finished lesson.
const STUDY = { coinsPerRight: 2, coinsPerLesson: 10, wisdomPerRight: 1, wisdomPerLesson: 5, brainPerRight: 4, brainPerLesson: 10, firstCoinsMax: 150 };
const STAGE_COINS = 50;
const ROOMS = {
  kitchen: { icon: '🍽️', name: 'Kuchnia' },
  bath: { icon: '🛁', name: 'Łazienka' },
  bed: { icon: '🛏️', name: 'Sypialnia' },
  play: { icon: '🎮', name: 'Zabawa' },
  closet: { icon: '👗', name: 'Szafa' },
};
const ROOM_IDS = Object.keys(ROOMS);
// Needs lost per hour; asleep the pet gets its energy back.
const PER_HOUR = { food: 5, fun: 4, clean: 3, energy: 4, brain: 2 };
const SLEEP_PER_HOUR = 15;
const FLOOR = 5;
const NEEDS = [
  ['food', '🍗', 'Jedzenie'],
  ['fun', '💖', 'Radość'],
  ['clean', '🫧', 'Czystość'],
  ['energy', '⚡', 'Energia'],
  ['brain', '📚', 'Nauka'],
];
const CATCH_SECONDS = 30;
const BALLOON_SECONDS = 25;

const pet = () => state.pet;
const clamp = (v) => Math.max(FLOOR, Math.min(100, v));
const level = (love) => 1 + Math.floor(Math.sqrt(love / 15));
const levelProgress = (love) => {
  const l = level(love);
  return (love - 15 * (l - 1) ** 2) / (15 * l ** 2 - 15 * (l - 1) ** 2);
};
/** Growth stage, counted from 1. */
export const stageOf = (p) => STAGES.reduce((n, s, i) => ((p.wisdom ?? 0) >= s.at ? i + 1 : n), 1);
const stageInfo = (p) => STAGES[stageOf(p) - 1];
const locked = (p, thing) => (thing.stage ?? 1) > stageOf(p);

/** All the learning so far: right answers and finished lessons. */
function studyTotals() {
  const right = Object.values(state.log).reduce((n, d) => n + (d.correct || 0), 0);
  return { right, lessons: state.history.length };
}

/** What the learning since the last visit brings the pet: { right, lessons, coins, wisdom }. */
export function pendingStudy(p) {
  if (!p) return null;
  const now = studyTotals();
  const seen = p.study ?? { right: 0, lessons: 0 };
  const right = Math.max(0, now.right - seen.right);
  const lessons = Math.max(0, now.lessons - seen.lessons);
  let coins = right * STUDY.coinsPerRight + lessons * STUDY.coinsPerLesson;
  // A pet adopted before this existed gets the learning done till then, but not a fortune.
  if (!p.study) coins = Math.min(coins, STUDY.firstCoinsMax);
  return { right, lessons, coins, wisdom: right * STUDY.wisdomPerRight + lessons * STUDY.wisdomPerLesson };
}

/** Coins won in the games, at most GAME_COINS_PER_DAY a day. Returns what was paid. */
const GAME_COINS_PER_DAY = 150;
export function payPet(coins) {
  const p = state.pet;
  if (!p || coins <= 0) return 0;
  if (p.gameCoins?.day !== dayKey()) p.gameCoins = { day: dayKey(), n: 0 };
  const paid = Math.min(coins, GAME_COINS_PER_DAY - p.gameCoins.n);
  p.gameCoins.n += paid;
  p.coins += paid;
  save();
  return paid;
}

/** Pays out the learning since the last visit. Returns what it brought and any new stage. */
function collectStudy(p) {
  const got = pendingStudy(p);
  p.study = studyTotals();
  if (!got.coins && !got.wisdom) return null;
  const before = stageOf(p);
  p.coins += got.coins;
  p.wisdom = (p.wisdom ?? 0) + got.wisdom;
  p.brain = clamp(p.brain + got.right * STUDY.brainPerRight + got.lessons * STUDY.brainPerLesson);
  const grew = stageOf(p) > before;
  if (grew) p.coins += STAGE_COINS;
  return { ...got, grew };
}

/** Pets from the first version had fewer settings. */
function fill(p) {
  if (!KINDS[p.kind]) p.kind = 'blob';
  if (!COLORS[p.color]) p.color = 'peach';
  if (!EYES[p.eyes]) p.eyes = 'brown';
  if (!ROOMS[p.tab]) p.tab = 'kitchen';
  p.wall ??= null;
  p.foodAt ??= 0;
  p.wear ??= {};
  p.owned ??= [];
  p.wisdom ??= 0;
  p.decor ??= [];
  p.brain ??= 60;
  return p;
}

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
  const avg = NEEDS.reduce((s, [k]) => s + p[k], 0) / NEEDS.length;
  return avg >= 65 ? 'happy' : avg >= 38 ? 'ok' : 'sad';
}

/** The need to show in a thought bubble, if one is low. */
function wish(p) {
  if (p.asleep) return null;
  const low = NEEDS.map(([k]) => [k, p[k]]).filter(([, v]) => v < 35).sort((a, b) => a[1] - b[1])[0];
  return low ? { food: '🍎', fun: '🎈', clean: '🛁', energy: '💤', brain: '📚' }[low[0]] : null;
}

// ---------------------------------------------------------------------------
// The pet, drawn: one soft round body, big shiny eyes low on the face, a tiny mouth.

let uid = 0;
const mirror = (svg) => `${svg}<g transform="translate(240 0) scale(-1 1)">${svg}</g>`;
const BODY = 'M120 46 C182 46 214 98 214 152 C214 202 176 228 120 228 C64 228 26 202 26 152 C26 98 58 46 120 46 Z';

function ears(kind, [main, light, dark]) {
  const line = `stroke="${dark}" stroke-width="3" stroke-opacity="0.45" stroke-linejoin="round"`;
  switch (kind) {
    case 'cat': return mirror(`<path d="M52 104 Q46 42 72 30 Q92 42 110 66 Z" fill="${main}" ${line}/><path d="M64 88 Q64 52 76 46 Q88 56 98 68 Z" fill="#ffc2d4"/>`);
    case 'fox': return mirror(`<path d="M46 108 Q38 34 68 20 Q94 40 112 66 Z" fill="${main}" ${line}/><path d="M60 40 Q62 26 68 20 Q78 26 84 32 Z" fill="${dark}"/><path d="M60 92 Q58 56 72 42 Q86 54 98 68 Z" fill="${light}"/>`);
    case 'bunny': return mirror(`<g class="ear"><ellipse cx="84" cy="34" rx="17" ry="44" transform="rotate(-14 84 76)" fill="${main}" ${line}/><ellipse cx="84" cy="38" rx="8" ry="31" transform="rotate(-14 84 76)" fill="#ffc2d4"/></g>`);
    case 'bear': return mirror(`<circle cx="62" cy="70" r="25" fill="${main}" ${line}/><circle cx="62" cy="70" r="13" fill="${light}"/>`);
    case 'dragon': return mirror('<path d="M84 66 Q80 36 90 24 Q100 40 102 62 Z" fill="#ffe27a" stroke="#d2a116" stroke-width="2.5" stroke-linejoin="round"/>');
    case 'blob': return '<path d="M120 50 Q117 32 122 20" stroke="#4caf7a" stroke-width="5" fill="none" stroke-linecap="round"/><ellipse cx="108" cy="22" rx="13" ry="7" transform="rotate(-25 108 22)" fill="#7bd69c"/><ellipse cx="134" cy="18" rx="13" ry="7" transform="rotate(25 134 18)" fill="#7bd69c"/>';
    default: return '';
  }
}
// Floppy ears hang over the sides, so they are drawn on top of the body.
const frontEars = (kind, [, , dark]) => (kind === 'dog'
  ? mirror(`<path class="ear" d="M52 92 Q18 104 26 162 Q40 176 54 150 Q62 118 66 94 Z" fill="${dark}"/>`)
  : '');

function tail(kind, [main, light, dark]) {
  const line = `stroke="${dark}" stroke-width="3" stroke-opacity="0.45"`;
  switch (kind) {
    case 'cat': return `<path class="tail" d="M188 206 Q232 200 222 148" stroke="${main}" stroke-width="16" fill="none" stroke-linecap="round"/>`;
    case 'dog': return `<ellipse class="tail wag" cx="206" cy="196" rx="10" ry="22" transform="rotate(45 206 196)" fill="${main}" ${line}/>`;
    case 'bunny': return `<circle class="tail" cx="208" cy="208" r="16" fill="#fff" ${line}/>`;
    case 'bear': return `<circle class="tail" cx="206" cy="210" r="11" fill="${main}" ${line}/>`;
    case 'fox': return `<g class="tail wag"><ellipse cx="212" cy="180" rx="22" ry="40" transform="rotate(38 212 180)" fill="${main}" ${line}/><ellipse cx="228" cy="152" rx="11" ry="14" transform="rotate(38 228 152)" fill="${light}"/></g>`;
    case 'dragon': return `<path d="M30 150 Q-2 120 16 96 Q34 118 50 128 Z" fill="${dark}" opacity="0.75"/><path d="M210 150 Q242 120 224 96 Q206 118 190 128 Z" fill="${dark}" opacity="0.75"/><path class="tail" d="M186 208 Q228 214 228 178" stroke="${main}" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M220 182 L230 160 L238 184 Z" fill="#ffe27a"/>`;
    default: return '';
  }
}

const heart = (x, y, r) => `M${x} ${y + r * 0.9} C${x - r * 1.6} ${y - r * 0.1} ${x - r * 0.9} ${y - r * 1.3} ${x} ${y - r * 0.45} C${x + r * 0.9} ${y - r * 1.3} ${x + r * 1.6} ${y - r * 0.1} ${x} ${y + r * 0.9} Z`;
const star = (x, y, r) => Array.from({ length: 10 }, (_, i) => {
  const a = (Math.PI / 5) * i - Math.PI / 2;
  const d = i % 2 ? r * 0.45 : r;
  return `${(x + d * Math.cos(a)).toFixed(1)},${(y + d * Math.sin(a)).toFixed(1)}`;
}).join(' ');

/** Glasses drawn round the pet's own eyes (an emoji would never sit on them). */
function glassesSvg(kind) {
  if (kind === 'monocle') {
    return `
    <g class="wear-face wear-monocle">
      <circle cx="150" cy="138" r="25" fill="#fff" opacity="0.15"/>
      <circle cx="150" cy="138" r="25" fill="none" stroke="#c99a2e" stroke-width="5"/>
      <path d="M172 150 Q186 176 176 206" stroke="#c99a2e" stroke-width="2.5" fill="none" stroke-dasharray="4 3"/>
    </g>`;
  }
  if (kind === 'heartglasses' || kind === 'starglasses') {
    const hearts = kind === 'heartglasses';
    const lens = (x) => (hearts
      ? `<path d="${heart(x, 138, 27)}" fill="#fb7185" fill-opacity="0.55" stroke="#e11d48" stroke-width="4.5" stroke-linejoin="round"/>`
      : `<polygon points="${star(x, 139, 33)}" fill="#fde047" fill-opacity="0.55" stroke="#ca8a04" stroke-width="4" stroke-linejoin="round"/>`);
    const c = hearts ? '#e11d48' : '#ca8a04';
    return `
    <g class="wear-face wear-${kind}">
      <path d="M38 128 L62 132 M178 132 L202 128" stroke="${c}" stroke-width="4" stroke-linecap="round"/>
      ${lens(90)}${lens(150)}
      <path d="M114 134 Q120 128 126 134" stroke="${c}" stroke-width="4.5" fill="none" stroke-linecap="round"/>
    </g>`;
  }
  const shades = kind === 'shades';
  const frame = shades ? '#1d1424' : '#5b3a4f';
  const lens = (x) => shades
    ? `<rect x="${x - 25}" y="117" width="50" height="40" rx="15" fill="#1d1424" opacity="0.9"/><path d="M${x - 15} 127 L${x - 4} 124" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity="0.55"/>`
    : `<circle cx="${x}" cy="138" r="26" fill="#fff" opacity="0.16"/>`;
  const rim = (x) => (shades
    ? `<rect x="${x - 25}" y="117" width="50" height="40" rx="15" fill="none" stroke="${frame}" stroke-width="4.5"/>`
    : `<circle cx="${x}" cy="138" r="26" fill="none" stroke="${frame}" stroke-width="4.5"/>`);
  return `
    <g class="wear-face wear-${kind}">
      <path d="M38 128 L64 132 M176 132 L202 128" stroke="${frame}" stroke-width="4" stroke-linecap="round"/>
      ${lens(90)}${lens(150)}${rim(90)}${rim(150)}
      <path d="M114 134 Q120 127 126 134" stroke="${frame}" stroke-width="4.5" fill="none" stroke-linecap="round"/>
    </g>`;
}

/** A hat: emoji ones sit on the head, drawn ones are made for it. */
function hatSvg(s, y) {
  if (s.id === 'halo') {
    return `<g class="wear-hat wear-halo"><ellipse cx="120" cy="26" rx="42" ry="11" fill="none" stroke="#fde68a" stroke-width="12" opacity="0.5"/><ellipse cx="120" cy="26" rx="42" ry="11" fill="none" stroke="#facc15" stroke-width="5"/></g>`;
  }
  if (s.id === 'horns') {
    const horn = (x, d) => `<path d="M${x - 11 * d} 66 Q${x - 16 * d} 34 ${x - 4 * d} 18 Q${x + 2 * d} 40 ${x + 12 * d} 60 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="2.5" stroke-linejoin="round"/>`;
    return `<g class="wear-hat wear-horns">${horn(92, 1)}${horn(148, -1)}</g>`;
  }
  return `<text class="wear-hat" x="120" y="${y}" text-anchor="middle" font-size="58">${s.icon}</text>`;
}

/** Things worn round the neck, over the chest. */
function neckSvg(id) {
  if (id === 'bowtie') return '<g class="wear-neck"><path d="M120 184 L96 172 L96 196 Z M120 184 L144 172 L144 196 Z" fill="#e11d48" stroke="#9f1239" stroke-width="2.5" stroke-linejoin="round"/><circle cx="120" cy="184" r="7" fill="#be123c"/></g>';
  if (id === 'scarf') {
    return `<g class="wear-neck"><path d="M66 172 Q120 196 174 172 L176 186 Q120 210 64 186 Z" fill="#38bdf8" stroke="#0369a1" stroke-width="2.5"/>
      <path d="M140 190 L152 230 L136 232 L128 194 Z" fill="#38bdf8" stroke="#0369a1" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M86 182 L90 192 M108 188 L110 198 M132 188 L130 198 M154 182 L150 192" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity="0.8"/></g>`;
  }
  if (id === 'medal') {
    return `<g class="wear-neck"><path d="M100 170 L118 204 M140 170 L122 204" stroke="#2563eb" stroke-width="8" stroke-linecap="round"/>
      <circle cx="120" cy="208" r="15" fill="#fbbf24" stroke="#b45309" stroke-width="3"/><polygon points="${star(120, 208, 8)}" fill="#fff7d6"/></g>`;
  }
  if (id === 'chain') {
    const links = Array.from({ length: 11 }, (_, i) => {
      const t = i / 10;
      const x = 78 + 84 * t;
      const y = 172 + 34 * Math.sin(Math.PI * t);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="none" stroke="#eab308" stroke-width="3"/>`;
    }).join('');
    return `<g class="wear-neck">${links}<path d="${heart(120, 216, 11)}" fill="#facc15" stroke="#a16207" stroke-width="2.5"/></g>`;
  }
  return '';
}

/** Things on the back, drawn behind the body. */
function backSvg(id) {
  if (id === 'cape') return '<g class="wear-back"><path d="M76 108 Q120 96 164 108 L206 228 Q120 244 34 228 Z" fill="#dc2626" stroke="#991b1b" stroke-width="3" stroke-linejoin="round"/></g>';
  // The right wing is the left one mirrored; each flaps round its own root.
  const pair = (left) => `<g class="wing">${left}</g><g transform="translate(240 0) scale(-1 1)"><g class="wing">${left}</g></g>`;
  if (id === 'wings') {
    return `<g class="wear-back wings-flap">${pair('<path d="M66 122 Q-8 108 -24 48 Q6 62 20 68 Q-4 40 2 16 Q32 44 44 60 Q40 30 56 18 Q74 66 80 118 Z" fill="#fff" stroke="#cbd5e1" stroke-width="3" stroke-linejoin="round"/>')}</g>`;
  }
  if (id === 'batwings') {
    return `<g class="wear-back wings-flap">${pair('<path d="M72 116 Q40 60 -22 40 Q-8 62 -4 76 Q-22 80 -18 98 Q-2 94 6 104 Q-4 118 10 128 Q36 112 72 120 Z" fill="#4c1d95" stroke="#2e1065" stroke-width="3" stroke-linejoin="round"/>')}</g>`;
  }
  if (id === 'butterfly') {
    return `<g class="wear-back wings-flap">${pair('<path d="M68 110 Q-24 44 -10 18 Q34 10 72 96 Z" fill="#f472b6" stroke="#be185d" stroke-width="3"/><path d="M68 124 Q-6 146 2 176 Q40 184 70 130 Z" fill="#a78bfa" stroke="#6d28d9" stroke-width="3"/><circle cx="14" cy="40" r="9" fill="#fff" opacity="0.7"/><circle cx="20" cy="160" r="6" fill="#fff" opacity="0.6"/>')}</g>`;
  }
  return '';
}

/** A glow round the whole pet. */
function auraSvg(id) {
  if (id === 'rainbow') {
    return `<g class="wear-aura aura-rainbow"><circle cx="120" cy="136" r="104" fill="none" stroke="url(#rainbow)" stroke-width="12" opacity="0.5"/></g>`;
  }
  if (id === 'sparkle') {
    const spots = [[22, 60], [214, 50], [10, 150], [228, 140], [44, 218], [198, 214], [120, 8]];
    return `<g class="wear-aura aura-sparkle">${spots.map(([x, y], i) => `<polygon class="spark" style="animation-delay:${(i * 0.37).toFixed(2)}s" points="${star(x, y, 11)}" fill="#fde047" stroke="#f59e0b" stroke-width="1.5"/>`).join('')}</g>`;
  }
  return '';
}

/**
 * The pet as SVG. expr: open (default), joy (eyes ^ ^), sleep (eyes closed), eat (mouth open).
 */
export function petSvg(p, { size = '', expr = null } = {}) {
  const id = `pet${++uid}`;
  const [main, light, dark] = COLORS[p.color] ?? COLORS.peach;
  const eye = (EYES[p.eyes] ?? EYES.brown)[0];
  const m = p.asleep ? 'sleep' : (p.mood ?? mood(p));
  const face = expr ?? (m === 'sleep' ? 'sleep' : 'open');
  const animal = p.kind !== 'blob';
  const ink = '#4a2c3d';
  const eyes = [90, 150].map((x) => {
    if (face === 'sleep') return `<path d="M${x - 14} 136 Q${x} 148 ${x + 14} 136" stroke="${ink}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
    if (face === 'joy') return `<path d="M${x - 14} 142 Q${x} 124 ${x + 14} 142" stroke="${ink}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
    return `
      <g class="eye">
        <ellipse cx="${x}" cy="138" rx="18" ry="21" fill="url(#${id}-eye)"/>
        <g class="pupil">
          <circle cx="${x + 6}" cy="129" r="7" fill="#fff"/>
          <circle cx="${x - 6}" cy="147" r="3.2" fill="#fff" opacity="0.9"/>
        </g>
      </g>`;
  }).join('');
  const brows = m === 'sad' && face === 'open'
    ? `<path d="M74 108 L100 100" stroke="${ink}" stroke-width="4" stroke-linecap="round" opacity="0.7"/><path d="M166 108 L140 100" stroke="${ink}" stroke-width="4" stroke-linecap="round" opacity="0.7"/>`
    : '';
  const my = animal ? 162 : 158;
  let mouth;
  if (face === 'eat') mouth = `<ellipse cx="120" cy="${my + 2}" rx="11" ry="10" fill="#a8324f"/><ellipse cx="120" cy="${my + 7}" rx="6" ry="4" fill="#ff8fa3"/>`;
  else if (face === 'sleep') mouth = `<circle cx="120" cy="${my}" r="3.5" fill="${ink}"/>`;
  else if (m === 'sad') mouth = `<path d="M110 ${my + 5} Q120 ${my - 3} 130 ${my + 5}" stroke="${ink}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  else if (m === 'happy' || face === 'joy') mouth = `<path d="M109 ${my - 2} Q120 ${my + 14} 131 ${my - 2} Z" fill="#a8324f" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="120" cy="${my + 6}" rx="5" ry="3" fill="#ff8fa3"/>`;
  else mouth = `<path d="M110 ${my} Q115 ${my + 6} 120 ${my} Q125 ${my + 6} 130 ${my}" stroke="${ink}" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const nose = animal ? `<path d="M114 150 Q120 146 126 150 Q120 157 114 150 Z" fill="${ink}"/>` : '';
  const dirt = Math.max(0, (55 - (p.clean ?? 100)) / 55);
  const hatY = { bunny: 62, cat: 60, fox: 60, bear: 58 }[p.kind] ?? 56;
  const limb = `fill="${main}" stroke="${dark}" stroke-width="3" stroke-opacity="0.45"`;
  return `
    <svg class="pet-svg ${size} mood-${m} kind-${p.kind}" viewBox="0 0 240 244" aria-hidden="true">
      <defs>
        <radialGradient id="${id}-eye" cx="0.5" cy="0.65" r="0.62">
          <stop offset="0" stop-color="${eye}"/><stop offset="0.55" stop-color="${eye}" stop-opacity="0.85"/><stop offset="1" stop-color="#1d1424"/>
        </radialGradient>
        <filter id="${id}-soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>
        <filter id="${id}-blush" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>
        <clipPath id="${id}-body"><path d="${BODY}"/></clipPath>
        ${p.wear?.aura === 'rainbow' ? '<linearGradient id="rainbow" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f43f5e"/><stop offset="0.25" stop-color="#f59e0b"/><stop offset="0.5" stop-color="#22c55e"/><stop offset="0.75" stop-color="#3b82f6"/><stop offset="1" stop-color="#a855f7"/></linearGradient>' : ''}
      </defs>
      ${p.wear?.aura ? auraSvg(p.wear.aura) : ''}
      <ellipse cx="120" cy="236" rx="72" ry="7" fill="rgb(0 0 0 / 0.13)"/>
      <g class="pet-all">
        ${p.wear?.back ? backSvg(p.wear.back) : ''}
        ${tail(p.kind, [main, light, dark])}
        ${ears(p.kind, [main, light, dark])}
        <ellipse cx="34" cy="170" rx="14" ry="22" transform="rotate(-28 34 170)" ${limb}/>
        <ellipse cx="206" cy="170" rx="14" ry="22" transform="rotate(28 206 170)" ${limb}/>
        <path d="${BODY}" ${limb}/>
        <g clip-path="url(#${id}-body)">
          <ellipse cx="160" cy="214" rx="90" ry="40" fill="${dark}" opacity="0.18" filter="url(#${id}-soft)"/>
          <ellipse cx="88" cy="84" rx="42" ry="26" fill="#fff" opacity="0.45" filter="url(#${id}-soft)"/>
          <ellipse cx="120" cy="196" rx="56" ry="34" fill="${light}" opacity="0.9"/>
          <g class="dirt" opacity="${dirt.toFixed(2)}" filter="url(#${id}-blush)">
            <ellipse cx="72" cy="196" rx="14" ry="9" fill="#8d7a6b" opacity="0.5"/>
            <ellipse cx="166" cy="92" rx="10" ry="7" fill="#8d7a6b" opacity="0.45"/>
            <ellipse cx="176" cy="188" rx="9" ry="6" fill="#8d7a6b" opacity="0.45"/>
          </g>
        </g>
        <ellipse cx="86" cy="226" rx="24" ry="12" ${limb}/>
        <ellipse cx="154" cy="226" rx="24" ry="12" ${limb}/>
        ${frontEars(p.kind, [main, light, dark])}
        <g class="face">
          <ellipse cx="64" cy="162" rx="15" ry="9" fill="#ff8fab" opacity="0.55" filter="url(#${id}-blush)"/>
          <ellipse cx="176" cy="162" rx="15" ry="9" fill="#ff8fab" opacity="0.55" filter="url(#${id}-blush)"/>
          ${brows}${eyes}${nose}
          <g class="mouth">${mouth}</g>
        </g>
        ${p.wear?.neck ? neckSvg(p.wear.neck) : ''}
        ${p.wear?.hat && shopItem(p.wear.hat) ? hatSvg(shopItem(p.wear.hat), hatY) : ''}
        ${p.wear?.face ? glassesSvg(p.wear.face) : ''}
      </g>
    </svg>`;
}

const shopItem = (id) => SHOP.find((s) => s.id === id);
const foodIcon = (f, p) => f.icon ?? KINDS[p.kind].snack;

// ---------------------------------------------------------------------------
// Adoption

function viewAdopt(draft = { kind: 'blob', color: 'peach', eyes: 'brown', name: '' }) {
  const nameNow = () => document.querySelector('input[name=petname]')?.value ?? draft.name;
  const preview = { ...draft, food: 90, fun: 90, clean: 100, energy: 90, mood: 'happy' };
  render(`
    ${topbar('🐾 Zwierzaczek', '#/games')}
    <main class="page pet-adopt">
      <div class="adopt-hero">${petSvg(preview)}</div>
      <h2 class="center">Kto zamieszka z tobą?</h2>
      <div class="adopt-kinds">
        ${Object.entries(KINDS).map(([k, info]) => `
          <button class="adopt-kind ${draft.kind === k ? 'on' : ''}" data-act="kind:${k}" aria-pressed="${draft.kind === k}">
            ${petSvg({ ...preview, kind: k }, { size: 'small' })}<b>${info.name}</b>
          </button>`).join('')}
      </div>
      <div class="adopt-colors" role="radiogroup" aria-label="Kolor">
        ${Object.entries(COLORS).map(([k, [c, , , name]]) => `<button class="swatch ${draft.color === k ? 'on' : ''}" style="--c:${c}" data-act="color:${k}" role="radio" aria-checked="${draft.color === k}" aria-label="${name}"></button>`).join('')}
      </div>
      <label class="field"><span>Imię</span><input name="petname" maxlength="16" placeholder="${KINDS[draft.kind].name}" value="${esc(draft.name)}" autocomplete="off"></label>
      <button class="btn btn-primary btn-wide btn-big" data-act="adopt">Adoptuj! 💕</button>
    </main>`, {
    kind: (k) => viewAdopt({ ...draft, kind: k, name: nameNow() }),
    color: (k) => viewAdopt({ ...draft, color: k, name: nameNow() }),
    adopt: () => {
      state.pet = fill({
        kind: draft.kind,
        color: draft.color,
        eyes: draft.eyes,
        name: nameNow().trim() || KINDS[draft.kind].name,
        food: 70, fun: 70, clean: 90, energy: 80,
        coins: 20, love: 0, owned: [], wear: {}, wall: null, tab: 'kitchen', asleep: false,
        gift: dayKey(), updated: Date.now(), born: dayKey(),
      });
      save();
      viewPet({ hello: true });
    },
  });
}

// ---------------------------------------------------------------------------
// The rooms

function viewPet(opts = {}) {
  const p = pet();
  if (!p) return viewAdopt();
  fill(p);
  catchUp(p);
  const study = collectStudy(p);
  let gift = 0;
  if (p.gift !== dayKey()) {
    p.gift = dayKey();
    gift = 10;
    p.coins += gift;
  }
  if (p.asleep) p.tab = 'bed';
  shownFace = null;
  save();
  const goRoom = (r) => {
    p.tab = r;
    save();
    viewPet();
  };
  render(`
    ${topbar(`🐾 ${esc(p.name)}`, '#/games', `<span class="pet-coins" aria-label="Monety">🪙 <b>${p.coins}</b></span>`)}
    <main class="page pet-page">
      <div class="pet-hud">
        <div class="pet-level" title="Poziom przyjaźni" style="--p:${Math.round(levelProgress(p.love) * 100)}%"><b>${level(p.love)}</b></div>
        ${NEEDS.map(([k, icon, label]) => `<div class="gauge need-${k}" title="${label}" style="--v:${Math.round(p[k])}%"><span>${icon}</span></div>`).join('')}
      </div>
      ${growthHtml(p)}
      <section class="pet-room room-${p.tab} ${p.wall ? `wall-${p.wall}` : ''} ${p.asleep ? 'night' : ''}">
        <div class="room-decor" aria-hidden="true"></div>
        ${fixturesHtml(p.tab, p.asleep)}
        ${p.asleep ? '' : '<button class="room-arrow prev" data-act="step:-1" aria-label="Poprzedni pokój">‹</button><button class="room-arrow next" data-act="step:1" aria-label="Następny pokój">›</button>'}
        ${decorHtml(p)}
        <div class="pet-wish" hidden></div>
        <div class="pet-stage" style="--grow:${stageInfo(p).scale}">${petSvg(p)}</div>
        <div class="pet-zzz" aria-hidden="true">${p.asleep ? '<span>z</span><span>Z</span><span>z</span>' : ''}</div>
        <div class="pet-fx" aria-hidden="true"></div>
      </section>
      <div class="room-bar">${barHtml(p)}</div>
      <p class="pet-tip" aria-live="polite">${p.asleep ? 'Ciii… śpi. Energia rośnie.' : roomTip(p)}</p>
      <nav class="pet-tabs">
        ${ROOM_IDS.map((r) => `<button class="${p.tab === r ? 'on' : ''}" data-act="room:${r}" ${p.asleep && r !== 'bed' ? 'disabled' : ''}><span>${ROOMS[r].icon}</span>${ROOMS[r].name}</button>`).join('')}
      </nav>
    </main>`, {
    room: goRoom,
    step: (d) => goRoom(ROOM_IDS[(ROOM_IDS.indexOf(p.tab) + Number(d) + ROOM_IDS.length) % ROOM_IDS.length]),
    food: (d) => {
      p.foodAt = (p.foodAt + Number(d) + FOODS.length) % FOODS.length;
      save();
      document.querySelector('.room-bar').innerHTML = barHtml(p);
      wireKitchen(p);
    },
    lamp: () => {
      catchUp(p);
      p.asleep = !p.asleep;
      save();
      if (p.asleep) tone([392, 330, 262], { type: 'triangle', step: 0.18, length: 0.3, gain: 0.06 });
      else tone([523, 659, 784], { step: 0.1 });
      viewPet();
    },
    game: (g) => ({ catch: startCatch, balloons: startBalloons, quiz: startQuiz })[g](),
    set: (what) => {
      const [k, v] = what.split(':');
      if (k === 'name') {
        const name = prompt('Nowe imię:', p.name)?.trim();
        if (name) p.name = name.slice(0, 16);
      } else p[k] = v;
      save();
      viewPet();
    },
    item: (id) => {
      const s = shopItem(id);
      if (!s) return;
      if (!p.owned.includes(id)) {
        if (locked(p, s)) return say(`To będzie od etapu ${STAGES[s.stage - 1].icon} ${STAGES[s.stage - 1].name}. Ucz się, żeby urosnąć! 📚`);
        if (p.coins < s.price) return say('Za mało monet. Zrób lekcję albo zagraj w pokoju zabaw! 📚🎮');
        p.coins -= s.price;
        p.owned.push(id);
        tone([784, 988, 1319], { step: 0.07 });
      }
      if (s.slot === 'wall') p.wall = p.wall === id ? null : id;
      else if (s.slot === 'decor') {
        if (p.decor.includes(id)) p.decor = p.decor.filter((x) => x !== id);
        else if (p.decor.length >= MAX_DECOR) {
          save();
          return say(`W pokoju jest już ${MAX_DECOR} ozdoby. Stuknij jedną, żeby ją schować. 🪴`);
        } else p.decor.push(id);
      } else p.wear[s.slot] = p.wear[s.slot] === id ? null : id;
      save();
      viewPet();
    },
  });
  wire(p, { gift, study, hello: opts.hello });
}

/** Room ornaments bought in the shop, in up to four fixed spots. */
const BIG_DECOR = new Set(['sofa', 'piano', 'aquarium', 'console', 'castle']);
function decorHtml(p) {
  if (!p.decor.length) return '';
  return `<div class="room-items" aria-hidden="true">${p.decor.map((id, i) => `<span class="room-item spot-${i} ${BIG_DECOR.has(id) ? 'big' : ''}">${decorSvg(id)}</span>`).join('')}</div>`;
}

/** The growth bar: the stage, and how much knowledge the next one needs. */
function growthHtml(p) {
  const n = stageOf(p);
  const now = STAGES[n - 1];
  const next = STAGES[n];
  const w = p.wisdom ?? 0;
  const progress = next ? (w - now.at) / (next.at - now.at) : 1;
  return `
    <a class="pet-growth" href="#/" title="Wiedza rośnie z nauki">
      <span class="growth-stage">${now.icon} <b>${now.name}</b> <small>etap ${n}/${STAGES.length}</small></span>
      <span class="growth-bar"><i style="width:${Math.round(progress * 100)}%"></i></span>
      <small class="growth-next">${next ? `📚 ${w}/${next.at} wiedzy do etapu ${next.icon} ${next.name} · rośnie z każdą lekcją` : `📚 ${w} wiedzy · najmądrzejszy zwierzaczek!`}</small>
    </a>`;
}

function roomTip(p) {
  if (p.brain < 35) return '📚 Tęskni za nauką! Zrób lekcję, a dostaniesz monety i wiedzę.';
  return {
    kitchen: 'Przeciągnij jedzenie do buzi albo je dotknij. 😋',
    bath: 'Pocieraj zwierzaczka palcem, a potem spłucz pianę. 🫧',
    bed: 'Zgaś światło, żeby się wyspał. 💤',
    play: 'Zagraj w grę i zarób monety! 🪙',
    closet: 'Przebierz zwierzaczka. Kolory i oczy są za darmo.',
  }[p.tab];
}

function barHtml(p) {
  switch (p.tab) {
    case 'kitchen': {
      const f = FOODS[p.foodAt];
      const prev = FOODS[(p.foodAt + FOODS.length - 1) % FOODS.length];
      const next = FOODS[(p.foodAt + 1) % FOODS.length];
      return `
        <div class="food-carousel">
          <button class="food-side" data-act="food:-1" aria-label="Poprzednie">${foodIcon(prev, p)}</button>
          <div class="food-card ${locked(p, f) ? 'locked' : ''}" data-food="${f.id}" role="button" tabindex="0" aria-label="${f.name}">
            <span class="food-icon">${foodIcon(f, p)}</span>
            <b>${f.name}</b>
            <small>${locked(p, f) ? `🔒 od etapu ${STAGES[f.stage - 1].icon} ${STAGES[f.stage - 1].name}` : `${f.price ? `🪙 ${f.price}` : 'za darmo'} · +${f.food} 🍗${f.fun ? ` +${f.fun} 💖` : ''}`}</small>
          </div>
          <button class="food-side" data-act="food:1" aria-label="Następne">${foodIcon(next, p)}</button>
        </div>`;
    }
    case 'bath':
      return '<div class="bath-bar"><span class="soap" aria-hidden="true">🧼</span><button class="btn btn-primary" data-rinse disabled>🚿 Spłucz</button></div>';
    case 'bed':
      return `<button class="lamp-btn ${p.asleep ? 'off' : ''}" data-act="lamp">${p.asleep ? '☀️ Zapal światło' : '💡 Zgaś światło'}</button>`;
    case 'play': {
      const quiz = quickQuestions(scopeCourses('all')).length >= 2;
      return `
        <div class="play-games">
          <button class="play-game g-catch" data-act="game:catch"><span>🍓</span><b>Łap smakołyki</b><small>Monety za złapane</small></button>
          <button class="play-game g-balloons" data-act="game:balloons"><span>🎈</span><b>Balony</b><small>Przebijaj balony!</small></button>
          ${quiz ? '<button class="play-game g-quiz" data-act="game:quiz"><span>📚</span><b>Zadanie</b><small>🪙 8 za dobrą odpowiedź</small></button>' : '<a class="play-game g-quiz off" href="#/"><span>📚</span><b>Zadanie</b><small>Po pierwszej lekcji</small></a>'}
        </div>`;
    }
    case 'closet': {
      const item = (s) => {
        const owned = p.owned.includes(s.id);
        const on = s.slot === 'wall' ? p.wall === s.id : s.slot === 'decor' ? p.decor.includes(s.id) : p.wear[s.slot] === s.id;
        const lock = !owned && locked(p, s);
        const label = lock ? `🔒 etap ${s.stage}` : owned ? (on ? (s.slot === 'decor' || s.slot === 'wall' ? 'w pokoju' : 'założone') : (s.name ?? 'twoje')) : `🪙 ${s.price}`;
        return `<button class="tray-item ${on ? 'on' : ''} ${lock ? 'locked' : ''} ${!owned && !lock && s.price > p.coins ? 'pricey' : ''}" data-act="item:${s.id}" data-item="${s.id}" title="${esc(s.name ?? '')}${lock ? ` · 🪙 ${s.price}` : ''}"><span>${s.slot === 'decor' ? decorSvg(s.id) : s.icon}</span><small>${label}</small></button>`;
      };
      return `
        <div class="closet">
          <h3>Kolor</h3>
          <div class="tray-items">${Object.entries(COLORS).map(([k, [c, , , name]]) => `<button class="swatch ${p.color === k ? 'on' : ''}" style="--c:${c}" data-act="set:color:${k}" aria-label="${name}"></button>`).join('')}</div>
          <h3>Oczy</h3>
          <div class="tray-items">${Object.entries(EYES).map(([k, [c, name]]) => `<button class="swatch eye-swatch ${p.eyes === k ? 'on' : ''}" style="--c:${c}" data-act="set:eyes:${k}" aria-label="${name}"></button>`).join('')}</div>
          <h3>Kim jest</h3>
          <div class="tray-items">${Object.entries(KINDS).map(([k, info]) => `<button class="tray-item kind-item ${p.kind === k ? 'on' : ''}" data-act="set:kind:${k}">${petSvg({ ...p, kind: k, wear: {}, mood: 'happy', asleep: false }, { size: 'tiny' })}<small>${info.name}</small></button>`).join('')}</div>
          <p class="collection">🎒 Kolekcja: <b>${p.owned.length}</b> z ${SHOP.length}${p.owned.length === SHOP.length ? ' · masz wszystko! 🏆' : ''}</p>
          ${SLOTS.map(([slot, title]) => `<h3>${title}</h3><div class="tray-items">${SHOP.filter((s) => s.slot === slot).map(item).join('')}</div>`).join('')}
          <p class="center"><button class="btn btn-ghost btn-small" data-act="set:name:">✏️ Zmień imię</button></p>
        </div>`;
    }
    default: return '';
  }
}

/** Everything alive in a room: eyes follow the finger, stroking, the thought bubble. */
function wire(p, { gift, study, hello }) {
  const room = document.querySelector('.pet-room');
  const stage = room.querySelector('.pet-stage');
  const fx = room.querySelector('.pet-fx');
  showWish(p);

  const onMove = (e) => {
    if (!room.isConnected) return removeEventListener('pointermove', onMove);
    look(e.clientX, e.clientY);
  };
  addEventListener('pointermove', onMove);

  // A swipe across the room goes to the next room.
  let swipe = null;
  room.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.pet-stage, button')) swipe = { x: e.clientX };
  });
  room.addEventListener('pointerup', (e) => {
    if (!swipe || p.asleep) return;
    const dx = e.clientX - swipe.x;
    swipe = null;
    if (Math.abs(dx) > 60) document.querySelector(`[data-act="step:${dx < 0 ? 1 : -1}"]`)?.click();
  });

  if (p.tab === 'bath') wireBath(p);
  else {
    // Stroking: hearts while a finger moves over the pet, eyes shut with joy; a tap makes it hop.
    let stroke = null;
    stage.onpointerdown = (e) => {
      if (p.asleep) return;
      stroke = { x: e.clientX, y: e.clientY, moved: 0, last: 0 };
      stage.setPointerCapture?.(e.pointerId);
    };
    stage.onpointermove = (e) => {
      if (!stroke) return;
      stroke.moved += Math.hypot(e.clientX - stroke.x, e.clientY - stroke.y);
      stroke.x = e.clientX;
      stroke.y = e.clientY;
      if (stroke.moved - stroke.last > 50) {
        if (!stroke.last) face(p, 'joy');
        stroke.last = stroke.moved;
        float(fx, room, e, ['💕', '💖', '💗'][Math.floor(Math.random() * 3)]);
        tone([150 + Math.random() * 30], { type: 'triangle', length: 0.18, gain: 0.05 });
        care(p, { fun: 1 }, 1);
        updateNeeds(p);
      }
    };
    stage.onpointerup = () => {
      if (!stroke) return;
      if (stroke.moved < 10) {
        hop();
        tone([660, 880], { step: 0.05, length: 0.1, gain: 0.08 });
        care(p, { fun: 1 }, 0);
        updateNeeds(p);
      }
      if (stroke.last) face(p, null);
      stroke = null;
    };
  }
  if (p.tab === 'kitchen') wireKitchen(p);

  if (study?.grew) {
    const st = stageInfo(p);
    room.insertAdjacentHTML('beforeend', `<div class="done-burst" aria-hidden="true">${confetti(24)}</div>`);
    float(fx, room, null, `${st.icon} ${st.name}! +${STAGE_COINS} 🪙`, 'big');
    tone([392, 523, 659, 784, 1047, 1319], { step: 0.1, length: 0.3 });
    say(`Dzięki twojej nauce ${p.name} rośnie! Nowy etap: ${st.name}. Za naukę: +${study.coins + STAGE_COINS} 🪙. Sprawdź nowości w kuchni i szafie! 🎉`);
  } else if (study) {
    float(fx, room, null, `📚 +${study.coins} 🪙`, 'big');
    tone([523, 659, 784, 1047], { step: 0.1, length: 0.2 });
    say(`Dzięki za naukę! ${study.right} ${plural(study.right, 'dobra odpowiedź', 'dobre odpowiedzi', 'dobrych odpowiedzi')}: +${study.coins} 🪙 i +${study.wisdom} wiedzy.${gift ? ` I prezent na dziś: +${gift} 🪙! 🎁` : ''}`);
  } else if (gift) {
    float(fx, room, null, `🎁 +${gift} 🪙`, 'big');
    tone([523, 659, 784, 1047], { step: 0.1, length: 0.2 });
    say(`Prezent na dziś: ${gift} monet! 🪙`);
  } else if (hello) {
    hop();
    say(`Cześć! Jestem ${p.name}! 💕`);
  }
}

/** Eyes look at the finger or the mouse. */
function look(x, y) {
  for (const g of document.querySelectorAll('.pet-stage .eye')) {
    const r = g.querySelector('ellipse').getBoundingClientRect();
    const dx = x - (r.left + r.width / 2);
    const dy = y - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(5, d / 25);
    g.querySelector('.pupil').setAttribute('transform', `translate(${(dx / d) * k} ${(dy / d) * k})`);
  }
}

let shownFace = null;
/** Redraws the pet with a passing expression (null: back to its mood). */
function face(p, expr) {
  const stage = document.querySelector('.pet-stage');
  if (!stage || shownFace === expr) return;
  shownFace = expr;
  stage.innerHTML = petSvg(p, { expr });
}

function showWish(p) {
  const el = document.querySelector('.pet-wish');
  if (!el) return;
  const w = wish(p);
  el.hidden = !w;
  el.textContent = w ?? '';
}

function say(text) {
  const tip = document.querySelector('.pet-tip');
  if (!tip) return;
  tip.textContent = text;
  tip.classList.remove('flash');
  void tip.offsetWidth;
  tip.classList.add('flash');
}

function hop() {
  const svg = document.querySelector('.pet-stage svg');
  if (!svg) return;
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
  setTimeout(() => el.remove(), 1400);
}

/** Care raises needs and friendship; a new friendship level brings coins. */
function care(p, needs, love) {
  for (const [k, v] of Object.entries(needs)) p[k] = clamp(p[k] + v);
  const before = level(p.love);
  p.love += love;
  if (level(p.love) > before) {
    p.coins += 10;
    const room = document.querySelector('.pet-room');
    if (room) {
      room.insertAdjacentHTML('beforeend', `<div class="done-burst" aria-hidden="true">${confetti(16)}</div>`);
      float(room.querySelector('.pet-fx'), room, null, `❤️ Poziom ${level(p.love)}! +10 🪙`, 'big');
    }
    tone([523, 659, 784, 1047, 1319], { step: 0.09, length: 0.25 });
    say(`Jesteście coraz większymi przyjaciółmi! Poziom ${level(p.love)}.`);
  }
  save();
}

function updateNeeds(p) {
  for (const [k] of NEEDS) document.querySelector(`.need-${k}`)?.style.setProperty('--v', `${Math.round(p[k])}%`);
  const lvl = document.querySelector('.pet-level');
  if (lvl) {
    lvl.style.setProperty('--p', `${Math.round(levelProgress(p.love) * 100)}%`);
    lvl.querySelector('b').textContent = level(p.love);
  }
  const coins = document.querySelector('.pet-coins b');
  if (coins) coins.textContent = p.coins;
  const svg = document.querySelector('.pet-stage svg');
  if (svg && !shownFace && !svg.classList.contains(`mood-${mood(p)}`)) document.querySelector('.pet-stage').innerHTML = petSvg(p);
  document.querySelector('.pet-stage .dirt')?.setAttribute('opacity', Math.max(0, (55 - p.clean) / 55).toFixed(2));
  showWish(p);
}

// ---------------------------------------------------------------------------
// Kitchen: drag the food to the mouth, or tap it to throw it in

function wireKitchen(p) {
  const card = document.querySelector('.food-card');
  if (!card) return;
  let drag = null;
  card.onpointerdown = (e) => {
    e.preventDefault();
    drag = { x: e.clientX, y: e.clientY, el: null };
    card.setPointerCapture?.(e.pointerId);
  };
  card.onpointermove = (e) => {
    if (!drag) return;
    if (!drag.el && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 10) {
      drag.el = Object.assign(document.createElement('span'), { className: 'dragged-food', textContent: card.querySelector('.food-icon').textContent });
      document.body.append(drag.el);
      card.classList.add('lifted');
      face(p, 'eat'); // mouth open, waiting
    }
    if (drag.el) {
      drag.el.style.left = `${e.clientX}px`;
      drag.el.style.top = `${e.clientY}px`;
    }
  };
  card.onpointerup = (e) => {
    if (!drag) return;
    const { el } = drag;
    drag = null;
    card.classList.remove('lifted');
    const f = FOODS.find((x) => x.id === card.dataset.food);
    if (!el) return feed(p, f, card.getBoundingClientRect());
    el.remove();
    const s = document.querySelector('.pet-stage').getBoundingClientRect();
    if (e.clientX > s.left && e.clientX < s.right && e.clientY > s.top && e.clientY < s.bottom) feed(p, f, { left: e.clientX, top: e.clientY, width: 0, height: 0 });
    else face(p, null);
  };
  card.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') feed(p, FOODS.find((x) => x.id === card.dataset.food), card.getBoundingClientRect());
  };
}

let eating = false;
function feed(p, f, from) {
  const stage = document.querySelector('.pet-stage');
  if (eating) return;
  if (p.food >= 95) {
    face(p, null);
    const svg = stage.querySelector('svg');
    svg.classList.remove('nope');
    void svg.getBoundingClientRect();
    svg.classList.add('nope');
    return say('Brzuszek pełny! Może później 😊');
  }
  if (locked(p, f)) {
    face(p, null);
    return say(`${f.icon} ${f.name}: od etapu ${STAGES[f.stage - 1].icon} ${STAGES[f.stage - 1].name}. Ucz się, żeby urosnąć! 📚`);
  }
  if (p.coins < f.price) {
    face(p, null);
    return say('Za mało monet. Zrób lekcję albo zagraj w pokoju zabaw! 📚🎮');
  }
  eating = true;
  p.coins -= f.price;
  updateNeeds(p);
  face(p, 'eat');
  const mouth = stage.querySelector('.mouth').getBoundingClientRect();
  const el = Object.assign(document.createElement('span'), { className: 'flying-food', textContent: foodIcon(f, p) });
  const x0 = from.left + from.width / 2;
  const y0 = from.top + from.height / 2;
  el.style.left = `${x0}px`;
  el.style.top = `${y0}px`;
  el.style.setProperty('--dx', `${mouth.left + mouth.width / 2 - x0}px`);
  el.style.setProperty('--dy', `${mouth.top + mouth.height / 2 - y0}px`);
  document.body.append(el);
  setTimeout(() => el.remove(), 500);
  let chews = 0;
  const chew = () => {
    if (!stage.isConnected) {
      eating = false;
      return;
    }
    tone([200 + Math.random() * 80], { type: 'square', length: 0.06, gain: 0.04 });
    face(p, chews % 2 ? 'eat' : 'joy');
    if (++chews < 6) return setTimeout(chew, 150);
    eating = false;
    face(p, null);
    care(p, { food: f.food, fun: f.fun }, 2);
    const room = document.querySelector('.pet-room');
    float(room.querySelector('.pet-fx'), room, null, 'Mniam! 😋');
    updateNeeds(p);
  };
  setTimeout(chew, 480);
}

// ---------------------------------------------------------------------------
// Bathroom: rub the pet, bubbles grow, then the shower washes them away

function wireBath(p) {
  const room = document.querySelector('.pet-room');
  const stage = room.querySelector('.pet-stage');
  const fx = room.querySelector('.pet-fx');
  const rinse = document.querySelector('[data-rinse]');
  let rubbing = false;
  let last = null;
  let travelled = 0;
  stage.onpointerdown = (e) => {
    rubbing = true;
    last = { x: e.clientX, y: e.clientY };
    stage.setPointerCapture?.(e.pointerId);
  };
  stage.onpointerup = () => { rubbing = false; };
  stage.onpointermove = (e) => {
    if (!rubbing) return;
    travelled += Math.hypot(e.clientX - last.x, e.clientY - last.y);
    last = { x: e.clientX, y: e.clientY };
    if (travelled < 25) return;
    travelled = 0;
    const r = room.getBoundingClientRect();
    const b = Object.assign(document.createElement('span'), { className: 'bubble' });
    const size = 18 + Math.random() * 26;
    b.style.cssText = `left:${e.clientX - r.left + (Math.random() * 30 - 15)}px;top:${e.clientY - r.top + (Math.random() * 30 - 15)}px;width:${size}px;height:${size}px`;
    fx.append(b);
    tone([900 + Math.random() * 600], { length: 0.05, gain: 0.03 });
    p.clean = clamp(p.clean + 4);
    if (fx.children.length > 3) rinse.disabled = false;
    updateNeeds(p);
    if (p.clean >= 100 && !rinse.dataset.told) {
      rinse.dataset.told = '1';
      say('Czyściutko! Teraz spłucz pianę. 🚿');
    }
  };
  rinse.onclick = () => {
    rinse.disabled = true;
    room.classList.add('rinse');
    tone([1200, 900, 700, 500], { type: 'triangle', step: 0.08, gain: 0.04 });
    setTimeout(() => {
      fx.innerHTML = '';
      room.classList.remove('rinse');
      care(p, { fun: 6 }, 3);
      updateNeeds(p);
      hop();
      say(`${p.name} aż lśni! ✨`);
    }, 1000);
  };
}

// ---------------------------------------------------------------------------
// Playroom games

function gameShell(title, hint) {
  document.querySelector('#app').insertAdjacentHTML('beforeend', `
    <div class="catch-game">
      <header class="game-top"><button class="icon-btn" data-quit aria-label="Zakończ">✕</button><b>${title}</b><span class="game-stats">🪙 <b class="caught">0</b> · <span class="left"></span> s</span></header>
      <div class="catch-sky"></div>
      <p class="muted small center">${hint}</p>
    </div>`);
  const game = document.querySelector('.catch-game');
  game.querySelector('[data-quit]').onclick = () => {
    game.remove();
    viewPet();
  };
  return game;
}

function endGame(game, p, title, coins, again) {
  p.coins += coins;
  care(p, { fun: 25, energy: -12, food: -5 }, 4);
  tone([523, 659, 784, 1047], { step: 0.1, length: 0.2 });
  game.innerHTML = `
    <section class="hero-card game-result catch-done">
      <div class="done-burst" aria-hidden="true">${confetti(14)}</div>
      <p class="hero-kicker">${title}</p>
      <h2>Super zabawa!</h2>
      <div class="catch-pet-big">${petSvg({ ...p, mood: 'happy' }, { expr: 'joy' })}</div>
      <p class="game-score"><b>+${coins}</b> 🪙</p>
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
    again();
  };
}

function tooTired(p) {
  if (p.energy >= 15) return false;
  say('Za mało energii na zabawę. Może drzemka w sypialni? 💤');
  return true;
}

/** Catch the treats: the pet runs under falling food, rocks stun it for a moment. */
function startCatch() {
  const p = pet();
  if (tooTired(p)) return;
  const game = gameShell('🍓 Łap smakołyki!', 'Przesuwaj palcem, żeby łapać. Uwaga na kamienie! 🪨');
  const sky = game.querySelector('.catch-sky');
  sky.classList.add('sky-catch');
  sky.innerHTML = `<div class="catch-pet">${petSvg({ ...p, mood: 'happy' }, { size: 'small' })}</div>`;
  const catcher = sky.querySelector('.catch-pet');
  let x = 0.5;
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
  const TREATS = ['🍎', '🍪', '🍓', '🍌', foodIcon(FOODS[4], p), '⭐'];
  let spawnIn = 0;
  let last = performance.now();
  const frame = (t) => {
    if (!sky.isConnected) return;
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
      if (d.y > 0.78 && d.y < 0.95 && Math.abs(d.x - x) < 0.12 && !stunned) {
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
          plus(sky, d.x, 0.72, `+${n}`);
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
    endGame(game, p, '🍓 Łap smakołyki', caught, startCatch);
  };
  requestAnimationFrame((t) => {
    last = t;
    frame(t);
  });
}

/** Balloons float up; pop them before they fly away. A gold one is worth three. */
function startBalloons() {
  const p = pet();
  if (tooTired(p)) return;
  const game = gameShell('🎈 Balony', 'Dotykaj balonów, zanim odlecą. Złoty jest wart 3 monety!');
  const sky = game.querySelector('.catch-sky');
  sky.classList.add('sky-balloons');
  const TINTS = ['#f87171', '#fb923c', '#4ade80', '#60a5fa', '#c084fc', '#f472b6'];
  let popped = 0;
  let left = BALLOON_SECONDS;
  let spawnIn = 0;
  const balloons = [];
  sky.onpointerdown = (e) => {
    const el = e.target.closest('.balloon');
    if (!el || el.classList.contains('pop')) return;
    const b = balloons.find((x) => x.el === el);
    if (!b) return;
    const n = b.gold ? 3 : 1;
    popped += n;
    el.classList.add('pop');
    tone([b.gold ? 1400 : 900 + Math.random() * 300, 300], { type: 'square', step: 0.03, length: 0.06, gain: 0.05 });
    plus(sky, b.x, b.y, `+${n}`);
    balloons.splice(balloons.indexOf(b), 1);
    setTimeout(() => el.remove(), 250);
  };
  let last = performance.now();
  const frame = (t) => {
    if (!sky.isConnected) return;
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    left -= dt;
    spawnIn -= dt;
    if (spawnIn <= 0 && left > 1) {
      spawnIn = 0.45 + Math.random() * 0.5;
      const gold = Math.random() < 0.12;
      const el = Object.assign(document.createElement('span'), { className: `balloon ${gold ? 'gold' : ''}` });
      el.style.setProperty('--c', gold ? '#fbbf24' : TINTS[Math.floor(Math.random() * TINTS.length)]);
      sky.append(el);
      balloons.push({ el, x: 0.1 + Math.random() * 0.8, y: 1.1, speed: 0.18 + Math.random() * 0.14 + (1 - left / BALLOON_SECONDS) * 0.12, phase: Math.random() * 6, gold });
    }
    for (const b of [...balloons]) {
      b.y -= b.speed * dt;
      b.phase += dt * 2;
      b.el.style.left = `${(b.x + Math.sin(b.phase) * 0.03) * 100}%`;
      b.el.style.top = `${b.y * 100}%`;
      if (b.y < -0.2) {
        b.el.remove();
        balloons.splice(balloons.indexOf(b), 1);
      }
    }
    game.querySelector('.caught').textContent = popped;
    game.querySelector('.left').textContent = Math.max(0, Math.ceil(left));
    if (left > 0) return requestAnimationFrame(frame);
    endGame(game, p, '🎈 Balony', popped, startBalloons);
  };
  requestAnimationFrame((t) => {
    last = t;
    frame(t);
  });
}

function plus(sky, x, y, text) {
  const el = Object.assign(document.createElement('span'), { className: 'pop-points', textContent: text });
  el.style.left = `${x * 100}%`;
  el.style.top = `${y * 100}%`;
  sky.append(el);
  setTimeout(() => el.remove(), 900);
}

/** A question from the student's own tasks, for coins. */
function startQuiz() {
  const p = pet();
  const questions = quickQuestions(scopeCourses('all'));
  const el = document.querySelector('.room-bar');
  const q = questions[Math.floor(Math.random() * questions.length)];
  el.innerHTML = `
    <div class="pet-quiz">
      <p class="muted small">Dobra odpowiedź: 🪙 8 i 📚 wiedza</p>
      <div class="game-q"></div>
      <div class="options game-options"></div>
    </div>`;
  ask(el, q, 0, ({ ok }) => {
    if (ok) {
      p.coins += 8;
      p.wisdom += 1;
      care(p, { fun: 5, brain: 6 }, 2);
      tone([523, 784, 1047], { step: 0.08 });
      say('Brawo! +8 monet 🪙');
    } else {
      p.coins += 1;
      save();
      say(`Prawie! Dobra odpowiedź: ${q.options[q.answer]}. Za próbę 1 moneta.`);
    }
    updateNeeds(p);
    later(el, startQuiz, ok ? 900 : 2200);
  });
}
