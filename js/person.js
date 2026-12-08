// Someone from a league, opened by a tap on their row: their card, how my progress compares
// with theirs, and (in the friends league) the people they play with.

import { esc } from './util.js';
import { avatarHtml } from './profile.js';
import { tierHtml } from './league.js';
import { TIERS } from './tiers.js';
import { profileStats } from './store.js';

const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many);

/** One row of the comparison: two bars against the bigger value. */
function versusRow(label, mine, theirs, unit = '') {
  const top = Math.max(1, mine, theirs);
  const lead = mine === theirs ? '' : mine > theirs ? 'me' : 'them';
  return `
    <div class="vs-row">
      <span class="vs-label">${label}</span>
      <span class="vs-bars">
        <span class="vs-bar me ${lead === 'me' ? 'lead' : ''}"><i style="width:${Math.round((mine / top) * 100)}%"></i><b>${mine}${unit}</b></span>
        <span class="vs-bar them ${lead === 'them' ? 'lead' : ''}"><i style="width:${Math.round((theirs / top) * 100)}%"></i><b>${theirs}${unit}</b></span>
      </span>
    </div>`;
}

/** A line about this week's race, friendly either way. */
function raceLine(name, mine, theirs) {
  const d = Math.abs(mine - theirs);
  if (!mine && !theirs) return 'W tym tygodniu jeszcze nikt z was nie zaczął. Kto pierwszy? 🏁';
  if (d === 0) return `Remis w tym tygodniu! Jedna lekcja i jesteś przed ${esc(name)}. ⚖️`;
  return mine > theirs
    ? `Prowadzisz o ${d} XP w tym tygodniu. Tak trzymaj! 🎉`
    : `${esc(name)} ma w tym tygodniu o ${d} XP więcej. Około ${Math.max(1, Math.ceil(d / 15))} ${plural(Math.max(1, Math.ceil(d / 15)), 'lekcja', 'lekcje', 'lekcji')} i ${d > 15 ? 'doganiasz' : 'jesteś przed'}! 💪`;
}

const personHtml = (p, me) => `
  <div class="person-card">
    <div class="person-top">
      <span class="person-avatar">${avatarHtml(p)}<span class="r-tier">${tierHtml(p.tier ?? 0)}</span></span>
      <div>
        <h2>${esc(p.name)}${p.me ? ' (ty)' : ''}</h2>
        ${p.motto ? `<p class="person-motto">„${esc(p.motto)}”</p>` : ''}
        <p class="muted small">Liga ${TIERS[p.tier ?? 0].name} · poziom ${p.level}${p.streak ? ` · 🔥 ${p.streak}` : ''}</p>
      </div>
    </div>
    ${p.me ? '' : `
      <section class="versus">
        <div class="vs-head"><span class="vs-who me">${avatarHtml(me)} Ty</span><span class="vs-who them">${esc(p.name)} ${avatarHtml(p)}</span></div>
        ${versusRow('Ten tydzień', me.weekXp, p.weekXp, ' XP')}
        ${p.xp != null ? versusRow('Razem', me.xp, p.xp, ' XP') : ''}
        ${versusRow('Poziom', me.level, p.level)}
        ${versusRow('Seria dni 🔥', me.streak, p.streak)}
        <p class="vs-line">${raceLine(p.name, me.weekXp, p.weekXp)}</p>
      </section>`}
  </div>`;

/**
 * Opens someone's profile in a sheet. me: my own row ({ weekXp, … }); friendsOf(id), when given,
 * loads the people they play with: { people } or { denied: true }. id is their friends-league
 * id: `fid` on a group row (null when they play no friends league there), else their own id.
 */
const fidOf = (who) => (who.fid === undefined ? who.id : who.fid);

export function showPerson(p, me, { friendsOf } = {}) {
  document.querySelector('.person-sheet')?.remove();
  const stats = profileStats();
  const mine = { ...me, xp: me.xp ?? stats.xp, level: me.level ?? stats.level, streak: me.streak ?? stats.streak, weekXp: me.weekXp ?? 0 };
  const trail = [];
  document.body.insertAdjacentHTML('beforeend', `
    <dialog class="sheet person-sheet" aria-label="Profil">
      <div class="person-body"></div>
    </dialog>`);
  const sheet = document.querySelector('.person-sheet');
  const body = sheet.querySelector('.person-body');

  const draw = (who) => {
    body.innerHTML = `
      ${trail.length ? '<button class="btn btn-ghost btn-sm person-back" data-p="back">← Wróć</button>' : ''}
      ${personHtml(who, mine)}
      ${friendsOf && !who.me && fidOf(who) ? `<button class="btn btn-ghost btn-wide" data-p="friends">👥 Znajomi: ${esc(who.name)}</button><div class="person-friends"></div>` : ''}
      <button class="btn btn-primary btn-wide" data-p="close">Zamknij</button>`;
    sheet.scrollTop = 0;
  };
  let current = p;
  let list = [];

  async function showFriends() {
    const box = body.querySelector('.person-friends');
    const btn = body.querySelector('[data-p="friends"]');
    btn.disabled = true;
    box.innerHTML = '<p class="muted small center">Wczytuję…</p>';
    let res;
    try {
      res = await friendsOf(fidOf(current));
    } catch {
      res = { error: true };
    }
    if (!sheet.isConnected) return;
    btn.hidden = true;
    if (res.denied) {
      box.innerHTML = `<p class="muted small">Lista pojawi się, gdy ${esc(current.name)} otworzy nową wersję Szóstki. Jeśli dalej jej nie ma, osoba od bazy ligi musi opublikować nowe reguły (Znajomi → Więcej → Kopiuj reguły).</p>`;
      return;
    }
    if (res.error) {
      box.innerHTML = '<p class="muted small">Nie udało się wczytać. Sprawdź internet.</p>';
      btn.hidden = false;
      btn.disabled = false;
      return;
    }
    list = res.people;
    box.innerHTML = list.length ? `
      <h3 class="person-sub">👥 Znajomi: ${esc(current.name)} (${list.length})</h3>
      <ul class="person-list">${list.map((f, i) => `
        <li><button data-p="open:${i}" ${f.me ? 'disabled' : ''}>
          <span class="r-avatar">${avatarHtml(f)}<span class="r-tier">${tierHtml(f.tier ?? 0)}</span></span>
          <span class="pl-main"><b>${esc(f.name)}${f.me ? ' (ty)' : ''}</b><small class="muted">Poziom ${f.level} · ${f.weekXp} XP w tym tygodniu</small></span>
          ${f.me ? '' : '<span aria-hidden="true">›</span>'}
        </button></li>`).join('')}</ul>` : `<p class="muted small">${esc(current.name)} nie ma jeszcze innych znajomych.</p>`;
  }

  sheet.addEventListener('click', (e) => {
    const act = e.target.closest('[data-p]')?.dataset.p;
    if (e.target === sheet || act === 'close') return sheet.close();
    if (act === 'friends') return showFriends();
    if (act === 'back') {
      current = trail.pop();
      return draw(current);
    }
    if (act?.startsWith('open:')) {
      trail.push(current);
      current = list[Number(act.slice(5))];
      draw(current);
    }
  });
  sheet.addEventListener('close', () => sheet.remove());
  draw(current);
  sheet.showModal();
}
