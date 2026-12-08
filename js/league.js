// The friends league screens: set up (on the class's or sync's database, or a new one), the
// weekly league with tiers, adding friends by code or link, and the invite link landing.

import { state, save } from './store.js';
import {
  TIERS, connectFriends, leaveFriends, fetchLeague, addFriend, removeFriend, inviteLink, parseFriendInvite,
  formatCode, daysLeft, pushMe, fetchFriendsOf,
} from './friends.js';
import { readFirebaseConfig, normalizeDbUrl, normalizeApiKey, loadRules } from './classroom.js';
import { render, go, nav, topbar, toast, spinner, ask } from './ui.js';
import { profileFields, saveProfile, avatarHtml } from './profile.js';
import { esc, $, copyText, plural } from './util.js';
import { showPerson } from './person.js';
import { friendsArt } from './art.js';
import { builtInDb } from './cloud.js';

export const leagueRoutes = [
  [/^#\/league$/, () => go((state.leagueTab ?? (state.groups.length ? 'class' : 'friends')) === 'class' ? '#/class' : '#/friends', { replace: true })],
  [/^#\/friends$/, viewFriends],
  [/^#\/friends\/setup$/, viewSetup],
  [/^#\/friend\/([\w-]+)$/, viewInvite],
];

/** The switch between the friends league and the class, on top of both. */
export function leagueTabs(active) {
  state.leagueTab = active;
  return `
    <nav class="league-tabs" aria-label="Rankingi">
      <a href="#/friends" class="${active === 'friends' ? 'on' : ''}">👥 Znajomi</a>
      <a href="#/class" class="${active === 'class' ? 'on' : ''}">🏫 Grupy</a>
    </nav>`;
}

async function copyRules() {
  try {
    toast((await copyText(await loadRules())) ? 'Reguły skopiowane. Wklej je w Firebase → Realtime Database → Reguły.' : 'Nie udało się skopiować.');
  } catch {
    toast('Nie udało się wczytać reguł. Sprawdź internet.');
  }
}

// A rank is a shield in the league's colour, not a medal: a bronze medal next to the leader
// read as "third place".
const SHIELD = [['#92400e', '#f59e0b'], ['#475569', '#e2e8f0'], ['#a16207', '#fde047'], ['#0e7490', '#a5f3fc'], ['#6d28d9', '#f0abfc']];
const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
export const tierHtml = (t, cls = '') => `<span class="tier ${cls} tier-${t}" title="Liga ${TIERS[t].name}" aria-label="Liga ${TIERS[t].name}">
  <svg viewBox="0 0 24 28" aria-hidden="true"><defs><linearGradient id="tier-g${t}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${SHIELD[t][1]}"/><stop offset="1" stop-color="${SHIELD[t][0]}"/></linearGradient></defs>
  <path d="M12 1.5 21.5 5v8c0 6.5-4.3 11.2-9.5 13.5C6.8 24.2 2.5 19.5 2.5 13V5Z" fill="url(#tier-g${t})" stroke="#fff" stroke-width="1.6"/>
  <text x="12" y="17.5" text-anchor="middle" font-size="${t > 2 ? 7.5 : 9}" font-weight="900" fill="#fff" stroke="${SHIELD[t][0]}" stroke-width="0.6" paint-order="stroke">${ROMAN[t]}</text></svg></span>`;

// ---------------------------------------------------------------------------
// The league

async function viewFriends() {
  const f = state.friends;
  if (!f) return viewStart();
  render(`
    <header class="appbar"><div class="brand">👥 Znajomi</div>
      <button class="btn btn-ghost btn-sm" data-act="add">＋ Dodaj</button>
    </header>
    <main class="page friends">
      ${leagueTabs('friends')}
      ${resultHtml(f.result)}
      <div class="add-box" hidden>${addHtml()}</div>
      <div class="league">${spinner('Ładuję ligę…')}</div>
      <details class="class-more">
        <summary>Więcej</summary>
        <p class="muted small">Twój kod: <b>${formatCode(f.code)}</b>. Kto go zna, może dodać cię do znajomych; zobaczy wtedy twoje imię, XP z tygodnia, poziom i serię.</p>
        <button class="btn btn-ghost btn-wide" data-act="copyRules">📋 Kopiuj reguły bazy</button>
        <p class="muted small">Dla osoby, która założyła bazę: wklej je w Firebase → Realtime Database → Reguły i kliknij „Opublikuj”.</p>
        <button class="btn btn-danger btn-wide" data-act="leave">Wyjdź z ligi znajomych</button>
      </details>
    </main>
    ${nav('class')}`, {
    add: () => {
      const box = $('.add-box');
      box.hidden = false;
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      box.querySelector('input')?.focus();
    },
    copyLink: async () => toast((await copyText(inviteLink())) ? 'Link skopiowany! Wyślij go znajomym.' : 'Skopiuj link ręcznie.'),
    shareLink: () => navigator.share({ title: 'Szóstka: liga znajomych', text: `Ucz się ze mną w Szóstce! Mój kod: ${formatCode(f.code)}`, url: inviteLink() }).catch(() => {}),
    'submit-friend': async (fd, form) => {
      const btn = form.querySelector('button');
      const out = form.querySelector('.form-result');
      btn.disabled = true;
      try {
        await addFriend(fd.get('code'));
        form.reset();
        out.innerHTML = '<p class="ok-text">✓ Dodano! Jesteście teraz w jednej lidze.</p>';
        await load();
      } catch (err) {
        out.innerHTML = `<p class="error">${esc(err.message)}</p>`;
      }
      btn.disabled = false;
    },
    seen: () => {
      f.result.seen = true;
      save();
      $('.week-result')?.remove();
    },
    person: (id) => {
      const p = people?.find((x) => x.id === id);
      if (p) showPerson(p, people.find((x) => x.me), { friendsOf: fetchFriendsOf });
    },
    unfriend: async (id) => {
      const p = people?.find((x) => x.id === id);
      if (!p || !(await ask(`Usunąć ${p.name} ze znajomych? Znikniecie sobie nawzajem z ligi.`, { yes: 'Tak, usuń', danger: true }))) return;
      try {
        await removeFriend(id);
        await load();
      } catch (err) {
        toast(err.message);
      }
    },
    copyRules,
    leave: async () => {
      if (!(await ask('Wyjść z ligi znajomych? Znikniesz z ich list, a twój kod przestanie działać.', { yes: 'Tak, wychodzę', danger: true }))) return;
      await leaveFriends();
      go('#/friends', { replace: true });
    },
  });

  let people = null;
  const load = async () => {
    try {
      people = await fetchLeague();
      const el = $('.league');
      if (el) el.innerHTML = leagueHtml(people);
      if (!$('.week-result') && state.friends?.result && !state.friends.result.seen) $('.league-tabs')?.insertAdjacentHTML('afterend', resultHtml(state.friends.result));
    } catch (err) {
      $('.league') && ($('.league').innerHTML = `<p class="error">${esc(err.message)}</p>`);
    }
  };
  await load();
}

function addHtml() {
  const f = state.friends;
  return `
    <section class="card-box add-friend">
      <h2>Dodaj znajomych</h2>
      <p class="muted small">Wyślij swój link albo podaj kod. Kto go użyje, trafi do twoich znajomych, a ty do jego.</p>
      <p class="my-code"><span class="muted small">Twój kod</span><b>${formatCode(f.code)}</b></p>
      <div class="row-links">
        <button class="btn btn-primary" data-act="copyLink">Kopiuj link</button>
        ${navigator.share ? '<button class="btn btn-ghost" data-act="shareLink">Wyślij…</button>' : ''}
      </div>
      <form class="form code-form" data-form="friend">
        <label>Kod znajomego<input name="code" required maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-EF23"></label>
        <button class="btn btn-ghost">Dodaj</button>
        <div class="form-result" aria-live="polite"></div>
      </form>
    </section>`;
}

/** The end of a week, shown once: up, down or staying, and the place. */
export function resultHtml(r, { act = 'seen', alone = 'Liga rusza, gdy dodasz znajomych.' } = {}) {
  if (!r || r.seen) return '';
  const t = TIERS[r.tier];
  const head = r.move > 0 ? `Awans! Liga ${t.name} ${t.icon}` : r.move < 0 ? `Spadek do ligi ${t.name} ${t.icon}` : `Zostajesz w lidze ${t.name} ${t.icon}`;
  return `
    <section class="hero-card week-result ${r.move > 0 ? 'up' : r.move < 0 ? 'down' : ''}">
      ${r.move > 0 ? '<div class="big-emoji" aria-hidden="true">🎉</div>' : ''}
      <p class="hero-kicker">Koniec tygodnia</p>
      <h2>${head}</h2>
      <p>${r.of < 2 ? alone : `${r.place}. miejsce na ${r.of}.`}${r.move < 0 ? ' W tym tygodniu odrobisz to nauką!' : ''}</p>
      <button class="btn btn-primary" data-act="${act}">Dalej</button>
    </section>`;
}

/** My tier and the days left in the week. */
export function leagueHeadHtml(tier, sub = '') {
  const t = TIERS[tier];
  const left = daysLeft();
  return `
    <section class="league-head tier-bg-${tier}">
      ${tierHtml(tier, 'tier-big')}
      <div><h2>Liga ${t.name}</h2>
        <p>⏳ ${left <= 1 ? 'Tydzień kończy się dziś' : `Do końca tygodnia: ${left} ${plural(left, 'dzień', 'dni', 'dni')}`}</p>
        ${sub ? `<p class="small">${sub}</p>` : ''}</div>
    </section>`;
}

const XP_PER_TASK = 10; // a right first answer

/** Where I stand: the zone I am in and what it takes to get into the one above. */
function standHtml(people) {
  const n = people.length;
  const meAt = people.findIndex((p) => p.me);
  if (meAt < 0 || n < 2) return '';
  const me = people[meAt];
  const up = Math.max(1, Math.floor(n / 3));
  const lastUp = people[up - 1];
  const need = (target) => Math.max(1, target.weekXp - me.weekXp + 1);
  const tasks = (xp) => `${xp} XP, czyli ok. ${Math.ceil(xp / XP_PER_TASK)} ${plural(Math.ceil(xp / XP_PER_TASK), 'dobrej odpowiedzi', 'dobrych odpowiedzi', 'dobrych odpowiedzi')}`;
  let text;
  if (me.move > 0) text = meAt === 0 ? '🚀 Prowadzisz! Jesteś w strefie awansu.' : `🚀 Strefa awansu! Do ${meAt}. miejsca (${esc(people[meAt - 1].name)}) brakuje ${tasks(need(people[meAt - 1]))}.`;
  else if (me.weekXp <= 0) text = '😴 Bez XP w tym tygodniu spadasz. Jedna lekcja to zmienia!';
  else if (me.move < 0) text = `⚠️ Strefa spadku. Do bezpiecznego miejsca brakuje ${tasks(need(people[Math.max(0, n - Math.max(1, Math.floor(n / 3)) - 1)]))}.`;
  else text = `Do strefy awansu brakuje ${tasks(need(lastUp))}.`;
  return `<section class="me-rank league-stand"><div class="me-rank-top"><span class="me-rank-place">#${me.place}</span>
    <span class="me-rank-text"><b>Twoje miejsce</b><span>z ${n} · ${me.weekXp} XP w tym tygodniu</span></span></div><p>${text}</p></section>`;
}

/**
 * The week's standings with the zones (top third up, bottom third down). extra(p): what to
 * add to someone's row (a remove button); who: whose league it is, for the note below.
 */
export function leagueListHtml(people, { extra = () => '', who = 'ty i twoi znajomi', online = false } = {}) {
  const n = people.length;
  const top = Math.max(1, ...people.map((p) => p.weekXp));
  const live = people.some((p) => p.weekXp > 0); // zones mean nothing while everyone has 0
  const up = Math.max(1, Math.floor(n / 3));
  const down = n >= 3 ? Math.max(1, Math.floor(n / 3)) : 0;
  return `${live ? standHtml(people) : ''}
    <ol class="ranking league-list">
      ${people.map((p) => `
        <li data-act="person:${esc(p.id)}" title="Zobacz profil" class="r-row ${p.me ? 'me' : ''} ${!live ? '' : p.move > 0 ? 'zone-up' : p.move < 0 ? 'zone-down' : ''}">
          <span class="rank">${live && p.place <= 3 ? `<span class="rank-medal" title="${p.place}. miejsce">${['🥇', '🥈', '🥉'][p.place - 1]}</span>` : p.place}</span>
          <span class="r-avatar">${avatarHtml(p)}<span class="r-tier">${tierHtml(p.tier)}</span>${online && p.updated && Date.now() - p.updated < 5 * 60_000 ? '<i class="online" title="Uczy się teraz"></i>' : ''}</span>
          <span class="r-main">
            <b>${esc(p.name)}${p.me ? ' (ty)' : ''}${p.owner ? ' <span title="Założyciel grupy">👑</span>' : ''}</b>
            ${p.motto ? `<span class="r-motto">„${esc(p.motto)}”</span>` : ''}
            <span class="muted small">Poziom ${p.level}${p.streak ? ` · 🔥 ${p.streak}` : ''}</span>
            <span class="r-bar"><i style="width:${Math.round((p.weekXp / top) * 100)}%"></i></span>
          </span>
          <span class="r-xp">${p.weekXp}<small> XP</small></span>
          ${extra(p)}
        </li>`).join('')}
    </ol>
    <p class="muted small center">XP z tego tygodnia. W nocy z soboty na niedzielę ${up === 1 ? 'pierwsze miejsce awansuje' : `${up} pierwsze miejsca awansują`} do wyższej ligi${down ? `, ${down === 1 ? 'ostatnie spada' : `${down} ostatnie spadają`}` : ''}; kto nic nie zdobędzie, też spada. Liga to twoja ranga (tarcza przy avatarze): wszyscy grają w jednej tabeli, więc nie potrzebujesz nikogo na swoim poziomie. W tabeli: ${who}.</p>`;
}

function leagueHtml(people) {
  const f = state.friends;
  const header = leagueHeadHtml(f.tier, '👥 Grasz ze wszystkimi znajomymi, z każdej ligi');
  if (people.length < 2) {
    return `${header}
      <section class="card-box empty-board">
        <div class="empty-art">${friendsArt()}</div>
        <p><b>Na razie jesteś tu sam(a).</b></p>
        <p class="muted">Dodaj znajomych, a co tydzień zmierzycie się w XP. Najlepsi awansują do wyższej ligi.</p>
        <button class="btn btn-primary" data-act="add">Dodaj znajomych</button>
      </section>`;
  }
  return `${header}${leagueListHtml(people, {
    extra: (p) => (p.me ? '' : `<button class="icon-btn r-ban" data-act="unfriend:${esc(p.id)}" aria-label="Usuń ${esc(p.name)} ze znajomych" title="Usuń ze znajomych">✕</button>`),
  })}
    ${people.length < 6 ? '<p class="muted small center">Im więcej osób, tym ciekawsza liga. W grupie (zakładka 🏫 Grupy) gra cała grupa.</p>' : ''}`;
}

// ---------------------------------------------------------------------------
// Not in the league yet

function viewStart() {
  const known = [state.groups[0], state.sync].find((c) => c?.db && c?.apiKey) ?? builtInDb();
  render(`
    <header class="appbar"><div class="brand">👥 Znajomi</div></header>
    <main class="page friends">
      ${leagueTabs('friends')}
      <section class="hero-card">
        <h2>Liga znajomych</h2>
        <ul class="perks">
          <li>👥 Dodaj znajomych kodem albo linkiem.</li>
          <li>🏆 Co tydzień wyścig w XP z tobą i twoimi znajomymi.</li>
          <li>👑 Najlepsi awansują: od Brązowej do Mistrzowskiej ligi.</li>
        </ul>
      </section>
      <section class="card-box">
        <h2>Masz link od znajomego?</h2>
        <p class="muted">Po prostu go otwórz, a Szóstka sama zapyta, czy dodać tę osobę.</p>
      </section>
      <form class="form card-box" data-form="start">
        <h2>Zaczynasz pierwszy(-a)?</h2>
        ${known === state.groups[0] || known === state.sync ? `<p class="muted">Liga użyje tej samej bazy co ${known === state.groups[0] ? 'twoja grupa' : 'synchronizacja'}.</p>` : known ? '<p class="muted">Jedno kliknięcie i możesz zapraszać znajomych.</p>' : '<p class="muted">Potrzebna jest baza Firebase od Google (jak dla grupy). Pozostali tylko klikają twój link.</p>'}
        ${state.profile.name ? '' : profileFields()}
        <div class="form-result" aria-live="polite"></div>
        ${known ? '<button class="btn btn-primary btn-wide">Dołącz do ligi</button>' : '<a class="btn btn-primary btn-wide" href="#/friends/setup">Połącz z bazą</a>'}
      </form>
    </main>
    ${nav('class')}`, {
    'submit-start': async (fd, form) => {
      if (fd.has('name')) saveProfile(fd);
      await start(form, known);
    },
  });
}

async function start(form, dbCfg) {
  const btn = form.querySelector('button.btn-primary');
  const out = form.querySelector('.form-result');
  btn.disabled = true;
  out.innerHTML = spinner('Łączę z bazą…');
  try {
    await connectFriends(dbCfg);
    toast('Jesteś w lidze! Teraz dodaj znajomych.');
    go('#/friends', { replace: true });
    setTimeout(() => document.querySelector('[data-act="add"]')?.click(), 400);
  } catch (err) {
    out.innerHTML = `<p class="error">${esc(err.message)}</p>`;
    btn.disabled = false;
  }
}

function viewSetup() {
  render(`
    ${topbar('Baza dla ligi', '#/friends')}
    <main class="page">
      <section class="card-box guide">
        <h2>Baza Firebase</h2>
        <p class="muted">Tak samo jak dla grupy: utwórz projekt na <a href="https://console.firebase.google.com/" target="_blank" rel="noopener">console.firebase.google.com</a>, włącz logowanie <b>Anonimowe</b>, utwórz <b>Realtime Database</b> (Europa, tryb zablokowany) i wklej w karcie <b>Reguły</b> reguły z przycisku niżej. Dokładne kroki są w zakładce Grupy → Załóż grupę.</p>
        <button class="btn btn-ghost btn-wide" data-act="copyRules">📋 Kopiuj reguły</button>
      </section>
      <form class="form card-box" data-form="setup">
        <label>Wklej cały kod z Firebase (firebaseConfig)
          <textarea name="config" rows="3" data-change="pasteConfig" autocomplete="off" spellcheck="false" placeholder="const firebaseConfig = { apiKey: &quot;AIza…&quot;, … }"></textarea>
        </label>
        <label>Adres bazy<input name="db" required inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://…firebasedatabase.app"></label>
        <label>Klucz API<input name="key" required autocomplete="off" spellcheck="false" placeholder="AIzaSy…"></label>
        ${state.profile.name ? '' : profileFields()}
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide">Dołącz do ligi</button>
      </form>
    </main>`, {
    pasteConfig: (value) => {
      const { apiKey, databaseURL } = readFirebaseConfig(value);
      const form = $('form[data-form="setup"]');
      if (apiKey) form.key.value = apiKey;
      if (databaseURL) form.db.value = databaseURL;
    },
    copyRules,
    'submit-setup': async (fd, form) => {
      let dbCfg;
      try {
        const db = normalizeDbUrl(fd.get('db'));
        dbCfg = { db, apiKey: normalizeApiKey(fd.get('key'), db) };
      } catch (err) {
        form.querySelector('.form-result').innerHTML = `<p class="error">${esc(err.message)}</p>`;
        return;
      }
      if (fd.has('name')) saveProfile(fd);
      await start(form, dbCfg);
    },
  });
}

// ---------------------------------------------------------------------------
// An invite link: #f=… → #/friend/<token>

function viewInvite(token) {
  let invite;
  try {
    invite = parseFriendInvite(token);
  } catch (err) {
    toast(err.message);
    return go('#/', { replace: true });
  }
  const f = state.friends;
  if (f?.code === invite.code) {
    toast('To twój własny link. Wyślij go znajomym!');
    return go('#/friends', { replace: true });
  }
  const other = f && f.db !== invite.db;
  render(`
    <main class="page welcome">
      <div class="welcome-hero">
        <div class="welcome-logo" aria-hidden="true">👥</div>
        <h1>${invite.name ? `${esc(invite.name)} zaprasza cię` : 'Zaproszenie'} do ligi znajomych</h1>
        <p>Co tydzień zmierzycie się w XP z nauki. Zobaczycie nawzajem swoje imię, XP, poziom i serię.</p>
      </div>
      <form class="form card-box" data-form="accept">
        ${profileFields()}
        ${other ? '<p class="warn">Twoja liga znajomych jest w innej bazie. Przyjęcie zaproszenia przeniesie cię do tej, a dotychczasowi znajomi znikną z listy.</p>' : ''}
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide btn-big">Dodaj do znajomych</button>
      </form>
      <a class="btn btn-ghost btn-wide" href="#/">Nie teraz</a>
    </main>`, {
    'submit-accept': async (fd, form) => {
      saveProfile(fd);
      const btn = form.querySelector('button');
      btn.disabled = true;
      form.querySelector('.form-result').innerHTML = spinner('Dodaję…');
      try {
        if (other) await leaveFriends();
        if (!state.friends) await connectFriends(invite);
        else await pushMe();
        await addFriend(invite.code);
        toast(invite.name ? `${invite.name} jest w twoich znajomych! 🎉` : 'Dodano do znajomych! 🎉');
        go('#/friends', { replace: true });
      } catch (err) {
        form.querySelector('.form-result').innerHTML = `<p class="error">${esc(err.message)}</p>`;
        btn.disabled = false;
      }
    },
  });
}

