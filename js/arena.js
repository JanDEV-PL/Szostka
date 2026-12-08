// Arena: fights against a ladder of eight bosses. A right answer is a hit (harder when quick
// and in a streak), a wrong one lets the boss strike back, and the boss also strikes on its
// own clock. Right answers charge energy for three moves: a shield, a heal and a power blow.
// Each boss has a habit that gets in the way (hiding or shuffling the answers, freezing the
// energy). Beating one opens the next; stars come from the health left.

import { esc } from './util.js';
import { render } from './ui.js';
import { save } from './store.js';
import { games, frame, countdown, sfx, tone, quickQuestions, deck, shake, later, ask, starsHtml } from './games.js';
import { readTime } from './arcade.js';

const HERO_HP = 100;
const ENERGY_MAX = 5;
const MOVES = {
  shield: { icon: '🛡️', name: 'Tarcza', cost: 2, about: 'blokuje następny cios' },
  heal: { icon: '💚', name: 'Leczenie', cost: 3, about: '+30 zdrowia' },
  power: { icon: '⚡', name: 'Cios mocy', cost: 5, about: '45 obrażeń' },
};
// hp, seconds between its blows, damage, habit
export const BOSSES = [
  { name: 'Glutek', color: ['#86efac', '#16a34a'], shape: 'slime', hp: 60, every: 9, dmg: 10, habit: null },
  { name: 'Kamlot', color: ['#d6d3d1', '#57534e'], shape: 'golem', hp: 90, every: 8.5, dmg: 12, habit: null },
  { name: 'Iskrzak', color: ['#fdba74', '#ea580c'], shape: 'imp', hp: 95, every: 6.5, dmg: 12, habit: null },
  { name: 'Mrocznik', color: ['#a5b4fc', '#3730a3'], shape: 'ghost', hp: 110, every: 7.5, dmg: 14, habit: 'hide' },
  { name: 'Szponiak', color: ['#fde68a', '#b45309'], shape: 'imp', hp: 125, every: 6.5, dmg: 15, habit: null },
  { name: 'Mackozaur', color: ['#f0abfc', '#a21caf'], shape: 'slime', hp: 150, every: 7, dmg: 16, habit: 'shuffle' },
  { name: 'Lodogryz', color: ['#bae6fd', '#0369a1'], shape: 'golem', hp: 170, every: 6.5, dmg: 18, habit: 'freeze' },
  { name: 'Smoczysko', color: ['#fca5a5', '#991b1b'], shape: 'dragon', hp: 220, every: 5.5, dmg: 20, habit: 'shuffle' },
];
const HABITS = {
  hide: 'ukrywa odpowiedzi na chwilę',
  shuffle: 'czasem przestawia odpowiedzi',
  freeze: 'zamraża energię, gdy się pomylisz',
};

/** Damage of a right answer: 12, up to +8 when quick, more in a streak, ×1.5 when very quick. */
export function hitDamage(ms, streak) {
  const base = 12 + Math.round(8 * Math.max(0, 1 - ms / 6000));
  const crit = ms < 2500;
  return { dmg: Math.round(base * (1 + 0.25 * Math.min(streak, 4)) * (crit ? 1.5 : 1)), crit };
}

const arena = () => {
  const g = games();
  g.arena ??= { stars: {} };
  return g.arena;
};

// ---------------------------------------------------------------------------
// The boss, drawn

