// Class views: create/join a class, leaderboard, sets shared with the class.

import { state, save } from './store.js';
import {
  normalizeDbUrl, normalizeApiKey, readFirebaseConfig, createClass, joinClass, leaveClass, classInfo, parseInvite, inviteLink,
  syncMe, fetchClassLeague, fetchSets, sendSet, deleteSet, banMember, markSetsSeen, markImported, loadRules,
} from './classroom.js';
import { encodeShare, decodeShare, parseTasks, setToJson } from './tasks.js';
import { render, addActions, go, nav, topbar, toast, spinner, subjectIcon, setPendingImport, ask } from './ui.js';
import { profileFields, saveProfile } from './profile.js';
import { leagueTabs, leagueHeadHtml, leagueListHtml, resultHtml } from './league.js';
import { showPerson } from './person.js';
import { friendsArt } from './art.js';
import { builtInDb } from './cloud.js';
import { clampTier } from './tiers.js';
import { esc, $, copyText, formatDay, plural } from './util.js';

export const classRoutes = [
  [/^#\/class$/, viewClass],
  [/^#\/class\/setup$/, viewSetup],
  [/^#\/join\/([\w-]+)$/, viewJoin],
];

// ---------------------------------------------------------------------------
// Class tab

async function viewClass() {
  const c = state.classroom;
  if (!c) return viewNoClass();
  if (c.banned) return viewBanned();
  render(`
    <header class="appbar"><div class="brand">🏆 ${esc(c.name)}</div>
      <button class="btn btn-ghost btn-sm" data-act="invite">＋ Zaproś</button>
    </header>
    <main class="page">
      ${leagueTabs('class')}
      <div class="invite-box"></div>
      <div class="class-result">${resultHtml(c.leagueResult, { act: 'seenResult', alone: 'Liga rusza, gdy dołączy klasa.' })}</div>
      <div class="board">${spinner('Ładuję ligę…')}</div>
      <h2 class="section">Zestawy od klasy</h2>
      <div class="sets">${spinner()}</div>
      <details class="class-more">
        <summary>Więcej</summary>
        <p class="muted small">Kod klasy: <b>${esc(c.code)}</b></p>
        ${c.owner ? '<button class="btn btn-ghost btn-wide" data-act="copyRules">📋 Kopiuj reguły bazy</button><p class="muted small">Po aktualizacji Inkready wklej je w Firebase → Realtime Database → Reguły i kliknij „Opublikuj”.</p>' : ''}
        <button class="btn btn-danger btn-wide" data-act="leave">Opuść klasę</button>
      </details>
    </main>
    ${nav('class')}`, {
    invite: () => showInvite(),
    seenResult: () => {
      c.leagueResult.seen = true;
      save();
      $('.class-result').innerHTML = '';
    },
    leave: async () => {
      if (!(await ask(`Opuścić klasę „${c.name}”? Znikniesz z ligi klasy.`, { yes: 'Tak, wychodzę', danger: true }))) return;
      await leaveClass();
      go('#/class');
    },
    importSet: (id) => importClassSet(id),
    copyRules: async () => {
      try {
        toast((await copyText(await loadRules())) ? 'Reguły skopiowane. Wklej je w Firebase → Realtime Database → Reguły.' : 'Nie udało się skopiować.');
      } catch {
        toast('Nie udało się wczytać reguł. Sprawdź internet.');
      }
    },
    person: (id) => {
      const p = board?.find((x) => x.id === id);
      if (p) showPerson(p, board.find((x) => x.me));
    },
    ban: async (uid) => {
      const m = board?.find((x) => x.id === uid);
      if (!m || !(await ask(`Usunąć ${m.name} z klasy i zablokować? Ta osoba zniknie z ligi i nie będzie mogła wrócić.`, { yes: 'Tak, usuń', danger: true }))) return;
      try {
        await banMember(uid);
        board = await fetchClassLeague().catch(() => board.filter((x) => x.id !== uid));
        loadBoard();
        toast(`${m.name} usunięty(-a) z klasy.`);
      } catch (err) {
        toast(err.message);
      }
    },
    delSet: async (id) => {
      if (!(await ask('Usunąć ten zestaw z klasy? Osoby, które już go dodały, zachowają swoje kopie.', { yes: 'Tak, usuń', danger: true }))) return;
      try {
        await deleteSet(id);
        cachedSets = cachedSets.filter((x) => x.id !== id);
        $('.sets').innerHTML = setsHtml(cachedSets);
      } catch (err) {
        toast(err.message);
      }
    },
  });

  let board = null;
  const loadBoard = () => {
    if (board) $('.board').innerHTML = boardHtml(board);
  };
  try {
    await syncMe().catch((err) => console.warn('sync', err.message));
    board = await fetchClassLeague();
    const res = $('.class-result');
    if (res && !res.innerHTML.trim()) res.innerHTML = resultHtml(c.leagueResult, { act: 'seenResult', alone: 'Liga rusza, gdy dołączy klasa.' });
    if (state.classroom?.banned) return viewBanned();
    loadBoard();
  } catch (err) {
    $('.board') && ($('.board').innerHTML = `<p class="error">${esc(err.message)}</p>`);
  }
  try {
    const sets = await fetchSets();
    cachedSets = sets;
    const el = $('.sets');
    if (el) el.innerHTML = setsHtml(sets);
    markSetsSeen(sets.map((s) => s.id));
  } catch (err) {
    $('.sets') && ($('.sets').innerHTML = `<p class="error">${esc(err.message)}</p>`);
  }
}

/** The class league: my tier, the week's standings, owner's tools. */
function boardHtml(people) {
  const c = state.classroom;
  const head = leagueHeadHtml(clampTier(c.tier), '👥 Grasz z całą klasą, z każdej ligi');
  const rulesNote = c.leagueOff
    ? (c.owner
      ? '<p class="warn">⚠️ Baza klasy ma stare reguły, więc ligi (awanse i spadki) jeszcze nie działają. Otwórz <b>Więcej → Kopiuj reguły bazy</b> i opublikuj je w Firebase.</p>'
      : '<p class="muted small">Awanse i spadki ruszą, gdy założyciel klasy zaktualizuje reguły bazy.</p>')
    : '';
  if (people.length < 2) {
    return `${head}
      <section class="card-box empty-board">
        <div class="empty-art">${friendsArt()}</div>
        <p><b>Na razie nikogo tu nie ma oprócz ciebie.</b></p>
        <p class="muted">Wyślij klasie link zaproszenia, żeby zacząć ligę.</p>
        <button class="btn btn-primary" data-act="invite">Zaproś klasę</button>
      </section>`;
  }
  return `${head}${rulesNote}${leagueListHtml(people, {
    who: 'cała klasa',
    online: true,
    extra: (m) => (c.owner && !m.me ? `<button class="icon-btn r-ban" data-act="ban:${esc(m.id)}" aria-label="Usuń ${esc(m.name)} z klasy" title="Usuń z klasy">⛔</button>` : ''),
  })}`;
}

let cachedSets = [];

function setsHtml(sets) {
  if (!sets.length) {
    return `<section class="card-box"><p class="muted">Jeszcze nikt nic nie wysłał. Na stronie swojego sprawdzianu kliknij „🏆 Wyślij do klasy”, a wszyscy dostaną te same zadania.</p></section>`;
  }
  const imported = state.classroom.importedSets || {};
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
        ${s.mine || state.classroom.owner ? `<button class="icon-btn" data-act="delSet:${esc(s.id)}" aria-label="Usuń zestaw" title="Usuń zestaw">🗑</button>` : ''}
      </div>
    </section>`).join('');
}

async function importClassSet(id) {
  const set = cachedSets.find((s) => s.id === id);
  if (!set) return;
  try {
    const parsed = parseTasks(await decodeShare(set.data));
    setPendingImport({ ...parsed, from: set.by, onImported: (course) => markImported(id, course.id) });
    go('#/import');
  } catch (err) {
    toast(`Nie udało się otworzyć zestawu: ${err.message}`);
  }
}

function showInvite() {
  const url = inviteLink();
  const box = $('.invite-box');
  box.innerHTML = `
    <section class="card-box invite">
      <h2>Zaproś klasę</h2>
      <p class="muted small">Wyślij ten link na grupę klasy. Kto go otworzy, dołączy do rankingu i będzie dostawać wysłane zestawy.</p>
      <input class="share-url" readonly value="${esc(url)}" aria-label="Link zaproszenia">
      <div class="row-links">
        <button class="btn btn-primary" data-act="copyInvite">Kopiuj link</button>
        ${navigator.share ? '<button class="btn btn-ghost" data-act="shareInvite">Wyślij…</button>' : ''}
      </div>
    </section>`;
  addActions({
    copyInvite: async () => toast((await copyText(url)) ? 'Link skopiowany! Wklej go na grupę klasy.' : 'Skopiuj link ręcznie.'),
    shareInvite: () => navigator.share({ title: 'Inkready: dołącz do klasy', text: `Dołącz do klasy „${state.classroom.name}” w Inkready i ucz się na sprawdziany:`, url }).catch(() => {}),
  });
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------------------------------------------------------------------------
// No class yet

function viewNoClass() {
  render(`
    <header class="appbar"><div class="brand">🏆 Klasa</div></header>
    <main class="page">
      ${leagueTabs('class')}
      <section class="hero-card">
        <h2>Uczcie się razem</h2>
        <ul class="perks">
          <li>🏆 Ranking klasy: kto zdobył najwięcej XP w tym tygodniu.</li>
          <li>📬 Jeden zestaw zadań dla wszystkich, wysłany jednym kliknięciem.</li>
          <li>🔥 Widać, kto trzyma serię.</li>
        </ul>
      </section>
      <section class="card-box">
        <h2>Masz link od kogoś z klasy?</h2>
        <p class="muted">Po prostu go otwórz, a Inkready samo zapyta, czy dołączyć.</p>
      </section>
      <section class="card-box">
        <h2>Zakładasz klasę?</h2>
        <p class="muted">Robi to jedna osoba, raz. Potrzebna jest baza Firebase od Google: około 5 minut. Pozostali tylko klikają link.</p>
        <a class="btn btn-primary btn-wide" href="#/class/setup">Załóż klasę</a>
      </section>
    </main>
    ${nav('class')}`);
}

function viewSetup() {
  const builtIn = builtInDb();
  const req = builtIn ? '' : 'required';
  render(`
    ${topbar('Załóż klasę', '#/class')}
    <main class="page">
      ${builtIn ? `
      <form class="form card-box" data-form="create">
        <h2>Twoja klasa</h2>
        <p class="muted">Wpisz nazwę i gotowe. Potem wyślesz reszcie link.</p>
        <label>Nazwa klasy<input name="name" required maxlength="40" placeholder="np. 7b"></label>
        ${state.profile.name ? '' : profileFields()}
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide">Utwórz klasę</button>
        <details class="own-db">
          <summary>Własna baza Firebase (dla zaawansowanych)</summary>` : ''}
      <section class="card-box guide">
        <h2>${builtIn ? 'Utwórz bazę' : '1. Utwórz bazę'}</h2>
        <ol>
          <li>Wejdź na <a href="https://console.firebase.google.com/" target="_blank" rel="noopener">console.firebase.google.com</a> i zaloguj się kontem Google.</li>
          <li>Kliknij <b>Utwórz projekt</b> (np. „inkready-klasa”). Google Analytics możesz wyłączyć.</li>
          <li>Menu po lewej: <b>Kompilacja → Authentication → Rozpocznij</b>, potem karta <b>Metoda logowania</b>: włącz <b>Anonimowe</b> i zapisz.</li>
          <li>Menu: <b>Kompilacja → Realtime Database → Utwórz bazę danych</b>. Lokalizacja: Europa (europe-west1). Tryb: <b>zablokowany</b>.</li>
          <li>W bazie otwórz kartę <b>Reguły</b>, usuń wszystko, wklej reguły (przycisk niżej) i kliknij <b>Opublikuj</b>.</li>
          <li>Klucz API: ⚙️ obok „Przegląd projektu” → <b>Ustawienia projektu</b> → pole <b>Klucz internetowego interfejsu API</b> (zaczyna się od „AIza”).</li>
        </ol>
        <button type="button" class="btn btn-ghost btn-wide" data-act="copyRules">📋 Kopiuj reguły</button>
        <p class="muted small">Reguły sprawiają, że każdy telefon może zmieniać tylko swój wynik, XP rośnie najwyżej w tempie prawdziwej nauki, a ty jako założyciel możesz usunąć i zablokować oszusta.</p>
      </section>
      ${builtIn ? '' : '<form class="form card-box" data-form="create">'}
        <h2>${builtIn ? 'Połącz Inkready z bazą' : '2. Połącz Inkready z bazą'}</h2>
        <label>Najprościej: wklej cały kod z Firebase
          <textarea name="config" rows="3" data-change="pasteConfig" autocomplete="off" spellcheck="false" placeholder="const firebaseConfig = { apiKey: &quot;AIza…&quot;, … }"></textarea>
          <span class="muted small">Ustawienia projektu → Twoje aplikacje → przycisk &lt;/&gt; → skopiuj kod z „firebaseConfig” (ikona kopiowania). Adres i klucz uzupełnią się same.</span>
        </label>
        <label>Adres bazy (karta „Dane”, zaczyna się od https://)
          <input name="db" ${req} inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://inkready-klasa-default-rtdb.europe-west1.firebasedatabase.app">
        </label>
        <label>Klucz API (zaczyna się od AIza)
          <input name="key" ${req} autocomplete="off" spellcheck="false" placeholder="AIzaSy…">
        </label>
        ${builtIn ? '<p class="muted small">Zostaw puste, żeby użyć wbudowanej bazy Inkready.</p></details>' : `
        <label>Nazwa klasy<input name="name" required maxlength="40" placeholder="np. 7b"></label>
        ${state.profile.name ? '' : profileFields()}
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide">Utwórz klasę</button>`}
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
        await createClass(db, apiKey, String(fd.get('name')));
        toast('Klasa gotowa! Teraz zaproś resztę.');
        go('#/class');
        setTimeout(() => document.querySelector('[data-act="invite"]')?.click(), 400);
      } catch (err) {
        out.innerHTML = `<p class="error">${esc(err.message)}</p>`;
        btn.disabled = false;
      }
    },
  });
}

