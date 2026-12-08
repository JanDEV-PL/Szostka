// Study journal (what you learned and when), review calendar (what comes back and when)
// and the reminder settings screen.

import { state, save, getCourse } from './store.js';
import { simulate } from './srs.js';
import { render, topbar, toast, subjectIcon } from './ui.js';
import { courseColor } from './charts.js';
import {
  esc, dayKey, addDays, daysBetween, formatDay, formatMinutes, plural, relDay, clockTime, downloadFile,
} from './util.js';
import {
  plannedDays, googleCalendarUrl, icsCalendar, notifySupport, enableNotifications, disableNotifications,
  publishReminderData,
} from './reminders.js';

export const journalRoutes = [
  [/^#\/journal$/, viewJournal],
  [/^#\/reminders$/, viewReminders],
];

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const pct = (ok, n) => (n ? Math.round((ok / n) * 100) : 0);

// ---------------------------------------------------------------------------
// Per-concept memory timeline: first learned, last practiced, next review

/**
 * For each concept of a course: when it was first learned, last practiced and
 * when the plan brings it back. Uses the real memory data plus the simulated plan.
 */
export function conceptTimeline(course, plan) {
  const map = new Map();
  for (const it of course.items) {
    const name = it.concept || 'Ogólne';
    const e = map.get(name) ?? { name, n: 0, seen: 0, first: null, last: null, next: null };
    e.n++;
    if (it.srs) {
      e.seen++;
      if (it.srs.first && (!e.first || it.srs.first < e.first)) e.first = it.srs.first;
      if (!e.last || it.srs.last > e.last) e.last = it.srs.last;
    }
    map.set(name, e);
  }
  for (const d of plan.days) {
    const x = d.detail[course.id];
    if (!x) continue;
    for (const name of [...x.reviewConcepts, ...x.newConcepts]) {
      const e = map.get(name);
      if (e && !e.next) e.next = { key: d.key, isNew: !e.seen && x.newConcepts.includes(name) };
    }
  }
  return [...map.values()];
}

/** Course page section: "Kiedy się uczyłeś i co wraca". */
export function courseMemoryHtml(course, plan) {
  const rows = conceptTimeline(course, plan);
  const sessions = state.history.filter((s) => s.courses[course.id]).slice(-5).reverse();
  return `
    <section class="card-box">
      <p class="muted small">Aplikacja zapamiętuje, kiedy uczysz się każdego zagadnienia, i sama wraca do niego, zanim zdążysz zapomnieć.</p>
      <ul class="memo-list">
        ${rows.map((r) => `
          <li>
            <span class="memo-name">${esc(r.name)}</span>
            <span class="memo-when">
              ${r.seen
                ? `<span>📖 ${r.first ? cap(relDay(r.first)) : '?'}${r.last && dayKey(new Date(r.last)) !== r.first ? ` · ostatnio ${relDay(dayKey(new Date(r.last)))}` : ''}</span>`
                : '<span class="muted">Jeszcze nie poznane</span>'}
              ${r.next
                ? `<span class="memo-next">${r.next.isNew ? '✨ Nauka' : '🔁 Powtórka'} ${relDay(r.next.key)}</span>`
                : r.seen ? '<span class="memo-next memo-ok">✓ Bez powtórek do sprawdzianu</span>' : ''}
            </span>
          </li>`).join('')}
      </ul>
      ${sessions.length ? `
        <p class="muted small memo-sub">Ostatnie lekcje</p>
        <ul class="journal-list compact">${sessions.map((s) => sessionHtml(s, course.id)).join('')}</ul>` : ''}
      <a class="btn btn-ghost btn-wide" href="#/journal">📒 Cały dziennik nauki</a>
    </section>`;
}

// ---------------------------------------------------------------------------
// Home: last session + next study, reminder nudge

export function homeMemoHtml(plan) {
  const days = plannedDays(plan);
  const today = dayKey();
  const last = state.history.at(-1);
  const next = days.find((d) => d.key > today);
  if (!last && !next) return '';
  const r = state.settings.reminder;
  const hasReminder = r.notify || r.calendarAt;
  return `
    <a class="memo-card" href="#/journal">
      <span class="memo-icon" aria-hidden="true">📒</span>
      <span class="memo-text">
        ${last ? `<span>Ostatnia nauka: <b>${relDay(dayKey(new Date(last.at)))}, ${clockTime(last.at)}</b></span>` : ''}
        ${next ? `<span>Następna: <b>${relDay(next.key)}</b>, ok. ${formatMinutes(next.min)} (${esc(next.subjects.join(', '))})</span>` : ''}
      </span>
      <span aria-hidden="true">›</span>
    </a>
    ${hasReminder || !next ? '' : `
      <a class="memo-card memo-nudge" href="#/reminders">
        <span class="memo-icon" aria-hidden="true">🔔</span>
        <span class="memo-text"><b>Ustaw przypomnienie</b><span class="muted small">Telefon sam powie ci, kiedy zrobić powtórkę.</span></span>
        <span aria-hidden="true">›</span>
      </a>`}`;
}

// ---------------------------------------------------------------------------
// Journal view

function sessionHtml(s, onlyCourse = null) {
  const entries = Object.entries(s.courses).filter(([id]) => !onlyCourse || id === onlyCourse);
  return entries.map(([id, x]) => {
    const c = getCourse(id);
    return `
      <li style="--cc:${c ? courseColor(c) : 'var(--text-2)'}">
        <span class="j-time">${clockTime(s.at)}</span>
        <span class="j-main">
          <b>${c ? `${subjectIcon(c.subject)} ${esc(c.subject)}` : 'Usunięty sprawdzian'}</b>
          <span class="muted small">${x.n} ${plural(x.n, 'zadanie', 'zadania', 'zadań')} · ${pct(x.ok, x.n)}% dobrze${x.fresh ? ` · ${x.fresh} ${plural(x.fresh, 'nowe', 'nowe', 'nowych')}` : ''}</span>
          <span class="j-concepts">${x.concepts.map((k) => `<i>${esc(k)}</i>`).join('')}</span>
        </span>
      </li>`;
  }).join('');
}

function upcomingHtml(plan, limit = 7) {
  const days = plannedDays(plan).slice(0, limit);
  const tests = new Map();
  for (const c of state.courses) if (c.items.length && c.testDate >= dayKey()) tests.set(c.testDate, [...(tests.get(c.testDate) || []), c]);
  if (!days.length) {
    return '<p class="muted">Nic nie jest zaplanowane. Dodaj sprawdzian, a plan powtórek pojawi się tutaj.</p>';
  }
  return `<ol class="cal-list">${days.map((d) => `
    <li>
      <div class="cal-day"><b>${cap(relDay(d.key))}</b><span class="muted small">${formatDay(d.key)} · ${formatMinutes(d.min)}</span></div>
      <ul>${Object.entries(d.detail).map(([id, x]) => {
        const c = getCourse(id);
        if (!c) return '';
        const bits = [];
        if (x.review) bits.push(`🔁 ${esc(x.reviewConcepts.join(', '))}`);
        if (x.fresh) bits.push(`✨ ${esc(x.newConcepts.join(', '))}`);
        return `<li style="--cc:${courseColor(c)}"><b>${subjectIcon(c.subject)} ${esc(c.subject)}</b> <span class="muted small">${x.review + x.fresh} ${plural(x.review + x.fresh, 'zadanie', 'zadania', 'zadań')}</span><br><span class="small">${bits.join(' · ')}</span></li>`;
      }).join('')}
      ${(tests.get(addDays(d.key, 1)) || []).map((c) => `<li class="cal-test">📝 Jutro sprawdzian: ${esc(c.subject)}</li>`).join('')}
      </ul>
    </li>`).join('')}</ol>`;
}

function viewJournal() {
  const plan = simulate();
  const byDay = new Map();
  for (const s of [...state.history].reverse()) {
    const k = dayKey(new Date(s.at));
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(s);
  }
  // Days studied before the journal existed only have totals in the daily log.
  const oldDays = Object.entries(state.log)
    .filter(([k, v]) => v.answers && !byDay.has(k))
    .sort(([a], [b]) => b.localeCompare(a));

  render(`
    ${topbar('📒 Dziennik nauki', '#/stats')}
    <main class="page">
      <h2 class="section">Co cię czeka</h2>
      <section class="card-box">
        <p class="muted small">🔁 powtórka tego, co już umiesz, zanim to zapomnisz · ✨ nowy materiał</p>
        ${upcomingHtml(plan)}
        <a class="btn btn-ghost btn-wide" href="#/reminders">🔔 Przypomnienia</a>
      </section>

      <h2 class="section">Kiedy się uczyłeś</h2>
      ${byDay.size || oldDays.length ? `
        ${[...byDay].map(([k, sessions]) => {
          const n = sessions.reduce((a, s) => a + s.n, 0);
          const ok = sessions.reduce((a, s) => a + s.ok, 0);
          const sec = sessions.reduce((a, s) => a + s.sec, 0);
          return `
            <section class="card-box journal-day">
              <div class="journal-head"><b>${cap(relDay(k))}</b><span class="muted small">${daysBetween(k, dayKey()) > 6 ? '' : `${formatDay(k)} · `}${formatMinutes(sec / 60)} · ${n} ${plural(n, 'zadanie', 'zadania', 'zadań')} · ${pct(ok, n)}%</span></div>
              <ul class="journal-list">${sessions.map((s) => sessionHtml(s)).join('')}</ul>
            </section>`;
        }).join('')}
        ${oldDays.map(([k, v]) => `
          <section class="card-box journal-day">
            <div class="journal-head"><b>${cap(relDay(k))}</b><span class="muted small">${formatMinutes(v.seconds / 60)} · ${v.answers} odpowiedzi · ${pct(v.correct, v.answers)}%</span></div>
          </section>`).join('')}`
      : '<section class="card-box"><p class="muted">Tu pojawi się każda lekcja: kiedy, z czego i jak ci poszło.</p></section>'}
    </main>`);
}

// ---------------------------------------------------------------------------
// Reminders view

function viewReminders() {
  const plan = simulate();
  const r = state.settings.reminder;
  const days = plannedDays(plan);
  const gcal = googleCalendarUrl(plan);
  const support = notifySupport();
  const installed = matchMedia('(display-mode: standalone)').matches;
  const isIos = /iPhone|iPad/.test(navigator.userAgent);

  render(`
    ${topbar('🔔 Przypomnienia', '#/journal')}
    <main class="page">
      <section class="card-box">
        <label class="time-row">O której przypominać?
          <input type="time" name="time" value="${esc(r.time)}" data-change="time" step="300">
        </label>
        <p class="muted small">${days.length
          ? `Plan ma ${days.length} ${plural(days.length, 'dzień', 'dni', 'dni')} nauki, ostatni: ${formatDay(days.at(-1).key)}.`
          : 'Na razie nie ma zaplanowanej nauki. Dodaj sprawdzian z zadaniami.'}</p>
      </section>

      <h2 class="section">1. Kalendarz w telefonie <span class="tag">najpewniejsze</span></h2>
      <section class="card-box">
        <p class="small">Kalendarz przypomni ci zawsze, nawet gdy Inkready jest zamknięte.</p>
        ${gcal ? `
          <a class="btn btn-primary btn-wide" href="${esc(gcal)}" target="_blank" rel="noopener" data-act="gcal">📅 Dodaj do Kalendarza Google</a>
          <p class="muted small">Jedno powtarzające się wydarzenie o ${esc(r.time)} w dni, kiedy masz czas na naukę, aż do ostatniego sprawdzianu. Powiadomienie ustawi Kalendarz Google.</p>
          <button class="btn btn-ghost btn-wide" data-act="ics">📥 Pobierz plan do kalendarza (.ics)</button>
          <p class="muted small">Każdy dzień osobno, z listą tematów do powtórki i alarmem o ${esc(r.time)}, plus sprawdziany z przypomnieniem dzień wcześniej o 18:00.
          ${isIos ? 'Na iPhonie otwórz plik i stuknij „Dodaj wszystko”.' : 'Działa w Kalendarzu na iPhonie, Samsungu i Outlooku. W Kalendarzu Google zaimportujesz go na komputerze.'}
          Gdy dodasz nowy sprawdzian, pobierz plik jeszcze raz, a terminy się zaktualizują.</p>` : '<p class="muted">Najpierw dodaj sprawdzian z zadaniami.</p>'}
      </section>

      <h2 class="section">2. Powiadomienia z aplikacji</h2>
      <section class="card-box">
        ${support === 'none' ? `
          <p class="small">${isIos && !installed
            ? 'Na iPhonie powiadomienia działają po dodaniu Inkready do ekranu początkowego (Udostępnij → „Do ekranu początkowego”). Otwórz ją stamtąd i wróć tutaj.'
            : 'Ta przeglądarka nie pokazuje powiadomień ze stron. Użyj kalendarza powyżej.'}</p>`
        : r.notify && support === 'granted' ? `
          <p class="small">✅ Włączone. Jeśli o ${esc(r.time)} plan na dziś nie będzie zrobiony, dostaniesz powiadomienie. Dostaniesz też przypomnienie dzień przed sprawdzianem.</p>
          <button class="btn btn-ghost btn-wide" data-act="test">Wyślij próbne powiadomienie</button>
          <button class="btn btn-ghost btn-wide" data-act="notifyOff">Wyłącz powiadomienia</button>`
        : `
          <p class="small">Inkready sprawdzi o ${esc(r.time)}, czy plan na dziś jest zrobiony, i jeśli nie, przypomni ci o nim.</p>
          <button class="btn btn-primary btn-wide" data-act="notifyOn">🔔 Włącz powiadomienia</button>
          ${support === 'denied' ? '<p class="error small">Powiadomienia są zablokowane w przeglądarce. Odblokujesz je w ustawieniach strony (ikona kłódki obok adresu).</p>' : ''}`}
        <p class="muted small">${installed ? '' : 'Najlepiej działa po zainstalowaniu Inkready na telefonie. '}Gdy aplikacja jest zamknięta, Android sam decyduje, jak często ją budzić, więc powiadomienie może się trochę spóźnić. Dlatego kalendarz jest pewniejszy.</p>
      </section>
    </main>`, {
    time: (_, el) => {
      if (!/^\d{2}:\d{2}$/.test(el.value)) return;
      r.time = el.value;
      save();
      publishReminderData(plan);
      viewReminders();
      toast(`Przypomnienie o ${r.time}. Jeśli masz je w kalendarzu, dodaj je jeszcze raz.`);
    },
    gcal: (_, el) => {
      r.calendarAt = Date.now();
      save();
      window.open(el.href, '_blank', 'noopener');
    },
    ics: () => {
      r.calendarAt = Date.now();
      save();
      downloadFile(`inkready-plan-${dayKey()}.ics`, icsCalendar(plan), 'text/calendar');
    },
    notifyOn: async () => {
      try {
        const background = await enableNotifications();
        await publishReminderData(plan);
        toast(background ? 'Powiadomienia włączone.' : 'Powiadomienia włączone. Zainstaluj aplikację, żeby działały też po zamknięciu.');
      } catch (err) {
        toast(err.message);
      }
      viewReminders();
    },
    notifyOff: async () => {
      await disableNotifications();
      await publishReminderData(plan);
      viewReminders();
    },
    test: async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return toast('Powiadomienia zadziałają po ponownym otwarciu aplikacji.');
      await reg.showNotification('Tak będzie wyglądać przypomnienie 📚', {
        body: `Plan na dziś: ok. ${days[0]?.min ?? 10} min. Powtórka teraz utrwali to, czego się nauczyłeś.`,
        icon: './icons/icon-192.png',
        tag: 'szostka-test',
      });
    },
  });
}

