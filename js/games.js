// Games made of the student's own tasks: a time attack, a tug of war against a robot and a
// memory board that grows. They are practice for fun, scored the same way (right, fast,
// in a row), with a daily XP cap so they never outweigh learning. The study plan and the
// memory model are left alone.

import { state, save, logToday, getCourse } from './store.js';
import { render, go, nav } from './ui.js';
import { esc, shuffle, normalizeAnswer, dayKey } from './util.js';
import { distractors, asChoice, confetti } from './lesson.js';
import { syncSoon } from './classroom.js';
import { isActive } from './srs.js';
import { subjectIcon } from './ui.js';
import { questCard } from './quest.js';
import { petSvg, pendingStudy, stageOf } from './pet.js';

/** The pet game needs no tasks: its card is always there. */
function petCard() {
  const p = state.pet;
  const got = pendingStudy(p);
  return `
    <a class="pet-card" href="#/pet">
      <span class="pet-card-art">${p ? petSvg(p, { size: 'small' }) : '🐾'}</span>
      <span class="game-text">
        <b>${p ? esc(p.name) : 'Zwierzaczek'}</b>
        <span>${p ? 'Rośnie z każdą lekcją. Karmienie, kąpiel, zabawa i stroje.' : 'Zaadoptuj zwierzaczka. Rośnie, kiedy się uczysz!'}</span>
        ${got?.coins ? `<span class="game-best">📚 Za naukę czeka +${got.coins} 🪙</span>` : p ? `<span class="game-best">Etap ${stageOf(p)}</span>` : ''}
      </span>
    </a>`;
}