function viewBanned() {
  render(`
    <header class="appbar"><div class="brand">🏆 Klasa</div></header>
    <main class="page">
      ${leagueTabs('class')}
      <section class="card-box">
        <h2>Nie jesteś już w tej klasie</h2>
        <p class="muted">Założyciel klasy usunął cię z rankingu. Twoje sprawdziany i postępy zostają na telefonie, a nauka działa normalnie.</p>
        <button class="btn btn-ghost btn-wide" data-act="forget">OK</button>
      </section>
    </main>
    ${nav('class')}`, {
    forget: () => {
      state.classroom = null;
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
  if (state.classroom?.code === invite.code) return go('#/class');
  render(`<main class="page">${spinner('Sprawdzam zaproszenie…')}</main>`);
  let info;
  try {
    info = await classInfo(invite);
  } catch (err) {
    return render(`
      ${topbar('Zaproszenie')}
      <main class="page"><section class="card-box"><p class="error">${esc(err.message)}</p><a class="btn btn-ghost" href="#/">Wróć</a></section></main>`);
  }
  const switching = state.classroom && state.classroom.code !== invite.code;
  render(`
    <main class="page welcome">
      <div class="welcome-hero">
        <div class="welcome-logo" aria-hidden="true">🏆</div>
        <h1>Dołącz do klasy<br>„${esc(info.name)}”</h1>
        <p>Będziesz w rankingu klasy i dostaniesz zestawy zadań, które ktoś wyśle.</p>
      </div>
      <form class="form card-box" data-form="join">
        ${profileFields()}
        ${switching ? `<p class="warn">Należysz już do klasy „${esc(state.classroom.name)}”. Dołączenie tutaj zastąpi ją.</p>` : ''}
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide btn-big">Dołącz</button>
      </form>
      <a class="btn btn-ghost btn-wide" href="#/">Nie teraz</a>
    </main>`, {
    'submit-join': async (fd, form) => {
      saveProfile(fd);
      form.querySelector('button').disabled = true;
      try {
        if (switching) await leaveClass();
        await joinClass(invite, info.name);
        toast(`Witaj w klasie ${info.name}! 🎉`);
        go('#/class');
      } catch (err) {
        $('.form-result').innerHTML = `<p class="error">${esc(err.message)}</p>`;
        form.querySelector('button').disabled = false;
      }
    },
  });
}

// ---------------------------------------------------------------------------
// Hooks used by other views

/** "Send to class" button handler for a course page. */
export const sendToClassAction = (course) => async (_, btn) => {
  if (!(await ask(`Wysłać „${course.subject}: ${course.topic}” (${course.items.length} zadań) całej klasie? Każdy dostanie te same zadania, ale bez twoich postępów.`, { title: 'Wysłać klasie?', yes: 'Wyślij' }))) return;
  btn.disabled = true;
  try {
    await sendSet(course, await encodeShare(setToJson(course)));
    toast('Wysłano! Klasa zobaczy zestaw w zakładce Klasa.');
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
  }
};

let lastNewsCheck = 0;
/** Fills the home screen slot with "new set from the class" banners. */
export async function homeClassNews(slot) {
  if (!state.classroom || !slot) return;
  try {
    if (Date.now() - lastNewsCheck > 60_000) {
      cachedSets = await fetchSets();
      lastNewsCheck = Date.now();
    }
    const seen = new Set(state.classroom.seenSets || []);
    const fresh = cachedSets.filter((s) => !seen.has(s.id) && !s.mine);
    if (!fresh.length || !slot.isConnected) return;
    slot.innerHTML = `
      <a class="news" href="#/class">
        <span class="news-icon" aria-hidden="true">📬</span>
        <span><b>${fresh.length === 1 ? `${esc(fresh[0].by)} wysłał(a) zestaw` : `${fresh.length} ${plural(fresh.length, 'nowy zestaw', 'nowe zestawy', 'nowych zestawów')} od klasy`}</b>
        <span class="muted small">${esc(fresh.slice(0, 2).map((s) => `${s.subject}: ${s.topic}`).join(', '))}</span></span>
        <span aria-hidden="true">›</span>
      </a>`;
  } catch { /* offline: no news is fine */ }
}
