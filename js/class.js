// Group views (a group is what the database calls a class): the list of my groups, creating and
// joining one, each group's league and the sets shared in it. One can be in many groups.

import { state, save } from './store.js';
import {
  normalizeDbUrl, normalizeApiKey, readFirebaseConfig, createClass, joinClass, leaveClass, classInfo, parseInvite, inviteLink,
  syncMe, fetchClassLeague, fetchSets, sendSet, deleteSet, banMember, markSetsSeen, markImported, loadRules, groups, groupBy,
} from './classroom.js';
import { fetchFriendsOf } from './friends.js';
import { encodeShare, decodeShare, parseTasks, setToJson } from './tasks.js';
import { render, addActions, go, nav, topbar, toast, spinner, subjectIcon, setPendingImport, ask } from './ui.js';
import { profileFields, saveProfile } from './profile.js';
import { leagueTabs, leagueHeadHtml, leagueListHtml, resultHtml } from './league.js';
import { showPerson } from './person.js';
import { friendsArt } from './art.js';
import { builtInDb } from './cloud.js';
import { clampTier, TIERS } from './tiers.js';
import { esc, $, copyText, formatDay, plural } from './util.js';

export const classRoutes = [
  [/^#\/class$/, viewGroups],
  [/^#\/class\/setup$/, viewSetup],
  [/^#\/class\/([A-Z0-9]{6})$/, viewClass],
  [/^#\/join\/([\w-]+)$/, viewJoin],
];

// ---------------------------------------------------------------------------
// The groups tab: all my groups

const unseenIn = (g) => (newsCache.get(g.code) ?? []).filter((s) => !s.mine && !(g.seenSets || []).includes(s.id)).length;

function viewGroups() {
  const list = groups();
  if (!list.length) return viewNoClass();
  render(`
    <header class="appbar"><div class="brand">🏫 Grupy</div>
      <a class="btn btn-ghost btn-sm" href="#/class/setup">＋ Nowa</a>
    </header>
    <main class="page">
      ${leagueTabs('class')}
      <div class="group-list">${list.map((g) => `
        <a class="card-box group-row" href="#/class/${esc(g.code)}">
          <span class="group-icon" aria-hidden="true">${g.banned ? '⛔' : '🏫'}</span>
          <span class="group-main"><b>${esc(g.name)}</b>
            <span class="muted small">${g.banned ? 'Usunięto cię z tej grupy' : `Liga ${esc(TIERS[clampTier(g.tier)].name)}${g.owner ? ' · zakładasz ją ty' : ''}`}</span></span>
          ${unseenIn(g) ? `<span class="badge">${unseenIn(g)}</span>` : ''}
          <span aria-hidden="true">›</span>
        </a>`).join('')}</div>
      <section class="card-box">
        <p class="muted small">Możesz być w wielu grupach naraz: klasa, kółko, korepetycje. Masz link do innej grupy? Po prostu go otwórz.</p>
        <a class="btn btn-ghost btn-wide" href="#/class/setup">＋ Załóż nową grupę</a>
      </section>
    </main>
    ${nav('class')}`);
}

// ---------------------------------------------------------------------------
// One group

async function viewClass(code) {
  const c = groupBy(code);
  if (!c) return go('#/class', { replace: true });
  if (c.banned) return viewBanned(c);
  render(`
    ${topbar(`🏫 ${esc(c.name)}`, '#/class')}
    <main class="page">
      <div class="row-links group-tools"><button class="btn btn-ghost btn-sm" data-act="invite">＋ Zaproś</button></div>
      <div class="invite-box"></div>
      <div class="class-result">${resultHtml(c.leagueResult, { act: 'seenResult', alone: 'Liga rusza, gdy ktoś dołączy.' })}</div>
      <div class="board">${spinner('Ładuję ligę…')}</div>
      <h2 class="section">Zestawy w grupie</h2>
      <div class="sets">${spinner()}</div>
      <details class="class-more">
        <summary>Więcej</summary>
        <p class="muted small">Kod grupy: <b>${esc(c.code)}</b></p>
        ${c.owner ? '<button class="btn btn-ghost btn-wide" data-act="copyRules">📋 Kopiuj reguły bazy</button><p class="muted small">Po aktualizacji Szóstki wklej je w Firebase → Realtime Database → Reguły i kliknij „Opublikuj”.</p>' : ''}
        <button class="btn btn-danger btn-wide" data-act="leave">Opuść grupę</button>
      </details>
    </main>
    ${nav('class')}`, {
    invite: () => showInvite(c),
    seenResult: () => {
      c.leagueResult.seen = true;
      save();
      $('.class-result').innerHTML = '';
    },
    leave: async () => {
      if (!(await ask(`Opuścić grupę „${c.name}”? Znikniesz z jej ligi. Inne grupy zostają.`, { yes: 'Tak, wychodzę', danger: true }))) return;
      await leaveClass(c);
      go('#/class');
    },
    importSet: (id) => importClassSet(c, id),
    copyRules: async () => {
      try {
        toast((await copyText(await loadRules())) ? 'Reguły skopiowane. Wklej je w Firebase → Realtime Database → Reguły.' : 'Nie udało się skopiować.');
      } catch {
        toast('Nie udało się wczytać reguł. Sprawdź internet.');
      }
    },
    person: (id) => {
      const p = board?.find((x) => x.id === id);
      // Their friends, when they play the friends league on the same database.
      if (p) showPerson(p, board.find((x) => x.me), { friendsOf: (fid) => fetchFriendsOf(fid, c) });
    },
    ban: async (uid) => {
      const m = board?.find((x) => x.id === uid);
      if (!m || !(await ask(`Usunąć ${m.name} z grupy i zablokować? Ta osoba zniknie z ligi i nie będzie mogła wrócić.`, { yes: 'Tak, usuń', danger: true }))) return;
      try {
        await banMember(c, uid);
        board = await fetchClassLeague(c).catch(() => board.filter((x) => x.id !== uid));
        loadBoard();
        toast(`Usunięto z grupy: ${m.name}.`);
      } catch (err) {
        toast(err.message);
      }
    },
    delSet: async (id) => {
      if (!(await ask('Usunąć ten zestaw z grupy? Osoby, które już go dodały, zachowają swoje kopie.', { yes: 'Tak, usuń', danger: true }))) return;
      try {
        await deleteSet(c, id);
        newsCache.set(c.code, (newsCache.get(c.code) ?? []).filter((x) => x.id !== id));
        $('.sets').innerHTML = setsHtml(c, newsCache.get(c.code));
      } catch (err) {
        toast(err.message);
      }
    },
  });

  let board = null;
  const loadBoard = () => {
    if (board && $('.board')) $('.board').innerHTML = boardHtml(c, board);
  };
  try {
    await syncMe(c).catch((err) => console.warn('sync', err.message));
    board = await fetchClassLeague(c);
    const res = $('.class-result');
    if (res && !res.innerHTML.trim()) res.innerHTML = resultHtml(c.leagueResult, { act: 'seenResult', alone: 'Liga rusza, gdy ktoś dołączy.' });
    if (c.banned) return viewBanned(c);
    loadBoard();
  } catch (err) {
    $('.board') && ($('.board').innerHTML = `<p class="error">${esc(err.message)}</p>`);
  }
  try {
    const sets = await fetchSets(c);
    newsCache.set(c.code, sets);
    const el = $('.sets');
    if (el) el.innerHTML = setsHtml(c, sets);
    markSetsSeen(c, sets.map((s) => s.id));
  } catch (err) {
    $('.sets') && ($('.sets').innerHTML = `<p class="error">${esc(err.message)}</p>`);
  }
}

/** The class league: my tier, the week's standings, owner's tools. */
function boardHtml(c, people) {
  const head = leagueHeadHtml(clampTier(c.tier), '👥 Grasz z całą grupą, z każdej ligi');
  const rulesNote = c.leagueOff
    ? (c.owner
      ? '<p class="warn">⚠️ Baza grupy ma stare reguły, więc ligi (awanse i spadki) jeszcze nie działają. Otwórz <b>Więcej → Kopiuj reguły bazy</b> i opublikuj je w Firebase.</p>'
      : '<p class="muted small">Awanse i spadki ruszą, gdy założyciel grupy zaktualizuje reguły bazy.</p>')
    : '';
  if (people.length < 2) {
    return `${head}
      <section class="card-box empty-board">
        <div class="empty-art">${friendsArt()}</div>
        <p><b>Na razie nikogo tu nie ma oprócz ciebie.</b></p>
        <p class="muted">Wyślij link zaproszenia, żeby zacząć ligę.</p>
        <button class="btn btn-primary" data-act="invite">Zaproś</button>
      </section>`;
  }
  return `${head}${rulesNote}${leagueListHtml(people, {
    who: 'cała grupa',
    online: true,
    extra: (m) => (c.owner && !m.me ? `<button class="icon-btn r-ban" data-act="ban:${esc(m.id)}" aria-label="Usuń ${esc(m.name)} z grupy" title="Usuń z grupy">⛔</button>` : ''),
  })}`;
}

/** Sets of each group as last fetched, by group code. */
const newsCache = new Map();

function setsHtml(c, sets) {
  if (!sets.length) {
    return `<section class="card-box"><p class="muted">Jeszcze nikt nic nie wysłał. Na stronie swojego sprawdzianu kliknij „🏫 Wyślij do grupy”, a wszyscy dostaną te same zadania.</p></section>`;
  }
  const imported = c.importedSets || {};
  return sets.map((s) => `
    <section class="card-box set-card">
      <span class="course-icon">${subjectIcon(s.subject || '')}</span>
      <div class="set-main">
        <b>${esc(s.subject)}: ${esc(s.topic)}</b>
        <span class="muted small">${esc([...(s.avatar || '')].slice(0, 2).join(''))} ${esc(s.by || '')} · ${Number(s.count) || '?'} zadań${s.testDate ? ` · sprawdzian ${formatDay(s.testDate)}` : ''}</span>
      </div>
      <div class="set-actions">
        ${imported[s.id] && state.courses.some((c) => c.id === imported[s.id])
          ? `<a class="btn btn-sm btn-ghost" href="#/c/${esc(imported[s.id])}">Otwórz</a>`
          : `<button class="btn btn-sm btn-primary" data-act="importSet:${esc(s.id)}">Dodaj</button>`}
        ${s.mine || c.owner ? `<button class="icon-btn" data-act="delSet:${esc(s.id)}" aria-label="Usuń zestaw" title="Usuń zestaw">🗑</button>` : ''}
      </div>
    </section>`).join('');
}

async function importClassSet(c, id) {
  const set = (newsCache.get(c.code) ?? []).find((s) => s.id === id);
  if (!set) return;
  try {
    const parsed = parseTasks(await decodeShare(set.data));
    setPendingImport({ ...parsed, from: set.by, back: `#/class/${c.code}`, onImported: (course) => markImported(c, id, course.id) });
    go('#/import');
  } catch (err) {
    toast(`Nie udało się otworzyć zestawu: ${err.message}`);
  }
}

function showInvite(c) {
  const url = inviteLink(c);
  const box = $('.invite-box');
  box.innerHTML = `
    <section class="card-box invite">
      <h2>Zaproś do grupy</h2>
      <p class="muted small">Wyślij ten link, np. na czat klasy. Kto go otworzy, dołączy do rankingu i będzie dostawać wysłane zestawy.</p>
      <input class="share-url" readonly value="${esc(url)}" aria-label="Link zaproszenia">
      <div class="row-links">
        <button class="btn btn-primary" data-act="copyInvite">Kopiuj link</button>
        ${navigator.share ? '<button class="btn btn-ghost" data-act="shareInvite">Wyślij…</button>' : ''}
      </div>
    </section>`;
  addActions({
    copyInvite: async () => toast((await copyText(url)) ? 'Link skopiowany! Wklej go na czat.' : 'Skopiuj link ręcznie.'),
    shareInvite: () => navigator.share({ title: 'Szóstka: dołącz do grupy', text: `Dołącz do grupy „${c.name}” w Szóstce i ucz się na sprawdziany:`, url }).catch(() => {}),
  });
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------------------------------------------------------------------------
// No class yet

function viewNoClass() {
  render(`
    <header class="appbar"><div class="brand">🏫 Grupy</div></header>
    <main class="page">
      ${leagueTabs('class')}
      <section class="hero-card">
        <h2>Uczcie się razem</h2>
        <ul class="perks">
          <li>🏆 Liga grupy: kto zdobył najwięcej XP w tym tygodniu.</li>
          <li>📬 Jeden zestaw zadań dla wszystkich, wysłany jednym kliknięciem.</li>
          <li>🔥 Widać, kto trzyma serię.</li>
        </ul>
      </section>
      <section class="card-box">
        <h2>Masz link do grupy?</h2>
        <p class="muted">Po prostu go otwórz, a Szóstka sama zapyta, czy dołączyć.</p>
      </section>
      <section class="card-box">
        <h2>Zakładasz grupę?</h2>
        <p class="muted">Robi to jedna osoba, raz. Potrzebna jest baza Firebase od Google: około 5 minut. Pozostali tylko klikają link.</p>
        <a class="btn btn-primary btn-wide" href="#/class/setup">Załóż grupę</a>
      </section>
    </main>
    ${nav('class')}`);
}

function viewSetup() {
  const builtIn = builtInDb();
  const req = builtIn ? '' : 'required';
  render(`
    ${topbar('Załóż grupę', '#/class')}
    <main class="page">
      ${builtIn ? `
      <form class="form card-box" data-form="create">
        <h2>Nowa grupa</h2>
        <p class="muted">Wpisz nazwę i gotowe. Potem wyślesz reszcie link.</p>
        <label>Nazwa grupy<input name="name" required maxlength="40" placeholder="np. 7b albo Kółko chemiczne"></label>
        ${state.profile.name ? '' : profileFields()}
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide">Utwórz grupę</button>
        <details class="own-db">
          <summary>Własna baza Firebase (dla zaawansowanych)</summary>` : ''}
      <section class="card-box guide">
        <h2>${builtIn ? 'Utwórz bazę' : '1. Utwórz bazę'}</h2>
        <ol>
          <li>Wejdź na <a href="https://console.firebase.google.com/" target="_blank" rel="noopener">console.firebase.google.com</a> i zaloguj się kontem Google.</li>
          <li>Kliknij <b>Utwórz projekt</b> (np. „szostka-klasa”). Google Analytics możesz wyłączyć.</li>
          <li>Menu po lewej: <b>Kompilacja → Authentication → Rozpocznij</b>, potem karta <b>Metoda logowania</b>: włącz <b>Anonimowe</b> i zapisz.</li>
          <li>Menu: <b>Kompilacja → Realtime Database → Utwórz bazę danych</b>. Lokalizacja: Europa (europe-west1). Tryb: <b>zablokowany</b>.</li>
          <li>W bazie otwórz kartę <b>Reguły</b>, usuń wszystko, wklej reguły (przycisk niżej) i kliknij <b>Opublikuj</b>.</li>
          <li>Klucz API: ⚙️ obok „Przegląd projektu” → <b>Ustawienia projektu</b> → pole <b>Klucz internetowego interfejsu API</b> (zaczyna się od „AIza”).</li>
        </ol>
        <button type="button" class="btn btn-ghost btn-wide" data-act="copyRules">📋 Kopiuj reguły</button>
        <p class="muted small">Reguły sprawiają, że każdy telefon może zmieniać tylko swój wynik, XP rośnie najwyżej w tempie prawdziwej nauki, a ty jako założyciel możesz usunąć i zablokować oszusta.</p>
      </section>
      ${builtIn ? '' : '<form class="form card-box" data-form="create">'}
        <h2>${builtIn ? 'Połącz Szóstkę z bazą' : '2. Połącz Szóstkę z bazą'}</h2>
        <label>Najprościej: wklej cały kod z Firebase
          <textarea name="config" rows="3" data-change="pasteConfig" autocomplete="off" spellcheck="false" placeholder="const firebaseConfig = { apiKey: &quot;AIza…&quot;, … }"></textarea>
          <span class="muted small">Ustawienia projektu → Twoje aplikacje → przycisk &lt;/&gt; → skopiuj kod z „firebaseConfig” (ikona kopiowania). Adres i klucz uzupełnią się same.</span>
        </label>
        <label>Adres bazy (karta „Dane”, zaczyna się od https://)
          <input name="db" ${req} inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://szostka-klasa-default-rtdb.europe-west1.firebasedatabase.app">
        </label>
        <label>Klucz API (zaczyna się od AIza)
          <input name="key" ${req} autocomplete="off" spellcheck="false" placeholder="AIzaSy…">
        </label>
        ${builtIn ? '<p class="muted small">Zostaw puste, żeby użyć wbudowanej bazy Szóstki.</p></details>' : `
        <label>Nazwa grupy<input name="name" required maxlength="40" placeholder="np. 7b albo Kółko chemiczne"></label>
        ${state.profile.name ? '' : profileFields()}
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide">Utwórz grupę</button>`}
      </form>
    </main>`, {
    pasteConfig: (value) => {
      const { apiKey, databaseURL } = readFirebaseConfig(value);
      const form = $('form[data-form="create"]');
      if (apiKey) form.key.value = apiKey;
      if (databaseURL) form.db.value = databaseURL;
      const out = $('.form-result');
      out.innerHTML = apiKey || databaseURL
        ? `<p class="ok-text">✓ Uzupełniono: ${[databaseURL && 'adres bazy', apiKey && 'klucz API'].filter(Boolean).join(' i ')}.${databaseURL ? '' : ' Adresu bazy w kodzie nie ma: skopiuj go z karty „Dane” w Realtime Database.'}</p>`
        : '<p class="error">W tym tekście nie ma „apiKey”. Skopiuj cały blok firebaseConfig.</p>';
    },
    copyRules: async () => {
      try {
        toast((await copyText(await loadRules())) ? 'Reguły skopiowane.' : 'Nie udało się skopiować.');
      } catch {
        toast('Nie udało się wczytać reguł. Sprawdź internet.');
      }
    },
    'submit-create': async (fd, form) => {
      const out = $('.form-result');
      const btn = form.querySelector('button.btn-primary');
      try {
        const own = String(fd.get('db') ?? '').trim() || String(fd.get('key') ?? '').trim();
        const { db, apiKey } = own || !builtIn ? { db: fd.get('db'), apiKey: fd.get('key') } : builtIn;
        normalizeApiKey(apiKey, normalizeDbUrl(db));
        if (fd.has('avatar')) saveProfile(fd);
        btn.disabled = true;
        out.innerHTML = spinner('Łączę z bazą…');
        const group = await createClass(db, apiKey, String(fd.get('name')));
        toast('Grupa gotowa! Teraz zaproś resztę.');
        go(`#/class/${group.code}`);
        setTimeout(() => document.querySelector('[data-act="invite"]')?.click(), 400);
      } catch (err) {
        out.innerHTML = `<p class="error">${esc(err.message)}</p>`;
        btn.disabled = false;
      }
    },
  });
}

function viewBanned(c) {
  render(`
    ${topbar(`🏫 ${esc(c.name)}`, '#/class')}
    <main class="page">
      <section class="card-box">
        <h2>Nie jesteś już w tej grupie</h2>
        <p class="muted">Założyciel grupy usunął cię z ligi. Twoje sprawdziany i postępy zostają na telefonie, a nauka działa normalnie.</p>
        <button class="btn btn-ghost btn-wide" data-act="forget">OK</button>
      </section>
    </main>
    ${nav('class')}`, {
    forget: () => {
      state.groups = groups().filter((g) => g.code !== c.code);
      save();
      go('#/class');
    },
  });
}

// ---------------------------------------------------------------------------
// Joining via invite link

async function viewJoin(token) {
  let invite;
  try {
    invite = parseInvite(token);
  } catch (err) {
    toast(err.message);
    return go('#/');
  }
  if (groupBy(invite.code) && !groupBy(invite.code).banned) return go(`#/class/${invite.code}`);
  render(`<main class="page">${spinner('Sprawdzam zaproszenie…')}</main>`);
  let info;
  try {
    info = await classInfo(invite);
  } catch (err) {
    return render(`
      ${topbar('Zaproszenie')}
      <main class="page"><section class="card-box"><p class="error">${esc(err.message)}</p><a class="btn btn-ghost" href="#/">Wróć</a></section></main>`);
  }
  render(`
    <main class="page welcome">
      <div class="welcome-hero">
        <div class="welcome-logo" aria-hidden="true">🏫</div>
        <h1>Dołącz do grupy<br>„${esc(info.name)}”</h1>
        <p>Będziesz w lidze grupy i dostaniesz zestawy zadań, które ktoś wyśle.${groups().length ? ' Twoje inne grupy zostają.' : ''}</p>
      </div>
      <form class="form card-box" data-form="join">
        ${profileFields()}
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide btn-big">Dołącz</button>
      </form>
      <a class="btn btn-ghost btn-wide" href="#/">Nie teraz</a>
    </main>`, {
    'submit-join': async (fd, form) => {
      saveProfile(fd);
      form.querySelector('button').disabled = true;
      try {
        await joinClass(invite, info.name);
        toast(`Witaj w grupie ${info.name}! 🎉`);
        go(`#/class/${invite.code}`);
      } catch (err) {
        $('.form-result').innerHTML = `<p class="error">${esc(err.message)}</p>`;
        form.querySelector('button').disabled = false;
      }
    },
  });
}

// ---------------------------------------------------------------------------
// Hooks used by other views

/** "Send to group" button on a course page: straight to the only group, or pick one. */
export const sendToClassAction = (course) => async (_, btn) => {
  const list = groups().filter((g) => !g.banned);
  const c = list.length === 1 ? list[0] : await pickGroup(list);
  if (!c) return;
  if (!(await ask(`Wysłać „${course.subject}: ${course.topic}” (${course.items.length} zadań) grupie „${c.name}”? Każdy dostanie te same zadania, ale bez twoich postępów.`, { title: 'Wysłać grupie?', yes: 'Wyślij' }))) return;
  btn.disabled = true;
  try {
    await sendSet(c, course, await encodeShare(setToJson(course)));
    toast(`Wysłano! „${c.name}” zobaczy zestaw w zakładce Grupy.`);
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
};

/** A sheet with my groups; resolves with the one tapped, or null. */
function pickGroup(list) {
  return new Promise((resolve) => {
    document.body.insertAdjacentHTML('beforeend', `
      <dialog class="sheet group-pick" aria-label="Wybierz grupę">
        <h2>Do której grupy?</h2>
        <div class="friend-pick">${list.map((g, i) => `<button class="btn btn-ghost" data-i="${i}">🏫 ${esc(g.name)}</button>`).join('')}</div>
        <button class="btn btn-wide" data-i="-1">Anuluj</button>
      </dialog>`);
    const sheet = document.querySelector('.group-pick');
    let pick = null;
    sheet.addEventListener('click', (e) => {
      const i = e.target.closest('[data-i]')?.dataset.i;
      if (i === undefined && e.target !== sheet) return;
      pick = list[Number(i)] ?? null;
      sheet.close();
    });
    sheet.addEventListener('close', () => { sheet.remove(); resolve(pick); });
    sheet.showModal();
  });
}

let lastNewsCheck = 0;
/** Fills the home screen slot with "new set in a group" banners. */
export async function homeClassNews(slot) {
  const list = groups().filter((g) => !g.banned);
  if (!list.length || !slot) return;
  try {
    if (Date.now() - lastNewsCheck > 60_000) {
      await Promise.all(list.map(async (g) => newsCache.set(g.code, await fetchSets(g).catch(() => newsCache.get(g.code) ?? []))));
      lastNewsCheck = Date.now();
    }
    const fresh = list.flatMap((g) => (newsCache.get(g.code) ?? []).filter((s) => !s.mine && !(g.seenSets || []).includes(s.id)).map((s) => ({ ...s, group: g })));
    if (!fresh.length || !slot.isConnected) return;
    const one = new Set(fresh.map((s) => s.group.code)).size === 1;
    slot.innerHTML = `
      <a class="news" href="${one ? `#/class/${esc(fresh[0].group.code)}` : '#/class'}">
        <span class="news-icon" aria-hidden="true">📬</span>
        <span><b>${fresh.length === 1 ? `Nowy zestaw od: ${esc(fresh[0].by)}` : `${fresh.length} ${plural(fresh.length, 'nowy zestaw', 'nowe zestawy', 'nowych zestawów')} w ${one ? `„${esc(fresh[0].group.name)}”` : 'grupach'}`}</b>
        <span class="muted small">${esc(fresh.slice(0, 2).map((s) => `${s.subject}: ${s.topic}`).join(', '))}</span></span>
        <span aria-hidden="true">›</span>
      </a>`;
  } catch { /* offline: no news is fine */ }
}