export const gameRoutes = [
  [/^#\/games$/, viewGames],
  [/^#\/game\/(sprint|rope|memory)\/([\w-]+)$/, viewGame],
  [/^#\/game\/[\w-]+\/[\w-]+$/, () => go('#/games', { replace: true })], // games that no longer exist
];

// One scoring for all games: a right answer is worth its base, more when quick, times the streak.
const BASE = { 2: 50, other: 100 }; // two options (true/false) are a coin flip: half the points
const FAST_MS = 6000; // the speed bonus shrinks to nothing over this time
const comboOf = (streak) => 1 + Math.min(4, Math.floor(streak / 3)) * 0.5; // ×1 … ×3

export function answerPoints(options, ms, streak) {
  const base = options === 2 ? BASE[2] : BASE.other;
  const speed = Math.round(base * Math.max(0, 1 - ms / FAST_MS));
  return Math.round((base + speed) * comboOf(streak));
}

const XP_PER_RIGHT = 2;
const XP_PER_GAME = 30;
const XP_PER_DAY = 60; // all games together

const SPRINT = { start: 40, max: 40, gain: 1.5, loss: 4 };
const ROPE = { goal: 5 };
const BOTS = {
  easy: { name: 'Łatwy', emoji: '🐢', wait: [5500, 8500], right: 0.6, stars: 1 },
  normal: { name: 'Średni', emoji: '🤖', wait: [3800, 6200], right: 0.75, stars: 2 },
  hard: { name: 'Trudny', emoji: '🦾', wait: [2400, 4300], right: 0.88, stars: 3 },
};
// Time to look at the cards grows with the board: 8, 10, 12 s. It does not count against the clock.
const MEMORY = { seconds: 90, boards: [4, 6, 8], peekMs: (pairs) => 4000 + 1000 * pairs, readyBonus: 20, clearBonus: 300, clearSeconds: 8 };

const GAMES = {
  sprint: {
    icon: '⚡', name: 'Błyskawica', stars: [1200, 2600, 4500],
    about: `Wyścig z czasem. Dobra odpowiedź dodaje ${SPRINT.gain} s, zła zabiera ${SPRINT.loss} s. Szybkie odpowiedzi i serie dają więcej punktów.`,
  },
  rope: {
    icon: '🪢', name: 'Przeciąganie liny', stars: null, // stars by the robot beaten
    about: 'Pojedynek z robotem: kto pierwszy dobrze odpowie, ciągnie linę. Przeciągnij go na swoją stronę.',
  },
  memory: {
    icon: '🃏', name: 'Memory', stars: [1200, 2800, 4800],
    about: `Obejrzyj karty na spokojnie, potem łącz pojęcia w pary. ${MEMORY.seconds} s gry, każda plansza większa.`,
  },
};

export function games() {
  const g = (state.games ??= { scope: 'all', best: {} });
  // Records from the first games were counted differently (moves, single points): start over.
  for (const [k, v] of Object.entries(g.best)) if (typeof v !== 'object') delete g.best[k];
  g.beaten ??= {};
  g.quest ??= { level: 1, stars: {} };
  return g;
}
const coursesWithTasks = () => state.courses.filter((c) => c.items.length);
export const scopeCourses = (scope) => (scope === 'all' ? coursesWithTasks() : [getCourse(scope)].filter((c) => c?.items.length));

/** XP games may still give today. */
function xpLeftToday() {
  const g = games();
  if (g.xpDay?.day !== dayKey()) g.xpDay = { day: dayKey(), xp: 0 };
  return Math.max(0, XP_PER_DAY - g.xpDay.xp);
}

/** XP for right answers in one game, within the game and daily limits. Saves. */
export function awardXp(right) {
  const g = games();
  const xp = Math.min(XP_PER_GAME, right * XP_PER_RIGHT, xpLeftToday());
  if (xp) {
    g.xpDay.xp += xp;
    logToday({ xp });
  }
  g.played = (g.played ?? 0) + 1;
  save();
  syncSoon();
  const note = right * XP_PER_RIGHT <= xp ? '' : xpLeftToday() ? `limit na grę: ${XP_PER_GAME}` : 'dzienny limit XP z gier wyczerpany';
  return `<p class="game-xp">+${xp} XP${note ? `<small>${note}</small>` : ''}</p>`;
}

// ---------------------------------------------------------------------------
// Questions from tasks

const clozeText = (q) => q.replace('___', '…');

/**
 * Games ask only about what the student has met: a task practised in a lesson (or passed in a
 * skip test), or one whose topic's lesson they have read.
 */
const topicKey = (s) => String(s || 'Ogólne').trim().toLowerCase();
function learnedIn(course) {
  const read = new Set((course.lessons || []).filter((l) => l.read).map((l) => topicKey(l.concept)));
  return (it) => !!it.srs || read.has(topicKey(it.concept));
}
export const learnedCount = (courses) => courses.reduce((n, c) => n + c.items.filter(learnedIn(c)).length, 0);
/** Fewest questions (and memory pairs) a game needs. */
export const MIN_QUESTIONS = 4;
const MIN_PAIRS = 3;

/** Quick one-tap questions: { q, options, answer, course, kicker, hard, id }, from learned tasks only. */
export function quickQuestions(courses, { maxOption = 140 } = {}) {
  const out = [];
  const add = (q, course, it) => {
    if (q.options.every((o) => o.length <= maxOption)) out.push({ kicker: '', ...q, course, id: it.id, hard: it.difficulty ?? 2, explain: it.explain ?? '' });
  };
  for (const course of courses) {
    const learned = learnedIn(course);
    for (const it of course.items) {
      if (!learned(it)) continue;
      if (it.type === 'truefalse') add({ q: it.q, options: ['Prawda', 'Fałsz'], answer: it.answer ? 0 : 1, kicker: 'Prawda czy fałsz?' }, course, it);
      else if (it.type === 'choice') add({ q: it.q, options: it.options, answer: it.answer }, course, it);
      else if (it.type === 'cloze') {
        const others = distractors(course, it, (x) => (x.type === 'cloze' ? x.accept[0] : null), it.accept);
        if (others.length >= 2) add({ ...asChoice(it, '', it.accept[0], others), q: clozeText(it.q), kicker: 'Brakujące słowo' }, course, it);
      } else if (it.type === 'flashcard' && it.answer.length <= maxOption) {
        const others = distractors(course, it, (x) => (x.type === 'flashcard' && x.answer.length <= maxOption ? x.answer : null), [it.answer]);
        if (others.length >= 2) add(asChoice(it, '', it.answer, others), course, it);
      } else if (it.type === 'match') {
        // Each pair is a question: what goes with this one?
        const rights = [...new Set(it.pairs.map((p) => p[1]))];
        if (rights.length < 3) continue;
        for (const [l, r] of it.pairs) {
          const options = shuffle([r, ...shuffle(rights.filter((x) => x !== r)).slice(0, 3)]);
          add({ q: l, options, answer: options.indexOf(r), kicker: it.q }, course, it);
        }
      } else if (it.type === 'error') {
        // Which word is wrong? The wrong one and three others from the sentence.
        const words = [...new Set(it.q.split(/\s+/).map((w) => w.replace(/[.,;:!?]+$/, '')).filter((w) => w.length > 3 && normalizeAnswer(w) !== normalizeAnswer(it.wrong)))];
        if (words.length >= 3) {
          const options = shuffle([it.wrong, ...shuffle(words).slice(0, 3)]);
          add({ q: it.q, options, answer: options.indexOf(it.wrong), kicker: 'Które słowo jest błędne?' }, course, it);
        }
      }
    }
  }
  return shuffle(out);
}

/** An endless supply: every question once, then again in a new order. */
export function deck(questions) {
  let i = 0;
  let order = [...questions];
  return () => {
    if (i >= order.length) {
      order = shuffle(questions);
      i = 0;
    }
    return order[i++];
  };
}

/** Pairs for the memory board from learned tasks: short texts only, every text on one card. */
export function memoryPairs(courses) {
  // Every pairing the tasks know, learned or not, so no card can rightly go with two others in one game.
  const candidates = [];
  for (const course of courses) {
    const learned = learnedIn(course);
    for (const it of shuffle(course.items)) {
      const add = (a, b) => candidates.push([a, b, learned(it)]);
      if (it.type === 'match') {
        for (const [l, r] of it.pairs) add(l, r);
      } else if (it.type === 'flashcard') add(it.q, it.answer);
      else if (it.type === 'cloze' && it.q.length <= 40) add(clozeText(it.q), it.accept[0]);
      else if (it.type === 'error') add(it.wrong, it.fix);
    }
  }
  const related = new Map();
  for (const [a, b] of candidates) {
    const [ka, kb] = [normalizeAnswer(a), normalizeAnswer(b)];
    related.set(ka, (related.get(ka) ?? new Set()).add(kb));
    related.set(kb, (related.get(kb) ?? new Set()).add(ka));
  }
  const pairs = [];
  const used = new Set();
  for (const [a, b, ok] of candidates) {
    const ka = normalizeAnswer(a);
    const kb = normalizeAnswer(b);
    if (!ok || !a || !b || a.length > 40 || b.length > 40 || ka === kb || used.has(ka) || used.has(kb)) continue;
    // Only texts with a single partner: otherwise two different cards would both be right.
    if (related.get(ka).size > 1 || related.get(kb).size > 1) continue;
    used.add(ka);
    used.add(kb);
    pairs.push({ a, b });
  }
  return shuffle(pairs);
}

// ---------------------------------------------------------------------------
// Games screen

export const starsHtml = (n, of = 3) => `<span class="stars" aria-label="${n} z ${of} gwiazdek">${'★'.repeat(n)}<i>${'★'.repeat(of - n)}</i></span>`;

function starsFor(mode, score, extra) {
  if (mode === 'rope') return extra?.won ? BOTS[extra.bot].stars : 0;
  return GAMES[mode].stars.filter((t) => score >= t).length;
}

function viewGames() {
  const g = games();
  const courses = coursesWithTasks();
  if (g.scope !== 'all' && !courses.some((c) => c.id === g.scope)) g.scope = 'all';
  const list = scopeCourses(g.scope);
  const questions = quickQuestions(list).length;
  const met = learnedCount(list);
  const ready = { sprint: questions >= MIN_QUESTIONS, rope: questions >= MIN_QUESTIONS, memory: memoryPairs(list).length >= MIN_PAIRS };
  const sorted = [...courses].sort((a, b) => Number(isActive(b)) - Number(isActive(a)) || a.testDate.localeCompare(b.testDate));
  const xpLeft = xpLeftToday();

  render(`
    <header class="appbar"><div class="brand">🎮 Gry</div></header>
    <main class="page games">
      ${petCard()}
      ${courses.length ? `
        <p class="muted">Zadania, które już były na lekcjach, w wersji na czas. Gry nie zmieniają planu nauki.</p>
        <div class="scope-chips" role="radiogroup" aria-label="Z czego grać">
          <button class="chip-btn ${g.scope === 'all' ? 'on' : ''}" data-act="scope:all" role="radio" aria-checked="${g.scope === 'all'}">Wszystko</button>
          ${sorted.map((c) => `<button class="chip-btn ${g.scope === c.id ? 'on' : ''}" data-act="scope:${c.id}" role="radio" aria-checked="${g.scope === c.id}">${subjectIcon(c.subject)} ${esc(c.subject)}: ${esc(c.topic)}</button>`).join('')}
        </div>
        <div class="game-cards">
          ${questCard(g.scope, ready.sprint)}
          ${Object.entries(GAMES).map(([id, info]) => {
            const best = g.best[`${id}|${g.scope}`];
            return `
              <a class="game-card game-${id} ${ready[id] ? '' : 'off'}" ${ready[id] ? `href="#/game/${id}/${g.scope}"` : 'aria-disabled="true"'}>
                <span class="game-icon" aria-hidden="true">${info.icon}</span>
                <span class="game-text">
                  <b>${info.name}</b>
                  <span>${info.about}</span>
                  ${ready[id]
                    ? `<span class="game-best">${best ? `${starsHtml(best.stars)} Rekord: ${best.score} pkt` : 'Jeszcze nie grano'}</span>`
                    : `<span class="game-best">${met < MIN_QUESTIONS ? 'Przeczytaj pierwszą lekcję, a gra się odblokuje. Pyta tylko o to, co już było.' : `Za mało przerobionych zadań${id === 'memory' ? ' z krótkimi odpowiedziami' : ''}. Zrób kolejną lekcję.`}</span>`}
                </span>
              </a>`;
          }).join('')}
        </div>
        <p class="muted small center">XP z gier dziś: ${XP_PER_DAY - xpLeft} / ${XP_PER_DAY}. Więcej XP dają lekcje.</p>` : `
        <section class="card-box">
          <h2>Gry z zadaniami</h2>
          <p class="muted">Pozostałe gry robią się z zadań twoich sprawdzianów. Dodaj sprawdzian i wklej zadania z czatu.</p>
          <a class="btn btn-primary btn-wide" href="#/new">Dodaj sprawdzian</a>
        </section>`}
    </main>
    ${nav('games')}`, {
    scope: (id) => {
      g.scope = id;
      save();
      viewGames();
    },
  });
}

function viewGame(mode, scope) {
  const courses = scopeCourses(scope);
  if (!courses.length) return go('#/games', { replace: true });
  const run = { sprint: runSprint, rope: runRope, memory: runMemory }[mode];
  render('');
  run(document.querySelector('#app'), courses, (result) => finish(mode, scope, result));
}

// ---------------------------------------------------------------------------
// Juice: sounds, floating points, countdown, shakes

const audio = { ctx: null };
export function tone(freqs, { type = 'sine', step = 0.08, length = 0.14, gain = 0.12 } = {}) {
  if (!state.settings.sound) return;
  try {
    const ctx = (audio.ctx ||= new AudioContext());
    freqs.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = f;
      const t = ctx.currentTime + i * step;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + length);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + length + 0.02);
    });
  } catch { /* sound is optional */ }
}
export const sfx = {
  // Each answer in a streak sounds a bit higher.
  right: (streak) => tone([523 * 2 ** (Math.min(streak, 12) / 12), 784 * 2 ** (Math.min(streak, 12) / 12)]),
  wrong: () => { tone([180, 140], { type: 'sawtooth', gain: 0.06 }); navigator.vibrate?.(70); },
  tick: () => tone([880], { length: 0.05, gain: 0.05 }),
  go: () => tone([660, 990], { step: 0.06 }),
  win: () => tone([523, 659, 784, 1047], { step: 0.1, length: 0.22 }),
  lose: () => tone([392, 330, 262], { type: 'triangle', step: 0.14, length: 0.25 }),
  flip: () => tone([1200], { length: 0.04, gain: 0.04 }),
};

