// Two action games on a canvas, made of the student's own questions:
//  - Meteory: answer meteors fall towards the base; fly under the right one and shoot it,
//    dodge loose rocks, catch shields. A wrong hit or a missed right meteor costs a shield.
//  - Tunel: a neon run on three lanes; gates with answers rush in, switch to the right lane
//    before they arrive, grab coins, avoid blocks. The run gets faster with every gate.
// Both take taps, swipes and keys (1–3 pick a place from the left, arrows move). Tunel also
// lists the answers under the question in lane order, so they can be read early.

import { esc, shuffle } from './util.js';
import { frame, countdown, sfx, tone, answerPoints, quickQuestions, deck, shake } from './games.js';

export const SHORT_OPTION = 44; // longer answers do not fit on a meteor or a gate

/** Questions with short answers, three at most (the right one always among them). */
export function arcadeQuestions(courses) {
  return quickQuestions(courses, { maxOption: SHORT_OPTION }).map((q) => {
    if (q.options.length <= 3) return q;
    const keep = shuffle([q.answer, ...shuffle(q.options.map((_, i) => i).filter((i) => i !== q.answer)).slice(0, 2)]);
    return { ...q, options: keep.map((i) => q.options[i]), answer: keep.indexOf(q.answer) };
  });
}

// ---------------------------------------------------------------------------
// Shared: the canvas, text, particles, the loop

function stage(body, { legend }) {
  body.classList.add('arc-body');
  body.innerHTML = `
    <div class="arc-q game-q" aria-live="polite"></div>
    <div class="arc-stage"><canvas></canvas></div>
    <ol class="arc-legend ${legend ? '' : 'sr-only'}"></ol>`;
  const box = body.querySelector('.arc-stage');
  const canvas = box.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const size = { w: 0, h: 0 };
  const fit = () => {
    if (!box.isConnected) return removeEventListener('resize', fit);
    const r = box.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    size.w = r.width;
    size.h = r.height;
  };
  fit();
  addEventListener('resize', fit);
  return { box, canvas, ctx, size, q: body.querySelector('.arc-q'), legend: body.querySelector('.arc-legend') };
}

/** places: [{ i, at }] in screen order, i the option, at its place from the left (0–2). */
/**
 * Seconds a student needs to read a question and its answers before the action starts to
 * matter: the games may get faster, but never faster than this.
 */
export const readTime = (q) => Math.min(8, Math.max(2.2, 1.4 + q.q.length * 0.045 + q.options.join('').length * 0.025));

function showQuestion(st, q, places, colors) {
  st.q.innerHTML = `${q.kicker ? `<p class="ex-kicker">${esc(q.kicker)}</p>` : ''}<h3>${esc(q.q)}</h3>`;
  st.legend.innerHTML = places.map(({ i, at }) => `
    <li><button class="arc-opt" data-i="${i}" data-at="${at}"${colors ? ` style="--lane:${colors[at]}"` : ''}><kbd>${at + 1}</kbd>${esc(q.options[i])}</button></li>`).join('');
}

/** Splits text into at most `max` lines that fit `width`; the last one ends in "…" if cut. */
function wrap(ctx, text, width, max) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > max) {
    lines.length = max;
    let last = lines[max - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    lines[max - 1] = `${last}…`;
  }
  return lines;
}

