// Games made of the student's own tasks: a 60-second sprint, a memory board of pairs and
// falling answers. They are practice for fun: XP and records, but the study plan and the
// memory model are left alone.

import { state, save, logToday, getCourse } from './store.js';
import { render, go, nav, topbar, subjectIcon } from './ui.js';
import { esc, shuffle, plural, normalizeAnswer } from './util.js';
import { distractors, asChoice, confetti } from './lesson.js';
import { syncSoon } from './classroom.js';
import { isActive } from './srs.js';

export const gameRoutes = [
  [/^#\/games$/, viewGames],
  [/^#\/game\/(sprint|pairs|rain)\/([\w-]+)$/, viewGame],
];

const SPRINT_SECONDS = 60;
const SPRINT_PENALTY = 3; // seconds lost for a wrong answer
const PAIRS = 6;
const RAIN_LIVES = 3;
const XP_PER_RIGHT = 2;
const XP_MAX = 60; // per game, so games never outweigh learning

const GAMES = {
  sprint: { icon: '⚡', name: 'Błyskawica', about: `${SPRINT_SECONDS} sekund, jak najwięcej dobrych odpowiedzi. Seria podbija mnożnik, błąd zabiera ${SPRINT_PENALTY} s.`, unit: 'pkt' },
  pairs: { icon: '🃏', name: 'Memory', about: `Odkrywaj karty i łącz pojęcia w pary. ${PAIRS} par, jak najmniej ruchów.`, unit: 'ruchów', lowerBetter: true },
  rain: { icon: '🌧️', name: 'Deszcz odpowiedzi', about: `Odpowiedzi spadają z nieba. Złap dobrą, zanim spadnie. ${RAIN_LIVES} życia, z każdą odpowiedzią szybciej.`, unit: 'pkt' },
};

const games = () => (state.games ??= { scope: 'all', best: {} });
const coursesWithTasks = () => state.courses.filter((c) => c.items.length);
const scopeCourses = (scope) => (scope === 'all' ? coursesWithTasks() : [getCourse(scope)].filter((c) => c?.items.length));

// ---------------------------------------------------------------------------
// Questions from tasks

const clozeText = (q) => q.replace('___', '…');

/**
 * Quick one-tap questions: { q, options, answer, course, kicker }. Tasks already practised
 * come first, so a game is mostly a fun review rather than new material.
 */
export function quickQuestions(courses, { maxOption = 140 } = {}) {
  const out = [];
  const add = (q, course, it) => {
    if (q.options.every((o) => o.length <= maxOption)) out.push({ kicker: '', ...q, course, seen: !!it.srs });
  };
  for (const course of courses) {
    for (const it of course.items) {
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
      }
    }
  }
  const seen = out.filter((x) => x.seen);
  const fresh = out.filter((x) => !x.seen);
  return [...shuffle(seen), ...shuffle(fresh)];
}

/** Pairs for the memory board: short texts only, every text on one card. */
export function memoryPairs(courses) {
  const pairs = [];
  const used = new Set();
  const add = (a, b, course) => {
    const ka = normalizeAnswer(a);
    const kb = normalizeAnswer(b);
    if (!a || !b || a.length > 48 || b.length > 48 || ka === kb || used.has(ka) || used.has(kb)) return;
    used.add(ka);
    used.add(kb);
    pairs.push({ a, b, course });
  };
  for (const course of courses) {
    for (const it of shuffle(course.items)) {
      if (it.type === 'match') {
        // Only pairs whose right side is unique, or two cards would both fit.
        const counts = new Map();
        for (const [, r] of it.pairs) counts.set(normalizeAnswer(r), (counts.get(normalizeAnswer(r)) ?? 0) + 1);
        for (const [l, r] of it.pairs) if (counts.get(normalizeAnswer(r)) === 1) add(l, r, course);
      } else if (it.type === 'flashcard') add(it.q, it.answer, course);
      else if (it.type === 'cloze' && it.q.length <= 48) add(clozeText(it.q), it.accept[0], course);
    }
  }
  return shuffle(pairs);
}

// ---------------------------------------------------------------------------
// Games screen

function viewGames() {
  const g = games();
  const courses = coursesWithTasks();
  if (g.scope !== 'all' && !courses.some((c) => c.id === g.scope)) g.scope = 'all';
  const list = scopeCourses(g.scope);
  const questions = quickQuestions(list).length;
  const pairs = memoryPairs(list).length;
  const ready = { sprint: questions >= 4, rain: questions >= 4, pairs: pairs >= 4 };
  const sorted = [...courses].sort((a, b) => Number(isActive(b)) - Number(isActive(a)) || a.testDate.localeCompare(b.testDate));

  render(`
    <header class="appbar"><div class="brand">🎮 Gry</div></header>
    <main class="page games">
      ${courses.length ? `
        <p class="muted">Zadania z twoich sprawdzianów w szybkiej, zabawnej wersji. Gry nie zmieniają planu nauki, ale dają XP.</p>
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
                    ? `<span class="game-best">${best != null ? `🏆 Rekord: ${best} ${info.unit}` : 'Jeszcze nie grano'}</span>`
                    : `<span class="game-best">Za mało zadań${id === 'pairs' ? ' z krótkimi odpowiedziami' : ''} w tym zakresie.</span>`}
                </span>
              </a>`;
          }).join('')}
        </div>` : `
        <section class="card-box">
          <h2>Najpierw zadania</h2>
          <p class="muted">Gry robią się z zadań twoich sprawdzianów. Dodaj sprawdzian i wklej zadania z czatu.</p>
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
  if (!courses.length) return go('#/games');
  const run = { sprint: runSprint, pairs: runPairs, rain: runRain }[mode];
  render('');
  run(document.querySelector('#app'), courses, (result) => finish(mode, scope, result));
}

// ---------------------------------------------------------------------------
// Shared game frame and the result screen

function frame(root, { title, stats }) {
  root.innerHTML = `
    <div class="game-screen">
      <header class="game-top">
        <button class="icon-btn" data-quit aria-label="Zakończ grę">✕</button>
        <b>${title}</b>
        <span class="game-stats" aria-live="polite">${stats}</span>
      </header>
      <main class="game-body"></main>
    </div>`;
  root.querySelector('[data-quit]').onclick = () => go('#/games', { replace: true });
  return { body: root.querySelector('.game-body'), stats: root.querySelector('.game-stats'), top: root.querySelector('.game-top') };
}

/** result: { score, xpFor, lines: [html], mistakes: [{ q, answer }] } */
function finish(mode, scope, result) {
  const info = GAMES[mode];
  const g = games();
  const key = `${mode}|${scope}`;
  const old = g.best[key];
  const record = old == null || (info.lowerBetter ? result.score < old : result.score > old);
  if (record) g.best[key] = result.score;
  g.played = (g.played ?? 0) + 1;
  const xp = Math.min(XP_MAX, result.xpFor);
  if (xp) logToday({ xp });
  save();
  syncSoon();
  render(`
    <main class="page game-over">
      <section class="hero-card game-result">
        ${record && old != null ? `<div class="done-burst" aria-hidden="true">${confetti(16)}</div>` : ''}
        <p class="hero-kicker">${info.icon} ${info.name}</p>
        <h2>${record && old != null ? 'Nowy rekord!' : result.title}</h2>
        <p class="game-score"><b>${result.score}</b> ${info.unit}</p>
        <p>${record && old != null ? `Poprzedni: ${old} ${info.unit}` : old != null ? `Rekord: ${old} ${info.unit}` : 'Pierwszy wynik zapisany jako rekord.'}</p>
        ${result.lines.map((l) => `<p>${l}</p>`).join('')}
        <p class="game-xp">+${xp} XP</p>
      </section>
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

/** Options as buttons; calls pick(index, button). */
function optionButtons(q, cls = '') {
  return q.options.map((o, i) => `<button class="option game-option ${cls}" data-i="${i}">${esc(o)}</button>`).join('');
}

const solutionOf = (q) => q.options[q.answer];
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

// ---------------------------------------------------------------------------
// Sprint: 60 seconds, a combo multiplier, wrong answers cost time

function runSprint(app, courses, done) {
  const pool = quickQuestions(courses);
  const { body, stats } = frame(app, { title: '⚡ Błyskawica', stats: '' });
  body.innerHTML = `
    <div class="timer"><i></i></div>
    <div class="sprint-row"><span class="combo" hidden></span></div>
    <div class="game-q"></div>
    <div class="options game-options"></div>`;
  const bar = body.querySelector('.timer i');
  const combo = body.querySelector('.combo');
  let left = SPRINT_SECONDS;
  let score = 0;
  let streak = 0;
  let right = 0;
  let asked = 0;
  let i = 0;
  let locked = false;
  const mistakes = [];
  const mult = () => Math.min(4, 1 + Math.floor(streak / 3));
  const show = () => {
    stats.textContent = `${score} pkt`;
    combo.hidden = mult() < 2;
    combo.textContent = `🔥 ×${mult()}`;
  };
  const next = () => {
    if (i >= pool.length) i = 0;
    const q = pool[i++];
    body.querySelector('.game-q').innerHTML = `${q.kicker ? `<p class="ex-kicker">${esc(q.kicker)}</p>` : ''}<h3>${esc(q.q)}</h3>`;
    const opts = body.querySelector('.game-options');
    opts.classList.toggle('options-row', q.options.length === 2);
    opts.innerHTML = optionButtons(q);
    opts.onclick = (e) => {
      const b = e.target.closest('.option');
      if (!b || locked) return;
      locked = true;
      asked++;
      const ok = Number(b.dataset.i) === q.answer;
      b.classList.add(ok ? 'right' : 'wrong');
      if (ok) {
        right++;
        streak++;
        score += 10 * mult();
      } else {
        streak = 0;
        left -= SPRINT_PENALTY;
        opts.querySelector(`[data-i="${q.answer}"]`).classList.add('right');
        mistakes.push({ q: q.q, answer: solutionOf(q) });
        navigator.vibrate?.(60);
      }
      show();
      setTimeout(() => {
        locked = false;
        if (left > 0) next();
      }, ok ? 250 : 700);
    };
  };
  show();
  next();
  loop(app, (dt) => {
    left -= dt;
    bar.style.width = `${Math.max(0, left / SPRINT_SECONDS) * 100}%`;
    bar.classList.toggle('low', left < 10);
    if (left > 0) return true;
    done({
      score,
      title: 'Koniec czasu!',
      xpFor: right * XP_PER_RIGHT,
      lines: [`Dobrze: <b>${right}</b> z ${asked}`],
      mistakes,
    });
    return false;
  });
}

// ---------------------------------------------------------------------------
// Memory: flip two cards, keep them if they belong together

function runPairs(app, courses, done) {
  const pairs = memoryPairs(courses).slice(0, PAIRS);
  const cards = shuffle(pairs.flatMap((p, k) => [{ k, text: p.a, side: 'a' }, { k, text: p.b, side: 'b' }]));
  const { body, stats } = frame(app, { title: '🃏 Memory', stats: '0 ruchów' });
  body.innerHTML = `<div class="memory">${cards.map((c, i) => `
    <button class="mem-card" data-i="${i}" aria-label="Karta ${i + 1}"><span class="mem-back" aria-hidden="true">?</span><span class="mem-face">${esc(c.text)}</span></button>`).join('')}</div>`;
  const started = Date.now();
  let open = [];
  let moves = 0;
  let found = 0;
  let wrong = 0;
  const grid = body.querySelector('.memory');
  grid.onclick = (e) => {
    const el = e.target.closest('.mem-card');
    if (!el || el.classList.contains('up') || open.length === 2) return;
    el.classList.add('up');
    el.setAttribute('aria-label', cards[el.dataset.i].text);
    open.push(el);
    if (open.length < 2) return;
    moves++;
    stats.textContent = `${moves} ${plural(moves, 'ruch', 'ruchy', 'ruchów')}`;
    const [a, b] = open.map((x) => cards[x.dataset.i]);
    if (a.k === b.k) {
      open.forEach((x) => x.classList.add('matched'));
      open = [];
      if (++found === pairs.length) {
        const sec = Math.round((Date.now() - started) / 1000);
        setTimeout(() => done({
          score: moves,
          title: 'Wszystkie pary!',
          xpFor: 10 + Math.max(0, 2 * (pairs.length * 2 - moves)) + pairs.length,
          lines: [`Czas: <b>${sec} s</b>, chybione: ${wrong}`],
          mistakes: [],
        }), 600);
      }
    } else {
      wrong++;
      const pair = open;
      setTimeout(() => {
        pair.forEach((x) => {
          x.classList.remove('up');
          x.setAttribute('aria-label', `Karta ${Number(x.dataset.i) + 1}`);
        });
        open = [];
      }, 900);
    }
  };
}

// ---------------------------------------------------------------------------
// Rain: the answers fall, catch the right one before it lands

function runRain(app, courses, done) {
  const pool = quickQuestions(courses, { maxOption: 60 });
  const { body, stats } = frame(app, { title: '🌧️ Deszcz', stats: '' });
  body.innerHTML = `<div class="game-q rain-q"></div><div class="sky"></div>`;
  const sky = body.querySelector('.sky');
  let lives = RAIN_LIVES;
  let score = 0;
  let speed = 55; // px per second
  let i = 0;
  let drops = [];
  let q = null;
  let pause = 0;
  const mistakes = [];
  const show = () => { stats.textContent = `${'❤️'.repeat(lives)}${'🤍'.repeat(RAIN_LIVES - lives)} ${score} pkt`; };

  const next = () => {
    if (i >= pool.length) i = 0;
    q = pool[i++];
    body.querySelector('.rain-q').innerHTML = `${q.kicker ? `<p class="ex-kicker">${esc(q.kicker)}</p>` : ''}<h3>${esc(q.q)}</h3>`;
    sky.innerHTML = '';
    // Staggered in two lanes, so each can be read before the next arrives.
    drops = shuffle(q.options.map((_, k) => k)).map((k, n) => {
      const el = document.createElement('button');
      el.className = `drop lane${n % 2}`;
      el.dataset.i = k;
      el.textContent = q.options[k];
      sky.append(el);
      return { el, k, y: -60 - n * 95 };
    });
  };
  const lose = (why) => {
    lives--;
    navigator.vibrate?.(80);
    mistakes.push({ q: q.q, answer: solutionOf(q) });
    sky.classList.add('hit');
    setTimeout(() => sky.classList.remove('hit'), 300);
    show();
    if (why === 'missed') {
      pause = 0.9;
      drops.forEach((d) => d.el.classList.add(d.k === q.answer ? 'right' : 'gone'));
    }
  };

  sky.onclick = (e) => {
    const el = e.target.closest('.drop');
    if (!el || pause > 0 || el.classList.contains('gone')) return;
    if (Number(el.dataset.i) === q.answer) {
      score++;
      speed *= 1.07;
      el.classList.add('right');
      pause = 0.35;
      show();
    } else {
      el.classList.add('wrong', 'gone');
      lose('tapped');
    }
  };

  show();
  next();
  loop(app, (dt) => {
    if (lives <= 0) {
      done({ score, title: 'Koniec gry', xpFor: score * XP_PER_RIGHT, lines: [`Złapane: <b>${score}</b>`], mistakes });
      return false;
    }
    if (pause > 0) {
      pause -= dt;
      if (pause <= 0) next();
      return true;
    }
    const floor = sky.clientHeight;
    for (const d of drops) {
      d.y += speed * dt;
      d.el.style.transform = `translateY(${d.y}px)`;
    }
    const right = drops.find((d) => d.k === q.answer);
    if (right.y > floor - 30) lose('missed');
    return true;
  });
}
