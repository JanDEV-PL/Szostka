// Games made of the student's own tasks: Meteory and Tunel (action on a canvas, arcade.js)
// and Arena (boss fights, arena.js). This file holds what they share: questions from the
// tasks already met, scoring (right, fast, in a row), sounds, the frame, the result screen
// with XP (capped a day, so games never outweigh learning) and coins for the pet. The study
// plan and the memory model are left alone.

import { state, save, logToday, getCourse } from './store.js';
import { render, go, nav } from './ui.js';
import { esc, shuffle, normalizeAnswer, dayKey } from './util.js';
import { distractors, asChoice, confetti } from './lesson.js';
import { syncSoon } from './classroom.js';
import { isActive } from './srs.js';
import { subjectIcon } from './ui.js';
import { petSvg, pendingStudy, stageOf, payPet } from './pet.js';
import { runMeteors, runTunnel, arcadeQuestions, METEOR_STARS, TUNNEL_STARS } from './arcade.js';
import { runArena, BOSSES } from './arena.js';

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
  [/^#\/game\/(meteors|tunnel|arena)\/([\w-]+)$/, viewGame],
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

// Coins for the pet: one per 100 points, at most 40 a game (and a daily cap in pet.js).
const COINS_PER_GAME = 40;

const GAMES = {
  meteors: {
    icon: '☄️', name: 'Meteory', stars: METEOR_STARS,
    about: 'Kosmiczna obrona. Leć pod meteor z dobrą odpowiedzią i zestrzel go, unikaj skał. Trzy osłony.',
  },
  tunnel: {
    icon: '🌀', name: 'Tunel', stars: TUNNEL_STARS,
    about: 'Bieg przez neonowy tunel. Wskocz na tor z dobrą odpowiedzią, zanim dobiegniesz do bramy. Coraz szybciej.',
  },
  arena: {
    icon: '⚔️', name: 'Arena', stars: null,
    about: `${BOSSES.length} bossów do pokonania. Szybka odpowiedź to mocny cios, energia daje tarczę, leczenie i cios mocy.`,
  },
};

export function games() {
  const g = (state.games ??= { scope: 'all', best: {} });
  // Records from the first games were counted differently (moves, single points): start over.
  for (const [k, v] of Object.entries(g.best)) if (typeof v !== 'object') delete g.best[k];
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

// ---------------------------------------------------------------------------
// Games screen

export const starsHtml = (n, of = 3) => `<span class="stars" aria-label="${n} z ${of} gwiazdek">${'★'.repeat(n)}<i>${'★'.repeat(of - n)}</i></span>`;

function viewGames() {
  const g = games();
  const courses = coursesWithTasks();
  if (g.scope !== 'all' && !courses.some((c) => c.id === g.scope)) g.scope = 'all';
  const list = scopeCourses(g.scope);
  const questions = quickQuestions(list).length;
  const short = arcadeQuestions(list).length;
  const met = learnedCount(list);
  const ready = { meteors: short >= MIN_QUESTIONS, tunnel: short >= MIN_QUESTIONS, arena: questions >= MIN_QUESTIONS };
  const arenaStars = Object.values(g.arena?.stars ?? {}).reduce((n, x) => n + x, 0);
  const sorted = [...courses].sort((a, b) => Number(isActive(b)) - Number(isActive(a)) || a.testDate.localeCompare(b.testDate));
  const xpLeft = xpLeftToday();

  render(`
    <header class="appbar"><div class="brand">🎮 Gry</div></header>
    <main class="page games">
      ${petCard()}
      ${courses.length ? `
        <p class="muted">Pytania z tego, co już było na lekcjach. Za punkty zwierzaczek dostaje monety. Gry nie zmieniają planu nauki.</p>
        <div class="scope-chips" role="radiogroup" aria-label="Z czego grać">
          <button class="chip-btn ${g.scope === 'all' ? 'on' : ''}" data-act="scope:all" role="radio" aria-checked="${g.scope === 'all'}">Wszystko</button>
          ${sorted.map((c) => `<button class="chip-btn ${g.scope === c.id ? 'on' : ''}" data-act="scope:${c.id}" role="radio" aria-checked="${g.scope === c.id}">${subjectIcon(c.subject)} ${esc(c.subject)}: ${esc(c.topic)}</button>`).join('')}
        </div>
        <div class="game-cards">
          ${Object.entries(GAMES).map(([id, info]) => {
            const best = g.best[`${id}|${g.scope}`];
            return `
              <a class="game-card game-${id} ${ready[id] ? '' : 'off'}" ${ready[id] ? `href="#/game/${id}/${g.scope}"` : 'aria-disabled="true"'}>
                <span class="game-icon" aria-hidden="true">${info.icon}</span>
                <span class="game-text">
                  <b>${info.name}</b>
                  <span>${info.about}</span>
                  ${ready[id]
                    ? `<span class="game-best">${id === 'arena' ? `${starsHtml(1, 1)} ${arenaStars} / ${BOSSES.length * 3}` : best ? `${starsHtml(best.stars)} Rekord: ${best.score} pkt` : 'Jeszcze nie grano'}</span>`
                    : `<span class="game-best">${met < MIN_QUESTIONS ? 'Przeczytaj pierwszą lekcję, a gra się odblokuje. Pyta tylko o to, co już było.' : `Za mało przerobionych zadań${id === 'arena' ? '' : ' z krótkimi odpowiedziami'}. Zrób kolejną lekcję.`}</span>`}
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
  const run = { meteors: runMeteors, tunnel: runTunnel, arena: runArena }[mode];
  render('');
  run(document.querySelector('#app'), courses, (result) => finish(mode, scope, result), scope);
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
        <button class="exit-btn" data-quit aria-label="Wyjdź z gry">✕ <span>Wyjdź</span></button>
        <b>${title}</b>
        <span class="game-stats" aria-live="polite">${stats}</span>
      </header>
      <main class="game-body"></main>
    </div>`;
  root.querySelector('[data-quit]').onclick = () => go(quit, { replace: true });
  return { screen: root.querySelector('.game-screen'), body: root.querySelector('.game-body'), stats: root.querySelector('.game-stats') };
}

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

/**
 * result: { score, stars, title, right, lines: [html], mistakes: [{ q, answer }], won?, key?,
 * next?: { label, act }, back?: { label, href } }. key: where the record is kept (default: the
 * game and scope); next replaces "Jeszcze raz".
 */
function finish(mode, scope, result) {
  const info = GAMES[mode];
  const g = games();
  const key = result.key ?? `${mode}|${scope}`;
  const { stars } = result;
  const old = g.best[key];
  const record = result.score > 0 && (!old || result.score > old.score);
  if (record || (old && stars > old.stars)) g.best[key] = { score: Math.max(result.score, old?.score ?? 0), stars: Math.max(stars, old?.stars ?? 0) };
  const xpHtml = awardXp(result.right);
  const coins = payPet(Math.min(COINS_PER_GAME, Math.floor(result.score / 100)));
  const lost = result.won === false;
  (lost ? sfx.lose : sfx.win)();
  render(`
    <main class="page game-over">
      <section class="hero-card game-result ${lost ? 'game-lost' : ''}">
        ${record && old ? `<div class="done-burst" aria-hidden="true">${confetti(18)}</div>` : ''}
        <p class="hero-kicker">${info.icon} ${info.name}</p>
        <h2>${record && old && !lost ? 'Nowy rekord!' : result.title}</h2>
        <p class="big-stars">${starsHtml(stars)}</p>
        <p class="game-score"><b>${result.score}</b> pkt</p>
        <p>${record && old ? `Poprzedni rekord: ${old.score} pkt` : old ? `Rekord: ${old.score} pkt` : 'Pierwszy wynik, od razu rekord.'}</p>
        ${result.lines.map((l) => `<p>${l}</p>`).join('')}
        ${xpHtml}
        ${coins ? `<p class="game-coins">🐾 +${coins} 🪙 dla zwierzaczka</p>` : ''}
      </section>
      ${info.stars ? `<p class="muted small center">Gwiazdki: ${info.stars.map((t, i) => `${'★'.repeat(i + 1)} od ${t}`).join(' · ')} pkt</p>` : ''}
      ${result.mistakes.length ? `
        <section class="card-box">
          <h2>Do zapamiętania</h2>
          <ul class="mistakes">${result.mistakes.slice(0, 12).map((m) => `<li><span>${esc(m.q)}</span><b>${esc(m.answer)}</b></li>`).join('')}</ul>
        </section>` : ''}
      <div class="row-btns">
        <button class="btn btn-ghost" data-act="back">${esc(result.back?.label ?? 'Inne gry')}</button>
        <button class="btn btn-primary" data-act="again">${esc(result.next?.label ?? 'Jeszcze raz')}</button>
      </div>
    </main>`, {
    again: () => (result.next ? result.next.act() : go(`#/game/${mode}/${scope}`)),
    back: () => go(result.back?.href ?? '#/games', { replace: true }),
  });
}

