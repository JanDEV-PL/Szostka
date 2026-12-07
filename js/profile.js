// Student profile: name, avatar and the look others see (colour, frame, motto). The form for
// name + avatar is shared by welcome, settings and class views; #/profile edits all of it.

import { state, save, profileStats } from './store.js';
import { syncSoon } from './classroom.js';
import { AVATARS, render, topbar, toast, go } from './ui.js';
import { esc } from './util.js';

export const MORE_AVATARS = ['🐰', '🐻', '🐵', '🦋', '🐞', '🦈', '🐲', '🦩', '🦦', '🦔', '🐺', '🦝', '👽', '🤖', '👾', '🎃', '🌵', '🍕', '⚽', '🎮', '🎸', '🚀', '⭐', '🔥'];
const ALL_AVATARS = [...AVATARS, ...MORE_AVATARS];

export const COLORS = {
  mint: '#bbf7d0', sky: '#bae6fd', lilac: '#ddd6fe', peach: '#fed7aa', rose: '#fecdd3', lemon: '#fef08a', night: '#1e293b', ocean: '#0e7490',
};
// Frames are earned: by level or by a streak of study days.
export const FRAMES = [
  { id: 'none', name: 'Bez ramki', need: null },
  { id: 'silver', name: 'Srebrna', need: { level: 3 } },
  { id: 'gold', name: 'Złota', need: { level: 6 } },
  { id: 'fire', name: 'Ognista', need: { streak: 7 } },
  { id: 'rainbow', name: 'Tęczowa', need: { level: 10 } },
  { id: 'cosmic', name: 'Kosmiczna', need: { level: 15 } },
];
export const MOTTO_MAX = 40;

const needText = (n) => (n.level ? `od poziomu ${n.level}` : `seria ${n.streak} dni`);
const earned = (f, stats = profileStats()) => !f.need || (f.need.level ? stats.level >= f.need.level : stats.streak >= f.need.streak);

/** The look as others may see it: only known values. */
export function lookOf(p = state.profile) {
  return {
    color: COLORS[p.color] ? p.color : 'mint',
    frame: FRAMES.some((f) => f.id === p.frame) ? p.frame : 'none',
    motto: String(p.motto ?? '').slice(0, MOTTO_MAX),
  };
}

/** An avatar in its colour and frame. p: { avatar, color, frame } (own profile or a friend's). */
export function avatarHtml(p, cls = '') {
  const { color, frame } = lookOf(p);
  const emoji = typeof p.avatar === 'string' ? [...p.avatar].slice(0, 2).join('') : '🙂';
  return `<span class="pf-avatar pf-frame-${frame} ${cls}" style="--pf:${COLORS[color]}">${esc(emoji)}</span>`;
}

export function profileFields() {
  const p = state.profile;
  const list = ALL_AVATARS.includes(p.avatar) ? AVATARS.concat(AVATARS.includes(p.avatar) ? [] : [p.avatar]) : AVATARS;
  return `
    <label>Jak masz na imię?<input name="name" required maxlength="24" value="${esc(p.name)}" placeholder="np. Ania" autocomplete="given-name"></label>
    <fieldset><legend>Wybierz awatar</legend>
      <div class="avatars">${list.map((a) => `<label><input type="radio" name="avatar" value="${a}" ${a === p.avatar ? 'checked' : ''}><span>${a}</span></label>`).join('')}</div>
    </fieldset>`;
}

export function saveProfile(fd) {
  state.profile.name = String(fd.get('name') || '').trim().slice(0, 24);
  state.profile.avatar = String(fd.get('avatar') || state.profile.avatar);
  state.profile.updated = Date.now(); // the later edit wins when both devices changed it
  save();
  syncSoon();
}

// ---------------------------------------------------------------------------
// #/profile

export const profileRoutes = [[/^#\/profile$/, viewProfile]];

function viewProfile() {
  const p = state.profile;
  const stats = profileStats();
  const look = lookOf();
  render(`
    ${topbar('Mój profil', '#/stats')}
    <main class="page profile-edit">
      <section class="card-box profile-card pf-preview">
        ${avatarHtml(p, 'pf-big')}
        <div class="profile-main">
          <h2 class="pf-name">${esc(p.name)}</h2>
          <p class="pf-motto muted">${esc(look.motto) || 'Twoje motto'}</p>
          <p class="muted small">Tak widzą cię znajomi w lidze.</p>
        </div>
      </section>
      <form class="form card-box" data-form="look">
        <label>Imię<input name="name" required maxlength="24" value="${esc(p.name)}" data-change="preview"></label>
        <label>Motto <span class="muted small">(do ${MOTTO_MAX} znaków, widzą je znajomi)</span>
          <input name="motto" maxlength="${MOTTO_MAX}" value="${esc(look.motto)}" placeholder="np. Szóstka z chemii!" data-change="preview"></label>
        <fieldset><legend>Awatar</legend>
          <div class="avatars">${ALL_AVATARS.map((a) => `<label><input type="radio" name="avatar" value="${a}" ${a === p.avatar ? 'checked' : ''} data-change="preview"><span>${a}</span></label>`).join('')}</div>
        </fieldset>
        <fieldset><legend>Kolor tła</legend>
          <div class="pf-colors">${Object.entries(COLORS).map(([id, c]) => `<label><input type="radio" name="color" value="${id}" ${id === look.color ? 'checked' : ''} data-change="preview"><span style="--pf:${c}" aria-label="${id}"></span></label>`).join('')}</div>
        </fieldset>
        <fieldset><legend>Ramka</legend>
          <div class="pf-frames">${FRAMES.map((f) => {
            const ok = earned(f, stats);
            return `<label class="${ok ? '' : 'locked'}"><input type="radio" name="frame" value="${f.id}" ${f.id === look.frame ? 'checked' : ''} ${ok ? '' : 'disabled'} data-change="preview">
              <span>${avatarHtml({ ...p, color: look.color, frame: f.id }, 'pf-small')}<b>${f.name}</b><small>${ok ? '' : `🔒 ${needText(f.need)}`}</small></span></label>`;
          }).join('')}</div>
        </fieldset>
        <button class="btn btn-primary btn-wide">Zapisz profil</button>
      </form>
    </main>`, {
    preview: () => {
      const fd = new FormData(document.querySelector('form[data-form="look"]'));
      const next = { avatar: fd.get('avatar'), color: fd.get('color'), frame: fd.get('frame') };
      document.querySelector('.pf-preview .pf-avatar').outerHTML = avatarHtml(next, 'pf-big');
      document.querySelector('.pf-name').textContent = String(fd.get('name') || '');
      document.querySelector('.pf-motto').textContent = String(fd.get('motto') || '') || 'Twoje motto';
      document.querySelectorAll('.pf-frames .pf-avatar').forEach((el, i) => {
        el.outerHTML = avatarHtml({ ...next, frame: FRAMES[i].id }, 'pf-small');
      });
    },
    'submit-look': (fd) => {
      const frame = FRAMES.find((f) => f.id === fd.get('frame'));
      Object.assign(p, {
        name: String(fd.get('name') || p.name).trim().slice(0, 24) || p.name,
        avatar: ALL_AVATARS.includes(fd.get('avatar')) ? fd.get('avatar') : p.avatar,
        color: COLORS[fd.get('color')] ? fd.get('color') : look.color,
        frame: frame && earned(frame, stats) ? frame.id : look.frame,
        motto: String(fd.get('motto') || '').trim().slice(0, MOTTO_MAX),
        updated: Date.now(),
      });
      save();
      syncSoon();
      toast('Zapisano profil ✨');
      go('#/stats', { replace: true });
    },
  });
}
