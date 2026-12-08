// Inky, the ink-drop mascot: prerendered clips (assets/inky), played three ways.
//   gl:    eyes follow the pointer (js/inky-eyes.js: WebGL2 + ImageDecoder, Chrome/Firefox);
//   img:   animated WebP with the pupils baked in (Safari);
//   still: the first frame only, for "reduce motion".
// Every clip but flame_loop* starts and ends in the resting pose, so any of them can follow
// any other; flame_loop* starts and ends as a flame, between flame_in and flame_out.

import { render, go, topbar } from './ui.js';
import { streak } from './store.js';

const BASE = 'assets/inky/';
const IDLES = ['idle', 'idle_look', 'idle_tip', 'idle_hum', 'idle_sleepy'];
// Lengths in seconds (frames / 60), for the modes that cannot see a clip end.
const LENGTH = {
  idle: 5, idle_look: 5, idle_tip: 5, idle_hum: 5, idle_sleepy: 5,
  right: 1.75, wrong: 1.9, excited: 2.1, flame_in: 0.95, flame_loop: 2, flame_loop2: 2, flame_out: 0.95,
};
const pick = (list) => list[Math.floor(Math.random() * list.length)];

let glModule = null;
const loadGl = () => (glModule ||= import('./inky-eyes.js'));

function modeOf() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 'still';
  const gl = 'ImageDecoder' in window && Boolean(document.createElement('canvas').getContext('webgl2'));
  return gl ? 'gl' : 'img';
}

/**
 * Puts Inky into `host` (any square element). Returns { play, idle, flame, destroy }:
 * play(clip, then) plays once, then calls `then` (default: back to idling);
 * idle() rests, picking a new idle clip each time one ends.
 * Stops by itself once `host` leaves the page.
 */
export function mountInky(host, { idle = true, preload = ['right', 'wrong'] } = {}) {
  let mode = modeOf();
  let player = null; // gl player once ready
  let pending = null; // what to play once it is
  let timer = 0;
  let gone = false;

  host.classList.add('inky');
  host.setAttribute('role', 'img');
  host.setAttribute('aria-label', 'Inky, kropla atramentu');

  const showImg = (src) => {
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.src = src;
    host.replaceChildren(img); // a new element restarts the animation even for the same clip
  };

  function run(clip, then) {
    if (gone) return;
    clearTimeout(timer);
    if (!host.isConnected && host.dataset.mounted) return destroy();
    host.dataset.mounted = '1';
    host.dataset.clip = clip;
    if (mode === 'gl') {
      if (!player) { pending = [clip, then]; return; }
      player.play(clip, { loop: false, onEnd: () => (host.isConnected ? then?.() : destroy()) });
      return;
    }
    showImg(mode === 'still' ? `${BASE}${clip}_first.png` : `${BASE}${clip}.webp`);
    timer = setTimeout(() => (host.isConnected ? then?.() : destroy()), LENGTH[clip] * 1000);
  }

  const rest = () => run(pick(IDLES), rest);
  const play = (clip, then = idle ? rest : null) => run(clip, then);

  if (mode === 'gl') {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    host.replaceChildren(canvas);
    loadGl()
      .then(({ createInky }) => createInky(canvas, { base: `${BASE}eyes/` }))
      .then((p) => {
        if (gone) return p.destroy();
        player = p;
        preload.forEach((c) => p.preload(c).catch(() => {}));
        if (pending) run(...pending);
      })
      .catch(() => {
        mode = 'img'; // no GL after all: the baked clips do
        if (pending) run(...pending);
      });
  } else if (mode === 'img') {
    preload.forEach((c) => { new Image().src = `${BASE}${c}.webp`; });
  }

  // The flame: lit at a streak, kept burning while it lasts, put out when it breaks.
  let burning = false;
  const loopFlame = () => (burning ? run(pick(['flame_loop', 'flame_loop2']), loopFlame) : run('flame_out', idle ? rest : null));
  const flame = (on, after) => {
    if (on && !burning) { burning = true; run('flame_in', loopFlame); }
    else if (!on && burning) { burning = false; run('flame_out', after ?? (idle ? rest : null)); }
  };

  function destroy() {
    gone = true;
    clearTimeout(timer);
    player?.destroy();
    player = null;
  }

  if (idle) rest();
  return { play, idle: rest, flame, destroy, get burning() { return burning; } };
}

// ---------------------------------------------------------------------------
// Inky's own page (in place of the old pet): it follows your finger, cheers when tapped,
// and burns as a flame while the daily streak lasts.


export const inkyRoutes = [
  [/^#\/inky$/, viewInky],
  [/^#\/pet$/, () => go('#/inky', { replace: true })], // the old pet page
];

const FLAME_DAYS = 3;

function viewInky() {
  const days = streak();
  render(`
    ${topbar('💧 Inky', '#/games')}
    <main class="page inky-page">
      <button class="inky-stage" data-act="poke" aria-label="Pogłaszcz Inky’ego"></button>
      <p class="inky-says">${days >= FLAME_DAYS ? `🔥 ${days} dni nauki z rzędu: Inky płonie!` : days ? `Seria: ${days} ${days === 1 ? 'dzień' : 'dni'}. Jeszcze ${FLAME_DAYS - days} i Inky zapłonie.` : 'Ucz się dziś, a Inky się ucieszy.'}</p>
      <p class="muted center">Inky kibicuje ci na lekcjach: cieszy się z serii dobrych odpowiedzi, a przy długiej serii zamienia się w płomień.</p>
    </main>`, {
    poke: () => inky.burning ? inky.play(pick(['flame_loop', 'flame_loop2']), () => inky.flame(true)) : inky.play(pick(['right', 'excited'])),
  });
  const inky = mountInky(document.querySelector('.inky-stage'), { idle: days < FLAME_DAYS, preload: ['right', 'excited'] });
  if (days >= FLAME_DAYS) inky.flame(true);
}