/** "+150" rising from an element. */
export function popup(near, text, cls = '') {
  const screen = near.closest('.game-screen');
  if (!screen) return;
  const a = near.getBoundingClientRect();
  const b = screen.getBoundingClientRect();
  const el = document.createElement('span');
  el.className = `pop-points ${cls}`;
  el.textContent = text;
  el.style.left = `${a.left - b.left + a.width / 2}px`;
  el.style.top = `${a.top - b.top}px`;
  screen.append(el);
  setTimeout(() => el.remove(), 900);
}

export const shake = (el) => {
  el.classList.remove('shake-screen');
  void el.offsetWidth; // restart the animation
  el.classList.add('shake-screen');
};

/** 3, 2, 1, start: a moment to get ready. Resolves when the game should begin. */
export function countdown(screen) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'countdown';
    screen.append(el);
    const steps = ['3', '2', '1', 'Start!'];
    let i = 0;
    const show = () => {
      if (!screen.isConnected) return;
      if (i === steps.length) {
        el.remove();
        return resolve();
      }
      el.innerHTML = `<span>${steps[i]}</span>`;
      (i === steps.length - 1 ? sfx.go : sfx.tick)();
      i++;
      setTimeout(show, i === steps.length ? 450 : 600);
    };
    show();
  });
}

