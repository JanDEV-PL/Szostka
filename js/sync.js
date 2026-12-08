// Sync between one person's devices (computer and phone) through a Firebase Realtime Database:
// the class's, or one set up for this. All the person's devices share a secret key and the
// database keeps one copy of their data under sync/<key>; nobody without the key can read it.
// Each device merges that copy with its own data (merge.js), so learning on both adds up.
// It syncs when the app opens, comes back to the screen or returns from a lesson, and never
// in the middle of one, so nothing changes under an open lesson or game.

import { handOver } from './friends.js';
import { builtInDb } from './cloud.js';
import { state, flush } from './store.js';
import { fb, b64, unb64, normalizeDbUrl, normalizeApiKey, readFirebaseConfig, ClassError, loadRules } from './classroom.js';
import { mergeData, baseOf, syncable, hash } from './merge.js';
import { render, go, topbar, toast, spinner, route, ask } from './ui.js';
import { esc, $, copyText } from './util.js';

export const syncRoutes = [
  [/^#\/sync$/, viewSync],
  [/^#\/sync\/join\/([\w-]+)$/, viewJoin],
];

const TS = { '.sv': 'timestamp' };
const CHECK_EVERY_MS = 60_000;
// Screens where the data may change under the student: anything else waits.
const QUIET = /^(#\/?)?$|^#\/(c\/[\w-]+(\/lessons)?|stats|settings|sync|games|class|friends)$/;

const cfg = () => state.sync;
const path = (c = cfg()) => `sync/${c.key}`;
const deviceName = () => (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? 'telefon' : 'komputer');

export const syncLink = (c = cfg()) => `${location.origin}${location.pathname}#d=${b64(`${c.db}|${c.apiKey}|${c.key}`)}`;

function parseLink(token) {
  const [db, apiKey, key] = unb64(token).split('|');
  if (!db || !apiKey || !/^[\w-]{32,64}$/.test(key ?? '')) throw new Error('bad link');
  return { db: normalizeDbUrl(db), apiKey: normalizeApiKey(apiKey, normalizeDbUrl(db)), key };
}

function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const explain = (err) => (err.kind === 'denied'
  ? 'Baza nie pozwala na synchronizację. W Firebase otwórz Realtime Database → Reguły, wklej nowe reguły (przycisk „Kopiuj reguły” przy zakładaniu klasy albo plik firebase/database.rules.json) i kliknij Opublikuj.'
  : err.message);

let busy = null;

/**
 * Pulls the shared copy, merges and pushes the result. Resolves to true when this device's
 * data changed. Errors are kept in state.sync.error (and thrown when `loud`).
 */
export function syncNow({ loud = false } = {}) {
  if (!cfg()) return Promise.resolve(false);
  busy ??= run(loud).finally(() => { busy = null; });
  return busy.then((changed) => changed, (err) => {
    if (loud) throw err;
    return false;
  });
}

async function run(asked) {
  const c = cfg();
  try {
    const stamp = await fb(c, `${path(c)}/updated`);
    if (cfg() !== c) return false;
    const local = syncable(state);
    let merged = local;
    if (stamp && stamp !== c.seen) {
      const remote = await fb(c, path(c));
      if (cfg() !== c || (!asked && !QUIET.test(location.hash))) return false;
      merged = mergeData(local, JSON.parse(remote.data), c.base);
    }
    const changed = hash(merged) !== hash(local);
    if (changed) apply(merged);
    const h = hash(merged);
    if (h !== c.pushed || !stamp) {
      await fb(c, path(c), { method: 'PUT', body: { data: JSON.stringify(merged), updated: TS, device: deviceName() } });
      c.seen = await fb(c, `${path(c)}/updated`);
      c.pushed = h;
    } else c.seen = stamp;
    c.base = baseOf(merged);
    c.at = Date.now();
    c.error = null;
    flush();
    return changed;
  } catch (err) {
    c.error = explain(err);
    flush();
    throw new ClassError(c.error, err.kind);
  }
}

/** Puts merged data in place; what stays on this device (class, sign-in, sync) is kept. */
function apply(merged) {
  const notify = state.settings?.reminder?.notify ?? false;
  for (const [k, v] of Object.entries(merged)) {
    if (k === 'profile') state.profile = { ...state.profile, ...v };
    else if (k === 'friends') applyFriends(v);
    else if (k === 'fbAuth') {
      // Keep this device's fresh token for a sign-in that stays the same.
      const old = state.fbAuth ?? {};
      state.fbAuth = Object.fromEntries(Object.entries(v ?? {}).map(([key, a]) => [key, old[key]?.uid === a?.uid ? { ...old[key], ...a } : { ...a }]));
    }
    else state[k] = v;
  }
  if (state.settings?.reminder) state.settings.reminder.notify = notify;
}

/** The shared part of the league; what this device wrote last (tokens, counters) stays. */
function applyFriends(v) {
  const old = state.friends;
  if (v && old?.code === v.code) {
    state.friends = { ...old, ...v, auth: { ...old.auth, ...v.auth } };
    return;
  }
  if (!v) return; // never lose a league to sync (an older copy may simply not have it)
  state.friends = { ...v, auth: { ...v.auth }, synced: null, tier: 0, last: null };
  if (old && v) handOver(old).catch((err) => console.warn('friends', err.message));
}

/** Syncs in the background and redraws the screen when something came from another device. */
async function syncQuietly() {
  if (!cfg() || !QUIET.test(location.hash) || document.visibilityState === 'hidden') return;
  if (await syncNow()) route();
}

let timer = null;
const soon = (ms = 1500) => {
  clearTimeout(timer);
  timer = setTimeout(syncQuietly, ms);
};
addEventListener('screen', () => soon()); // every new screen, also one opened without a hash change
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && soon(300));
setInterval(() => soon(0), CHECK_EVERY_MS);
soon(1200);

// ---------------------------------------------------------------------------
// Screens

async function enable(c) {
  state.sync = { ...c, base: null, seen: null, pushed: null, at: null, error: null };
  flush();
  try {
    await syncNow({ loud: true });
  } catch (err) {
    state.sync = null;
    flush();
    throw err;
  }
}

function viewSync() {
  const c = cfg();
  if (!c) return viewSetup();
  const url = syncLink(c);
  const when = c.at ? new Date(c.at).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : null;
  render(`
    ${topbar('🔄 Synchronizacja', '#/settings')}
    <main class="page">
      <section class="card-box">
        <h2>${c.error ? '⚠️ Coś nie działa' : '✅ Synchronizacja włączona'}</h2>
        ${c.error ? `<p class="error">${esc(c.error)}</p>` : `<p class="muted small">${when ? `Ostatnio: ${when}.` : 'Jeszcze nie było synchronizacji.'} Dzieje się sama, kiedy otwierasz aplikację i po każdej lekcji.</p>`}
        <button class="btn btn-primary btn-wide" data-act="now">🔄 Synchronizuj teraz</button>
        <div class="form-result" aria-live="polite"></div>
      </section>
      <section class="card-box">
        <h2>📱 Dodaj drugie urządzenie</h2>
        <p class="muted small">Otwórz ten link na telefonie (albo komputerze): wyślij go sobie np. mailem albo na Messengerze. Postępy z obu urządzeń się połączą. Nie dawaj go innym osobom: kto ma link, widzi twoje dane.</p>
        <input class="share-url sync-url" readonly value="${esc(url)}" aria-label="Link synchronizacji">
        <div class="row-links">
          <button class="btn btn-primary" data-act="copy">Kopiuj link</button>
          ${navigator.share ? '<button class="btn btn-ghost" data-act="share">Wyślij…</button>' : ''}
        </div>
      </section>
      <section class="card-box">
        <h2>Reguły bazy</h2>
        <p class="muted small">Po aktualizacji Inkready skopiuj reguły i wklej je w Firebase → Realtime Database → karta „Reguły” (zastąp wszystko), potem kliknij „Opublikuj”.</p>
        <button class="btn btn-ghost btn-wide" data-act="rules">📋 Kopiuj reguły bazy</button>
      </section>
      <p class="center"><button class="btn btn-ghost btn-small" data-act="off">Wyłącz na tym urządzeniu</button></p>
    </main>`, {
    rules: async () => {
      try {
        toast((await copyText(await loadRules())) ? 'Reguły skopiowane. Wklej je w Firebase → Realtime Database → Reguły.' : 'Nie udało się skopiować.');
      } catch {
        toast('Nie udało się wczytać reguł. Sprawdź internet.');
      }
    },
    now: async (_, btn) => {
      btn.disabled = true;
      $('.form-result').innerHTML = spinner('Synchronizuję…');
      try {
        await syncNow({ loud: true });
        toast('Zsynchronizowano! ✅');
      } catch {
        // the error is on the page
      }
      route();
    },
    copy: async () => toast((await copyText(url)) ? 'Link skopiowany! Otwórz go na drugim urządzeniu.' : 'Skopiuj link ręcznie.'),
    share: () => navigator.share({ title: 'Inkready: synchronizacja', url }).catch(() => {}),
    off: async () => {
      if (!await ask('Wyłączyć synchronizację na tym urządzeniu? Dane zostaną na nim, ale przestaną się łączyć z drugim urządzeniem.', { title: 'Wyłączyć synchronizację?', yes: 'Wyłącz', danger: true })) return;
      state.sync = null;
      flush();
      route();
    },
  });
}

function viewSetup() {
  const cls = state.classroom;
  const builtIn = builtInDb();
  render(`
    ${topbar('🔄 Synchronizacja', '#/settings')}
    <main class="page">
      <section class="card-box">
        <h2>Te same postępy na komputerze i telefonie</h2>
        <p class="muted small">Włącz synchronizację na jednym urządzeniu, a potem otwórz jej link na drugim. Jeśli masz już link z innego urządzenia, po prostu go tutaj otwórz.</p>
      </section>
      <form class="form card-box" data-form="enable">
        ${!cls && builtIn ? `
          <input type="hidden" name="db" value="${esc(builtIn.db)}"><input type="hidden" name="key" value="${esc(builtIn.apiKey)}">` : cls ? `
          <p>Synchronizacja użyje bazy twojej klasy „${esc(cls.name ?? cls.code)}”. Nikt z klasy nie zobaczy twoich danych.</p>
          <input type="hidden" name="db" value="${esc(cls.db)}"><input type="hidden" name="key" value="${esc(cls.apiKey)}">` : `
          <p class="muted small">Potrzebna jest baza Firebase, ta sama co do klasy (instrukcja w zakładce Klasa → Załóż klasę). Wklej jej kod:</p>
          <label>Kod firebaseConfig albo adres bazy
            <textarea name="config" rows="3" data-change="paste" autocomplete="off" spellcheck="false" placeholder="const firebaseConfig = { apiKey: &quot;AIza…&quot;, … }"></textarea>
          </label>
          <label>Adres bazy<input name="db" required inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://…firebasedatabase.app"></label>
          <label>Klucz API<input name="key" required autocomplete="off" spellcheck="false" placeholder="AIzaSy…"></label>`}
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide">Włącz synchronizację</button>
      </form>
    </main>`, {
    paste: (value) => {
      const { apiKey, databaseURL } = readFirebaseConfig(value);
      const form = $('form[data-form="enable"]');
      if (apiKey) form.key.value = apiKey;
      if (databaseURL) form.db.value = databaseURL;
    },
    'submit-enable': async (fd, form) => {
      const out = $('.form-result');
      const btn = form.querySelector('button.btn-primary');
      try {
        const db = normalizeDbUrl(fd.get('db'));
        const apiKey = normalizeApiKey(fd.get('key'), db);
        btn.disabled = true;
        out.innerHTML = spinner('Łączę z bazą…');
        await enable({ db, apiKey, key: newKey() });
        toast('Synchronizacja włączona! Teraz otwórz link na drugim urządzeniu.');
        route();
      } catch (err) {
        out.innerHTML = `<p class="error">${esc(err.message)}</p>`;
        btn.disabled = false;
      }
    },
  });
}

function viewJoin(token) {
  let c;
  try {
    c = parseLink(token);
  } catch {
    toast('Ten link do synchronizacji jest uszkodzony. Skopiuj go jeszcze raz.');
    return go('#/', { replace: true });
  }
  if (state.sync?.key === c.key) {
    toast('To urządzenie już jest połączone. ✅');
    return go('#/sync', { replace: true });
  }
  const mine = state.courses.length;
  render(`
    ${topbar('🔄 Połącz urządzenie', '#/')}
    <main class="page">
      <section class="card-box">
        <h2>Połączyć to urządzenie?</h2>
        <p>Pojawią się tu sprawdziany, postępy i zwierzaczek z twojego drugiego urządzenia, a zmiany będą się synchronizować w obie strony.</p>
        ${mine ? `<p class="muted small">To, co już masz na tym urządzeniu (${mine} ${mine === 1 ? 'sprawdzian' : 'sprawdziany'}), nie zniknie: połączy się z resztą.</p>` : ''}
        ${state.sync ? '<p class="muted small">To urządzenie jest połączone z inną synchronizacją: przejdzie na tę.</p>' : ''}
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide btn-big" data-act="join">Połącz</button>
      </section>
    </main>`, {
    join: async (_, btn) => {
      btn.disabled = true;
      $('.form-result').innerHTML = spinner('Pobieram dane…');
      try {
        await enable(c);
        toast('Połączono! Dane są już tutaj. ✅');
        go(state.profile.name ? '#/' : '#/welcome', { replace: true });
      } catch (err) {
        $('.form-result').innerHTML = `<p class="error">${esc(err.message)}</p>`;
        btn.disabled = false;
      }
    },
  });
}