function bossSvg(b) {
  const [light, dark] = b.color;
  const id = `boss-g${BOSSES.indexOf(b)}`; // one page can show every boss
  const body = {
    slime: 'M30 150 C20 90 60 40 110 40 C160 40 200 90 190 150 C186 170 34 170 30 150 Z',
    golem: 'M40 160 L30 70 Q30 44 60 40 L160 40 Q190 44 190 70 L180 160 Z',
    imp: 'M110 30 L130 60 Q190 70 186 130 Q180 168 110 168 Q40 168 34 130 Q30 70 90 60 Z',
    ghost: 'M40 160 L40 90 Q40 36 110 36 Q180 36 180 90 L180 160 L156 144 L134 160 L110 144 L86 160 L64 144 Z',
    dragon: 'M110 40 Q170 40 186 100 Q196 150 150 166 L70 166 Q24 150 34 100 Q50 40 110 40 Z',
  }[b.shape];
  const extra = {
    golem: `<path d="M48 70 L62 60 M150 58 L170 72 M60 130 L80 126" stroke="${dark}" stroke-width="4" stroke-linecap="round" opacity="0.6"/>`,
    imp: `<path d="M70 62 L58 22 L88 52 Z M150 62 L162 22 L132 52 Z" fill="${dark}"/>`,
    dragon: `<path d="M68 52 L50 10 L86 44 Z M152 52 L170 10 L134 44 Z" fill="${dark}"/><path d="M36 110 Q4 96 10 60 Q30 86 44 90 Z M184 110 Q216 96 210 60 Q190 86 176 90 Z" fill="${dark}" opacity="0.85"/>`,
    slime: `<circle cx="70" cy="70" r="10" fill="#fff" opacity="0.35"/><circle cx="150" cy="140" r="6" fill="${dark}" opacity="0.3"/>`,
    ghost: '',
  }[b.shape];
  return `
    <svg class="boss-svg shape-${b.shape}" viewBox="0 0 220 180" aria-hidden="true">
      <defs><radialGradient id="${id}" cx="0.4" cy="0.3" r="0.8"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs>
      <ellipse cx="110" cy="172" rx="70" ry="7" fill="rgb(0 0 0 / 0.25)"/>
      <g class="boss-body">
        <path d="${body}" fill="url(#${id})" stroke="${dark}" stroke-width="4" stroke-linejoin="round"/>
        ${extra}
        <g class="boss-eyes">
          <path d="M70 92 L100 100" stroke="#1c1917" stroke-width="6" stroke-linecap="round"/>
          <path d="M150 92 L120 100" stroke="#1c1917" stroke-width="6" stroke-linecap="round"/>
          <ellipse cx="86" cy="110" rx="12" ry="10" fill="#fff"/><circle class="pupil" cx="89" cy="111" r="5" fill="#1c1917"/>
          <ellipse cx="134" cy="110" rx="12" ry="10" fill="#fff"/><circle class="pupil" cx="131" cy="111" r="5" fill="#1c1917"/>
        </g>
        <path d="M80 136 Q110 156 140 136 L134 146 L126 138 L118 148 L110 138 L102 148 L94 138 L86 146 Z" fill="#1c1917"/>
      </g>
    </svg>`;
}

// ---------------------------------------------------------------------------
// The ladder

export function runArena(app, courses, done, scope) {
  const a = arena();
  const open = (i) => i === 0 || a.stars[i - 1] > 0;
  const total = Object.values(a.stars).reduce((s, x) => s + x, 0);
  render(`
    <main class="page arena-ladder">
      <header class="game-top"><a class="icon-btn" href="#/games" aria-label="Wróć">←</a><b>⚔️ Arena</b><span class="game-stats">${starsHtml(1, 1)} ${total} / ${BOSSES.length * 3}</span></header>
      <p class="muted">Pokonuj bossów dobrymi odpowiedziami. Szybka odpowiedź to mocniejszy cios, seria go wzmacnia, a energia z dobrych odpowiedzi daje ruchy specjalne.</p>
      <ol class="boss-list">
        ${BOSSES.map((b, i) => `
          <li><button class="boss-card ${open(i) ? '' : 'locked'} ${a.stars[i] ? 'beaten' : ''}" data-act="fight:${i}" ${open(i) ? '' : 'disabled'}>
            <span class="boss-mini">${open(i) ? bossSvg(b) : '🔒'}</span>
            <span class="boss-info"><b>${i + 1}. ${open(i) ? b.name : '???'}</b>
              <small>${open(i) ? `❤️ ${b.hp} · cios ${b.dmg} co ${b.every} s${b.habit ? ` · ${HABITS[b.habit]}` : ''}` : 'Pokonaj poprzedniego bossa'}</small>
              ${a.stars[i] ? starsHtml(a.stars[i]) : ''}</span>
          </button></li>`).join('')}
      </ol>
    </main>`, {
    fight: (i) => fight(app, courses, Number(i), done, scope),
  });
}

