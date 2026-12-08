// Shared UI plumbing: router, render with delegated actions, toast, tooltip,
// and small building blocks used by several views.

import { esc, $, dayKey } from './util.js';

export const app = $('#app');
let actions = {};
let routes = [];
let beforeRoute = async () => {};

/** A decoded set (from a link or from the class) waiting for the student to confirm. */
let pendingImport = null;

/**
 * "Are you sure?" in the app's own look (the browser's confirm() can be blocked or
 * skipped in an installed app). Resolves true only for the yes button.
 */
export function ask(text, { title = 'Na pewno?', yes = 'Tak', no = 'Anuluj', danger = false } = {}) {
  return new Promise((resolve) => {
    document.querySelector('.ask')?.remove();
    document.body.insertAdjacentHTML('beforeend', `
      <dialog class="sheet ask" aria-label="${esc(title)}">
        <div class="ask-body">
          <h2>${danger ? '⚠️ ' : ''}${esc(title)}</h2>
          <p>${esc(text)}</p>
          <div class="ask-btns">
            <button class="btn btn-ghost" data-ask="no">${esc(no)}</button>
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ask="yes">${esc(yes)}</button>
          </div>
        </div>
      </dialog>`);
    const dialog = document.querySelector('.ask');
    let answer = false;
    dialog.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ask]');
      if (btn) answer = btn.dataset.ask === 'yes';
      if (btn || e.target === dialog) dialog.close();
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(answer);
    });
    dialog.showModal();
    dialog.querySelector('[data-ask="no"]').focus();
  });
}
export const getPendingImport = () => pendingImport;
export const setPendingImport = (p) => {
  pendingImport = p;
};

export function setRoutes(list, hook) {
  routes = list;
  if (hook) beforeRoute = hook;
}

/**
 * Lessons, tests and games start when the student taps to start them, never by going
 * back in history: once left, their history entry leads to a calmer page instead.
 */
const ONE_OFF = [[/^#\/learn\//, '#/'], [/^#\/test\//, '#/'], [/^#\/quiz\//, '#/'], [/^#\/game\//, '#/games']];
const USED_KEY = 'szostka.used';
let openOneOff = null; // id of the one-off page on screen

const usedOneOffs = () => {
  try {
    return JSON.parse(sessionStorage.getItem(USED_KEY)) ?? [];
  } catch {
    return [];
  }
};

function guardOneOff() {
  if (openOneOff) {
    sessionStorage.setItem(USED_KEY, JSON.stringify([...usedOneOffs(), openOneOff].slice(-200)));
    openOneOff = null;
  }
  const fallback = ONE_OFF.find(([re]) => re.test(location.hash))?.[1];
  if (!fallback) return true;
  const id = history.state?.oneOff;
  if (id && usedOneOffs().includes(id)) {
    history.replaceState(null, '', fallback);
    return false;
  }
  openOneOff = id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  if (!id) history.replaceState({ oneOff: openOneOff }, '');
  return true;
}

export async function route() {
  if (!guardOneOff()) return route();
  await beforeRoute(location.hash);
  actions = {};
  shownDay = dayKey();
  for (const [re, view] of routes) {
    const m = location.hash.match(re);
    if (m) {
      await view(...m.slice(1));
      window.scrollTo(0, 0);
      dispatchEvent(new Event('screen'));
      return;
    }
  }
  go('#/');
}

/** replace: the page left is not kept in history (a finished form, for one). */
export function go(hash, { replace = false } = {}) {
  if (location.hash === hash) {
    // The same page again ("one more lesson") is a fresh start.
    history.replaceState(null, '', hash);
    route();
  } else if (replace) {
    history.replaceState(null, '', hash);
    route();
  } else location.hash = hash;
}

/** Replaces the page and its action handlers (data-act="name:arg" / data-form="name"). */
let shownHash = null;
export function render(html, acts = {}) {
  hideTip();
  app.innerHTML = html;
  actions = acts;
  // A new screen slides in; a re-render of the same screen (after an action) stays still.
  const hash = location.hash.split('?')[0];
  if (hash !== shownHash) app.querySelector('.page')?.classList.add('enter');
  shownHash = hash;
}

/** Adds handlers to the current page (for content rendered after the fact). */
export const addActions = (acts) => Object.assign(actions, acts);

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const i = el.dataset.act.indexOf(':');
  const name = i < 0 ? el.dataset.act : el.dataset.act.slice(0, i);
  const arg = i < 0 ? undefined : el.dataset.act.slice(i + 1);
  const fn = actions[name];
  if (fn) {
    // Let checkboxes/radios toggle natively; everything else is ours.
    if (!el.matches('input')) e.preventDefault();
    fn(arg, el, e);
  }
});
// Value inputs (time, select…) report on change: data-change="name".
app.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  const fn = el && actions[el.dataset.change];
  if (fn) fn(el.value, el, e);
});
app.addEventListener('submit', (e) => {
  const fn = actions[`submit-${e.target.dataset.form}`];
  if (fn) {
    e.preventDefault();
    fn(new FormData(e.target), e.target);
  }
});

addEventListener('hashchange', route);

// Coming back to the app never re-renders the screen, so nothing typed or picked is lost.
// The one exception is the home screen on a new day, which has no inputs and would
// otherwise show yesterday's plan.
let shownDay = dayKey();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && dayKey() !== shownDay && /^(#\/?)?$/.test(location.hash)) route();
});