/** setTimeout that does nothing once the game screen is gone. */
export const later = (root, fn, ms) => setTimeout(() => root.isConnected && fn(), ms);

export function frame(root, { title, stats, quit = '#/games' }) {
  root.innerHTML = `
    <div class="game-screen">
      <header class="game-top">
        <button class="icon-btn" data-quit aria-label="Zakończ grę">✕</button>
        <b>${title}</b>
        <span class="game-stats" aria-live="polite">${stats}</span>
      </header>
      <main class="game-body"></main>
    </div>`;
  root.querySelector('[data-quit]').onclick = () => go(quit, { replace: true });
  return { screen: root.querySelector('.game-screen'), body: root.querySelector('.game-body'), stats: root.querySelector('.game-stats') };
}

const loop = (root, fn) => {
  let last = performance.now();
  const tick = (t) => {
    if (!root.isConnected) return;
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    if (fn(dt, t) !== false) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const questionHtml = (q) => `${q.kicker ? `<p class="ex-kicker">${esc(q.kicker)}</p>` : ''}<h3>${esc(q.q)}</h3>`;
const optionsHtml = (q) => q.options.map((o, i) => `<button class="option game-option" data-i="${i}">${esc(o)}</button>`).join('');

/**
 * One question on screen: options, a verdict on tap, the points for it.
 * onAnswer({ ok, points, button }) is called once.
 */
export function ask(box, q, streak, onAnswer) {
  box.querySelector('.game-q').innerHTML = questionHtml(q);
  const opts = box.querySelector('.game-options');
  opts.classList.toggle('options-row', q.options.length === 2);
  opts.innerHTML = optionsHtml(q);
  const shown = performance.now();
  let done = false;
  opts.onclick = (e) => {
    const b = e.target.closest('.option');
    if (!b || done || b.disabled) return;
    done = true;
    const ok = Number(b.dataset.i) === q.answer;
    b.classList.add(ok ? 'right' : 'wrong');
    if (!ok) opts.querySelector(`[data-i="${q.answer}"]`).classList.add('right');
    opts.querySelectorAll('.option').forEach((x) => { x.disabled = true; });
    onAnswer({ ok, points: ok ? answerPoints(q.options.length, performance.now() - shown, streak) : 0, button: b });
  };
  return {
    // Someone else answered first: show the answer and stop taking taps.
    close() {
      done = true;
      opts.querySelectorAll('.option').forEach((x) => { x.disabled = true; });
      opts.querySelector(`[data-i="${q.answer}"]`).classList.add('right');
    },
  };
}

// ---------------------------------------------------------------------------
// Result screen

/** result: { score, title, right, lines: [html], mistakes: [{ q, answer }], extra } */
function finish(mode, scope, result) {
  const info = GAMES[mode];
  const g = games();
  const key = `${mode}|${scope}`;
  const stars = starsFor(mode, result.score, result.extra);
  const old = g.best[key];
  const record = result.score > 0 && (!old || result.score > old.score);
  if (record || (old && stars > old.stars)) g.best[key] = { score: Math.max(result.score, old?.score ?? 0), stars: Math.max(stars, old?.stars ?? 0) };
  if (mode === 'rope' && result.extra.won) g.beaten[result.extra.bot] = true;
  const xpHtml = awardXp(result.right);
  const lost = mode === 'rope' && !result.extra.won;
  (lost ? sfx.lose : sfx.win)();
  render(`
    <main class="page game-over">
      <section class="hero-card game-result ${lost ? 'game-lost' : ''}">
        ${record && old ? `<div class="done-burst" aria-hidden="true">${confetti(18)}</div>` : ''}
        <p class="hero-kicker">${info.icon} ${info.name}</p>
        <h2>${record && old ? 'Nowy rekord!' : result.title}</h2>
        <p class="big-stars">${starsHtml(stars)}</p>
        <p class="game-score"><b>${result.score}</b> pkt</p>
        <p>${record && old ? `Poprzedni rekord: ${old.score} pkt` : old ? `Rekord: ${old.score} pkt` : 'Pierwszy wynik, od razu rekord.'}</p>
        ${result.lines.map((l) => `<p>${l}</p>`).join('')}
        ${xpHtml}
      </section>
      ${mode === 'sprint' || mode === 'memory' ? `<p class="muted small center">Gwiazdki: ${info.stars.map((t, i) => `${'★'.repeat(i + 1)} od ${t}`).join(' · ')} pkt</p>` : ''}
      ${result.mistakes.length ? `
        <section class="card-box">
          <h2>Do zapamiętania</h2>
          <ul class="mistakes">${result.mistakes.slice(0, 12).map((m) => `<li><span>${esc(m.q)}</span><b>${esc(m.answer)}</b></li>`).join('')}</ul>
        </section>` : ''}
      <div class="row-btns">
        <button class="btn btn-ghost" data-act="games">Inne gry</button>
        <button class="btn btn-primary" data-act="again">Jeszcze raz</button>
      </div>
    </main>`, {
    again: () => go(`#/game/${mode}/${scope}`),
    games: () => go('#/games', { replace: true }),
  });
}

// ---------------------------------------------------------------------------
// Sprint: a time attack. Right answers add time, wrong ones take it, speed and streaks score.

function runSprint(app, courses, done) {
  // Easier questions first, harder ones as the clock runs.
  const pool = quickQuestions(courses).sort((a, b) => a.hard - b.hard);
  const next = deck(pool);
  const { screen, body, stats } = frame(app, { title: '⚡ Błyskawica', stats: '0 pkt' });
  body.innerHTML = `
    <div class="timer"><i></i><span class="timer-s"></span></div>
    <div class="combo-row"><span class="combo" hidden></span></div>
    <div class="game-q"></div>
    <div class="options game-options"></div>`;
  const bar = body.querySelector('.timer i');
  const secs = body.querySelector('.timer-s');
  const combo = body.querySelector('.combo');
  let left = SPRINT.start;
  let score = 0;
  let streak = 0;
  let best = 0;
  let right = 0;
  let asked = 0;
  let running = false;
  const mistakes = [];
  const showCombo = () => {
    const m = comboOf(streak);
    combo.hidden = m === 1;
    combo.textContent = `🔥 ${streak} z rzędu · ×${m}`;
    combo.style.setProperty('--heat', String(m - 1));
  };
  const nextQuestion = () => {
    const q = next();
    ask(body, q, streak, ({ ok, points, button }) => {
      asked++;
      if (ok) {
        right++;
        score += points;
        streak++;
        best = Math.max(best, streak);
        left = Math.min(SPRINT.max, left + SPRINT.gain);
        sfx.right(streak);
        popup(button, `+${points}`);
        if (streak % 3 === 0) popup(combo, `×${comboOf(streak)}!`, 'pop-combo');
      } else {
        streak = 0;
        left -= SPRINT.loss;
        mistakes.push({ q: q.q, answer: q.options[q.answer] });
        sfx.wrong();
        shake(screen);
        popup(bar, `−${SPRINT.loss} s`, 'pop-bad');
      }
      stats.textContent = `${score} pkt`;
      showCombo();
      later(app, () => left > 0 && nextQuestion(), ok ? 220 : 800);
    });
  };
  countdown(screen).then(() => {
    running = true;
    nextQuestion();
  });
  let lastTick = 0;
  loop(app, (dt) => {
    if (running) left -= dt;
    bar.style.width = `${Math.max(0, left / SPRINT.max) * 100}%`;
    bar.classList.toggle('low', left < 8);
    secs.textContent = `${Math.max(0, Math.ceil(left))} s`;
    if (running && left < 5 && Math.ceil(left) !== lastTick) {
      lastTick = Math.ceil(left);
      sfx.tick();
    }
    if (left > 0) return true;
    running = false;
    done({
      score,
      right,
      title: 'Koniec czasu!',
      lines: [`Dobrze: <b>${right}</b> z ${asked} · najdłuższa seria: <b>${best}</b>`],
      mistakes,
    });
    return false;
  });
}

// ---------------------------------------------------------------------------
// Tug of war: the student against a robot. Whoever answers right first pulls the rope.

function runRope(app, courses, done) {
  const { screen, body, stats } = frame(app, { title: '🪢 Przeciąganie liny', stats: '' });
  body.innerHTML = `
    <section class="bot-pick">
      <h2>Wybierz przeciwnika</h2>
      ${Object.entries(BOTS).map(([id, b]) => {
        const won = games().beaten[id];
        return `<button class="bot-btn" data-bot="${id}"><span class="bot-face">${b.emoji}</span><span><b>${b.name}</b><small>${Math.round(b.right * 100)}% trafień, odpowiada w ${b.wait[0] / 1000}–${b.wait[1] / 1000} s</small></span>${starsHtml(b.stars)}${won ? '<em>pokonany ✓</em>' : ''}</button>`;
      }).join('')}
    </section>`;
  body.onclick = (e) => {
    const id = e.target.closest('[data-bot]')?.dataset.bot;
    if (id) {
      body.onclick = null;
      play(id);
    }
  };

  function play(botId) {
    const bot = BOTS[botId];
    const next = deck(quickQuestions(courses));
    const me = state.profile.avatar || '🙂';
    body.innerHTML = `
      <div class="arena">
        <div class="fighter bot"><span>${bot.emoji}</span><small>${bot.name}</small></div>
        <div class="rope"><i class="rope-line"></i><i class="rope-mid"></i><b class="knot">🎀</b></div>
        <div class="fighter me"><span>${esc(me)}</span><small>Ty</small></div>
      </div>
      <div class="bot-think"><i></i><span>${bot.emoji} myśli…</span></div>
      <div class="game-q"></div>
      <div class="options game-options"></div>
      <p class="rope-note muted small center" aria-live="polite"></p>`;
    const knot = body.querySelector('.knot');
    const arena = body.querySelector('.arena');
    const think = body.querySelector('.bot-think i');
    const note = body.querySelector('.rope-note');
    let pos = 0; // −goal: the robot wins, +goal: you win
    let score = 0;
    let streak = 0;
    let right = 0;
    let asked = 0;
    let botTimer = null;
    let over = false;
    const mistakes = [];
    const show = () => {
      knot.style.setProperty('--pos', String(pos / ROPE.goal));
      arena.style.setProperty('--lean', String(pos / ROPE.goal));
      stats.textContent = `${score} pkt`;
    };
    const pull = (dir) => {
      pos += dir;
      arena.classList.remove('tug-me', 'tug-bot');
      void arena.offsetWidth;
      arena.classList.add(dir > 0 ? 'tug-me' : 'tug-bot');
      show();
      if (Math.abs(pos) < ROPE.goal) return false;
      over = true;
      const won = pos > 0;
      if (won) score += 500 * bot.stars;
      later(app, () => done({
        score,
        right,
        title: won ? `Wygrana z: ${bot.name} ${bot.emoji}` : `${bot.emoji} tym razem wygrał`,
        lines: [`Dobrze: <b>${right}</b> z ${asked}${won ? ` · bonus za wygraną: <b>${500 * bot.stars}</b>` : ''}`],
        mistakes,
        extra: { won, bot: botId },
      }), 900);
      return true;
    };
    const round = () => {
      if (over) return;
      const q = next();
      // The robot answers after a while, right or wrong; the bar shows it coming.
      const wait = bot.wait[0] + Math.random() * (bot.wait[1] - bot.wait[0]);
      const botRight = Math.random() < bot.right;
      think.style.transition = 'none';
      think.style.width = '0%';
      void think.offsetWidth;
      think.style.transition = `width ${wait}ms linear`;
      think.style.width = '100%';
      note.textContent = '';
      const turn = ask(body, q, streak, ({ ok, points, button }) => {
        clearTimeout(botTimer);
        think.style.transition = 'none';
        asked++;
        if (ok) {
          right++;
          streak++;
          score += points;
          sfx.right(streak);
          popup(button, `+${points}`);
          if (!pull(1)) later(app, round, 500);
        } else {
          streak = 0;
          mistakes.push({ q: q.q, answer: q.options[q.answer] });
          sfx.wrong();
          shake(screen);
          note.textContent = `Pudło! ${bot.emoji} ciągnie.`;
          if (!pull(-1)) later(app, round, 1100);
        }
      });
      botTimer = later(app, () => {
        if (over) return;
        if (botRight) {
          turn.close();
          asked++;
          streak = 0;
          mistakes.push({ q: q.q, answer: q.options[q.answer] });
          note.textContent = `${bot.emoji} był szybszy!`;
          sfx.wrong();
          if (!pull(-1)) later(app, round, 1200);
        } else {
          // A wrong robot gives the student all the time they need.
          note.textContent = `${bot.emoji} się pomylił! Masz czas.`;
          think.classList.add('missed');
          later(app, () => think.classList.remove('missed'), 600);
        }
      }, wait);
    };
    show();
    countdown(screen).then(round);
  }
}

// ---------------------------------------------------------------------------
// Memory: look, remember, match. Each board cleared brings a bigger one and more time.

function runMemory(app, courses, done) {
  const all = memoryPairs(courses);
  const { screen, body, stats } = frame(app, { title: '🃏 Memory', stats: '0 pkt' });
  body.innerHTML = `
    <div class="timer"><i></i><span class="timer-s"></span></div>
    <p class="mem-banner" aria-live="polite"></p>
    <div class="memory"></div>`;
  const bar = body.querySelector('.timer i');
  const secs = body.querySelector('.timer-s');
  const banner = body.querySelector('.mem-banner');
  const grid = body.querySelector('.memory');
  let left = MEMORY.seconds;
  let running = false;
  let score = 0;
  let streak = 0;
  let found = 0;
  let missed = 0;
  let board = 0;
  let offset = 0;
  let cards = [];
  let open = [];
  let pairsOnBoard = 0;
  let foundOnBoard = 0;
  let peek = null; // the board being looked at, until play starts

  const deal = () => {
    const n = Math.min(MEMORY.boards[Math.min(board, MEMORY.boards.length - 1)], all.length);
    if (offset + n > all.length) offset = 0;
    const pairs = all.slice(offset, offset + n);
    offset += n;
    pairsOnBoard = n;
    foundOnBoard = 0;
    cards = shuffle(pairs.flatMap((p, k) => [{ k, text: p.a, side: 'a' }, { k, text: p.b, side: 'b' }]));
    grid.style.setProperty('--cols', cards.length > 12 || cards.length === 8 ? 4 : 3);
    grid.innerHTML = cards.map((c, i) => `
      <button class="mem-card up side-${c.side}" data-i="${i}"><span class="mem-back" aria-hidden="true">?</span><span class="mem-face">${esc(c.text)}</span></button>`).join('');
    // A good look at every card first, with the clock stopped; starting early earns a bonus.
    running = false;
    const ms = MEMORY.peekMs(n);
    const shown = performance.now();
    const token = {};
    peek = token;
    banner.innerHTML = `
      <span>Plansza ${board + 1}: zapamiętaj karty!</span>
      <button class="btn btn-primary mem-ready" style="--peek:${ms}ms">Gotowe, gram ▶</button>`;
    const begin = (early) => {
      if (peek !== token) return;
      peek = null;
      const bonus = early ? MEMORY.readyBonus * Math.floor((ms - (performance.now() - shown)) / 1000) : 0;
      if (bonus > 0) {
        score += bonus;
        stats.textContent = `${score} pkt`;
        popup(bar, `+${bonus} za szybki start`, 'pop-combo');
      }
      grid.querySelectorAll('.mem-card').forEach((x) => x.classList.remove('up'));
      banner.textContent = 'Łącz w pary!';
      running = true;
    };
    banner.querySelector('.mem-ready').onclick = () => begin(true);
    later(app, () => begin(false), ms);
  };

  grid.onclick = (e) => {
    const el = e.target.closest('.mem-card');
    if (!running || !el || el.classList.contains('up') || open.length === 2) return;
    el.classList.add('up');
    sfx.flip();
    open.push(el);
    if (open.length < 2) return;
    const [a, b] = open.map((x) => cards[x.dataset.i]);
    if (a.k === b.k) {
      streak++;
      found++;
      foundOnBoard++;
      const points = Math.round(100 * Math.min(3, 1 + (streak - 1) * 0.5));
      score += points;
      open.forEach((x) => x.classList.add('matched'));
      popup(open[1], `+${points}`);
      sfx.right(streak);
      open = [];
      if (foundOnBoard === pairsOnBoard) {
        const bonus = MEMORY.clearBonus * (board + 1);
        score += bonus;
        left += MEMORY.clearSeconds;
        popup(bar, `Plansza! +${bonus} pkt, +${MEMORY.clearSeconds} s`, 'pop-combo');
        sfx.win();
        board++;
        running = false;
        later(app, deal, 700);
      }
    } else {
      streak = 0;
      missed++;
      const pair = open;
      sfx.wrong();
      later(app, () => {
        pair.forEach((x) => x.classList.remove('up'));
        open = [];
      }, 750);
    }
    stats.textContent = `${score} pkt`;
  };

  countdown(screen).then(deal);
  loop(app, (dt) => {
    if (running) left -= dt;
    bar.style.width = `${Math.min(1, Math.max(0, left / MEMORY.seconds)) * 100}%`;
    bar.classList.toggle('low', left < 8);
    secs.textContent = `${Math.max(0, Math.ceil(left))} s`;
    if (left > 0) return true;
    running = false;
    done({
      score,
      right: found,
      title: 'Koniec czasu!',
      lines: [`Pary: <b>${found}</b> · plansze: <b>${board}</b> · chybione: ${missed}`],
      mistakes: [],
    });
    return false;
  });
}
