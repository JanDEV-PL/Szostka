// Sets passed on: straight to a friend (their inbox, on the friends league's database) and
// the public Bank lekcji (on the app's built-in database), which anyone can add to once they
// accept its terms. A set travels as the share code (tasks + lessons, no progress); the
// bank keeps a small card per set for the list and the tasks apart, fetched when added.
// What may be written where is decided by firebase/database.rules.json.

import { state, save } from './store.js';
import { fb, pushId, ClassError } from './classroom.js';
import { builtInDb } from './cloud.js';
import { fetchFriends } from './friends.js';
import { encodeShare, decodeShare, parseTasks, setToJson } from './tasks.js';
import { render, addActions, go, topbar, toast, spinner, subjectIcon, setPendingImport, ask } from './ui.js';
import { esc, $, plural, formatDay } from './util.js';

const TS = { '.sv': 'timestamp' };
const MAX_DATA = 200_000;
const HIDE_AT_REPORTS = 3;

export const bankRoutes = [
  [/^#\/bank$/, viewBank],
  [/^#\/inbox$/, viewInbox],
];

/** The set as it travels: subject and topic checked against the rules' limits. */
async function packed(course) {
  const data = await encodeShare(setToJson(course));
  if (data.length > MAX_DATA) throw new ClassError('Ten zestaw jest za duży. Wyślij go linkiem.');
  return {
    subject: course.subject.slice(0, 40) || 'Inne',
    topic: course.topic.slice(0, 80) || 'Zestaw',
    count: Math.max(1, Math.min(500, course.items.length)),
    data,
  };
}

const openSet = async (data, from, onImported) => {
  setPendingImport({ ...parseTasks(await decodeShare(data)), from, onImported });
  go('#/import');
};

// ---------------------------------------------------------------------------
// To a friend

const friendsDb = () => state.friends;
const myFriendId = () => friendsDb()?.auth?.uid;

export async function sendToFriend(friendId, course) {
  const c = friendsDb();
  const set = await packed(course);
  // The rules check the sender's name against their league record.
  const by = (await fb(c, `players/${myFriendId()}/name`)) || state.profile.name;
  try {
    await fb(c, '', {
      method: 'PATCH',
      body: {
        [`inbox/${friendId}/${pushId()}`]: { ...set, uid: myFriendId(), by, avatar: state.profile.avatar, createdAt: TS },
        [`sendLimits/${myFriendId()}`]: TS,
      },
    });
  } catch (err) {
    if (err.kind === 'denied') throw new ClassError('Można wysłać jeden zestaw na 15 sekund, i tylko komuś z twoich znajomych.');
    throw err;
  }
}

async function fetchInbox() {
  const c = friendsDb();
  const sets = (await fb(c, `inbox/${myFriendId()}`)) || {};
  return Object.entries(sets)
    .filter(([, s]) => s && typeof s.data === 'string' && typeof s.subject === 'string')
    .map(([id, s]) => ({ ...s, id, createdAt: Number(s.createdAt) || 0 }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

const dropFromInbox = (id) => fb(friendsDb(), `inbox/${myFriendId()}/${id}`, { method: 'DELETE' });

/** Course page: pick a friend, send them the set. */
export const sendToFriendAction = (course) => async () => {
  const box = $('.share-box');
  box.innerHTML = `<section class="card-box"><h2>Wyślij znajomemu</h2>${spinner()}</section>`;
  let friends;
  try {
    friends = await fetchFriends();
  } catch (err) {
    box.innerHTML = `<section class="card-box"><p class="error">${esc(err.message)}</p></section>`;
    return;
  }
  box.innerHTML = `
    <section class="card-box">
      <h2>Wyślij znajomemu</h2>
      ${friends.length
        ? `<p class="muted small">Dostanie te same zadania i lekcje, bez twoich postępów.</p>
          <div class="friend-pick">${friends.map((f) => `<button class="btn btn-light" data-act="sendTo:${esc(f.id)}">${esc(f.avatar)} ${esc(f.name)}</button>`).join('')}</div>`
        : '<p class="muted">Nie masz jeszcze znajomych. Dodaj ich w zakładce Liga.</p>'}
    </section>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  addActions({
    sendTo: async (id, btn) => {
      const f = friends.find((x) => x.id === id);
      if (!f || !(await ask(`Wysłać „${course.subject}: ${course.topic}” do: ${f.name}?`, { title: 'Wysłać zestaw?', yes: 'Wyślij' }))) return;
      btn.disabled = true;
      try {
        await sendToFriend(id, course);
        toast(`Wysłano! ${f.name} zobaczy zestaw na stronie głównej.`);
        box.innerHTML = '';
      } catch (err) {
        toast(err.message);
        btn.disabled = false;
      }
    },
  });
};

let inboxCache = { at: 0, sets: [] };
/** Home screen: a banner when friends have sent sets. */
export async function homeInboxNews(slot) {
  if (!friendsDb()?.auth?.uid || !slot) return;
  try {
    if (Date.now() - inboxCache.at > 60_000) inboxCache = { at: Date.now(), sets: await fetchInbox() };
    const sets = inboxCache.sets;
    if (!sets.length || !slot.isConnected) return;
    slot.innerHTML = `
      <a class="news" href="#/inbox">
        <span class="news-icon" aria-hidden="true">📬</span>
        <span><b>${sets.length === 1 ? `Zestaw od: ${esc(sets[0].by)}` : `${sets.length} ${plural(sets.length, 'zestaw', 'zestawy', 'zestawów')} od znajomych`}</b>
        <span class="muted small">${esc(sets.slice(0, 2).map((s) => `${s.subject}: ${s.topic}`).join(', '))}</span></span>
        <span aria-hidden="true">›</span>
      </a>`;
  } catch { /* offline: no news is fine */ }
}

async function viewInbox() {
  render(`${topbar('📬 Od znajomych', '#/')}<main class="page"><div class="inbox-list">${spinner()}</div></main>`);
  const list = $('.inbox-list');
  if (!friendsDb()?.auth?.uid) {
    list.innerHTML = '<section class="card-box"><p class="muted">Tu trafiają zestawy od znajomych. Dodaj znajomych w zakładce Liga.</p></section>';
    return;
  }
  let sets;
  try {
    sets = await fetchInbox();
    inboxCache = { at: Date.now(), sets };
  } catch (err) {
    list.innerHTML = `<p class="error">${esc(err.message)}</p>`;
    return;
  }
  if (!list.isConnected) return;
  list.innerHTML = sets.length ? sets.map((s) => setCard(s, {
    who: `${esc([...(s.avatar || '')].slice(0, 2).join(''))} ${esc(s.by)} · ${formatDay(new Date(s.createdAt).toISOString().slice(0, 10))}`,
    actions: `<button class="btn btn-sm btn-primary" data-act="take:${esc(s.id)}">Dodaj</button>
      <button class="icon-btn" data-act="drop:${esc(s.id)}" aria-label="Usuń" title="Usuń">🗑</button>`,
  })).join('') : '<section class="card-box"><p class="muted">Pusto. Gdy ktoś ze znajomych wyśle ci zestaw, pojawi się tutaj.</p></section>';
  addActions({
    take: async (id) => {
      const s = sets.find((x) => x.id === id);
      try {
        await openSet(s.data, s.by, () => dropFromInbox(id).catch(() => {}));
      } catch (err) {
        toast(`Nie udało się otworzyć zestawu: ${err.message}`);
      }
    },
    drop: async (id) => {
      if (!(await ask('Usunąć ten zestaw ze skrzynki?', { title: 'Usunąć?', yes: 'Usuń', danger: true }))) return;
      await dropFromInbox(id).catch((err) => toast(err.message));
      inboxCache.at = 0;
      viewInbox();
    },
  });
}

function setCard(s, { who, actions, about = '' }) {
  return `
    <section class="card-box set-card">
      <span class="course-icon">${subjectIcon(s.subject || '')}</span>
      <div class="set-main">
        <b>${esc(s.subject)}: ${esc(s.topic)}</b>
        ${about ? `<span class="small">${esc(about)}</span>` : ''}
        <span class="muted small">${who} · ${Number(s.count) || '?'} ${plural(Number(s.count) || 0, 'zadanie', 'zadania', 'zadań')}${s.lessons ? ` · ${s.lessons} ${plural(s.lessons, 'lekcja', 'lekcje', 'lekcji')}` : ''}</span>
      </div>
      <div class="set-actions">${actions}</div>
    </section>`;
}

// ---------------------------------------------------------------------------
// The public bank

const bankDb = () => builtInDb();
const myBankId = () => state.fbAuth?.[bankDb()?.apiKey]?.uid ?? null;
const accepted = () => Boolean(state.settings.bankTerms);

const TERMS = [
  'W Banku są zestawy dodane przez innych użytkowników. Autor aplikacji ich nie sprawdza i <b>nie odpowiada za ich treść, poprawność ani za skutki korzystania z nich</b>, także za oceny ze sprawdzianów.',
  'Korzystasz z nich na własną odpowiedzialność. Sprawdzaj wiedzę w podręczniku albo u nauczyciela.',
  'Publikując zestaw, potwierdzasz, że możesz go udostępnić (własne zadania i notatki, nie przepisany podręcznik) i że nie ma w nim danych osobowych ani treści obraźliwych lub niezgodnych z prawem.',
  'Opublikowany zestaw widzi każdy, razem z twoim imieniem (pseudonimem) i awatarem. Możesz go w każdej chwili usunąć.',
  'Zestawy łamiące te zasady mogą zostać usunięte bez ostrzeżenia. Zły zestaw zgłoś przyciskiem 🚩.',
  'Bank działa „tak jak jest”: bez gwarancji, że będzie zawsze dostępny ani że zestawy w nim zostaną.',
];

// What a published set must be; shown before publishing and in the bank.
const PUBLISH_RULES = [
  'Tylko materiały do nauki: zadania i lekcje. Bez reklam, linków i spamu.',
  'Własne zadania albo takie, które możesz udostępnić. Nie przepisuj podręczników, płatnych materiałów ani sprawdzianów od nauczyciela.',
  'Bez danych osobowych: nazwisk, szkół, numerów telefonów, adresów.',
  'Bez treści obraźliwych, wulgarnych i niezgodnych z prawem.',
  'Sprawdź odpowiedzi, zanim opublikujesz. Błędny zestaw szkodzi innym.',
  'Przedmiot i temat zgodne z treścią, a w opisie poziom (np. klasa 7, LO rozszerzenie).',
  'Jeden zestaw raz. Poprawioną wersję opublikuj, usuwając starą.',
];
const rulesHtml = () => `<ol class="publish-rules">${PUBLISH_RULES.map((r) => `<li>${r}</li>`).join('')}</ol>`;

const termsHtml = (then) => `
  <section class="card-box bank-terms">
    <h2>Zanim wejdziesz</h2>
    <ul>${TERMS.map((t) => `<li>${t}</li>`).join('')}</ul>
    <label class="check"><input type="checkbox" class="terms-ok"> Rozumiem i akceptuję te zasady</label>
    <button class="btn btn-primary btn-wide" data-act="acceptTerms" disabled>${then}</button>
  </section>`;

function bindTerms(after) {
  const box = $('.terms-ok');
  box?.addEventListener('change', () => { $('[data-act="acceptTerms"]').disabled = !box.checked; });
  addActions({
    acceptTerms: () => {
      if (!box?.checked) return;
      state.settings.bankTerms = Date.now();
      save();
      after();
    },
  });
}

async function fetchBank() {
  const c = bankDb();
  const [sets, reports] = await Promise.all([
    fb(c, 'bank', { query: { orderBy: '"createdAt"', limitToLast: 300 } }),
    fb(c, 'bankReports').catch(() => null),
  ]);
  const me = myBankId();
  return Object.entries(sets || {})
    .filter(([, s]) => s && typeof s.subject === 'string' && typeof s.topic === 'string')
    .map(([id, s]) => ({ ...s, id, mine: s.uid === me, reports: Object.keys(reports?.[id] ?? {}).length, createdAt: Number(s.createdAt) || 0 }))
    .filter((s) => s.mine || s.reports < HIDE_AT_REPORTS)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function publishToBank(course, about) {
  const c = bankDb();
  const { data, ...card } = await packed(course);
  const id = pushId();
  await fb(c, `bankReports/${id}`); // signs in first, so the uid below is known
  try {
    await fb(c, '', {
      method: 'PATCH',
      body: {
        [`bank/${id}`]: { ...card, about: about.slice(0, 200), lessons: Math.min(100, course.lessons?.length ?? 0), uid: myBankId(), by: (state.profile.name || 'Anonim').slice(0, 24), avatar: state.profile.avatar, createdAt: TS },
        [`bankData/${id}`]: data,
        [`bankLimits/${myBankId()}`]: TS,
      },
    });
  } catch (err) {
    if (err.kind === 'denied') throw new ClassError('Można publikować jeden zestaw na 2 minuty. Spróbuj za chwilę.');
    throw err;
  }
}

const removeFromBank = (id) => fb(bankDb(), '', { method: 'PATCH', body: { [`bank/${id}`]: null, [`bankData/${id}`]: null } });

/** Course page: publish the set in the bank (terms first). */
export const publishAction = (course) => () => {
  const box = $('.share-box');
  const form = () => {
    box.innerHTML = `
      <section class="card-box">
        <h2>🌍 Opublikuj w Banku lekcji</h2>
        <p class="muted small">Każdy będzie mógł dodać „${esc(course.subject)}: ${esc(course.topic)}” (${course.items.length} ${plural(course.items.length, 'zadanie', 'zadania', 'zadań')}). Twoje postępy zostają u ciebie. Widać twoje imię: <b>${esc(state.profile.name || 'Anonim')}</b>.</p>
        <label class="field"><span>Krótki opis (np. klasa, podręcznik, poziom)</span><input class="bank-about" maxlength="200" placeholder="Np. LO, rozszerzenie, dział 3"></label>
        <h3>Zasady publikacji</h3>
        ${rulesHtml()}
        <label class="check"><input type="checkbox" class="rules-ok"> Mój zestaw spełnia zasady publikacji</label>
        <button class="btn btn-primary btn-wide" data-act="doPublish" disabled>Opublikuj</button>
      </section>`;
    const ok = $('.rules-ok');
    ok.addEventListener('change', () => { $('[data-act="doPublish"]').disabled = !ok.checked; });
    addActions({
      doPublish: async (_, btn) => {
        if (!ok.checked) return;
        btn.disabled = true;
        try {
          await publishToBank(course, $('.bank-about').value.trim());
          toast('Opublikowano! Zestaw jest w Banku lekcji.');
          box.innerHTML = '';
        } catch (err) {
          toast(err.message);
          btn.disabled = false;
        }
      },
    });
  };
  if (accepted()) form();
  else {
    box.innerHTML = termsHtml('Akceptuję, dalej');
    bindTerms(form);
  }
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};

async function viewBank() {
  const head = `${topbar('🌍 Bank lekcji', '#/new')}`;
  if (!bankDb()) {
    render(`${head}<main class="page"><section class="card-box"><p class="muted">Bank lekcji nie działa w tej wersji aplikacji.</p></section></main>`);
    return;
  }
  if (!accepted()) {
    render(`${head}<main class="page"><p class="muted">Zestawy zadań i lekcji od innych uczniów. Weź gotowy albo opublikuj swój ze strony sprawdzianu.</p>${termsHtml('Wchodzę')}</main>`);
    bindTerms(viewBank);
    return;
  }
  render(`${head}
    <main class="page bank">
      <input class="bank-search" type="search" placeholder="Szukaj: przedmiot, temat, autor…" aria-label="Szukaj w Banku">
      <div class="bank-list">${spinner()}</div>
      <details class="card-box rules-box"><summary><b>Zasady publikacji</b></summary>${rulesHtml()}</details>
      <p class="muted small center">Swój zestaw opublikujesz na stronie sprawdzianu: „🌍 Opublikuj w Banku”.</p>
    </main>`);
  let sets;
  let mod = false;
  try {
    sets = await fetchBank();
    mod = Boolean(await fb(bankDb(), `bankMods/${myBankId()}`).catch(() => false));
  } catch (err) {
    $('.bank-list') && ($('.bank-list').innerHTML = `<p class="error">${esc(err.message)}</p>`);
    return;
  }
  const list = $('.bank-list');
  if (!list) return;
  const draw = (q = '') => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = sets.filter((s) => words.every((w) => `${s.subject} ${s.topic} ${s.about ?? ''} ${s.by}`.toLowerCase().includes(w)));
    list.innerHTML = shown.length ? shown.slice(0, 100).map((s) => setCard(s, {
      about: s.about,
      who: `${esc([...(s.avatar || '')].slice(0, 2).join(''))} ${esc(s.by)}`,
      actions: `<button class="btn btn-sm btn-primary" data-act="take:${esc(s.id)}">Dodaj</button>
        ${s.mine || mod ? `<button class="icon-btn" data-act="remove:${esc(s.id)}" aria-label="Usuń z Banku" title="Usuń z Banku">🗑</button>`
          : `<button class="icon-btn" data-act="report:${esc(s.id)}" aria-label="Zgłoś" title="Zgłoś">🚩</button>`}`,
    })).join('') : `<section class="card-box"><p class="muted">${sets.length ? 'Nic nie pasuje do wyszukiwania.' : 'Bank jest jeszcze pusty. Opublikuj pierwszy zestaw!'}</p></section>`;
  };
  draw();
  $('.bank-search').addEventListener('input', (e) => draw(e.target.value));
  addActions({
    take: async (id, btn) => {
      const s = sets.find((x) => x.id === id);
      btn.disabled = true;
      try {
        const data = await fb(bankDb(), `bankData/${id}`);
        if (typeof data !== 'string') throw new Error('zestaw został usunięty');
        await openSet(data, s.by);
      } catch (err) {
        toast(`Nie udało się otworzyć zestawu: ${err.message}`);
        btn.disabled = false;
      }
    },
    report: async (id) => {
      if (!(await ask('Zgłosić ten zestaw jako błędny albo niezgodny z zasadami? Po kilku zgłoszeniach zniknie z Banku.', { title: 'Zgłosić?', yes: 'Zgłoś', danger: true }))) return;
      try {
        await fb(bankDb(), `bankReports/${id}/${myBankId()}`, { method: 'PUT', body: true });
        toast('Dziękujemy, zgłoszenie zapisane.');
      } catch (err) {
        toast(err.message);
      }
    },
    remove: async (id) => {
      if (!(await ask('Usunąć ten zestaw z Banku? Kto już go dodał, zachowa swoją kopię.', { title: 'Usunąć z Banku?', yes: 'Usuń', danger: true }))) return;
      try {
        await removeFromBank(id);
        sets = sets.filter((s) => s.id !== id);
        draw($('.bank-search').value);
      } catch (err) {
        toast(err.message);
      }
    },
  });
}