function particles() {
  const list = [];
  return {
    burst(x, y, colors, n = 18, speed = 220) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.3 + Math.random() * 0.7);
        list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.5, age: 0, color: colors[i % colors.length], r: 1.5 + Math.random() * 3 });
      }
    },
    text(x, y, text, color = '#fde047', big = false) {
      list.push({ x, y, vx: 0, vy: -60, life: 1, age: 0, text, color, big });
    },
    step(ctx, dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.age += dt;
        if (p.age >= p.life) {
          list.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.97;
        p.vy *= 0.97;
        const k = 1 - p.age / p.life;
        ctx.globalAlpha = k;
        if (p.text) {
          ctx.font = `900 ${p.big ? 26 : 19}px Nunito, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 4;
          ctx.strokeStyle = 'rgb(0 0 0 / 0.55)';
          ctx.strokeText(p.text, p.x, p.y);
          ctx.fillStyle = p.color;
          ctx.fillText(p.text, p.x, p.y);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (0.5 + k * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    },
  };
}

/** requestAnimationFrame until the screen is gone or fn returns false; stops while hidden. */
function run(root, fn) {
  let last = performance.now();
  const tick = (t) => {
    if (!root.isConnected) return;
    const dt = document.hidden ? 0 : Math.min(0.05, (t - last) / 1000);
    last = t;
    if (fn(dt, t / 1000) !== false) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const hearts = (n, of) => `${'❤️'.repeat(Math.max(0, n))}${'🖤'.repeat(Math.max(0, of - n))}`;

// ---------------------------------------------------------------------------
// Meteory

const MET = { shields: 3, fallTime: 9, minFallTime: 3.4, speedUp: 0.045, rocksFrom: 6, shipSpeed: 1500, boltSpeed: 900, cooldown: 0.22, stars: [1500, 4000, 8000] };
export const METEOR_STARS = MET.stars;

export function runMeteors(app, courses, done) {
  const next = deck(arcadeQuestions(courses).sort((a, b) => a.hard - b.hard));
  const { screen, body, stats } = frame(app, { title: '☄️ Meteory', stats: '' });
  const st = stage(body, { legend: false });
  const { ctx, size } = st;
  const fx = particles();
  const stars = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7 }));
  const ship = { x: size.w / 2, tx: size.w / 2, fire: false, flash: 0 };
  const g = { score: 0, streak: 0, right: 0, n: 0, shields: MET.shields, over: false, started: false, mistakes: [], cool: 0, hurt: 0, t: 0 };
  let meteors = [];
  let rocks = [];
  let bolts = [];
  let drops = [];
  let q = null;
  let shown = 0;
  let missed = false;
  let rockTimer = 0;

  const shipY = () => size.h - 46;
  const update = () => {
    stats.innerHTML = `<span class="arc-hp">${hearts(g.shields, MET.shields)}</span> <b>${g.score}</b> pkt${g.streak >= 3 ? ` <span class="combo-chip">🔥${g.streak}</span>` : ''}`;
  };

  function newQuestion() {
    q = next();
    g.n++;
    missed = false;
    shown = g.t;
    const k = q.options.length;
    // Faster with each question, but always time to read it and then to fly there.
    const fall = Math.max(MET.minFallTime, MET.fallTime * (1 - MET.speedUp) ** (g.n - 1), readTime(q) + 2);
    const lane = size.w / k;
    meteors = shuffle(q.options.map((text, i) => ({ text, i }))).map((m, slot) => {
      ctx.font = '800 14px Nunito, system-ui, sans-serif';
      const lines = wrap(ctx, m.text, Math.min(150, lane - 26), 3);
      const tw = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const rx = Math.max(34, tw / 2 + 16);
      const ry = Math.max(30, lines.length * 9 + 16);
      return {
        ...m, lines, rx, ry,
        base: lane * (slot + 0.5),
        x: lane * (slot + 0.5),
        y: -ry - Math.random() * 50,
        vy: (shipY() + ry) / fall,
        wob: Math.random() * 6,
        amp: Math.min(28, (g.n - 1) * 2.5) * (lane > 2 * rx + 20 ? 1 : 0.3),
        rot: Math.random() * 6,
        shape: Array.from({ length: 11 }, () => 0.86 + Math.random() * 0.16),
        slot,
        dead: 0,
      };
    });
    showQuestion(st, q, meteors.map((m) => ({ i: m.i, at: m.slot })));
  }

  /** A lost shield; a wrong or missed answer (not a rock) also lists the question. */
  function lose(reason, answer = true) {
    g.shields--;
    g.streak = 0;
    g.hurt = 0.5;
    sfx.wrong();
    shake(screen);
    if (answer && !missed) {
      missed = true;
      g.mistakes.push({ q: q.q, answer: q.options[q.answer] });
    }
    if (reason) fx.text(ship.x, shipY() - 40, reason, '#fca5a5');
    update();
    if (g.shields <= 0) end();
  }

  function end() {
    if (g.over) return;
    g.over = true;
    sfx.lose();
    fx.burst(ship.x, shipY(), ['#f97316', '#fde047', '#fff'], 40, 320);
    setTimeout(() => screen.isConnected && done({
      score: g.score,
      right: g.right,
      stars: MET.stars.filter((t) => g.score >= t).length,
      title: g.score >= MET.stars[0] ? 'Baza obroniona!' : 'Koniec osłon',
      lines: [`Zestrzelone dobre meteory: ${g.right} · najdłuższa obrona: pytanie ${g.n}`],
      mistakes: g.mistakes,
    }), 1100);
  }

  function hitMeteor(m) {
    if (m.i === q.answer) {
      const points = answerPoints(q.options.length, (g.t - shown) * 1000, g.streak);
      g.streak++;
      g.right++;
      g.score += points;
      sfx.right(g.streak);
      fx.burst(m.x, m.y, ['#fde047', '#fb923c', '#f97316', '#fff'], 34, 300);
      fx.text(m.x, m.y - 10, `+${points}`, '#fde047', g.streak >= 3);
      for (const o of meteors) if (o !== m) { o.dead = 0.01; fx.burst(o.x, o.y, ['#64748b', '#94a3b8'], 10, 120); }
      m.dead = 0.01;
      // A streak of five drops a shield (or a star for points when the shields are full).
      if (g.streak % 5 === 0) drops.push({ x: m.x, y: m.y, kind: g.shields < MET.shields ? 'shield' : 'star' });
      update();
      setTimeout(() => screen.isConnected && !g.over && newQuestion(), 650);
    } else {
      m.dead = 0.01;
      fx.burst(m.x, m.y, ['#ef4444', '#f87171', '#7f1d1d'], 24, 240);
      lose('Zła odpowiedź!');
    }
  }

  // Controls: tap where to fly (and fire), keys 1–3 aim at an answer, arrows and space.
  const aimAt = (x) => {
    ship.tx = Math.max(24, Math.min(size.w - 24, x));
    ship.fire = true;
  };
  st.canvas.addEventListener('pointerdown', (e) => {
    if (!g.started || g.over) return;
    const r = st.canvas.getBoundingClientRect();
    aimAt(e.clientX - r.left);
  });
  const aimSlot = (slot) => {
    const m = meteors.find((x) => x.slot === slot && !x.dead);
    if (m) aimAt(m.x);
  };
  st.legend.addEventListener('click', (e) => {
    const b = e.target.closest('.arc-opt');
    if (b && g.started && !g.over) aimSlot(Number(b.dataset.at));
  });
  const onKey = (e) => {
    // Keys belong to the game only while it is on screen, and never to a text field.
    if (!screen.isConnected) return removeEventListener('keydown', onKey);
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (!g.started || g.over) return;
    if (/^[1-3]$/.test(e.key)) {
      g.keys = true;
      aimSlot(Number(e.key) - 1);
    }
    else if (e.key === 'ArrowLeft') ship.tx = Math.max(24, ship.x - size.w / 6);
    else if (e.key === 'ArrowRight') ship.tx = Math.min(size.w - 24, ship.x + size.w / 6);
    else if (e.key === ' ') ship.fire = true;
    else return;
    e.preventDefault();
  };
  addEventListener('keydown', onKey);

  function drawRock(m, label) {
    ctx.save();
    ctx.translate(m.x, m.y);
    const grad = ctx.createRadialGradient(-m.rx * 0.3, -m.ry * 0.4, 4, 0, 0, Math.max(m.rx, m.ry));
    grad.addColorStop(0, label ? '#a8a29e' : '#78716c');
    grad.addColorStop(1, label ? '#44403c' : '#292524');
    ctx.fillStyle = grad;
    ctx.beginPath();
    m.shape.forEach((k, j) => {
      const a = m.rot + (j / m.shape.length) * Math.PI * 2;
      const px = Math.cos(a) * m.rx * k;
      const py = Math.sin(a) * m.ry * k;
      if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    });
    ctx.closePath();
    ctx.shadowColor = '#f97316';
    ctx.shadowBlur = label ? 14 : 6;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgb(255 255 255 / 0.15)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (label) {
      ctx.font = '800 14px Nunito, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      m.lines.forEach((l, j) => {
        const y = (j - (m.lines.length - 1) / 2) * 17;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgb(0 0 0 / 0.6)';
        ctx.strokeText(l, 0, y);
        ctx.fillStyle = '#fff';
        ctx.fillText(l, 0, y);
      });
      if (g.keys) {
        ctx.font = '900 12px Nunito, system-ui, sans-serif';
        ctx.fillStyle = '#fde047';
        ctx.fillText(String(m.slot + 1), 0, -m.ry - 8);
      }
    }
    ctx.restore();
  }

  function drawShip() {
    const y = shipY();
    ctx.save();
    ctx.translate(ship.x, y);
    const tilt = Math.max(-0.35, Math.min(0.35, (ship.tx - ship.x) / 300));
    ctx.rotate(tilt);
    // engine flame
    ctx.fillStyle = `rgb(56 189 248 / ${0.6 + Math.random() * 0.4})`;
    ctx.beginPath();
    ctx.moveTo(-7, 16);
    ctx.lineTo(0, 30 + Math.random() * 10);
    ctx.lineTo(7, 16);
    ctx.fill();
    ctx.shadowColor = g.hurt > 0 ? '#ef4444' : '#38bdf8';
    ctx.shadowBlur = 18;
    ctx.fillStyle = g.hurt > 0 && Math.floor(g.t * 20) % 2 ? '#fca5a5' : '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(20, 16);
    ctx.lineTo(6, 10);
    ctx.lineTo(0, 18);
    ctx.lineTo(-6, 10);
    ctx.lineTo(-20, 16);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.ellipse(0, -4, 5, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  update();
  countdown(screen).then(() => {
    g.started = true;
    newQuestion();
  });

  run(screen, (dt) => {
    g.t += dt;
    const { w, h } = size;
    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#070b1f');
    sky.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    for (const s of stars) {
      s.y += dt * 0.04 * s.z * (1 + g.n * 0.05);
      if (s.y > 1) s.y -= 1;
      ctx.fillStyle = `rgb(255 255 255 / ${0.3 + s.z * 0.6})`;
      ctx.fillRect(s.x * w, s.y * h, s.z * 2, s.z * 2);
    }
    // the planet's glow at the bottom
    const ground = ctx.createLinearGradient(0, h - 26, 0, h);
    ground.addColorStop(0, 'rgb(56 189 248 / 0)');
    ground.addColorStop(1, g.hurt > 0 ? 'rgb(239 68 68 / 0.55)' : 'rgb(56 189 248 / 0.35)');
    ctx.fillStyle = ground;
    ctx.fillRect(0, h - 26, w, 26);
    g.hurt = Math.max(0, g.hurt - dt);

    if (g.started && !g.over) {
      // ship
      const d = ship.tx - ship.x;
      ship.x += Math.sign(d) * Math.min(Math.abs(d), MET.shipSpeed * dt);
      g.cool -= dt;
      if (ship.fire && Math.abs(ship.tx - ship.x) < 4 && g.cool <= 0) {
        ship.fire = false;
        g.cool = MET.cooldown;
        bolts.push({ x: ship.x, y: shipY() - 24 });
        tone([1400, 900], { type: 'square', step: 0.02, length: 0.05, gain: 0.03 });
      }
      // meteors
      for (const m of meteors) {
        if (m.dead) continue;
        m.y += m.vy * dt;
        m.rot += dt * 0.3;
        m.x = m.base + Math.sin(g.t * 1.1 + m.wob) * m.amp;
        if (m.y - m.ry > shipY() + 10) {
          m.dead = 0.01;
          if (m.i === q.answer) {
            fx.burst(m.x, h - 20, ['#ef4444', '#f97316'], 26, 260);
            meteors.forEach((o) => { o.dead ||= 0.01; });
            lose('Przepuszczony!');
            if (!g.over) setTimeout(() => screen.isConnected && !g.over && newQuestion(), 700);
          } else fx.burst(m.x, h - 20, ['#64748b', '#94a3b8'], 8, 100);
        }
      }
      // loose rocks to dodge
      if (g.n >= MET.rocksFrom) {
        rockTimer -= dt;
        if (rockTimer <= 0) {
          rockTimer = Math.max(1.1, 3.2 - g.n * 0.08) * (0.7 + Math.random() * 0.6);
          const r = 9 + Math.random() * 8;
          rocks.push({ x: r + Math.random() * (w - 2 * r), y: -r, rx: r, ry: r, vy: h / (2.6 + Math.random()), vx: (Math.random() - 0.5) * 50, rot: 0, shape: Array.from({ length: 8 }, () => 0.75 + Math.random() * 0.3) });
        }
      }
      for (const r of rocks) {
        r.y += r.vy * dt;
        r.x += r.vx * dt;
        r.rot += dt * 2;
        if (Math.abs(r.x - ship.x) < r.rx + 16 && Math.abs(r.y - shipY()) < r.ry + 16) {
          r.gone = true;
          fx.burst(r.x, r.y, ['#f97316', '#fde047'], 16, 200);
          lose('Uważaj na skały!', false);
        }
        if (r.y > h + 20) r.gone = true;
      }
      // bolts
      for (const b of bolts) {
        b.y -= MET.boltSpeed * dt;
        for (const m of meteors) {
          if (m.dead || b.gone) continue;
          if (((b.x - m.x) / m.rx) ** 2 + ((b.y - m.y) / m.ry) ** 2 <= 1) {
            b.gone = true;
            hitMeteor(m);
          }
        }
        for (const r of rocks) {
          if (r.gone || b.gone) continue;
          if (Math.hypot(b.x - r.x, b.y - r.y) < r.rx + 4) {
            b.gone = true;
            r.gone = true;
            g.score += 10;
            fx.burst(r.x, r.y, ['#a8a29e', '#f97316'], 10, 160);
            fx.text(r.x, r.y, '+10', '#e2e8f0');
            update();
          }
        }
        if (b.y < -20) b.gone = true;
      }
      // shields and stars to catch
      for (const d2 of drops) {
        d2.y += 120 * dt;
        if (Math.abs(d2.x - ship.x) < 30 && Math.abs(d2.y - shipY()) < 30) {
          d2.gone = true;
          if (d2.kind === 'shield') g.shields = Math.min(MET.shields, g.shields + 1);
          else g.score += 300;
          fx.text(d2.x, d2.y - 20, d2.kind === 'shield' ? '+❤️' : '+300', '#86efac', true);
          tone([660, 880, 1320], { step: 0.06 });
          update();
        }
        if (d2.y > h + 20) d2.gone = true;
      }
      bolts = bolts.filter((b) => !b.gone);
      rocks = rocks.filter((r) => !r.gone);
      drops = drops.filter((d2) => !d2.gone);
    }
    // draw
    for (const r of rocks) drawRock(r, false);
    for (const m of meteors) {
      if (m.dead) continue;
      drawRock(m, true);
    }
    meteors = meteors.filter((m) => !m.dead);
    for (const d2 of drops) {
      ctx.font = '28px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(d2.kind === 'shield' ? '❤️' : '⭐', d2.x, d2.y);
    }
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 10;
    for (const b of bolts) {
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x, b.y + 16);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    if (!g.over) drawShip();
    fx.step(ctx, dt);
  });
}

// ---------------------------------------------------------------------------
// Tunel

const TUN = { lives: 3, far: 30, focal: 3.2, speed: 6, maxSpeed: 16, speedUp: 1.045, zoneEvery: 6, hazardsFrom: 4, turboAt: 5, jump: 0.7, stars: [1500, 4000, 8000] };
export const TUNNEL_STARS = TUN.stars;
const LANE_COLORS = ['#22d3ee', '#e879f9', '#facc15'];
// Every few gates the run enters a new zone: its colours, and a road that bends more.
const ZONES = [
  { name: 'Neon', sky: ['#0f0524', '#4c1d95'], ground: '#12002b', road: '#1e0b3a', grid: '232 121 249', sun: ['#fde047', '#f472b6'], bend: 0 },
  { name: 'Lawa', sky: ['#1c0505', '#9a3412'], ground: '#1a0500', road: '#2a0a02', grid: '251 146 60', sun: ['#fef08a', '#ef4444'], bend: 0.5 },
  { name: 'Lód', sky: ['#020617', '#0e7490'], ground: '#03131f', road: '#0b2533', grid: '125 211 252', sun: ['#f0f9ff', '#38bdf8'], bend: 0.8 },
  { name: 'Kosmos', sky: ['#000000', '#312e81'], ground: '#05030f', road: '#14103a', grid: '167 139 250', sun: ['#f5d0fe', '#818cf8'], bend: 1.1 },
];
const POWERS = {
  shield: { icon: '🛡️', name: 'Tarcza', time: 0 },
  magnet: { icon: '🧲', name: 'Magnes', time: 8 },
  slow: { icon: '⏳', name: 'Zwolnienie', time: 5 },
};

export function runTunnel(app, courses, done) {
  const next = deck(arcadeQuestions(courses).sort((a, b) => a.hard - b.hard));
  const { screen, body, stats } = frame(app, { title: '🌀 Tunel', stats: '' });
  const st = stage(body, { legend: true });
  st.box.classList.add('tunnel');
  st.box.insertAdjacentHTML('beforeend', '<button class="arc-jump" aria-label="Skok (strzałka w górę)">⤒</button><div class="arc-powers" aria-live="polite"></div>');
  const { ctx, size } = st;
  const fx = particles();
  const g = {
    score: 0, streak: 0, right: 0, n: 0, lives: TUN.lives, over: false, started: false, mistakes: [],
    speed: TUN.speed, slow: 0, dist: 0, t: 0, coins: 0, zone: 0, banner: 0, shield: false, magnet: 0, slowmo: 0,
  };
  const me = { lane: 1, x: 1, chose: null, jump: 0 }; // chose: when a lane was last picked; jump: time left in the air
  let things = []; // gates, coins, blocks, barriers and power-ups on the road: { kind, d, lane, ... }
  let q = null;
  let shown = 0;
  const zone = () => ZONES[g.zone % ZONES.length];
  const turbo = () => g.streak >= TUN.turboAt;
  const chance = (p) => Math.random() < p;

  const update = () => {
    stats.innerHTML = `<span class="arc-hp">${hearts(g.lives, TUN.lives)}</span> <b>${g.score}</b> pkt${turbo() ? ' <span class="combo-chip turbo">TURBO ×2</span>' : g.streak >= 3 ? ` <span class="combo-chip">🔥${g.streak}</span>` : ''}`;
    const p = [g.shield && `${POWERS.shield.icon}`, g.magnet > 0 && `${POWERS.magnet.icon} ${Math.ceil(g.magnet)}`, g.slowmo > 0 && `${POWERS.slow.icon} ${Math.ceil(g.slowmo)}`].filter(Boolean);
    st.box.querySelector('.arc-powers').innerHTML = p.map((x) => `<span>${x}</span>`).join('');
  };

  function newGate() {
    q = next();
    g.n++;
    shown = g.t;
    me.chose = null;
    // A new zone every few gates.
    const z = Math.floor((g.n - 1) / TUN.zoneEvery);
    if (z !== g.zone) {
      g.zone = z;
      g.banner = 2.2;
      tone([392, 523, 659, 784], { step: 0.08 });
    }
    // Answers take lanes in a random order; with two answers the third lane is a wall.
    const lanes = shuffle([0, 1, 2]);
    const gate = { kind: 'gate', d: TUN.far, panels: [null, null, null], q };
    // Never so fast that the gate arrives before the question is read.
    g.cap = TUN.far / (readTime(q) + 1.6);
    q.options.forEach((_, i) => { gate.panels[lanes[i]] = i; });
    things.push(gate);
    // On the way: a row of coins, from a few gates on things to dodge or jump, now and then a power-up.
    const coinLane = Math.floor(Math.random() * 3);
    const zig = g.n > TUN.zoneEvery && chance(0.4);
    for (let k = 1; k <= 5; k++) things.push({ kind: 'coin', d: TUN.far * (0.25 + k * 0.08), lane: zig ? (coinLane + k) % 3 : coinLane });
    if (g.n >= TUN.hazardsFrom && chance(0.6)) {
      const d = TUN.far * (0.5 + Math.random() * 0.25);
      if (chance(0.45)) things.push({ kind: 'barrier', d, lanes: chance(0.5) ? [0, 1, 2] : shuffle([0, 1, 2]).slice(0, 2) });
      else things.push({ kind: 'block', d, lane: Math.floor(Math.random() * 3), moving: g.zone >= 1 && chance(0.5), phase: Math.random() * 6 });
    }
    if (g.n >= 2 && chance(0.3)) {
      const kinds = Object.keys(POWERS);
      things.push({ kind: 'power', power: kinds[Math.floor(Math.random() * kinds.length)], d: TUN.far * (0.35 + Math.random() * 0.15), lane: Math.floor(Math.random() * 3) });
    }
    showQuestion(st, q, gate.panels.map((i, at) => ({ i, at })).filter((p) => p.i !== null), LANE_COLORS);
  }

  /** A hit: a block, a barrier or a wrong gate. The shield takes it instead of a life. */
  function hurt(text) {
    g.streak = 0;
    shake(screen);
    if (g.shield) {
      g.shield = false;
      fx.text(size.w / 2, size.h * 0.6, '🛡️ Tarcza!', '#93c5fd', true);
      tone([300, 600], { type: 'triangle', step: 0.05 });
      update();
      return;
    }
    g.lives--;
    g.slow = 0.8;
    sfx.wrong();
    fx.text(size.w / 2, size.h * 0.6, text, '#fca5a5', true);
    update();
    if (g.lives <= 0) end();
  }

  function end() {
    if (g.over) return;
    g.over = true;
    sfx.lose();
    setTimeout(() => screen.isConnected && done({
      score: g.score,
      right: g.right,
      stars: TUN.stars.filter((t) => g.score >= t).length,
      title: g.score >= TUN.stars[0] ? 'Świetny bieg!' : 'Koniec biegu',
      lines: [`Bramy: ${g.right} z ${g.n} · monety: ${g.coins} · strefa: ${zone().name} · prędkość: ${Math.round(g.speed * 10)} km/h`],
      mistakes: g.mistakes,
    }), 1000);
  }

  const goLane = (l) => {
    if (!g.started || g.over) return;
    const lane = Math.max(0, Math.min(2, l));
    if (lane !== me.lane) tone([520 + lane * 120], { length: 0.06, gain: 0.05 });
    me.lane = lane;
    me.chose = g.t;
  };
  const jump = () => {
    if (!g.started || g.over || me.jump > 0) return;
    me.jump = TUN.jump;
    tone([330, 660], { type: 'triangle', step: 0.05, gain: 0.05 });
  };
  // Tap the left or right of the road, swipe sideways or up, or tap an answer below.
  let swipe = null;
  st.canvas.addEventListener('pointerdown', (e) => { swipe = { x: e.clientX, y: e.clientY }; });
  st.canvas.addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    swipe = null;
    if (dy < -30 && -dy > Math.abs(dx)) return jump();
    if (Math.abs(dx) > 30) return goLane(me.lane + Math.sign(dx));
    const r = st.canvas.getBoundingClientRect();
    goLane(me.lane + (e.clientX - r.left < r.width / 2 ? -1 : 1));
  });
  st.box.querySelector('.arc-jump').addEventListener('click', jump);
  st.legend.addEventListener('click', (e) => {
    const b = e.target.closest('.arc-opt');
    if (b) goLane(Number(b.dataset.at));
  });
  const onKey = (e) => {
    // Keys belong to the game only while it is on screen, and never to a text field.
    if (!screen.isConnected) return removeEventListener('keydown', onKey);
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (/^[1-3]$/.test(e.key)) goLane(Number(e.key) - 1);
    else if (e.key === 'ArrowLeft') goLane(me.lane - 1);
    else if (e.key === 'ArrowRight') goLane(me.lane + 1);
    else if (e.key === 'ArrowUp' || e.key === ' ' || e.key === 'w') jump();
    else return;
    e.preventDefault();
  };
  addEventListener('keydown', onKey);

  // Perspective: distance d (0 at the runner) to a point on the screen; far parts bend.
  const view = () => {
    const { w, h } = size;
    return { w, h, horizon: h * 0.28, bottom: h - 60, half: w * 0.48 };
  };
  const bendNow = () => zone().bend * Math.sin(g.dist * 0.04) * size.w * 0.0025;
  const project = (d, laneX) => {
    const v = view();
    const s = TUN.focal / (TUN.focal + Math.max(-1, d));
    const bend = bendNow() * Math.max(0, d) ** 2 * s;
    return { s, y: v.horizon + (v.bottom - v.horizon) * s, x: v.w / 2 + (laneX - 1) * (v.half * 2 / 3) * s + bend };
  };

  function drawRoad() {
    const v = view();
    const z = zone();
    const sky = ctx.createLinearGradient(0, 0, 0, v.horizon);
    sky.addColorStop(0, z.sky[0]);
    sky.addColorStop(1, z.sky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, v.w, v.horizon);
    // a striped sun on the horizon, drifting with the bend
    const sunX = v.w / 2 + bendNow() * TUN.far * 3;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, v.w, v.horizon);
    ctx.clip();
    const sun = ctx.createLinearGradient(0, v.horizon - 70, 0, v.horizon);
    sun.addColorStop(0, z.sun[0]);
    sun.addColorStop(1, z.sun[1]);
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(sunX, v.horizon, 62, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = z.sky[0];
    for (let k = 0; k < 5; k++) ctx.fillRect(sunX - 70, v.horizon - 10 - k * 11, 140, 2 + k * 0.6);
    ctx.restore();
    ctx.fillStyle = z.ground;
    ctx.fillRect(0, v.horizon, v.w, v.h - v.horizon);
    // the road as strips, so it can bend, and its moving grid
    const step = 2;
    ctx.fillStyle = z.road;
    ctx.beginPath();
    const left = [];
    const right = [];
    for (let d = TUN.far; d >= -0.6; d -= 1) {
      left.push(project(d, -0.5));
      right.push(project(d, 2.5));
    }
    [...left, ...right.reverse()].forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.fill();
    ctx.strokeStyle = `rgb(${z.grid} / 0.55)`;
    ctx.lineWidth = turbo() ? 2.5 : 1.5;
    for (let k = 0; k <= 3; k++) {
      ctx.beginPath();
      for (let d = TUN.far; d >= -0.6; d -= 1) {
        const p = project(d, k - 0.5);
        if (d === TUN.far) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    for (let d = step - (g.dist % step); d < TUN.far; d += step) {
      const a = project(d, -0.5);
      const b = project(d, 2.5);
      ctx.globalAlpha = Math.min(1, a.s * 2);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // turbo: speed lines from the horizon
    if (turbo()) {
      ctx.strokeStyle = 'rgb(255 255 255 / 0.35)';
      ctx.lineWidth = 2;
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2 + g.t * 0.7;
        const r0 = 40 + ((g.t * 600 + k * 97) % 260);
        ctx.beginPath();
        ctx.moveTo(v.w / 2 + Math.cos(a) * r0, v.horizon + Math.sin(a) * r0 * 0.6);
        ctx.lineTo(v.w / 2 + Math.cos(a) * (r0 + 40), v.horizon + Math.sin(a) * (r0 + 40) * 0.6);
        ctx.stroke();
      }
    }
  }

  function drawGate(gt) {
    const p = project(gt.d, 1);
    if (p.s < 0.08) return;
    const laneW = (view().half * 2 / 3) * p.s;
    const hgt = Math.max(30, 120 * p.s);
    for (let l = 0; l < 3; l++) {
      const c = project(gt.d, l);
      const x = c.x - laneW / 2 + 3;
      const y = c.y - hgt;
      const i = gt.panels[l];
      ctx.globalAlpha = Math.min(1, p.s * 2.2);
      if (i === null) {
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(x, y, laneW - 6, hgt);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, laneW - 6, hgt);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + laneW - 6, y + hgt);
        ctx.moveTo(x + laneW - 6, y);
        ctx.lineTo(x, y + hgt);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgb(15 5 36 / 0.72)';
        ctx.fillRect(x, y, laneW - 6, hgt);
        ctx.shadowColor = LANE_COLORS[l];
        ctx.shadowBlur = 12;
        ctx.strokeStyle = LANE_COLORS[l];
        ctx.lineWidth = Math.max(2, 4 * p.s);
        ctx.strokeRect(x, y, laneW - 6, hgt);
        ctx.shadowBlur = 0;
        if (p.s > 0.22) {
          const font = Math.max(10, Math.min(17, 17 * p.s * 1.3));
          ctx.font = `800 ${font}px Nunito, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#fff';
          const lines = wrap(ctx, gt.q.options[i], laneW - 16, 4);
          lines.forEach((ln, j) => ctx.fillText(ln, c.x, y + hgt / 2 + (j - (lines.length - 1) / 2) * font * 1.15));
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  const blockLane = (t) => (t.moving ? 1 + Math.sin(g.t * 1.6 + t.phase) : t.lane);

  function drawThing(t) {
    const lane = t.kind === 'block' ? blockLane(t) : t.lane ?? 1;
    const p = project(t.d, lane);
    if (p.s < 0.1) return;
    ctx.globalAlpha = Math.min(1, p.s * 2);
    if (t.kind === 'coin') {
      ctx.fillStyle = '#facc15';
      ctx.shadowColor = '#facc15';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 18 * p.s, 11 * p.s * Math.abs(Math.cos(g.t * 4)) + 2, 11 * p.s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else if (t.kind === 'power') {
      const s = 30 * p.s;
      ctx.fillStyle = 'rgb(255 255 255 / 0.18)';
      ctx.beginPath();
      ctx.arc(p.x, p.y - s - Math.sin(g.t * 5) * 4 * p.s, s, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `${Math.round(s * 1.2)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(POWERS[t.power].icon, p.x, p.y - s - Math.sin(g.t * 5) * 4 * p.s);
    } else if (t.kind === 'barrier') {
      // a low fence over two or three lanes: jump it
      const laneW = (view().half * 2 / 3) * p.s;
      const hh = 26 * p.s;
      for (const l of t.lanes) {
        const c = project(t.d, l);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(c.x - laneW / 2 + 4, c.y - hh, laneW - 8, hh * 0.45);
        ctx.fillStyle = '#fff';
        for (let k = 0; k < 3; k++) ctx.fillRect(c.x - laneW / 2 + 4 + (k + 0.3) * (laneW - 8) / 3, c.y - hh, (laneW - 8) / 7, hh * 0.45);
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(c.x - laneW / 2 + 8, c.y - hh * 0.55, 4 * p.s, hh * 0.55);
        ctx.fillRect(c.x + laneW / 2 - 12, c.y - hh * 0.55, 4 * p.s, hh * 0.55);
      }
    } else {
      const s = 44 * p.s;
      ctx.fillStyle = t.moving ? '#a855f7' : '#f97316';
      ctx.fillRect(p.x - s / 2, p.y - s, s, s);
      ctx.strokeStyle = t.moving ? '#e9d5ff' : '#fed7aa';
      ctx.lineWidth = 2;
      ctx.strokeRect(p.x - s / 2, p.y - s, s, s);
    }
    ctx.globalAlpha = 1;
  }

  function drawRunner() {
    const p = project(0, me.x);
    const air = me.jump > 0 ? Math.sin((1 - me.jump / TUN.jump) * Math.PI) * 46 : 0;
    const y = p.y - 6 - air;
    // shadow on the road
    ctx.fillStyle = 'rgb(0 0 0 / 0.35)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 4, 16 - air / 6, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (turbo()) {
      ctx.fillStyle = 'rgb(250 204 21 / 0.35)';
      ctx.fillRect(p.x - 8, y + 10, 16, 40);
    }
    ctx.save();
    ctx.translate(p.x, y);
    ctx.rotate((me.lane - me.x) * 0.5);
    ctx.shadowColor = turbo() ? '#facc15' : '#22d3ee';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#ecfeff';
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(18, 8);
    ctx.lineTo(0, 2);
    ctx.lineTo(-18, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgb(34 211 238 / ${0.5 + Math.random() * 0.5})`;
    ctx.fillRect(-10, 8, 20, 4 + Math.random() * 6);
    if (g.shield) {
      ctx.strokeStyle = 'rgb(147 197 253 / 0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -6, 30, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBanner() {
    if (g.banner <= 0) return;
    const a = Math.min(1, g.banner);
    ctx.globalAlpha = a;
    ctx.font = '900 26px Nunito, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgb(0 0 0 / 0.6)';
    const text = `Strefa ${g.zone + 1}: ${zone().name}`;
    ctx.strokeText(text, size.w / 2, size.h * 0.42);
    ctx.fillStyle = '#fff';
    ctx.fillText(text, size.w / 2, size.h * 0.42);
    ctx.globalAlpha = 1;
  }

  update();
  countdown(screen).then(() => {
    g.started = true;
    newGate();
  });

  run(screen, (dt) => {
    g.t += dt;
    g.banner = Math.max(0, g.banner - dt);
    if (g.started && !g.over) {
      g.slow = Math.max(0, g.slow - dt);
      me.jump = Math.max(0, me.jump - dt);
      if (g.magnet > 0 || g.slowmo > 0) {
        const before = `${Math.ceil(g.magnet)}|${Math.ceil(g.slowmo)}`;
        g.magnet = Math.max(0, g.magnet - dt);
        g.slowmo = Math.max(0, g.slowmo - dt);
        if (before !== `${Math.ceil(g.magnet)}|${Math.ceil(g.slowmo)}`) update();
      }
      const v = Math.min(g.cap ?? Infinity, g.speed) * (g.slow ? 0.45 : 1) * (g.slowmo > 0 ? 0.6 : 1) * (turbo() ? 1.15 : 1);
      g.dist += v * dt;
      me.x += (me.lane - me.x) * Math.min(1, dt * 14);
      const lane = Math.round(me.x);
      const at = project(0, lane);
      for (const t of things) {
        t.d -= v * dt;
        // the magnet pulls coins from every lane a little ahead
        if (t.kind === 'coin' && !t.done && g.magnet > 0 && t.d < 3) t.lane = lane;
        if (t.done || t.d > 0.25) continue;
        t.done = true;
        const air = me.jump > 0.12 && me.jump < TUN.jump - 0.08;
        if (t.kind === 'coin' && lane === t.lane) {
          g.coins++;
          g.score += turbo() ? 40 : 20;
          fx.text(at.x, at.y - 50, turbo() ? '+40' : '+20', '#fde047');
          tone([1320], { length: 0.05, gain: 0.05 });
          update();
        } else if (t.kind === 'power' && lane === t.lane) {
          const pw = POWERS[t.power];
          if (t.power === 'shield') g.shield = true;
          else g[t.power === 'magnet' ? 'magnet' : 'slowmo'] = pw.time;
          fx.text(at.x, at.y - 70, `${pw.icon} ${pw.name}!`, '#86efac', true);
          tone([660, 880, 1320], { step: 0.06 });
          update();
        } else if (t.kind === 'block' && lane === Math.round(blockLane(t)) && !air) {
          fx.burst(at.x, at.y - 20, ['#f97316', '#fde047'], 20, 220);
          hurt('Bum! Blok!');
        } else if (t.kind === 'barrier' && t.lanes.includes(lane) && !air) {
          fx.burst(at.x, at.y - 20, ['#ef4444', '#fff'], 20, 220);
          hurt('Płotek! Skacz!');
        } else if ((t.kind === 'block' || t.kind === 'barrier') && air) {
          g.score += 30;
          fx.text(at.x, at.y - 80, 'Skok! +30', '#a5f3fc');
          update();
        } else if (t.kind === 'gate') {
          const i = t.panels[lane];
          if (i === t.q.answer) {
            // Quick is when the lane was picked; staying put without a pick earns no speed bonus.
            const points = answerPoints(t.q.options.length, ((me.chose ?? g.t) - shown) * 1000, g.streak) * (turbo() ? 2 : 1);
            g.streak++;
            g.right++;
            g.score += points;
            g.speed = Math.min(TUN.maxSpeed, g.speed * TUN.speedUp);
            sfx.right(g.streak);
            fx.burst(at.x, at.y - 40, LANE_COLORS, 30, 280);
            fx.text(at.x, at.y - 70, `+${points}`, '#fde047', g.streak >= 3);
            if (g.streak === TUN.turboAt) fx.text(size.w / 2, size.h * 0.5, 'TURBO!', '#facc15', true);
          } else {
            g.mistakes.push({ q: t.q.q, answer: t.q.options[t.q.answer] });
            fx.burst(at.x, at.y - 40, ['#ef4444', '#f87171'], 24, 240);
            hurt(i === null ? 'Ściana!' : 'Zła brama!');
          }
          update();
          if (!g.over) setTimeout(() => screen.isConnected && !g.over && newGate(), 250);
        }
      }
      things = things.filter((t) => t.d > -1);
    }
    drawRoad();
    for (const t of [...things].sort((a, b) => b.d - a.d)) {
      if (t.d < -0.6) continue;
      if (t.kind === 'gate') drawGate(t);
      else if (!t.done || t.kind === 'block' || t.kind === 'barrier') drawThing(t);
    }
    if (!g.over) drawRunner();
    if (g.slow) {
      ctx.fillStyle = `rgb(239 68 68 / ${g.slow * 0.3})`;
      ctx.fillRect(0, 0, size.w, size.h);
    }
    if (g.slowmo > 0) {
      ctx.fillStyle = 'rgb(56 189 248 / 0.08)';
      ctx.fillRect(0, 0, size.w, size.h);
    }
    drawBanner();
    fx.step(ctx, dt);
  });
}