// ---------------------------------------------------------------------------
// A fight

function fight(app, courses, n, done, scope) {
  const boss = BOSSES[n];
  const next = deck(quickQuestions(courses).sort((x, y) => x.hard - y.hard));
  const { screen, body, stats } = frame(app, { title: `⚔️ ${boss.name}`, stats: '', quit: `#/game/arena/${scope}` });
  body.classList.add('arena-body');
  body.innerHTML = `
    <section class="arena-field">
      <div class="boss-side">
        <div class="bar boss-hp"><b></b><i></i><span></span></div>
        <div class="boss-timer" title="Cios bossa"><i></i></div>
        <div class="boss-stage">${bossSvg(boss)}<div class="arena-fx"></div></div>
        ${boss.habit ? `<p class="boss-habit">${esc(boss.name)} ${HABITS[boss.habit]}</p>` : ''}
      </div>
      <div class="hero-side">
        <div class="bar hero-hp"><b></b><i></i><span></span></div>
        <div class="energy" aria-label="Energia"></div>
        <div class="arena-moves">${Object.entries(MOVES).map(([id, m]) => `<button class="arena-move" data-move="${id}" title="${m.about}"><span>${m.icon}</span><b>${m.name}</b><small>${'⚡'.repeat(m.cost)}</small></button>`).join('')}</div>
      </div>
    </section>
    <div class="game-q"></div>
    <div class="options game-options"></div>`;
  const f = {
    hp: boss.hp, hero: HERO_HP, energy: 0, streak: 0, right: 0, shield: false, frozen: 0,
    clock: 0, over: false, started: false, mistakes: [], dealt: 0,
  };
  const $ = (s) => body.querySelector(s);
  const stageEl = $('.boss-stage');
  let current = null;

  const float = (text, cls, where = stageEl) => {
    const el = document.createElement('span');
    el.className = `arena-pop ${cls}`;
    el.textContent = text;
    el.style.left = `${35 + Math.random() * 30}%`;
    where.append(el);
    setTimeout(() => el.remove(), 1000);
  };

  /** Restarts a one-shot CSS animation class on an element. */
  const flash = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  /** Sparks flying out of the boss: little spans, gone when their animation ends. */
  function sparks(colors, n = 14, spread = 90) {
    const fx = $('.arena-fx');
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      const a = Math.random() * Math.PI * 2, d = spread * (0.4 + Math.random() * 0.6);
      p.style.setProperty('--dx', `${Math.cos(a) * d}px`);
      p.style.setProperty('--dy', `${Math.sin(a) * d - 20}px`);
      p.style.background = colors[i % colors.length];
      fx.append(p);
      p.addEventListener('animationend', () => p.remove());
    }
  }
  function slash(crit) {
    const el = document.createElement('div');
    el.className = `arena-slash${crit ? ' crit' : ''}`;
    el.style.rotate = `${-35 + Math.random() * 25}deg`;
    $('.arena-fx').append(el);
    el.addEventListener('animationend', () => el.remove());
  }

  function paint() {
    $('.boss-hp i').style.width = `${(Math.max(0, f.hp) / boss.hp) * 100}%`;
    $('.boss-hp b').style.width = `${(Math.max(0, f.hp) / boss.hp) * 100}%`;
    $('.hero-hp b').style.width = `${(Math.max(0, f.hero) / HERO_HP) * 100}%`;
    $('.boss-hp span').textContent = `${boss.name} ${Math.max(0, Math.ceil(f.hp))}/${boss.hp}`;
    $('.hero-hp i').style.width = `${(f.hero / HERO_HP) * 100}%`;
    $('.hero-hp span').textContent = `Ty ${Math.max(0, Math.ceil(f.hero))}/${HERO_HP}${f.shield ? ' 🛡️' : ''}`;
    $('.energy').innerHTML = Array.from({ length: ENERGY_MAX }, (_, i) => `<i class="${i < f.energy ? 'on' : ''} ${f.frozen ? 'frozen' : ''}"></i>`).join('');
    body.querySelectorAll('.arena-move').forEach((b) => {
      const m = MOVES[b.dataset.move];
      b.disabled = f.over || !f.started || f.frozen > 0 || f.energy < m.cost || (b.dataset.move === 'shield' && f.shield);
    });
    stats.innerHTML = f.streak >= 3 ? `<span class="combo-chip">🔥${f.streak}</span>` : '';
  }

  function strike(dmg, text) {
    if (f.shield) {
      f.shield = false;
      float('🛡️ Zablokowane!', 'pop-block', $('.hero-side'));
      tone([300, 600], { type: 'triangle', step: 0.05 });
      return paint();
    }
    f.hero -= dmg;
    stageEl.classList.remove('windup');
    flash(stageEl, 'lunge');
    flash($('.arena-field'), 'hit-red');
    float(`−${dmg}${text ? ` ${text}` : ''}`, 'pop-hurt', $('.hero-side'));
    shake(screen);
    navigator.vibrate?.(80);
    tone([140, 90], { type: 'sawtooth', step: 0.06, gain: 0.08 });
    paint();
    if (f.hero <= 0) end(false);
  }

  function hitBoss(dmg, label) {
    f.hp -= dmg;
    f.dealt += dmg;
    const crit = Boolean(label);
    slash(crit);
    // A tiny freeze on impact, then the knock-back: the hit feels like it landed.
    flash(stageEl, 'hitstop');
    later(screen, () => { flash(stageEl, 'hurt'); sparks(crit ? ['#fde047', '#fb923c', '#fff'] : ['#fff', '#c4b5fd', boss.color[0]], crit ? 22 : 12, crit ? 120 : 80); }, 70);
    if (crit) { flash($('.arena-field'), 'hit-gold'); shake(screen); navigator.vibrate?.(30); }
    float(`−${dmg}${label ? ` ${label}` : ''}`, label ? 'pop-crit' : 'pop-hit');
    paint();
    if (f.hp <= 0) end(true);
  }

  function nextQuestion() {
    if (f.over) return;
    const q = next();
    const box = body;
    current = ask(box, q, f.streak, ({ ok }) => {
      if (f.over) return;
      const ms = performance.now() - shownAt;
      if (ok) {
        const { dmg, crit } = hitDamage(ms, f.streak);
        f.streak++;
        f.right++;
        if (!f.frozen) f.energy = Math.min(ENERGY_MAX, f.energy + 1);
        sfx.right(f.streak);
        hitBoss(dmg, crit ? 'KRYTYK!' : '');
      } else {
        f.streak = 0;
        f.mistakes.push({ q: q.q, answer: q.options[q.answer] });
        sfx.wrong();
        if (boss.habit === 'freeze') {
          f.frozen = 2;
          float('❄️ Energia zamrożona', 'pop-block', $('.hero-side'));
        }
        strike(Math.round(boss.dmg * 0.6), 'kontra');
      }
      if (f.frozen && ok) f.frozen--;
      paint();
      later(screen, nextQuestion, ok ? 700 : 1600);
    });
    const shownAt = performance.now();
    f.readUntil = shownAt + readTime(q) * 1000;
    const opts = body.querySelector('.game-options');
    if (boss.habit === 'hide') {
      opts.classList.add('hidden-opts');
      later(screen, () => opts.classList.remove('hidden-opts'), 1100);
    }
    if (boss.habit === 'shuffle' && Math.random() < 0.5) {
      later(screen, () => {
        if (opts.querySelector('.option:disabled')) return;
        const kids = [...opts.children];
        kids.reverse().forEach((k) => opts.append(k));
        opts.classList.add('shuffled');
        float('🌀 Przestawione!', 'pop-block');
      }, 2400);
    }
  }

  body.querySelector('.arena-moves').addEventListener('click', (e) => {
    const b = e.target.closest('.arena-move');
    if (!b || b.disabled) return;
    const id = b.dataset.move;
    f.energy -= MOVES[id].cost;
    if (id === 'shield') {
      f.shield = true;
      tone([440, 660], { step: 0.05 });
    } else if (id === 'heal') {
      f.hero = Math.min(HERO_HP, f.hero + 30);
      float('+30 💚', 'pop-heal', $('.hero-side'));
      tone([523, 784, 1047], { step: 0.07 });
    } else {
      tone([200, 400, 800, 1600], { type: 'square', step: 0.04, gain: 0.06 });
      hitBoss(45, '⚡');
    }
    paint();
  });

  function end(won) {
    if (f.over) return;
    f.over = true;
    current?.close();
    paint();
    const a = arena();
    const stars = won ? (f.hero >= 70 ? 3 : f.hero >= 35 ? 2 : 1) : 0;
    if (won) {
      stageEl.classList.add('defeated');
      sparks([boss.color[0], boss.color[1], '#fff', '#fde047'], 36, 160);
      flash($('.arena-field'), 'hit-gold');
      a.stars[n] = Math.max(a.stars[n] ?? 0, stars);
      save();
    }
    later(screen, () => done({
      score: Math.round(f.dealt) + (won ? 500 + 100 * n : 0),
      right: f.right,
      stars,
      won,
      title: won ? `${boss.name} pokonany!` : `${boss.name} tym razem wygrał`,
      lines: [won ? `Zostało ci ${Math.ceil(f.hero)} zdrowia.${BOSSES[n + 1] && !a.stars[n + 1] ? ` Odblokowano: ${BOSSES[n + 1].name}!` : ''}` : `Zadane obrażenia: ${Math.round(f.dealt)} z ${boss.hp}.`],
      mistakes: f.mistakes,
      key: `arena${n}`,
      next: won && BOSSES[n + 1] ? { label: `Walcz: ${BOSSES[n + 1].name}`, act: () => fight(app, courses, n + 1, done, scope) } : { label: 'Spróbuj jeszcze raz', act: () => fight(app, courses, n, done, scope) },
      back: { label: 'Lista bossów', href: `#/game/arena/${scope}` },
    }), won ? 1200 : 900);
  }

  // The boss is alive between blows: it blinks and looks around.
  const eyes = stageEl.querySelector('.boss-eyes');
  const pupils = stageEl.querySelectorAll('.pupil');
  (function idle() {
    if (!screen.isConnected || f.over) return;
    const dx = (Math.random() - 0.5) * 8, dy = (Math.random() - 0.5) * 4;
    pupils.forEach((p) => p.style.translate = `${dx}px ${dy}px`);
    if (Math.random() < 0.6) flash(eyes, 'blink');
    later(screen, idle, 900 + Math.random() * 1800);
  })();

  paint();
  countdown(screen).then(() => {
    f.started = true;
    paint();
    nextQuestion();
    // The boss's own clock.
    let last = performance.now();
    const tick = (t) => {
      if (!screen.isConnected || f.over) return;
      const dt = document.hidden ? 0 : Math.min(0.1, (t - last) / 1000);
      last = t;
      // The boss waits while a fresh question is read, so reading is never a race.
      if (t >= (f.readUntil ?? 0)) f.clock += dt;
      const k = f.clock / boss.every;
      stageEl.classList.toggle('windup', k > 0.8);
      $('.boss-timer').classList.toggle('waiting', t < (f.readUntil ?? 0));
      $('.boss-timer i').style.width = `${Math.min(1, k) * 100}%`;
      $('.boss-timer').classList.toggle('soon', k > 0.75);
      if (k >= 1) {
        f.clock = 0;
        strike(boss.dmg);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

