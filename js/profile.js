// Student profile form (name + avatar), shared by welcome, settings and class views.

import { state, save } from './store.js';
import { syncSoon } from './classroom.js';
import { AVATARS } from './ui.js';
import { esc } from './util.js';

export function profileFields() {
  const p = state.profile;
  return `
    <label>Jak masz na imię?<input name="name" required maxlength="24" value="${esc(p.name)}" placeholder="np. Ania" autocomplete="given-name"></label>
    <fieldset><legend>Wybierz awatar</legend>
      <div class="avatars">${AVATARS.map((a) => `<label><input type="radio" name="avatar" value="${a}" ${a === p.avatar ? 'checked' : ''}><span>${a}</span></label>`).join('')}</div>
    </fieldset>`;
}

export function saveProfile(fd) {
  state.profile.name = String(fd.get('name') || '').trim().slice(0, 24);
  state.profile.avatar = String(fd.get('avatar') || state.profile.avatar);
  save();
  syncSoon();
}
