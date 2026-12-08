// Entry point: routes and the learning views (home, courses, lessons, progress, settings).

import {
  state, save, getCourse, createCourse, updateCourse, deleteCourse, dropDrafts, minutesOn, setDayMinutes, addItems, addLessons, lessonsFor, todayLog,
  exportBackup, importBackup, resetAll, profileStats, levelInfo,
} from './store.js';
import {
  simulate, courseStatus, forgettingCurve, buildLesson, todaySummary, isActive, memoryFactor,
  placementTest, applyPlacement, placementPassMark, PLACEMENT_PASS,
  GRADE_THRESHOLD, GRADE_NAMES, PRIORITY_NAMES,
} from './srs.js';
import {
  buildPrompt, buildLessonsPrompt, conceptsWithoutLesson, parseTasks, setToJson, encodeShare, decodeShare, TYPE_NAMES,
} from './tasks.js';
import { ring, planChart, curveChart, bucketsBar, heatmap, courseColor } from './charts.js';
import { runLesson, theoryHtml, harderForm } from './lesson.js';
import { subjectArt, deskArt } from './art.js';
import { DEMO } from './demo.js';
import { viewTutorial, tutorialSeen } from './tutorial.js';
import { helpRoutes } from './help.js';
import { cardRoutes } from './cards.js';
import {
  setRoutes, route, go, render, addActions, nav, topbar, gradeChip, subjectIcon, toast,
  getPendingImport, setPendingImport, pickFile, filePickLost, ask } from './ui.js';
import { profileFields, saveProfile, profileRoutes, avatarHtml, lookOf } from './profile.js';
import { classRoutes, homeClassNews, sendToClassAction } from './class.js';
import { bankRoutes, homeInboxNews, sendToFriendAction, publishAction } from './bank.js';
import { builtInDb } from './cloud.js';
import { syncRoutes } from './sync.js';
import { leagueRoutes } from './league.js';
import { VERSION } from './version.js';
import { syncSoon } from './classroom.js';
import { journalRoutes, homeMemoHtml, courseMemoryHtml } from './journal.js';
import { editorRoutes } from './editor.js';
import { gameRoutes } from './games.js';
import { petRoutes } from './pet.js';
import { publishReminderData } from './reminders.js';
import {
  esc, $, dayKey, addDays, daysBetween, formatDay, formatMinutes, daysLabel, plural, readTextFile,
  WEEKDAYS_SHORT, copyText, downloadFile, normalizeAnswer, shuffle,
} from './util.js';


