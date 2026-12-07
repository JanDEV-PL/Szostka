// Class views: create/join a class, leaderboard, sets shared with the class.

import { state, save, weekId } from './store.js';
import {
  normalizeDbUrl, normalizeApiKey, readFirebaseConfig, createClass, joinClass, leaveClass, classInfo, parseInvite, inviteLink,
  syncMe, fetchBoard, fetchSets, sendSet, deleteSet, banMember, markSetsSeen, markImported, loadRules,
} from './classroom.js';
import { encodeShare, decodeShare, parseTasks, setToJson } from './tasks.js';
import { render, addActions, go, nav, topbar, toast, spinner, subjectIcon, setPendingImport } from './ui.js';
import { profileFields, saveProfile } from './profile.js';
import { leagueTabs } from './league.js';
import { esc, $, copyText, formatDay, plural, dayKey, addDays, daysBetween } from './util.js';

export const classRoutes = [
  [/^#\/class$/, viewClass],
  [/^#\/class\/setup$/, viewSetup],
  [/^#\/join\/([\w-]+)$/, viewJoin],
];

let boardMode = 'week';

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
      <div class="seg-control board-toggle" role="radiogroup" aria-label="Zakres rankingu">
        <label><input type="radio" name="bm" value="week" data-act="mode:week" ${boardMode === 'week' ? 'checked' : ''}><span>Ten tydzień</span></label>
        <label><input type="radio" name="bm" value="all" data-act="mode:all" ${boardMode === 'all' ? 'checked' : ''}><span>Od początku</span></label>
        <label><input type="radio" name="bm" value="streak" data-act="mode:streak" ${boardMode === 'streak' ? 'checked' : ''}><span>Seria 🔥</span></label>
      </div>
      <div class="board">${spinner('Ładuję ranking…')}</div>
      <h2 class="section">Zestawy od klasy</h2>
      <div class="sets">${spinner()}</div>
      <details class="class-more">
        <summary>Więcej</summary>
        <p class="muted small">Kod klasy: <b>${esc(c.code)}</b></p>
        ${c.owner ? '<button class="btn btn-ghost btn-wide" data-act="copyRules">📋 Kopiuj reguły bazy</button><p class="muted small">Po aktualizacji Szóstki wklej je w Firebase → Realtime Database → Reguły i kliknij „Opublikuj”.</p>' : ''}
        <button class="btn btn-danger btn-wide" data-act="leave">Opuść klasę</button>
      </details>
    </main>
    ${nav('class')}`, {
    invite: () => showInvite(),
    mode: (m) => {
      boardMode = m;
      loadBoard();
    },
    leave: async () => {
      if (!confirm(`Opuścić klasę „${c.name}”? Znikniesz z rankingu.`)) return;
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
    ban: async (uid) => {
      const m = board?.find((x) => x.id === uid);
      if (!m || !confirm(`Usunąć ${m.name} z klasy i zablokować? Ta osoba zniknie z rankingu i nie będzie mogła wrócić.`)) return;
      try {
        await banMember(uid);
        board = board.filter((x) => x.id !== uid);
        loadBoard();
        toast(`${m.name} usunięty(-a) z klasy.`);
      } catch (err) {
        toast(err.message);
      }
    },
    delSet: async (id) => {
      if (!confirm('Usunąć ten zestaw z klasy? Osoby, które już go dodały, zachowają swoje kopie.')) return;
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
    board = await fetchBoard();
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

const MODES = {
  week: { key: 'weekXp', unit: 'XP' },
  all: { key: 'xp', unit: 'XP' },
  streak: { key: 'streak', unit: 'dni' },
};
const XP_PER_TASK = 10; // a right first answer
const ONLINE_MS = 5 * 60_000; // a score sent this recently: learning right now

/**
 * Places as they were on the last day the student looked, per mode, so the board can
 * show who went up or down since. The week's places only compare within the same week.
 */
function placeChanges(mode, sorted) {
  const c = state.classroom;
  const today = dayKey();
  const tag = mode === 'week' ? weekId() : '';
  const seen = (c.ranks ??= {})[mode] ?? {};
  if (seen.day !== today) {
    seen.prev = seen.tag === tag ? seen.now : null;
    seen.day = today;
  }
  seen.tag = tag;
  seen.now = Object.fromEntries(sorted.map((m, i) => [m.id, i + 1]));
  c.ranks[mode] = seen;
  save();
  // undefined: nothing to compare with yet; null: someone new since.
  return (m) => (!seen.prev ? undefined : seen.prev[m.id] ? seen.prev[m.id] - seen.now[m.id] : null);
}

const moveHtml = (d) => (d === undefined ? '' : d === null ? '<span class="move new" title="Nowa osoba albo pierwszy raz tu zaglądasz">•</span>'
  : d > 0 ? `<span class="move up" title="W górę o ${d}">▲${d}</span>`
  : d < 0 ? `<span class="move down" title="W dół o ${-d}">▼${-d}</span>`
  : '<span class="move same" title="Bez zmian">–</span>');

function meCard(sorted, mode, moveOf) {
  const { key, unit } = MODES[mode];
  const i = sorted.findIndex((m) => m.me);
  if (i < 0) return '';
  const me = sorted[i];
  const d = moveOf(me);
  let goal;
  if (mode === 'streak') {
    goal = i > 0 && sorted[i - 1][key] > me[key]
      ? `Jeszcze ${sorted[i - 1][key] - me[key] + 1} ${plural(sorted[i - 1][key] - me[key] + 1, 'dzień', 'dni', 'dni')} nauki z rzędu, a wyprzedzisz miejsce ${i} (${esc(sorted[i - 1].name)}).`
      : 'Ucz się codziennie, żeby utrzymać serię.';
  } else if (i === 0) {
    const lead = me[key] - (sorted[1]?.[key] ?? 0);
    goal = lead > 0 ? `Prowadzisz! Miejsce 2 (${esc(sorted[1].name)}) ma o <b>${lead} XP</b> mniej.` : 'Prowadzisz, ale ex aequo. Jedno zadanie robi różnicę!';
  } else {
    const gap = sorted[i - 1][key] - me[key] + 1;
    const tasks = Math.ceil(gap / XP_PER_TASK);
    goal = `Do miejsca ${i} (${esc(sorted[i - 1].name)}) brakuje <b>${gap} XP</b>, czyli ok. ${tasks} ${plural(tasks, 'dobrej odpowiedzi', 'dobrych odpowiedzi', 'dobrych odpowiedzi')}.`;
  }
  const daysLeft = daysBetween(dayKey(), addDays(weekId(), 7));
  return `
    <section class="me-rank">
      <div class="me-rank-top">
        <span class="me-rank-place">#${i + 1}</span>
        <span class="me-rank-text"><b>Twoje miejsce</b><span>z ${sorted.length} ${plural(sorted.length, 'osoby', 'osób', 'osób')} · ${me[key]} ${unit}</span></span>
        ${d ? `<span class="me-rank-move ${d > 0 ? 'up' : 'down'}">${d > 0 ? `▲ ${d}` : `▼ ${-d}`}<small>od ostatniego razu</small></span>` : ''}
      </div>
      <p>${goal}</p>
      ${mode === 'week' ? `<p class="me-rank-week">⏳ ${daysLeft <= 1 ? 'Ranking tygodnia zeruje się jutro' : `Do końca tygodnia: ${daysLeft} ${plural(daysLeft, 'dzień', 'dni', 'dni')}`}</p>` : ''}
    </section>`;
}

function boardHtml(members) {
  const mode = MODES[boardMode] ? boardMode : 'week';
  const { key, unit } = MODES[mode];
  const sorted = [...members].sort((a, b) => b[key] - a[key] || b.xp - a.xp || a.name.localeCompare(b.name));
  if (sorted.length < 2) {
    return `
      <section class="card-box empty-board">
        <div class="big-emoji" aria-hidden="true">👥</div>
        <p><b>Na razie nikogo tu nie ma oprócz ciebie.</b></p>
        <p class="muted">Wyślij klasie link zaproszenia, żeby zacząć rywalizację.</p>
        <button class="btn btn-primary" data-act="invite">Zaproś klasę</button>
      </section>`;
  }
  const moveOf = placeChanges(mode, sorted);
  const top = Math.max(1, sorted[0][key]);
  const podium = sorted.slice(0, 3);
  const order = [podium[1], podium[0], podium[2]].filter(Boolean); // 2nd, 1st, 3rd
  const place = (m) => sorted.indexOf(m) + 1;
  const medal = ['', '🥇', '🥈', '🥉'];
  return `
    ${meCard(sorted, mode, moveOf)}
    <section class="podium">
      ${order.map((m) => `
        <div class="podium-col p${place(m)} ${m.me ? 'me' : ''}">
          ${place(m) === 1 ? '<span class="crown" aria-hidden="true">👑</span>' : ''}
          <span class="podium-avatar">${esc(m.avatar)}</span>
          <span class="podium-name">${esc(m.name)}</span>
          <span class="podium-xp">${m[key]} ${unit}</span>
          <div class="podium-block"><span>${medal[place(m)]}</span></div>
        </div>`).join('')}
    </section>
    <ol class="ranking">
      ${sorted.map((m, i) => `
        <li class="${m.me ? 'me' : ''}">
          <span class="rank">${i + 1}${moveHtml(moveOf(m))}</span>
          <span class="r-avatar">${esc(m.avatar)}${m.updated && Date.now() - m.updated < ONLINE_MS ? '<i class="online" title="Uczy się teraz"></i>' : ''}</span>
          <span class="r-main">
            <b>${esc(m.name)}${m.me ? ' (ty)' : ''}${m.owner ? ' <span title="Założyciel klasy">👑</span>' : ''}</b>
            <span class="muted small">Poziom ${m.level}${m.streak && mode !== 'streak' ? ` · 🔥 ${m.streak}` : ''}</span>
            <span class="r-bar"><i style="width:${Math.round((m[key] / top) * 100)}%"></i></span>
          </span>
          <span class="r-xp">${m[key]}<small> ${unit}</small></span>
          ${state.classroom.owner && !m.me ? `<button class="icon-btn r-ban" data-act="ban:${esc(m.id)}" aria-label="Usuń ${esc(m.name)} z klasy" title="Usuń z klasy">⛔</button>` : ''}
        </li>`).join('')}
    </ol>
    <p class="muted small center">${mode === 'streak' ? 'Seria to dni nauki z rzędu (gry się nie liczą).' : 'XP za dobre odpowiedzi i gry. Ranking tygodniowy zeruje się w poniedziałek.'} Zielona kropka: uczy się teraz.</p>`;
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
    shareInvite: () => navigator.share({ title: 'Szóstka: dołącz do klasy', text: `Dołącz do klasy „${state.classroom.name}” w Szóstce i ucz się na sprawdziany:`, url }).catch(() => {}),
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
        <p class="muted">Po prostu go otwórz, a Szóstka sama zapyta, czy dołączyć.</p>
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
  render(`
    ${topbar('Załóż klasę', '#/class')}
    <main class="page">
      <section class="card-box guide">
        <h2>1. Utwórz bazę</h2>
        <ol>
          <li>Wejdź na <a href="https://console.firebase.google.com/" target="_blank" rel="noopener">console.firebase.google.com</a> i zaloguj się kontem Google.</li>
          <li>Kliknij <b>Utwórz projekt</b> (np. „szostka-klasa”). Google Analytics możesz wyłączyć.</li>
          <li>Menu po lewej: <b>Kompilacja → Authentication → Rozpocznij</b>, potem karta <b>Metoda logowania</b>: włącz <b>Anonimowe</b> i zapisz.</li>
          <li>Menu: <b>Kompilacja → Realtime Database → Utwórz bazę danych</b>. Lokalizacja: Europa (europe-west1). Tryb: <b>zablokowany</b>.</li>
          <li>W bazie otwórz kartę <b>Reguły</b>, usuń wszystko, wklej reguły (przycisk niżej) i kliknij <b>Opublikuj</b>.</li>
          <li>Klucz API: ⚙️ obok „Przegląd projektu” → <b>Ustawienia projektu</b> → pole <b>Klucz internetowego interfejsu API</b> (zaczyna się od „AIza”).</li>
        </ol>
        <button class="btn btn-ghost btn-wide" data-act="copyRules">📋 Kopiuj reguły</button>
        <p class="muted small">Reguły sprawiają, że każdy telefon może zmieniać tylko swój wynik, XP rośnie najwyżej w tempie prawdziwej nauki, a ty jako założyciel możesz usunąć i zablokować oszusta.</p>
      </section>
      <form class="form card-box" data-form="create">
        <h2>2. Połącz Szóstkę z bazą</h2>
        <label>Najprościej: wklej cały kod z Firebase
          <textarea name="config" rows="3" data-change="pasteConfig" autocomplete="off" spellcheck="false" placeholder="const firebaseConfig = { apiKey: &quot;AIza…&quot;, … }"></textarea>
          <span class="muted small">Ustawienia projektu → Twoje aplikacje → przycisk &lt;/&gt; → skopiuj kod z „firebaseConfig” (ikona kopiowania). Adres i klucz uzupełnią się same.</span>
        </label>
        <label>Adres bazy (karta „Dane”, zaczyna się od https://)
          <input name="db" required inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://szostka-klasa-default-rtdb.europe-west1.firebasedatabase.app">
        </label>
        <label>Klucz API (zaczyna się od AIza)
          <input name="key" required autocomplete="off" spellcheck="false" placeholder="AIzaSy…">
        </label>
        <label>Nazwa klasy<input name="name" required maxlength="40" placeholder="np. 7b"></label>
        ${state.profile.name ? '' : profileFields()}
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide">Utwórz klasę</button>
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
        normalizeApiKey(fd.get('key'), normalizeDbUrl(fd.get('db')));
        if (fd.has('avatar')) saveProfile(fd);
        btn.disabled = true;
        out.innerHTML = spinner('Łączę z bazą…');
        await createClass(fd.get('db'), fd.get('key'), String(fd.get('name')));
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
  if (!confirm(`Wysłać „${course.subject}: ${course.topic}” (${course.items.length} zadań) całej klasie? Każdy dostanie te same zadania, ale bez twoich postępów.`)) return;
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