// ---------------------------------------------------------------------------
// Picking a file

const PICK_KEY = 'szostka.picking';
const PAGE_ID = Math.random().toString(36).slice(2);
let picker = null;

/**
 * Opens the system file picker; resolves with the chosen File, or null when cancelled.
 * Call it straight from a click. One input lives outside #app, so nothing the app
 * renders while the picker is open can detach it and lose the file.
 */
export function pickFile() {
  if (!picker) {
    picker = document.createElement('input');
    picker.type = 'file'; // no accept filter: Android greys out .json files it cannot classify
    picker.className = 'file-picker';
    picker.tabIndex = -1;
    picker.setAttribute('aria-hidden', 'true');
    document.body.append(picker);
  }
  return new Promise((resolve) => {
    const done = (file) => {
      picker.onchange = null;
      picker.oncancel = null;
      sessionStorage.removeItem(PICK_KEY);
      resolve(file);
    };
    picker.onchange = () => {
      const file = picker.files?.[0] ?? null;
      picker.value = ''; // the same file can be picked again
      done(file);
    };
    picker.oncancel = () => done(null);
    sessionStorage.setItem(PICK_KEY, JSON.stringify({ page: PAGE_ID, at: Date.now() }));
    picker.click();
  });
}

/**
 * True once when the page was loaded anew while a picker of an earlier page was open:
 * Android sometimes closes an installed app meanwhile, and the file never arrives.
 */
export function filePickLost() {
  let flag = null;
  try {
    flag = JSON.parse(sessionStorage.getItem(PICK_KEY));
  } catch { /* ignore */ }
  if (!flag || flag.page === PAGE_ID) return false;
  sessionStorage.removeItem(PICK_KEY);
  return Date.now() - flag.at < 10 * 60_000;
}

// ---------------------------------------------------------------------------

export const nav = (active) => `
  <nav class="tabbar">
    ${[
      ['home', '#/', '🏠', 'Nauka'],
      ['games', '#/games', '🎮', 'Gry'],
      ['class', '#/league', '🏆', 'Liga'],
      ['stats', '#/stats', '📊', 'Postępy'],
      ['settings', '#/settings', '⚙️', 'Ustawienia'],
    ].map(([id, href, icon, label]) => `<a href="${href}" class="${active === id ? 'on' : ''}"><span aria-hidden="true">${icon}</span>${label}</a>`).join('')}
  </nav>`;

export const topbar = (title, back = '#/', end = '') => `
  <header class="topbar">
    <a class="icon-btn" href="${back}" aria-label="Wróć">←</a>
    <h1>${title}</h1>
    ${end}
  </header>`;

export const gradeChip = (g) => `<span class="grade g${g}">${g}</span>`;

const SUBJECT_ICONS = [
  [/bio/i, '🧬'], [/chem/i, '⚗️'], [/fiz/i, '⚛️'], [/mat/i, '📐'], [/hist/i, '🏛️'], [/geo/i, '🌍'],
  [/pol/i, '📖'], [/ang|engl/i, '🇬🇧'], [/niem|germ/i, '🇩🇪'], [/hiszp/i, '🇪🇸'], [/fran/i, '🇫🇷'],
  [/ros/i, '🇷🇺'], [/wos|społ/i, '⚖️'], [/inf/i, '💻'], [/rel/i, '🕊️'], [/muz/i, '🎵'], [/plast|sztuk/i, '🎨'],
  [/przyr/i, '🌱'], [/edb|bezp/i, '🚑'], [/łac|lac/i, '🏺'],
];
export const subjectIcon = (subject) => SUBJECT_ICONS.find(([re]) => re.test(subject))?.[1] ?? '📘';

export const AVATARS = ['🦊', '🐼', '🐸', '🦁', '🐯', '🐨', '🐙', '🦄', '🐧', '🦉', '🐢', '🐝', '🐳', '🦖', '🐱', '🐶', '🦋'];

export function toast(msg) {
  document.querySelectorAll('.toast').forEach((old) => old.remove());
  const t = Object.assign(document.createElement('div'), { className: 'toast', textContent: msg, role: 'status' });
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => {
    t.classList.remove('in');
    setTimeout(() => t.remove(), 300);
  }, 2800);
}

export const spinner = (text = 'Ładuję…') => `<div class="loading"><span class="spin" aria-hidden="true"></span>${esc(text)}</div>`;

// Tooltip shared by every [data-tip] element (hover on desktop, tap on touch).
const tip = Object.assign(document.createElement('div'), { className: 'tooltip', role: 'tooltip' });
document.body.append(tip);
function showTip(el, x, y) {
  tip.textContent = el.dataset.tip;
  tip.classList.add('in');
  const r = tip.getBoundingClientRect();
  const left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2));
  const top = y - r.height - 14 < 8 ? y + 18 : y - r.height - 14;
  tip.style.transform = `translate(${left}px, ${top}px)`;
}
export function hideTip() {
  tip.classList.remove('in');
}
document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const el = e.target.closest?.('[data-tip]');
  if (el) showTip(el, e.clientX, e.clientY);
  else hideTip();
});
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  const el = e.target.closest?.('[data-tip]');
  if (el) showTip(el, e.clientX, e.clientY);
  else hideTip();
});
addEventListener('scroll', hideTip, { passive: true });