setRoutes([
  ...journalRoutes,
  ...editorRoutes,
  ...petRoutes,
  ...bankRoutes,
  ...gameRoutes,
  [/^#\/tutorial$/, () => viewTutorial(startDemo)],
  ...helpRoutes,
  ...cardRoutes,
  [/^#?\/?$/, viewHome],
  [/^#\/welcome$/, viewWelcome],
  [/^#\/new$/, () => viewCourseForm(null)],
  [/^#\/c\/([\w-]+)$/, viewCourse],
  [/^#\/c\/([\w-]+)\/edit$/, viewCourseForm],
  [/^#\/c\/([\w-]+)\/add$/, (id) => viewAddTasks(id, 'tasks')],
  [/^#\/c\/([\w-]+)\/add-lessons$/, (id) => viewAddTasks(id, 'lessons')],
  [/^#\/c\/([\w-]+)\/lessons$/, viewLessons],
  [/^#\/c\/([\w-]+)\/skip$/, viewSkip],
  [/^#\/test\/([\w-]+)\/k(\d+)$/, viewPlacement],
  [/^#\/quiz\/([\w-]+)$/, viewQuiz],
  [/^#\/learn\/([\w-]+)\/(plan|extra|last|k\d+)$/, viewLesson],
  [/^#\/stats$/, viewStats],
  [/^#\/settings$/, viewSettings],
  [/^#\/import$/, viewImport],
  [/^#\/shared$/, viewShared],
  ...classRoutes,
  ...syncRoutes,
  ...leagueRoutes,
  ...profileRoutes,
], async (hash) => {
  // A new test stays a draft while its add-tasks page or its form is open; leaving
  // any other way cancels it, so it never lands on the list empty. A share from the chat
  // comes back through #/shared, so the test being filled stays then too.
  dropDrafts(hash.match(/^#\/c\/([\w-]+)\/(add|add-lessons|edit)$/)?.[1] ?? (hash === '#/shared' ? currentImport()?.courseId : undefined));
  if (hash.startsWith('#s=')) {
    try {
      setPendingImport(parseTasks(await decodeShare(hash.slice(3))));
      history.replaceState(null, '', '#/import');
    } catch (err) {
      toast(`Nie udało się otworzyć linku: ${err.message}`);
      history.replaceState(null, '', '#/');
    }
  } else if (hash.startsWith('#z=')) {
    // Short link to a set published with the app, in sets/<name>.json.
    try {
      setPendingImport(parseTasks(await fetchPublishedSet(hash.slice(3))));
      history.replaceState(null, '', '#/import');
    } catch (err) {
      toast(`Nie udało się otworzyć zestawu: ${err.message}`);
      history.replaceState(null, '', '#/');
    }
  } else if (hash.startsWith('#k=')) {
    history.replaceState(null, '', `#/join/${hash.slice(3)}`);
  } else if (hash.startsWith('#d=')) {
    history.replaceState(null, '', `#/sync/join/${hash.slice(3)}`);
  } else if (hash.startsWith('#f=')) {
    history.replaceState(null, '', `#/friend/${hash.slice(3)}`);
  }
});

async function fetchPublishedSet(name) {
  if (!/^[a-z0-9-]{1,60}$/.test(name)) throw new Error('zła nazwa zestawu.');
  const res = await fetch(`sets/${name}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status === 404 ? 'nie ma takiego zestawu.' : `błąd ${res.status}.`);
  return res.text();
}

// ---------------------------------------------------------------------------
// Welcome: name + avatar (needed for the class leaderboard, nice anyway)

function viewWelcome() {
  render(`
    <main class="page welcome">
      <div class="welcome-hero">
        <img class="welcome-logo" src="icons/icon.svg" alt="" width="96" height="96">
        <h1>Szóstka</h1>
        <p>Ucz się na sprawdzian po kilka minut dziennie. Aplikacja pilnuje, żebyś w dniu testu pamiętał jak najwięcej.</p>
      </div>
      <form class="form card-box" data-form="welcome">
        ${profileFields()}
        <button class="btn btn-primary btn-wide btn-big">Zaczynamy!</button>
      </form>
    </main>`, {
    'submit-welcome': (fd) => {
      saveProfile(fd);
      // First time here: the hands-on tour, unless it was done on another device.
      go(state.courses.length || state.history.length || tutorialSeen() ? '#/' : '#/tutorial');
    },
  });
}

// ---------------------------------------------------------------------------
// Home

function viewHome() {
  if (!state.profile.name) return go('#/welcome');
  const today = dayKey();
  const active = state.courses.filter((c) => isActive(c, today)).sort((a, b) => a.testDate.localeCompare(b.testDate));
  const testToday = state.courses.filter((c) => c.testDate === today && c.items.length);
  const past = state.courses.filter((c) => !isActive(c, today) && !testToday.includes(c));
  const plan = simulate();
  const sum = todaySummary(plan);
  const done = todayLog();
  const stats = profileStats();
  const lvl = levelInfo(stats.xp);
  const doneMin = done.seconds / 60;
  const leftMin = sum.seconds / 60;
  const progress = doneMin + leftMin > 0 ? doneMin / (doneMin + leftMin) : 0;
  const todayMinutes = minutesOn(today);
  const usualMinutes = state.settings.minutesByDay[(new Date().getDay() + 6) % 7];
  const hasTasks = active.some((c) => c.items.length);

  let hero;
  if (!state.courses.length) {
    hero = `
      <section class="hero-card"><span class="hero-art">${deskArt()}</span>
        <h2>Pierwszy krok 👋</h2>
        <ol class="steps">
          <li>Dodaj sprawdzian: datę i ocenę, na którą celujesz.</li>
          <li>Skopiuj gotowe polecenie do ChatGPT, Claude'a albo Gemini razem ze swoimi notatkami.</li>
          <li>Wklej odpowiedź czatu z powrotem i ucz się kilka minut dziennie.</li>
        </ol>
        ${state.history.length ? '' : `<a class="btn btn-gold btn-wide btn-big" href="#/tutorial">🎓 ${tutorialSeen() ? 'Samouczek jeszcze raz' : 'Jak to działa? Samouczek (2 min)'}</a>`}
        <a class="btn btn-light btn-wide btn-big" href="#/new">Dodaj sprawdzian</a>
        <button class="btn btn-outline-light btn-wide" data-act="demo">Wypróbuj na przykładzie</button>
        <a class="hero-help" href="#/help/course">📘 Jak zrobić własny kurs? Instrukcja krok po kroku</a>
      </section>`;
  } else if (!active.length && !testToday.length) {
    hero = `
      <section class="hero-card"><span class="hero-art">${deskArt()}</span>
        <h2>Brak nadchodzących sprawdzianów</h2>
        <p>Dodaj kolejny, gdy tylko nauczyciel go zapowie. Im wcześniej, tym mniej nauki dziennie.</p>
        <a class="btn btn-light btn-wide" href="#/new">Dodaj sprawdzian</a>
      </section>`;
  } else if (testToday.length && !active.length) {
    hero = '';
  } else if (!hasTasks) {
    const c = active.find((x) => !x.items.length);
    hero = `
      <section class="hero-card"><span class="hero-art">${deskArt()}</span>
        <h2>Brakuje zadań</h2>
        <p>Dodaj zadania do sprawdzianu, żeby zacząć naukę.</p>
        <a class="btn btn-light btn-wide" href="#/c/${c.id}/add">Dodaj zadania: ${esc(c.subject)}</a>
      </section>`;
  } else {
    const finished = sum.tasks === 0;
    const headline = finished
      ? done.answers ? 'Plan na dziś zrobiony!' : todayMinutes ? 'Na dziś nic nie zostało' : 'Dziś masz wolne'
      : `Dziś jeszcze ${formatMinutes(Math.max(1, leftMin))}`;
    const subline = finished
      ? 'Możesz powtórzyć najsłabsze rzeczy albo odpocząć.'
      : `${sum.tasks} ${plural(sum.tasks, 'zadanie', 'zadania', 'zadań')} w planie`;
    hero = `
      <section class="hero-card ${finished ? 'hero-done' : ''}"><span class="hero-art">${deskArt()}</span>
        <div class="hero-row">
          <div>
            <p class="hero-kicker">${finished && done.answers ? '🎉 Brawo' : 'Dzisiejszy plan'}</p>
            <h2>${headline}</h2>
            <p>${subline}</p>
          </div>
          ${ring(progress, { size: 86, stroke: 9, color: '#fff', label: `${Math.round(progress * 100)}%`, sub: 'dziś', tip: `Dziś: ${formatMinutes(doneMin)} nauki, ${done.answers} odpowiedzi` })}
        </div>
        ${sum.short ? `<p class="hero-warn">⚠️ Czas na dziś nie wystarczy na wszystko. Plan bierze najpilniejsze rzeczy. Możesz dodać minut niżej.</p>` : ''}
        <div class="today-time">
          <span><span>⏱ Dziś ${todayMinutes ? `<b>${todayMinutes} min</b>` : '<b>wolne</b>'}</span>${todayMinutes !== usualMinutes ? `<small>tylko dziś, zwykle ${usualMinutes ? `${usualMinutes} min` : 'wolne'}</small>` : ''}</span>
          <button class="icon-btn" data-act="todayMin:-5" aria-label="Dziś 5 minut mniej" ${todayMinutes ? '' : 'disabled'}>−</button>
          <button class="icon-btn" data-act="todayMin:5" aria-label="Dziś 5 minut więcej">+</button>
          ${todayMinutes !== usualMinutes ? '<button class="today-reset" data-act="todayMin:usual">Jak zwykle</button>' : ''}
        </div>
        ${finished
          ? `<a class="btn btn-light btn-wide" href="#/games">🎮 Zagraj w grę z zadaniami</a><a class="btn btn-outline-light btn-wide" href="#/learn/all/extra">Dodatkowa powtórka</a>`
          : `<a class="btn btn-light btn-wide btn-big" href="#/learn/all/plan">▶ Zacznij lekcję</a>`}
      </section>`;
  }

  const testTodayCard = testToday.length ? `
    <section class="card-box luck">
      <h2>Dziś sprawdzian! Powodzenia 🍀</h2>
      <p class="muted">Wyspany mózg pamięta więcej niż zmęczony. Jeśli masz chwilę, przejrzyj najsłabsze rzeczy.</p>
      ${testToday.map((c) => `<a class="btn btn-primary btn-wide" href="#/learn/${c.id}/last">⚡ 5 min przed sprawdzianem: ${esc(c.subject)}</a>`).join('')}
    </section>` : '';

  const chartCourses = active.filter((c) => c.items.length);
  render(`
    <header class="appbar">
      <a class="me" href="#/stats" aria-label="Twoje postępy">
        ${avatarHtml(state.profile, 'me-avatar')}
        <span class="me-text">
          <b>Cześć, ${esc(state.profile.name)}!</b>
          <span class="me-level"><span>Poziom ${lvl.level}</span><span class="mini-bar"><i style="width:${Math.round(lvl.progress * 100)}%"></i></span></span>
        </span>
      </a>
      <div class="appbar-stats">
        <span class="pill pill-fire" data-tip="Dni nauki z rzędu">🔥 ${stats.streak}</span>
        <span class="pill pill-xp" data-tip="XP w tym tygodniu">⚡ ${stats.weekXp}</span>
      </div>
    </header>
    <main class="page">
      ${testTodayCard}
      ${hero}
      ${hasTasks || state.history.length ? homeMemoHtml(plan) : ''}
      <div id="class-news"></div>
      <div id="inbox-news"></div>
      ${active.length ? `<h2 class="section">Twoje sprawdziany</h2><div class="courses">${active.map((c) => courseCard(c, plan, today)).join('')}</div>` : ''}
      ${chartCourses.length && plan.days.length > 1 ? `
        <h2 class="section">Plan na kolejne dni</h2>
        <section class="card-box">
          <p class="muted small">Minuty nauki na każdy dzień. Kreska to czas, który masz, kropka to dzień przed sprawdzianem.</p>
          ${planChart(plan.days.slice(0, 28), chartCourses)}
        </section>` : ''}
      ${past.length ? `
        <details class="past"><summary>Po sprawdzianie (${past.length})</summary>
          <div class="courses">${past.map((c) => `
            <div class="course-wrap">
              <a class="course course-past" href="#/c/${c.id}" style="--cc:${courseColor(c)}">
                <span class="course-art">${subjectArt(c.subject)}</span>
      <span class="course-icon">${subjectIcon(c.subject)}</span>
                <div class="course-main"><div class="course-title">${esc(c.subject)}</div><div class="course-sub">${esc(c.topic)} · ${formatDay(c.testDate)}</div></div>
              </a>
              ${menuButton(c)}
            </div>`).join('')}</div>
        </details>` : ''}
    </main>
    <a class="fab" href="#/new" aria-label="Dodaj sprawdzian">＋</a>
    ${nav('home')}
  `, {
    ...courseMenuActions(),
    // Today's time only; the usual time per weekday is in the settings.
    todayMin: (step) => {
      setDayMinutes(today, step === 'usual' ? null : Math.max(0, Math.min(240, todayMinutes + Number(step))));
      route();
    },
    demo: startDemo,
  });
  syncSoon();
  homeClassNews($('#class-news'));
  homeInboxNews($('#inbox-news'));
  publishReminderData(plan);
}

/** The sample biology test, and straight into its first lesson. */
function startDemo() {
  const course = createCourse({ subject: DEMO.subject, topic: DEMO.topic, testDate: addDays(dayKey(), 7), targetGrade: 5, priority: 2 });
  addItems(course.id, DEMO.tasks);
  addLessons(course.id, DEMO.lessons);
  go('#/learn/all/plan');
}

function courseCard(c, plan, today) {
  const st = courseStatus(c);
  const out = plan.outlook[c.id];
  const d = daysBetween(today, c.testDate);
  const readiness = c.items.length ? Math.min(1, st.score / GRADE_THRESHOLD[c.targetGrade]) : 0;
  const when = d === 1 ? '<b class="soon">Jutro!</b>' : d <= 3 ? `<b class="soon">${daysLabel(d)}</b>` : daysLabel(d);
  return `
    <div class="course-wrap">
    <a class="course" href="#/c/${c.id}" style="--cc:${courseColor(c)}">
      <span class="course-art">${subjectArt(c.subject)}</span>
      <span class="course-icon">${subjectIcon(c.subject)}</span>
      <div class="course-main">
        <div class="course-title">${esc(c.subject)}</div>
        <div class="course-sub">${esc(c.topic)}</div>
        <div class="course-sub">${when} · ${formatDay(c.testDate)}</div>
        ${c.items.length
          ? `<div class="course-bar" data-tip="Gotowość do oceny ${c.targetGrade}: ${Math.round(readiness * 100)}%"><i style="width:${Math.max(2, readiness * 100)}%"></i></div>`
          : '<div class="course-sub muted">Brak zadań, dodaj je</div>'}
      </div>
      ${c.items.length ? `
        <div class="course-grades" data-tip="Przewidywana ocena teraz i jeśli będziesz robić plan. Cel: ${c.targetGrade}.">
          <span class="muted small">teraz</span>${gradeChip(st.grade)}
          <span class="muted small">z planem</span>${gradeChip(out?.grade ?? st.grade)}
        </div>` : ''}
    </a>
    ${menuButton(c)}
    </div>`;
}

// ---------------------------------------------------------------------------
// Quick actions on a test: change the date or delete it, straight from the home screen

const menuButton = (c) => `<button class="icon-btn course-menu" data-act="courseMenu:${c.id}" aria-label="Zmień datę lub usuń: ${esc(c.subject)}" title="Zmień datę lub usuń">⋯</button>`;

/** Bottom sheet with a date field and delete; returns handlers to add to the page. */
const courseMenuActions = () => ({
  courseMenu: (id) => {
    const c = getCourse(id);
    if (!c) return;
    document.querySelector('.sheet')?.remove();
    document.getElementById('app').insertAdjacentHTML('beforeend', `
      <dialog class="sheet" aria-label="${esc(c.subject)}">
        <form class="form" data-form="courseDate">
          <h2 tabindex="-1" autofocus>${subjectIcon(c.subject)} ${esc(c.subject)}<span class="muted small"> ${esc(c.topic)}</span></h2>
          <input type="hidden" name="id" value="${c.id}">
          <label>Data sprawdzianu<input name="testDate" type="date" required value="${esc(c.testDate)}"></label>
          <button class="btn btn-primary btn-wide">Zapisz datę</button>
          <a class="btn btn-ghost btn-wide" href="#/c/${c.id}/edit">✏️ Wszystkie ustawienia</a>
          <button type="button" class="btn btn-danger btn-wide" data-act="deleteCourse:${c.id}">🗑 Usuń sprawdzian</button>
          <button type="button" class="btn btn-ghost btn-wide" data-act="closeSheet">Anuluj</button>
        </form>
      </dialog>`);
    const sheet = document.querySelector('.sheet');
    sheet.addEventListener('click', (e) => e.target === sheet && sheet.close());
    sheet.addEventListener('close', () => sheet.remove());
    sheet.showModal();
  },
  closeSheet: () => document.querySelector('.sheet')?.close(),
  'submit-courseDate': (fd) => {
    const c = getCourse(fd.get('id'));
    const date = String(fd.get('testDate'));
    document.querySelector('.sheet')?.close();
    if (!c || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date === c.testDate) return;
    updateCourse(c.id, { testDate: date });
    toast(date > dayKey() ? `Nowa data: ${formatDay(date)}. Plan przeliczony.` : `Zapisano datę: ${formatDay(date)}.`);
    route();
  },
  deleteCourse: async (id) => {
    const c = getCourse(id);
    if (!c || !(await ask(`Usunąć „${c.subject}: ${c.topic}” razem z postępami?`, { yes: 'Tak, usuń', danger: true }))) return;
    document.querySelector('.sheet')?.close();
    deleteCourse(c.id);
    toast('Usunięto sprawdzian.');
    go('#/');
    route();
  },
});

// ---------------------------------------------------------------------------
// Course form (new / edit)

function viewCourseForm(id) {
  const c = id ? getCourse(id) : null;
  if (id && !c) return go('#/');
  const v = c || { subject: '', topic: '', testDate: addDays(dayKey(), 7), targetGrade: 5, priority: 2 };
  const choice = (name, values, current) => `
    <div class="seg-control" role="radiogroup">
      ${values.map(([val, text, title]) => `
        <label ${title ? `title="${esc(title)}"` : ''}><input type="radio" name="${name}" value="${val}" ${String(val) === String(current) ? 'checked' : ''}><span>${text}</span></label>`).join('')}
    </div>`;
  const draft = !!c?.draft; // back from its add-tasks page, still empty
  render(`
    ${topbar(c && !draft ? 'Edytuj sprawdzian' : 'Nowy sprawdzian', c && !draft ? `#/c/${c.id}` : '#/')}
    <main class="page">
      <form class="form card-box" data-form="course">
        <label>Przedmiot<input name="subject" required maxlength="40" value="${esc(v.subject)}" placeholder="np. Biologia" list="subjects"></label>
        <datalist id="subjects">${['Biologia', 'Chemia', 'Fizyka', 'Matematyka', 'Historia', 'Geografia', 'Język polski', 'Język angielski', 'Język niemiecki', 'WOS', 'Informatyka'].map((s) => `<option value="${s}">`).join('')}</datalist>
        <label>Temat / zakres<input name="topic" required maxlength="80" value="${esc(v.topic)}" placeholder="np. Układ krwionośny"></label>
        <label>Data sprawdzianu<input name="testDate" type="date" required ${c && !draft ? '' : `min="${addDays(dayKey(), 1)}"`} value="${esc(v.testDate)}"></label>
        <fieldset><legend>Na jaką ocenę celujesz?</legend>
          ${choice('targetGrade', [2, 3, 4, 5, 6].map((g) => [g, g, GRADE_NAMES[g]]), v.targetGrade)}
          <p class="muted small">Wyższy cel to więcej zadań, trudniejsze pytania i częstsze powtórki.</p>
        </fieldset>
        <fieldset><legend>Priorytet</legend>
          ${choice('priority', [1, 2, 3].map((p) => [p, PRIORITY_NAMES[p]]), v.priority)}
          <p class="muted small">Gdy brakuje czasu, przedmioty z wyższym priorytetem dostają go więcej.</p>
        </fieldset>
        <button class="btn btn-primary btn-wide">${c && !draft ? 'Zapisz' : 'Dalej'}</button>
      </form>
      ${!c && pendingShared && !pendingShared.courseId ? '<p class="parse-ok">📥 Po kliknięciu „Dalej” dodam zadania z odebranego pliku.</p>' : ''}
      ${draft ? '<a class="btn btn-ghost btn-wide" href="#/">Anuluj</a>' : c ? `<button class="btn btn-danger btn-wide" data-act="delete">Usuń ten sprawdzian</button>` : '<section class="card-box ready-sets" hidden></section>'}
    </main>`, {
    'submit-course': (fd) => {
      const data = Object.fromEntries(fd);
      data.targetGrade = Number(data.targetGrade);
      data.priority = Number(data.priority);
      if (draft) {
        updateCourse(c.id, data);
        go(`#/c/${c.id}/add`);
      } else if (c) {
        updateCourse(c.id, data);
        toast('Zapisano. Plan przeliczony od nowa.');
        go(`#/c/${c.id}`);
      } else {
        const created = createCourse(data, { draft: true });
        if (pendingShared && !pendingShared.courseId) pendingShared.courseId = created.id;
        go(`#/c/${created.id}/add`, { replace: true });
      }
    },
    delete: async () => {
      if (await ask(`Usunąć „${c.subject}: ${c.topic}” razem z postępami?`, { yes: 'Tak, usuń', danger: true })) {
        deleteCourse(c.id);
        go('#/');
      }
    },
  });
  if (!c) showReadySets();
}

/** Sets published in sets/, offered on the new-course page so no link is needed. */
async function showReadySets() {
  let sets;
  try {
    const res = await fetch('sets/index.json', { cache: 'no-cache' });
    sets = res.ok ? await res.json() : [];
  } catch {
    return; // offline: the form alone still works
  }
  const box = document.querySelector('.ready-sets');
  if (!box || !Array.isArray(sets) || !sets.some((s) => !s.hidden)) return;
  box.innerHTML = `
    <h2 class="section">📚 Albo weź gotowy zestaw</h2>
    <a class="btn btn-light btn-wide bank-link" href="#/bank">🌍 <span><b>Bank lekcji</b><small class="muted">Zestawy od innych uczniów</small></span></a>
    <p class="muted small">Zadania i lekcje są już napisane. Ustawisz tylko datę i ocenę.</p>
    <ul class="ready-list">
      ${sets.filter((s) => !s.hidden && /^[a-z0-9-]{1,60}$/.test(s.name)).map((s) => `
        <li><a class="btn btn-light btn-wide" href="#z=${s.name}">${subjectIcon(s.subject)} <span><b>${esc(s.subject)}: ${esc(s.topic)}</b>
          <small class="muted">${s.tasks} ${plural(s.tasks, 'zadanie', 'zadania', 'zadań')}${s.lessons ? ` · ${s.lessons} ${plural(s.lessons, 'lekcja', 'lekcje', 'lekcji')}` : ''}</small></span></a></li>`).join('')}
    </ul>`;
  box.hidden = false;
}

// ---------------------------------------------------------------------------
// Adding tasks: prompt -> chatbot -> paste back

/** What to tell a chat that stopped half way. */
const CONTINUE_PROMPT = 'Dalej. Wyślij następną część w tym samym formacie (jeden blok ```json z "part" i "parts"), bez powtarzania tego, co już było i bez skracania.';

/**
 * The import going on right now, kept across leaving the app: parts shared from a chat
 * ("Udostępnij → Szóstka") land straight in it, and the part count survives the trip.
 */
const IMPORT_KEY = 'szostka.importing';
const IMPORT_TTL = 3 * 3600e3;
function currentImport() {
  try {
    const imp = JSON.parse(localStorage.getItem(IMPORT_KEY));
    return imp && Date.now() - imp.at < IMPORT_TTL && getCourse(imp.courseId) ? imp : null;
  } catch {
    return null;
  }
}
const saveImport = (imp) => localStorage.setItem(IMPORT_KEY, JSON.stringify({ ...imp, at: Date.now() }));

function viewAddTasks(id, kind) {
  const c = getCourse(id);
  if (!c) return go('#/');
  const lessonsOnly = kind === 'lessons';
  const resumed = currentImport()?.courseId === id ? currentImport() : null;
  saveImport({ courseId: id, kind, partsTotal: resumed?.partsTotal ?? 0, partsSeen: resumed?.partsSeen ?? [] });
  const prompt = lessonsOnly ? buildLessonsPrompt(c) : buildPrompt(c);
  render(`
    ${topbar(`${subjectIcon(c.subject)} ${esc(c.subject)}: ${lessonsOnly ? 'lekcje' : c.items.length ? 'więcej zadań' : 'zadania'}`, c.draft ? `#/c/${c.id}/edit` : `#/c/${c.id}`)}
    <main class="page">
      <section class="card-box step-card">
        <h2><span class="step">1</span> Skopiuj polecenie</h2>
        <p class="muted">${lessonsOnly
          ? `Czat napisze krótkie lekcje do ${plural(conceptsWithoutLesson(c).length || 1, 'zagadnienia', 'zagadnień', 'zagadnień')} z twoich zadań. Zadania i postępy zostają.`
          : c.items.length
            ? `Czat dostanie listę ${c.items.length} ${plural(c.items.length, 'zadania', 'zadań', 'zadań')}, które już masz, i napisze nowe, inne.`
            : 'Jest już dopasowane do tematu i oceny, na którą celujesz. Czat napisze krótkie lekcje i zadania.'}</p>
        <details class="prompt-preview"><summary>Podgląd polecenia</summary><pre>${esc(prompt)}</pre></details>
        <button class="btn btn-primary btn-wide" data-act="copy">📋 Kopiuj polecenie</button>
      </section>
      <section class="card-box step-card">
        <h2><span class="step">2</span> Wklej je do czatu AI</h2>
        <p class="muted">${lessonsOnly ? 'Wklej polecenie i wyślij. Jeśli masz notatki, dołącz je, a lekcje będą bliżej tego, co było na lekcjach w szkole.' : 'Wklej polecenie, a w miejscu <b>[WKLEJ TUTAJ…]</b> wstaw swoje notatki, zakres z podręcznika albo dołącz zdjęcia zeszytu.'}</p>
        <div class="row-links">
          <a class="btn btn-ghost" href="https://chatgpt.com/" target="_blank" rel="noopener">ChatGPT</a>
          <a class="btn btn-ghost" href="https://claude.ai/new" target="_blank" rel="noopener">Claude</a>
          <a class="btn btn-ghost" href="https://gemini.google.com/" target="_blank" rel="noopener">Gemini</a>
        </div>
      </section>
      <section class="card-box step-card">
        <h2><span class="step">3</span> Wczytaj odpowiedź czatu</h2>
        <p class="muted small">Czat wyśle wszystko w kilku krótkich częściach, żeby zmieściły się w schowku. Pod każdą stuknij ikonę <b>kopiowania</b> 📋, wróć tu i stuknij <b>Wklej odpowiedź czatu</b>. Szóstka od razu skopiuje „dalej”: wklej je w czacie i powtarzaj, aż wszystkie części będą wczytane.</p>
        <p class="muted small share-tip">📲 Bez schowka (Android, zainstalowana Szóstka): przytrzymaj odpowiedź czatu albo stuknij <b>Udostępnij</b> pod nią i wybierz <b>Szóstka</b>. Część wczyta się tutaj sama.</p>
        <button class="btn btn-primary btn-wide" data-act="clip">📋 Wklej odpowiedź czatu</button>
        <div class="parse-result" aria-live="polite"></div>
        <textarea class="paste" rows="4" placeholder='Albo wklej tutaj ręcznie (przytrzymaj pole → Wklej). Może być cała odpowiedź czatu albo jeden blok.' aria-label="Odpowiedź czatu"></textarea>
        <button class="btn btn-ghost btn-wide" data-act="parse">${lessonsOnly ? 'Wczytaj lekcje' : 'Wczytaj zadania'}</button>
        <button class="btn btn-ghost btn-wide file-btn" data-act="file">📄 Czat dał plik? Wczytaj z pliku</button>
        <details class="chat-stuck"><summary>Czat przerwał albo napisał „Napisz DALEJ”?</summary>
          <p class="muted small">Wczytaj to, co już jest, a potem skopiuj prośbę o ciąg dalszy, wklej ją w tej samej rozmowie i wczytaj kolejną część.</p>
          <button class="btn btn-ghost btn-wide" data-act="more">📋 Kopiuj „dalej”</button>
          <a class="btn btn-ghost btn-wide" href="#/help/stuck">❓ Co jeszcze może pójść nie tak</a>
        </details>
        <a class="muted small help-link" href="#/help/course">📘 Instrukcja krok po kroku</a>
      </section>
    </main>`, {
    copy: async () => {
      // A new prompt starts a new count of parts.
      partsTotal = 0;
      partsSeen.clear();
      saveImport({ courseId: id, kind, partsTotal: 0, partsSeen: [] });
      toast((await copyText(prompt)) ? 'Skopiowano! Teraz wklej je do czatu.' : 'Nie udało się skopiować, zaznacz tekst ręcznie.');
    },
    more: async () => toast((await copyText(CONTINUE_PROMPT)) ? 'Skopiowano! Wklej w tej samej rozmowie z czatem.' : 'Nie udało się skopiować. Napisz czatowi: dalej'),
    parse: () => load($('.paste').value),
    clip: async () => {
      let text = '';
      try {
        text = await navigator.clipboard.readText();
      } catch {
        // No permission or an old browser: the manual field still works.
      }
      if (!text.trim()) {
        $('.paste').focus();
        return showError('Nie mogę odczytać schowka. Przytrzymaj pole niżej i wybierz „Wklej”.');
      }
      $('.paste').value = text;
      load(text);
    },
    file: async () => {
      const file = await pickFile();
      if (!file) return;
      $('.parse-result').innerHTML = `<p class="muted">📄 Wczytuję „${esc(file.name)}”…</p>`;
      try {
        load(await readTextFile(file));
      } catch (err) {
        showError(`Nie udało się wczytać „${file.name}”: ${err.message}`);
      }
    },
    done: () => go(`#/c/${c.id}`),
  });
  // Pasting a part is enough: it loads at once, ready for the next one.
  $('.paste').addEventListener('paste', () => setTimeout(() => load($('.paste').value), 0));

  let partsLoaded = 0;
  let partsTotal = resumed?.partsTotal ?? 0;
  const partsSeen = new Set(resumed?.partsSeen ?? []);
  function showError(message) {
    $('.parse-result').innerHTML = `<p class="error">${esc(message)}</p>${partsLoaded ? doneButton() : ''}`;
    reveal();
  }
  // After a file picker or a paste the result may be off screen.
  const reveal = () => $('.parse-result').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  const doneButton = (main = true) => `<button class="btn ${main ? 'btn-primary' : 'btn-ghost'} btn-wide" data-act="done">${main ? 'Gotowe, przejdź do sprawdzianu →' : 'Wystarczy, przejdź do sprawdzianu'}</button>`;

  function load(text) {
    if (!text.trim()) return;
    try {
      const { tasks, lessons, errors, truncated, meta } = parseTasks(text);
      if (!tasks.length && !lessons.length) throw new Error(`Nic tu nie jest poprawne. ${errors.slice(0, 3).join('; ')}`);
      const added = addItems(c.id, tasks);
      const learned = lessons.length ? addLessons(c.id, lessons) : 0;
      partsLoaded++;
      if (errors.length) console.warn('Pominięte:', errors);
      const got = [];
      if (added) got.push(`${added} ${plural(added, 'zadanie', 'zadania', 'zadań')}`);
      if (learned) got.push(`${learned} ${plural(learned, 'lekcję', 'lekcje', 'lekcji')}`);
      const course = getCourse(c.id);
      const total = `${course.items.length} ${plural(course.items.length, 'zadanie', 'zadania', 'zadań')}, ${(course.lessons || []).length} ${plural((course.lessons || []).length, 'lekcja', 'lekcje', 'lekcji')}`;
      $('.paste').value = '';
      for (const p of meta.partsSeen ?? (meta.part ? [meta.part] : [])) partsSeen.add(p);
      if (meta.parts) partsTotal = meta.parts;
      const missing = Array.from({ length: partsTotal }, (_, i) => i + 1).filter((p) => !partsSeen.has(p));
      // An answer without part numbers (an old prompt, a file) is treated as whole.
      const finished = !partsTotal || !missing.length;
      saveImport({ courseId: c.id, kind, partsTotal: finished ? 0 : partsTotal, partsSeen: finished ? [] : [...partsSeen] });
      let progress;
      if (!partsTotal) {
        progress = '<p class="muted small">Jest jeszcze coś w czacie? Skopiuj to i wklej tak samo.</p>';
      } else if (finished) {
        progress = `<p><b>🎉 Wszystkie ${partsTotal} części wczytane.</b></p>`;
      } else if (missing[0] > meta.part) {
        progress = `<p><b>Część ${meta.part} z ${partsTotal}.</b> <span class="dalej-note">„Dalej” jest już w schowku: wklej je w czacie, wyślij i wczytaj następną część.</span></p>
          <button class="btn btn-ghost btn-wide" data-act="more">📋 Kopiuj „dalej”</button>`;
        // After a share there was no tap here, so the browser may refuse the clipboard.
        copyText(CONTINUE_PROMPT).then((ok) => {
          const note = $('.dalej-note');
          if (!ok && note) note.textContent = 'Stuknij niżej, wklej „dalej” w czacie, wyślij i wczytaj następną część.';
        });
      } else {
        progress = `<p><b>Brakuje części: ${missing.join(', ')}.</b> Napisz czatowi: „wyślij jeszcze raz część ${missing[0]}” i wczytaj ją tak samo.</p>`;
      }
      // From now on "done" is the main way forward.
      $('[data-act=parse]').classList.replace('btn-primary', 'btn-ghost');
      $('.parse-result').innerHTML = `
        <div class="parse-ok">
          <p><b>✅ Dodano ${got.join(' i ') || 'nic nowego (to już było)'}</b>${errors.length ? `, pominięto ${errors.length} ${plural(errors.length, 'błędne', 'błędne', 'błędnych')}` : ''}.</p>
          <p class="muted small">Razem w sprawdzianie: ${total}.${truncated ? ' Ta część była ucięta: poproś czat, żeby ją dokończył.' : ''}</p>
          ${truncated ? '<button class="btn btn-ghost btn-wide" data-act="more">📋 Kopiuj prośbę o dokończenie</button>' : ''}
          ${progress}
        </div>
        ${doneButton(finished)}`;
      reveal();
    } catch (err) {
      showError(err.message);
    }
  }

  if (pendingShared?.courseId === c.id) {
    const { text } = pendingShared;
    pendingShared = null;
    load(text);
  } else if (filePickLost()) {
    showError('Android zamknął Szóstkę w trakcie wybierania pliku, więc plik nie dotarł. Zrób tak: otwórz plik w aplikacji Pliki (albo Pobrane), stuknij Udostępnij i wybierz Szóstkę. Możesz też kopiować i wklejać bloki z czatu po kolei.');
  }
}

// ---------------------------------------------------------------------------
// Files and text shared to the app ("Share → Szóstka", see sw.js)

const SHARE_URL = './shared.json';
let pendingShared = null; // { text, courseId } waiting for the add-tasks page of that course

async function viewShared() {
  render(`${topbar('📥 Odebrany plik', '#/')}<main class="page"><p class="muted">Wczytuję…</p></main>`);
  let shared = null;
  try {
    const cache = await caches.open('szostka-data');
    const res = await cache.match(SHARE_URL);
    if (res) {
      shared = await res.json();
      await cache.delete(SHARE_URL);
    }
  } catch { /* no cache API: nothing was shared */ }
  if (!shared) {
    toast('Nic nie odebrano. Udostępnij plik jeszcze raz.');
    return go('#/');
  }
  const fail = (message) => render(`
    ${topbar('📥 Odebrany plik', '#/')}
    <main class="page"><section class="card-box"><p class="error">${esc(message)}</p>
      <a class="btn btn-primary btn-wide" href="#/">Wróć</a></section></main>`);
  if (shared.error) return fail(shared.error);
  let parsed;
  try {
    parsed = parseTasks(shared.text);
    if (!parsed.tasks.length && !parsed.lessons.length) throw new Error('Nie ma tu poprawnych zadań ani lekcji.');
  } catch (err) {
    return fail(`${shared.name ? `„${shared.name}”: ` : ''}${err.message}`);
  }
  const what = [
    parsed.tasks.length ? `${parsed.tasks.length} ${plural(parsed.tasks.length, 'zadanie', 'zadania', 'zadań')}` : '',
    parsed.lessons.length ? `${parsed.lessons.length} ${plural(parsed.lessons.length, 'lekcja', 'lekcje', 'lekcji')}` : '',
  ].filter(Boolean).join(' i ');
  // The next part of an import in progress goes straight back to it.
  const imp = currentImport();
  if (imp && parsed.meta?.part) {
    pendingShared = { text: shared.text, courseId: imp.courseId };
    return go(`#/c/${imp.courseId}/${imp.kind === 'lessons' ? 'add-lessons' : 'add'}`, { replace: true });
  }
  const courses = [...state.courses].sort((a, b) => Number(isActive(b)) - Number(isActive(a)));
  render(`
    ${topbar('📥 Odebrany plik', '#/')}
    <main class="page">
      <section class="card-box">
        <p>${shared.name ? `W pliku <b>${esc(shared.name)}</b>` : 'W odebranym tekście'} jest ${what}. Gdzie je dodać?</p>
        <div class="shared-list">
          ${courses.map((c) => `<button class="btn btn-light btn-wide" data-act="sharedTo:${c.id}">${subjectIcon(c.subject)} <span><b>${esc(c.subject)}: ${esc(c.topic)}</b></span></button>`).join('')}
          <button class="btn btn-primary btn-wide" data-act="sharedNew">➕ Nowy sprawdzian</button>
        </div>
      </section>
    </main>`, {
    sharedTo: (id) => {
      pendingShared = { text: shared.text, courseId: id };
      go(`#/c/${id}/add`);
    },
    sharedNew: () => {
      // A whole shared set knows its subject and topic: the import screen fits better.
      if (parsed.meta?.subject && parsed.meta?.topic) {
        setPendingImport(parsed);
        return go('#/import');
      }
      pendingShared = { text: shared.text, courseId: null };
      go('#/new');
    },
  });
}

// ---------------------------------------------------------------------------
// Course detail

/** Concepts in the order the material introduces them, with mastery. */
function conceptPath(course) {
  const st = courseStatus(course);
  const byName = new Map(st.concepts.map((c) => [c.name, c]));
  const order = [];
  for (const it of course.items) {
    const name = it.concept || 'Ogólne';
    if (!order.includes(name)) order.push(name);
  }
  return order.map((name) => ({ ...byName.get(name), seen: course.items.some((it) => (it.concept || 'Ogólne') === name && it.srs) }));
}

function pathView(course, color) {
  const nodes = conceptPath(course);
  const offsets = [0, 42, 64, 42, 0, -42, -64, -42];
  const next = nodes.findIndex((n) => !n.seen || n.recall < 0.85); // gently pulses: "this one next"
  return `<div class="path" style="--cc:${color}">${nodes.map((n, i) => {
    const pct = Math.round(n.recall * 100);
    const state = !n.seen ? 'new' : n.recall >= 0.85 ? 'gold' : 'progress';
    const icon = state === 'gold' ? '👑' : state === 'new' ? (lessonsFor(course, n.name).length ? '📖' : '★') : `${pct}%`;
    return `
      <a class="node node-${state}${i === next ? ' next' : ''}" href="#/learn/${course.id}/k${i}" style="--x:${offsets[i % offsets.length]}px;--p:${pct}"
         data-tip="${esc(`${n.name}: ${n.n} ${plural(n.n, 'zadanie', 'zadania', 'zadań')}, pamięć na sprawdzianie ok. ${pct}%`)}">
        <span class="node-btn">${icon}</span>
        <span class="node-label">${esc(n.name)}</span>
      </a>`;
  }).join('')}</div>`;
}

/** Concepts a student can test out of, with a short placement test each. */
function viewSkip(id) {
  const c = getCourse(id);
  if (!c) return go('#/');
  const rows = conceptPath(c).map((n, i) => {
    const test = placementTest(c, n.name);
    const fresh = c.items.filter((it) => (it.concept || 'Ogólne') === n.name && !it.srs).length;
    const status = test.length
      ? `<a class="btn btn-primary btn-sm" href="#/test/${c.id}/k${i}">Test · ${test.length} ${plural(test.length, 'pytanie', 'pytania', 'pytań')}</a>`
      : `<span class="muted small">${fresh ? 'Za mało zadań na test' : '✓ Już poznane'}</span>`;
    return `<li class="skip-row ${test.length ? '' : 'skip-off'}"><span><b>${esc(n.name)}</b>
      <small class="muted">${fresh ? `${fresh} ${plural(fresh, 'nowe zadanie', 'nowe zadania', 'nowych zadań')}` : 'wszystko już ćwiczone'}</small></span>${status}</li>`;
  }).join('');
  render(`
    ${topbar('⏩ Przeskocz testem', `#/c/${c.id}`)}
    <main class="page">
      <section class="card-box">
        <p>Jeśli jakieś zagadnienie już umiesz, nie musisz uczyć się go od zera. Zrób krótki test bez podpowiedzi.</p>
        <ul class="skip-rules">
          <li>✅ <b>Zdasz</b> (co najmniej ${Math.round(PLACEMENT_PASS * 100)}% dobrze): aplikacja tylko sprawdzi to w szybkich powtórkach, a plan pójdzie dalej.</li>
          <li>💪 <b>Nie zdasz</b>: nic się nie zmienia, uczysz się tego po kolei, od krótkiej lekcji.</li>
        </ul>
      </section>
      <ul class="skip-list card-box">${rows}</ul>
    </main>`);
}

function viewPlacement(id, idx) {
  const c = getCourse(id);
  const concept = c && conceptPath(c)[Number(idx)]?.name;
  if (!concept) return go('#/');
  const items = placementTest(c, concept);
  if (!items.length) {
    toast('To zagadnienie nie ma już nowych zadań do testu.');
    return go(`#/c/${c.id}/skip`);
  }
  render('');
  runLesson(document.querySelector('#app'), items.map((item) => ({ course: c, item, isNew: true })), {
    onExit: () => go(`#/c/${c.id}`, { replace: true }),
    onAgain: () => go(`#/c/${c.id}/skip`, { replace: true }),
    exam: {
      done: (results) => {
        const out = applyPlacement(c, concept, results);
        if (out.passed) {
          for (const l of lessonsFor(c, concept)) l.read ??= dayKey();
          const more = conceptPath(c).some((n) => placementTest(c, n.name).length);
          return {
            passed: true,
            icon: '⏩',
            title: 'Zaliczone!',
            text: `${concept}: ${out.right}/${out.total}. Nie będziesz uczyć się tego od zera. Te zadania wrócą jako szybkie powtórki, a plan idzie dalej.`,
            next: more ? { href: `#/c/${c.id}/skip`, label: 'Przeskocz kolejne' } : null,
          };
        }
        return {
          passed: false,
          icon: '💪',
          title: 'Jeszcze nie tym razem',
          text: `${out.right}/${out.total}, a do zaliczenia trzeba ${placementPassMark(out.total)}. Nic straconego: przejdziesz to zagadnienie po kolei, zaczynając od krótkiej lekcji.`,
          next: { href: `#/learn/${c.id}/k${idx}`, label: 'Ucz się tego' },
        };
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Practice test: like the real one, mostly written answers, a grade and a percentage at the
// end. Picking from a list is kept to a minimum: it tests recognising, not knowing.

const QUIZ_SIZE = 20;
const QUIZ_GRADES = [[0.96, 6], [0.86, 5], [0.71, 4], [0.51, 3], [0.31, 2], [0, 1]];
const GRADE_WORDS = { 1: 'niedostateczny', 2: 'dopuszczający', 3: 'dostateczny', 4: 'dobry', 5: 'bardzo dobry', 6: 'celujący' };

/** Up to QUIZ_SIZE tasks from every concept, written forms first, at most 3 true/false. */
function quizEntries(c) {
  const written = (it) => ['cloze', 'error', 'order', 'match', 'sort', 'multi'].includes(it.type) || harderForm(it);
  const byConcept = new Map();
  for (const it of shuffle(c.items.filter((x) => x.type !== 'flashcard'))) {
    const k = it.concept || 'Ogólne';
    if (!byConcept.has(k)) byConcept.set(k, []);
    byConcept.get(k).push(it);
  }
  for (const list of byConcept.values()) list.sort((a, b) => Number(Boolean(written(b))) - Number(Boolean(written(a))));
  const out = [];
  let tf = 0;
  // Round robin over concepts so the whole material is covered.
  while (out.length < QUIZ_SIZE && [...byConcept.values()].some((l) => l.length)) {
    for (const list of byConcept.values()) {
      const it = list.shift();
      if (!it || out.length >= QUIZ_SIZE) continue;
      if (it.type === 'truefalse' && ++tf > 3) continue;
      out.push(it);
    }
  }
  return shuffle(out).map((item) => ({ course: c, item, variant: harderForm(item) }));
}

function viewQuiz(id) {
  const c = getCourse(id);
  if (!c || c.items.length < 5) return go('#/');
  const entries = quizEntries(c);
  render('');
  runLesson(document.querySelector('#app'), entries, {
    onExit: () => go(`#/c/${c.id}`, { replace: true }),
    onAgain: () => go(`#/quiz/${c.id}`, { replace: true }),
    exam: {
      done: (results) => {
        const points = results.reduce((s, r) => s + (r.rating >= 2 ? 1 : r.rating === 1 ? 0.5 : 0), 0);
        const pct = results.length ? points / results.length : 0;
        const grade = QUIZ_GRADES.find(([min]) => pct >= min - 1e-9)[1];
        const weak = [...new Set(results.filter((r) => r.rating < 2).map((r) => r.item.concept || 'Ogólne'))];
        (c.quizzes ??= []).push({ day: dayKey(), pct: Math.round(pct * 100), grade });
        c.quizzes = c.quizzes.slice(-20);
        return {
          passed: grade >= 3,
          icon: grade >= 5 ? '🏆' : grade >= 3 ? '📝' : '💪',
          title: `Ocena: ${grade} (${GRADE_WORDS[grade]})`,
          text: grade >= c.targetGrade ? `Twój cel to ${c.targetGrade}, więc dziś by się udało!` : `Twój cel to ${c.targetGrade}. Jeszcze trochę powtórek i będzie!`,
          html: `
            <div class="quiz-result">
              ${gradeChip(grade)}
              <div class="quiz-pct"><b>${Math.round(pct * 100)}%</b><span>${points.toString().replace('.', ',')} / ${results.length} pkt</span></div>
            </div>
            ${weak.length ? `<p class="quiz-weak">Do powtórki: ${weak.map(esc).join(', ')}</p>` : '<p class="quiz-weak">Bez ani jednej pomyłki! 🎉</p>'}`,
          next: { href: `#/quiz/${c.id}`, label: 'Nowy sprawdzian' },
        };
      },
    },
  });
}

const editLink = (c) => `<a class="icon-btn topbar-end" href="#/c/${c.id}/edit" aria-label="Edytuj sprawdzian: data, ocena, usuwanie" title="Edytuj sprawdzian">✏️</a>`;

/** Invites to add lessons when some concepts have none (e.g. sets made before lessons existed). */
function lessonsCta(c) {
  const missing = conceptsWithoutLesson(c).length;
  if (!missing) return '';
  const all = !c.lessons?.length;
  return `
    <a class="memo-card memo-nudge" href="#/c/${c.id}/add-lessons">
      <span class="memo-icon" aria-hidden="true">📖</span>
      <span class="memo-text"><b>${all ? 'Dodaj krótkie lekcje' : `Dopisz brakujące lekcje (${missing})`}</b>
      <span class="muted small">Przed zadaniami przeczytasz kilka zdań teorii. Czat napisze je w minutę.</span></span>
      <span aria-hidden="true">›</span>
    </a>`;
}

/** All lessons of a test, in path order, to read or re-read. */
function viewLessons(id) {
  const c = getCourse(id);
  if (!c) return go('#/');
  const nodes = conceptPath(c);
  const orphan = (c.lessons || []).filter((l) => !nodes.some((n) => n.name.toLowerCase() === l.concept.toLowerCase()));
  render(`
    ${topbar(`📖 ${esc(c.subject)}: lekcje`, `#/c/${c.id}`)}
    <main class="page">
      ${lessonsCta(c)}
      ${nodes.map((n, i) => {
        const ls = lessonsFor(c, n.name);
        return `
          <details class="card-box lesson-read" ${i === 0 ? 'open' : ''}>
            <summary><b>${esc(n.name)}</b>${ls.length ? (ls.every((l) => l.read) ? ' <span class="muted small">✓ przeczytane</span>' : '') : ' <span class="muted small">brak lekcji</span>'}</summary>
            ${ls.map((l) => theoryHtml(l)).join('<hr>') || '<p class="muted">Do tego zagadnienia nie ma jeszcze lekcji.</p>'}
            <div class="row-links">
              <a class="btn btn-primary btn-sm" href="#/learn/${c.id}/k${i}">Ćwicz to zagadnienie</a>
              ${ls.map((l) => `<a class="btn btn-ghost btn-sm" href="#/c/${c.id}/lesson/${l.id}">✏️ Popraw${ls.length > 1 ? `: ${esc(l.title)}` : ''}</a>`).join('')}
            </div>
          </details>`;
      }).join('')}
      ${orphan.map((l) => `<details class="card-box lesson-read"><summary><b>${esc(l.concept)}</b> <span class="muted small">bez zadań</span></summary>${theoryHtml(l)}</details>`).join('')}
    </main>`);
}

function viewCourse(id) {
  const c = getCourse(id);
  if (!c) return go('#/');
  const today = dayKey();
  const active = isActive(c, today);
  const d = daysBetween(today, c.testDate);
  const color = courseColor(c);

  if (!c.items.length) {
    return render(`
      ${topbar(`${subjectIcon(c.subject)} ${esc(c.subject)}`, '#/', editLink(c))}
      <main class="page">
        <section class="card-box">
          <h2>${esc(c.topic)}</h2>
          <p class="muted">Sprawdzian ${daysLabel(d)} (${formatDay(c.testDate)}) · cel ${gradeChip(c.targetGrade)}</p>
          <p>Nie ma jeszcze zadań. Wygeneruj je w czacie AI, to zajmie minutę.</p>
          <a class="btn btn-primary btn-wide" href="#/c/${c.id}/add">Dodaj zadania</a>
          <a class="btn btn-ghost btn-wide" href="#/c/${c.id}/edit">Edytuj sprawdzian</a>
        </section>
      </main>`);
  }

  const st = courseStatus(c);
  const plan = simulate();
  const out = plan.outlook[c.id];
  const todayPlan = plan.today[c.id];
  const planned = todayPlan ? todayPlan.reviewIds.length + todayPlan.newIds.length : 0;
  const threshold = GRADE_THRESHOLD[c.targetGrade];
  const readiness = st.score / threshold;

  render(`
    ${topbar(`${subjectIcon(c.subject)} ${esc(c.subject)}`, '#/', editLink(c))}
    <main class="page" style="--cc:${color}">
      <section class="card-box course-hero">
        <span class="course-hero-art">${subjectArt(c.subject)}</span>
        <div class="course-head">
          ${ring(readiness, { size: 96, stroke: 10, color, label: `${Math.min(100, Math.round(readiness * 100))}%`, sub: 'gotowości', tip: `Umiesz ok. ${Math.round(st.score * 100)}% materiału (trudniejsze zadania liczą się mocniej). Na ${c.targetGrade} potrzeba ok. ${Math.round(threshold * 100)}%.` })}
          <div>
            <h2>${esc(c.topic)}</h2>
            <p class="muted">${active || d === 0 ? `Sprawdzian ${daysLabel(d)} · ${formatDay(c.testDate)}` : `Sprawdzian był ${formatDay(c.testDate)}`}</p>
            <p class="muted">Cel ${gradeChip(c.targetGrade)} · priorytet ${PRIORITY_NAMES[c.priority].toLowerCase()}</p>
          </div>
        </div>
        ${active ? `
          <div class="predict-row">
            <div class="stat" data-tip="Ocena, którą najpewniej dostaniesz, jeśli przestaniesz się teraz uczyć."><span>Bez dalszej nauki</span><b>${gradeChip(st.grade)}</b></div>
            <div class="stat" data-tip="Ocena, jeśli będziesz codziennie robić plan w czasie z ustawień."><span>Jeśli zrobisz plan</span><b>${gradeChip(out?.grade ?? st.grade)}</b></div>
          </div>
          ${out?.missing ? `<p class="warn">⚠️ Przy obecnym czasie nauki nie zdążysz poznać ${out.missing} ${plural(out.missing, 'zadania', 'zadań', 'zadań')}. Dodaj minut w <a href="#/settings">ustawieniach</a> albo podnieś priorytet.</p>` : ''}
          ${out && out.grade < c.targetGrade && !out.missing ? `<p class="warn">⚠️ Plan może nie wystarczyć na ${c.targetGrade}. Ucz się dodatkowo albo daj więcej czasu.</p>` : ''}
          <a class="btn btn-primary btn-wide btn-big" href="#/learn/${c.id}/${planned ? 'plan' : 'extra'}">${planned ? `▶ Ucz się (${planned} na dziś)` : 'Dodatkowa powtórka'}</a>
        ` : d === 0
          ? `<p><b>Sprawdzian dziś. Powodzenia! 🍀</b></p><a class="btn btn-primary btn-wide btn-big" href="#/learn/${c.id}/last">⚡ Powtórka przed sprawdzianem · 5 min</a><p class="muted small">Najsłabsze rzeczy na świeżo, tuż przed wejściem do klasy.</p>`
          : `<p class="muted">Ten sprawdzian już był. Jeśli będzie poprawka, zmień datę w edycji.</p>`}
      </section>

      <div class="set-update"></div>
      <h2 class="section">Ścieżka zagadnień</h2>
      <section class="card-box">
        <p class="muted small">Stuknij zagadnienie, żeby przeczytać lekcję i przećwiczyć tylko je. 👑 to zagadnienie, które umiesz pewnie.</p>
        ${pathView(c, color)}
        ${conceptPath(c).some((n) => placementTest(c, n.name).length) ? `<a class="btn btn-ghost btn-wide skip-cta" href="#/c/${c.id}/skip">⏩ Coś już umiesz? Przeskocz testem</a>` : ''}
        ${lessonsCta(c)}
      </section>

      ${active || c.items.some((it) => it.srs) ? `
        <h2 class="section">Twoja nauka i co wraca</h2>
        ${courseMemoryHtml(c, plan)}` : ''}

      <h2 class="section">Co umiesz</h2>
      <section class="card-box">
        <p class="muted small">Jak dobrze będziesz pamiętać każde zadanie w dniu sprawdzianu.</p>
        ${bucketsBar(st.buckets)}
      </section>

      ${active && c.items.some((it) => it.srs) ? `
        <h2 class="section">Krzywa zapominania</h2>
        <section class="card-box">
          <p class="muted small">Tyle materiału zostanie ci w głowie, jeśli od dziś przestaniesz się uczyć. Powtórki podnoszą tę krzywą.</p>
          ${curveChart(forgettingCurve(c), threshold, String(c.targetGrade), color)}
        </section>` : ''}

      <section class="actions">
        ${c.items.length >= 5 ? `<a class="btn btn-ghost" href="#/quiz/${c.id}">📝 Sprawdzian próbny</a>` : ''}
        ${c.items.length ? `<a class="btn btn-ghost" href="#/c/${c.id}/cards">🃏 Fiszki</a>
        <a class="btn btn-ghost" href="#/c/${c.id}/print">🖨️ Drukuj fiszki</a>` : ''}
        <a class="btn btn-ghost" href="#/c/${c.id}/add">➕ Więcej zadań</a>
        ${c.lessons?.length ? `<a class="btn btn-ghost" href="#/c/${c.id}/lessons">📖 Lekcje (${c.lessons.length})</a>` : ''}
        <a class="btn btn-ghost" href="#/c/${c.id}/tasks">📝 Zadania (${c.items.length})</a>
        ${state.groups.some((g) => !g.banned) ? `<button class="btn btn-ghost" data-act="toClass">🏫 Wyślij do grupy</button>` : ''}
        ${state.friends?.auth?.uid ? '<button class="btn btn-ghost" data-act="toFriend">👥 Wyślij znajomemu</button>' : ''}
        ${builtInDb() && c.items.length ? '<button class="btn btn-ghost" data-act="publish">🌍 Opublikuj w Banku</button>' : ''}
        <button class="btn btn-ghost" data-act="share">🔗 Link do zestawu</button>
        <a class="btn btn-ghost" href="#/c/${c.id}/edit">✏️ Edytuj sprawdzian</a>
      </section>
      <div class="share-box"></div>
    </main>`, {
    toClass: sendToClassAction(c),
    toFriend: sendToFriendAction(c),
    publish: publishAction(c),
    share: async () => {
      const box = $('.share-box');
      const url = `${location.origin}${location.pathname}#s=${await encodeShare(setToJson(c))}`;
      box.innerHTML = `
        <section class="card-box">
          <h2>Link do zestawu</h2>
          <p class="muted small">Link zawiera wszystkie zadania, ale bez twoich postępów. Każdy, kto go otworzy, doda sobie ten sprawdzian i będzie się uczył po swojemu.</p>
          <input class="share-url" readonly value="${esc(url)}" aria-label="Link do zestawu">
          <div class="row-links">
            <button class="btn btn-primary" data-act="copyLink">Kopiuj link</button>
            ${navigator.share ? '<button class="btn btn-ghost" data-act="nativeShare">Wyślij…</button>' : ''}
            <button class="btn btn-ghost" data-act="download">Pobierz plik</button>
          </div>
          ${url.length > 8000 ? '<p class="muted small">Link jest długi. Gdyby komunikator go uciął, wyślij plik, a odbiorca wklei jego treść w kroku 3 dodawania zadań.</p>' : ''}
        </section>`;
      box.scrollIntoView({ behavior: 'smooth' });
      addActions({
        copyLink: async () => toast((await copyText(url)) ? 'Link skopiowany!' : 'Skopiuj link ręcznie.'),
        nativeShare: () => navigator.share({ title: `${c.subject}: ${c.topic}`, text: `Zadania na sprawdzian: ${c.subject} (${c.topic})`, url }).catch(() => {}),
        download: () => downloadFile(`${c.subject}-${c.topic}.json`.replace(/[^\p{L}\p{N}.-]+/gu, '_'), setToJson(c)),
      });
    },
  });
  offerSetUpdate(c);
}

/** The published sets' list, once per page load (null offline). */
let publishedIndex = null;
function fetchSetIndex() {
  publishedIndex ??= fetch('sets/index.json', { cache: 'no-cache' })
    .then((res) => (res.ok ? res.json() : []))
    .catch(() => {
      publishedIndex = null;
      return [];
    });
  return publishedIndex;
}

/**
 * What a ready set changed since a test was made from it: new tasks and lessons, rewritten
 * lessons, answers a typed task now also accepts, tasks moved to another topic, and tasks
 * and lessons taken out (a set lists them in "retired", e.g. ones that had two right
 * answers). Returns { topic, news, apply } or null when there is nothing new.
 */
async function setUpdateFor(c) {
  const same = (a, b) => normalizeAnswer(a) === normalizeAnswer(b);
  const sig = (it) => `${it.type}|${it.q}`.toLowerCase();
  const lessonSig = (l) => `${normalizeAnswer(l.concept)}|${normalizeAnswer(l.title)}`;
  let entry;
  let set;
  let raw;
  try {
    // A set can be renamed: its old topics stay in "aliases", so tests made from it still find it.
    entry = (await fetchSetIndex()).find((s) => same(s.subject, c.subject)
      && [s.topic, ...(s.aliases ?? [])].some((t) => same(t, c.topic)));
    if (!entry) return null;
    const text = await fetchPublishedSet(entry.name);
    set = parseTasks(text);
    raw = JSON.parse(text);
  } catch {
    return null; // offline: nothing to do
  }
  const list = (v) => (Array.isArray(v) ? v : []);
  const retired = new Set(list(raw.retired).filter((t) => t?.type && t?.q).map(sig));
  const retiredLessons = new Set(list(raw.retiredLessons).filter((l) => l?.concept && l?.title).map(lessonSig));
  const have = new Map(c.items.map((it) => [sig(it), it]));
  const fresh = set.tasks.filter((t) => !have.has(sig(t)));
  const fixes = set.tasks.filter((t) => t.type === 'cloze' && have.get(sig(t))?.type === 'cloze'
    && t.accept.some((a) => !have.get(sig(t)).accept.some((b) => same(a, b))));
  // The set's order of topics (e.g. the textbook's): tasks of the course follow it.
  const rank = new Map(set.tasks.map((t, i) => [sig(t), i]));
  const conceptOrder = (items) => [...new Set(items.filter((it) => rank.has(sig(it))).map((it) => (set.tasks[rank.get(sig(it))].concept || 'Ogólne')))].join('|');
  const reordered = conceptOrder(c.items) !== conceptOrder([...c.items].sort((a, b) => (rank.get(sig(a)) ?? 1e9) - (rank.get(sig(b)) ?? 1e9)));
  // Became typed maths (or stopped being): graded by js/algebra.js, with the set's answers.
  const mathed = set.tasks.filter((t) => have.get(sig(t))?.type === 'cloze' && Boolean(t.math) !== Boolean(have.get(sig(t)).math));
  const hinted = set.tasks.filter((t) => have.has(sig(t)) && (have.get(sig(t)).hint ?? '') !== (t.hint ?? ''));
  const moved = set.tasks.filter((t) => have.has(sig(t)) && !same(have.get(sig(t)).concept || 'Ogólne', t.concept || 'Ogólne'));
  const gone = c.items.filter((it) => retired.has(sig(it)));
  const oldLessons = (c.lessons || []).filter((l) => retiredLessons.has(lessonSig(l)));
  const mineOf = (l) => (c.lessons || []).find((x) => lessonSig(x) === lessonSig(l));
  const body = (l) => JSON.stringify([l.text, l.points, l.example, l.diagram ?? null]);
  const lessons = set.lessons.filter((l) => !mineOf(l) || body(mineOf(l)) !== body(l));
  const rewritten = lessons.filter(mineOf).length;
  const added = lessons.length - rewritten;
  const renamed = !same(entry.topic, c.topic);
  if (!fresh.length && !fixes.length && !lessons.length && !gone.length && !oldLessons.length && !moved.length && !hinted.length && !mathed.length && !reordered && !renamed) return null;
  const news = [
    renamed && `nowa nazwa: „${esc(entry.topic)}”`,
    fresh.length && `${fresh.length} ${plural(fresh.length, 'nowe zadanie', 'nowe zadania', 'nowych zadań')}`,
    added && `${added} ${plural(added, 'nowa lekcja', 'nowe lekcje', 'nowych lekcji')}`,
    rewritten && `${rewritten} ${plural(rewritten, 'lekcja napisana', 'lekcje napisane', 'lekcji napisanych')} od nowa`,
    fixes.length && `poprawione odpowiedzi w ${fixes.length} ${plural(fixes.length, 'zadaniu', 'zadaniach', 'zadaniach')}`,
    moved.length && `${moved.length} ${plural(moved.length, 'zadanie przeniesione', 'zadania przeniesione', 'zadań przeniesionych')} do innego zagadnienia`,
    reordered && 'zagadnienia w nowej kolejności',
    mathed.length && `wpisywanie wzorów w ${mathed.length} ${plural(mathed.length, 'zadaniu', 'zadaniach', 'zadaniach')}`,
    hinted.length && `wytłumaczenia pod „?” w ${hinted.length} ${plural(hinted.length, 'zadaniu', 'zadaniach', 'zadaniach')}`,
    gone.length && `bez ${gone.length} ${plural(gone.length, 'zadania', 'zadań', 'zadań')}, których nie ma już w zestawie`,
    oldLessons.length && `bez ${oldLessons.length} ${plural(oldLessons.length, 'starej lekcji', 'starych lekcji', 'starych lekcji')}`,
  ].filter(Boolean);
  const kinds = [...new Set(fresh.map((t) => TYPE_NAMES[t.type]))];
  return {
    news: `${news.join(', ')}${kinds.length ? ` (${kinds.join(', ').toLowerCase()})` : ''}`,
    apply() {
      for (const t of fixes) {
        const mine = have.get(sig(t));
        for (const a of t.accept) if (!mine.accept.some((b) => same(a, b))) mine.accept.push(a);
      }
      for (const t of moved) have.get(sig(t)).concept = t.concept;
      for (const t of mathed) {
        const mine = have.get(sig(t));
        if (t.math) Object.assign(mine, { math: true, accept: [...t.accept] });
        else delete mine.math;
      }
      for (const t of hinted) {
        if (t.hint) have.get(sig(t)).hint = t.hint;
        else delete have.get(sig(t)).hint;
      }
      if (gone.length) c.items = c.items.filter((it) => !retired.has(sig(it)));
      if (oldLessons.length) c.lessons = c.lessons.filter((l) => !retiredLessons.has(lessonSig(l)));
      if (renamed) c.topic = entry.topic;
      addItems(c.id, fresh);
      c.items.sort((a, b) => (rank.get(sig(a)) ?? 1e9) - (rank.get(sig(b)) ?? 1e9));
      if (lessons.length) addLessons(c.id, lessons);
      c.setNews = this.news; // shown once on the course page
      save();
    },
  };
}

/** On the course page: a set's changes are put in at once, and the page says what changed. */
async function offerSetUpdate(c) {
  await startupUpdate; // the check at start may be putting the same changes in
  if (getCourse(c.id) !== c || !$('.set-update')) return;
  const update = await setUpdateFor(c);
  if (update) {
    update.apply();
    return route();
  }
  if (!c.setNews) return;
  $('.set-update').innerHTML = `
    <section class="card-box set-news">
      <h2>📦 Zestaw zaktualizowany</h2>
      <p>${c.setNews}.</p>
      <p class="muted small">Postępy w zadaniach, które zostały, nie przepadły.</p>
    </section>`;
  delete c.setNews;
  save();
}

// Fixes to the ready sets reach every test made from them without anyone asking: checked
// when the app opens, never in the middle of a lesson or game.
async function updateReadySets() {
  if (/^#\/(learn|test|game)\//.test(location.hash)) return setTimeout(updateReadySets, 30_000);
  const done = [];
  for (const c of state.courses) {
    const update = await setUpdateFor(c);
    if (!update) continue;
    update.apply();
    done.push(`${c.subject}: ${c.topic}`);
  }
  if (!done.length) return;
  toast(`📦 Poprawiono gotowe zestawy: ${done.join(', ')}. Postępy zostały.`);
  if (/^(#\/?)?$|^#\/c\//.test(location.hash)) route();
}
const startupUpdate = new Promise((done) => setTimeout(() => done(updateReadySets()), 2500));

// ---------------------------------------------------------------------------
// Task list

// ---------------------------------------------------------------------------
// Import from a shared link or a set sent to the class

function viewImport() {
  const pending = getPendingImport();
  if (!pending) return go('#/');
  const { tasks, lessons = [], meta, from, back, onImported } = pending;
  const testDate = meta.testDate && meta.testDate > dayKey() ? meta.testDate : addDays(dayKey(), 7);
  render(`
    ${topbar(from ? `Zestaw od: ${esc(from)}` : 'Zestaw z linku', back ?? (from ? '#/class' : '#/'))}
    <main class="page">
      <form class="form card-box" data-form="import">
        <p>Ten zestaw ma <b>${tasks.length} ${plural(tasks.length, 'zadanie', 'zadania', 'zadań')}</b>${lessons.length ? ` i <b>${lessons.length} ${plural(lessons.length, 'lekcję', 'lekcje', 'lekcji')}</b>` : ''}. Sprawdź dane i ustaw swój cel.</p>
        <label>Przedmiot<input name="subject" required maxlength="40" value="${esc(meta.subject || '')}"></label>
        <label>Temat<input name="topic" required maxlength="80" value="${esc(meta.topic || '')}"></label>
        <label>Data sprawdzianu<input name="testDate" type="date" required min="${addDays(dayKey(), 1)}" value="${testDate}"></label>
        <fieldset><legend>Twoja docelowa ocena</legend>
          <div class="seg-control">${[2, 3, 4, 5, 6].map((g) => `<label><input type="radio" name="targetGrade" value="${g}" ${g === 5 ? 'checked' : ''}><span>${g}</span></label>`).join('')}</div>
        </fieldset>
        <fieldset><legend>Priorytet</legend>
          <div class="seg-control">${[1, 2, 3].map((p) => `<label><input type="radio" name="priority" value="${p}" ${p === 2 ? 'checked' : ''}><span>${PRIORITY_NAMES[p]}</span></label>`).join('')}</div>
        </fieldset>
        <button class="btn btn-primary btn-wide">Dodaj do moich sprawdzianów</button>
      </form>
    </main>`, {
    'submit-import': (fd) => {
      const course = createCourse(Object.fromEntries(fd));
      addItems(course.id, tasks);
      if (lessons.length) addLessons(course.id, lessons);
      onImported?.(course);
      setPendingImport(null);
      toast('Dodano! Powodzenia 💪');
      go(`#/c/${course.id}`);
    },
  });
}

// ---------------------------------------------------------------------------
// Lesson

const LAST_REVIEW_SECONDS = 5 * 60;

function viewLesson(scope, mode) {
  const ids = scope === 'all' ? state.courses.map((c) => c.id) : [scope];
  let concept = null;
  if (mode.startsWith('k')) {
    const course = getCourse(scope);
    concept = course && conceptPath(course)[Number(mode.slice(1))]?.name;
    if (!concept) return go('#/');
  }
  // 'last': five minutes just before the test, the shakiest things first.
  const entries = buildLesson(ids, concept || mode === 'last' ? 'extra' : mode, simulate(), mode === 'last' ? LAST_REVIEW_SECONDS : state.settings.sessionMinutes * 60, concept);
  const back = scope === 'all' ? '#/' : `#/c/${scope}`;
  if (!entries.length) {
    if (mode === 'plan') return go(`#/learn/${scope}/extra`);
    toast('Nie ma teraz nic do powtórki. Dodaj więcej zadań!');
    return go(back);
  }
  render('');
  runLesson(document.querySelector('#app'), entries, {
    theoryFirst: Boolean(concept),
    // A finished lesson is not kept in history: "back" must not start it again.
    onExit: () => go(back, { replace: true }),
    onAgain: () => {
      // Continue the plan if anything is left, otherwise extra practice.
      const next = concept ? `#/learn/${scope}/${mode}` : `#/learn/${scope}/${todaySummary(simulate()).tasks ? 'plan' : 'extra'}`;
      go(next, { replace: true });
    },
  });
}

// ---------------------------------------------------------------------------
// Progress

const MEMORY_MIN_REVIEWS = 15;

/** What the app has learned about how fast this student forgets. */
function memoryCard() {
  const reviews = state.memory?.reviews ?? 0;
  const f = memoryFactor();
  let text;
  if (reviews < MEMORY_MIN_REVIEWS) {
    text = `Aplikacja jeszcze poznaje twoją pamięć (${reviews} z ${MEMORY_MIN_REVIEWS} powtórek). Potem sama dopasuje, jak często wracać do zadań.`;
  } else if (f >= 1.1) {
    text = `Pamiętasz dłużej, niż zakładała aplikacja, więc powtórki są rzadziej (przerwy ×${f.toFixed(1).replace('.', ',')}).`;
  } else if (f <= 0.9) {
    text = `Zapominasz trochę szybciej, niż zakładała aplikacja, więc powtórki są częściej (przerwy ×${f.toFixed(1).replace('.', ',')}). To normalne, plan sam się dopasował.`;
  } else {
    text = 'Pamiętasz mniej więcej tak, jak zakłada aplikacja, więc przerwy między powtórkami zostają standardowe.';
  }
  return `<section class="card-box memory-speed"><h3>🧠 Twoja pamięć</h3><p class="muted">${text}</p></section>`;
}

function viewStats() {
  const days = Object.values(state.log);
  const totalMin = days.reduce((s, d) => s + d.seconds, 0) / 60;
  const answers = days.reduce((s, d) => s + d.answers, 0);
  const correct = days.reduce((s, d) => s + d.correct, 0);
  const stats = profileStats();
  const lvl = levelInfo(stats.xp);
  const active = state.courses.filter((c) => isActive(c) && c.items.length);
  const plan = simulate();
  render(`
    <header class="appbar"><div class="brand">📊 Postępy</div></header>
    <main class="page">
      <section class="card-box profile-card">
        ${avatarHtml(state.profile, 'pf-big')}
        <div class="profile-main">
          <h2>${esc(state.profile.name)}</h2>
          ${lookOf().motto ? `<p class="pf-motto">${esc(lookOf().motto)}</p>` : ''}
          <p class="muted">Poziom ${lvl.level} · ${stats.xp} XP</p>
          <div class="level-bar" data-tip="${lvl.to - stats.xp} XP do poziomu ${lvl.level + 1}"><i style="width:${Math.round(lvl.progress * 100)}%"></i></div>
          <p class="muted small">${lvl.to - stats.xp} XP do poziomu ${lvl.level + 1}</p>
          <a class="btn btn-ghost btn-sm pf-edit" href="#/profile">✏️ Edytuj profil</a>
        </div>
      </section>
      <section class="row-links stats-links">
        <a class="btn btn-ghost" href="#/journal">📒 Dziennik nauki</a>
        <a class="btn btn-ghost" href="#/reminders">🔔 Przypomnienia</a>
      </section>
      <section class="stat-grid">
        <div class="stat"><span>Seria</span><b>🔥 ${stats.streak}</b></div>
        <div class="stat"><span>XP w tym tygodniu</span><b>⚡ ${stats.weekXp}</b></div>
        <div class="stat"><span>Czas nauki</span><b>${formatMinutes(totalMin)}</b></div>
        <div class="stat"><span>Poprawne odpowiedzi</span><b>${answers ? Math.round((correct / answers) * 100) : 0}%</b></div>
      </section>
      ${memoryCard()}
      <h2 class="section">Aktywność</h2>
      <section class="card-box">${heatmap(state.log)}</section>
      ${active.length ? `
        <h2 class="section">Prognozy ocen</h2>
        <section class="card-box">
          <table class="forecast">
            <tr><th>Sprawdzian</th><th>Kiedy</th><th>Cel</th><th>Teraz</th><th>Z planem</th></tr>
            ${active.map((c) => `<tr>
              <td>${subjectIcon(c.subject)} ${esc(c.subject)}</td>
              <td>${formatDay(c.testDate)}</td>
              <td>${gradeChip(c.targetGrade)}</td>
              <td>${gradeChip(courseStatus(c).grade)}</td>
              <td>${gradeChip(plan.outlook[c.id]?.grade ?? 1)}</td></tr>`).join('')}
          </table>
        </section>` : ''}
    </main>
    ${nav('stats')}`);
}

// ---------------------------------------------------------------------------
// Settings

function viewSettings() {
  const st = state.settings;
  const presets = [[0, 'wolne'], [15, '15'], [30, '30'], [45, '45'], [60, '60']];
  const weekly = st.minutesByDay.reduce((a, b) => a + b, 0);
  render(`
    <header class="appbar"><div class="brand">⚙️ Ustawienia</div></header>
    <main class="page">
      <h2 class="section">Profil</h2>
      <form class="form card-box" data-form="profile">
        ${profileFields()}
        <button class="btn btn-ghost btn-wide">Zapisz profil</button>
        <a class="btn btn-ghost btn-wide" href="#/profile">🎨 Kolor, ramka i motto</a>
      </form>

      <h2 class="section">Ile masz czasu na naukę?</h2>
      <section class="card-box">
        <p class="muted small">Minuty dziennie na wszystkie przedmioty razem. Plan nigdy nie przekroczy tego czasu, a gdy czasu zabraknie, ostrzeże cię.</p>
        <div class="days">
          ${st.minutesByDay.map((m, i) => `
            <div class="day-row">
              <span class="day-name">${WEEKDAYS_SHORT[i]}</span>
              <button class="icon-btn" data-act="minus:${i}" aria-label="Mniej">−</button>
              <span class="day-min ${m ? '' : 'muted'}">${m ? `${m} min` : 'wolne'}</span>
              <button class="icon-btn" data-act="plus:${i}" aria-label="Więcej">+</button>
            </div>`).join('')}
        </div>
        <p class="muted small">Razem ${formatMinutes(weekly)} tygodniowo. Ustaw wszystkie dni naraz:</p>
        <div class="row-links">${presets.map(([v, l]) => `<button class="btn btn-ghost btn-sm" data-act="all:${v}">${l}${v ? ' min' : ''}</button>`).join('')}</div>
      </section>

      <h2 class="section">Lekcja</h2>
      <section class="card-box">
        <p>Długość jednej lekcji</p>
        <div class="seg-control">${[3, 5, 10, 15].map((m) => `<label><input type="radio" name="sess" value="${m}" data-act="sess:${m}" ${st.sessionMinutes === m ? 'checked' : ''}><span>${m} min</span></label>`).join('')}</div>
        <label class="switch"><input type="checkbox" data-act="sound" ${st.sound ? 'checked' : ''}> Dźwięki</label>
      </section>

      <h2 class="section">Przypomnienia</h2>
      <a class="memo-card" href="#/reminders">
        <span class="memo-icon" aria-hidden="true">🔔</span>
        <span class="memo-text"><b>${st.reminder.notify ? `Powiadomienia o ${esc(st.reminder.time)}` : st.reminder.calendarAt ? `W kalendarzu o ${esc(st.reminder.time)}` : 'Wyłączone'}</b>
        <span class="muted small">Kalendarz w telefonie albo powiadomienia z aplikacji</span></span>
        <span aria-hidden="true">›</span>
      </a>

      <h2 class="section">Pomoc</h2>
      <section class="card-box row-links">
        <a class="btn btn-ghost" href="#/help">❓ Poradnik</a>
        <a class="btn btn-ghost" href="#/tutorial">🎓 Samouczek</a>
      </section>
      <h2 class="section">Twoje dane</h2>
      <section class="card-box">
        <a class="memo-card sync-row" href="#/sync">
          <span class="memo-icon" aria-hidden="true">🔄</span>
          <span class="memo-text"><b>Synchronizacja z innym urządzeniem</b>
          <span class="muted small">${state.sync ? (state.sync.error ? '⚠️ Coś nie działa, zajrzyj' : '✅ Włączona') : 'Te same postępy na komputerze i telefonie'}</span></span>
          <span aria-hidden="true">›</span>
        </a>
        <p class="muted small">${state.sync ? 'Postępy synchronizują się z twoim drugim urządzeniem.' : 'Bez synchronizacji postępy są zapisane tylko na tym urządzeniu.'} Kopia w pliku przyda się przed czyszczeniem danych przeglądarki.</p>
        <div class="row-links">
          <button class="btn btn-ghost" data-act="backup">💾 Zapisz kopię</button>
          <button class="btn btn-ghost" data-act="restore">📂 Wczytaj kopię</button>
        </div>
        <button class="btn btn-danger btn-wide" data-act="reset">Usuń wszystkie dane</button>
      </section>

      <h2 class="section">Jak zainstalować</h2>
      <section class="card-box small">
        <p><b>Android (Chrome):</b> menu ⋮ → „Dodaj do ekranu głównego” albo „Zainstaluj aplikację”.</p>
        <p><b>iPhone (Safari):</b> przycisk Udostępnij → „Do ekranu początkowego”.</p>
        <p class="muted">Po instalacji Szóstka działa też bez internetu (ligi i grupy potrzebują internetu).</p>
      </section>
      <p class="muted small app-version">Szóstka · wersja ${VERSION}</p>
    </main>
    ${nav('settings')}`, {
    'submit-profile': (fd) => {
      saveProfile(fd);
      toast('Zapisano profil.');
    },
    minus: (i) => setDay(i, -5),
    plus: (i) => setDay(i, +5),
    all: (v) => {
      st.minutesByDay = st.minutesByDay.map(() => Number(v));
      save();
      route();
    },
    sess: (m) => {
      st.sessionMinutes = Number(m);
      save();
    },
    sound: (_, el) => {
      st.sound = el.checked;
      save();
    },
    backup: () => downloadFile(`szostka-kopia-${dayKey()}.json`, exportBackup()),
    restore: async () => {
      const file = await pickFile();
      if (!file) return;
      try {
        const text = await readTextFile(file);
        if (!(await ask('Wczytanie kopii zastąpi obecne dane.', { title: 'Wczytać kopię?', yes: 'Wczytaj', danger: true }))) return;
        importBackup(text);
        toast('Kopia wczytana.');
        go('#/');
      } catch (err) {
        toast(`Nie udało się wczytać kopii: ${err.message}`);
      }
    },
    reset: async () => {
      if (await ask('Usunąć wszystkie sprawdziany i postępy? Tego nie da się cofnąć.', { yes: 'Tak, usuń wszystko', danger: true })) {
        resetAll();
        go('#/');
      }
    },
  });

  function setDay(i, delta) {
    st.minutesByDay[i] = Math.max(0, Math.min(240, st.minutesByDay[i] + delta));
    save();
    route();
  }
}

// ---------------------------------------------------------------------------

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW', err));
}

route();
