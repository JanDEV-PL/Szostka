// App shell: hash router, views and global UI (tooltip, toast).

import { state, save, getCourse, createCourse, updateCourse, deleteCourse, addItems, todayLog, exportBackup, importBackup, resetAll } from './store.js';
import {
  simulate, courseStatus, forgettingCurve, buildLesson, todaySummary, streak, isActive,
  GRADE_THRESHOLD, GRADE_NAMES, PRIORITY_NAMES,
} from './srs.js';
import { buildPrompt, parseTasks, setToJson, encodeShare, decodeShare, TYPE_NAMES } from './tasks.js';
import { ring, planChart, curveChart, bucketsBar, conceptBars, heatmap, courseColor } from './charts.js';
import { runLesson } from './lesson.js';
import { DEMO } from './demo.js';
import {
  esc, $, dayKey, addDays, daysBetween, formatDay, formatMinutes, daysLabel, plural,
  WEEKDAYS_SHORT, copyText, downloadFile,
} from './util.js';

const app = $('#app');
let actions = {};
let pendingImport = null; // decoded shared set waiting for confirmation

// ---------------------------------------------------------------------------
// Router

const routes = [
  [/^#?\/?$/, viewHome],
  [/^#\/new$/, () => viewCourseForm(null)],
  [/^#\/c\/([\w-]+)$/, (id) => viewCourse(id)],
  [/^#\/c\/([\w-]+)\/edit$/, (id) => viewCourseForm(id)],
  [/^#\/c\/([\w-]+)\/add$/, (id) => viewAddTasks(id)],
  [/^#\/c\/([\w-]+)\/tasks$/, (id) => viewTaskList(id)],
  [/^#\/learn\/([\w-]+)\/(plan|extra)$/, (scope, mode) => viewLesson(scope, mode)],
  [/^#\/stats$/, viewStats],
  [/^#\/settings$/, viewSettings],
  [/^#\/import$/, viewImport],
];

async function route() {
  const hash = location.hash;
  if (hash.startsWith('#s=')) {
    try {
      pendingImport = parseTasks(await decodeShare(hash.slice(3)));
      history.replaceState(null, '', '#/import');
    } catch (err) {
      toast(`Nie udało się otworzyć linku: ${err.message}`);
      history.replaceState(null, '', '#/');
    }
  }
  actions = {};
  for (const [re, view] of routes) {
    const m = location.hash.match(re);
    if (m) {
      view(...m.slice(1));
      window.scrollTo(0, 0);
      return;
    }
  }
  go('#/');
}

const go = (hash) => {
  if (location.hash === hash) route();
  else location.hash = hash;
};

function render(html, acts = {}) {
  hideTip();
  app.innerHTML = html;
  actions = acts;
}

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const [name, arg] = el.dataset.act.split(':');
  const fn = actions[name];
  if (fn) {
    // Let checkboxes/radios toggle natively; everything else is ours.
    if (!el.matches('input')) e.preventDefault();
    fn(arg, el, e);
  }
});
app.addEventListener('submit', (e) => {
  const fn = actions[`submit-${e.target.dataset.form}`];
  if (fn) {
    e.preventDefault();
    fn(new FormData(e.target), e.target);
  }
});

addEventListener('hashchange', route);
// Coming back to the app (e.g. the next morning): refresh the plan, but never mid-lesson.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !location.hash.startsWith('#/learn')) route();
});

// ---------------------------------------------------------------------------
// Shared bits

const nav = (active) => `
  <nav class="tabbar">
    <a href="#/" class="${active === 'home' ? 'on' : ''}"><span aria-hidden="true">🏠</span>Start</a>
    <a href="#/stats" class="${active === 'stats' ? 'on' : ''}"><span aria-hidden="true">📊</span>Statystyki</a>
    <a href="#/settings" class="${active === 'settings' ? 'on' : ''}"><span aria-hidden="true">⚙️</span>Ustawienia</a>
  </nav>`;

const topbar = (title, back = '#/') => `
  <header class="topbar">
    <a class="icon-btn" href="${back}" aria-label="Wróć">←</a>
    <h1>${title}</h1>
  </header>`;

const gradeChip = (g, extra = '') => `<span class="grade g${g}" ${extra}>${g}</span>`;

function toast(msg) {
  document.querySelectorAll('.toast').forEach((old) => old.remove());
  const t = Object.assign(document.createElement('div'), { className: 'toast', textContent: msg, role: 'status' });
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => {
    t.classList.remove('in');
    setTimeout(() => t.remove(), 300);
  }, 2600);
}

// Tooltip shared by every [data-tip] element (hover on desktop, tap on touch).
const tip = Object.assign(document.createElement('div'), { className: 'tooltip', role: 'tooltip' });
document.body.append(tip);
function showTip(el, x, y) {
  tip.textContent = el.dataset.tip;
  tip.classList.add('in');
  const r = tip.getBoundingClientRect();
  const left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2));
  const top = y - r.height - 14 < 8 ? y + 18 : y - r.height - 14;
  tip.style.transform = `translate(${left}px, ${top}px)`;
}
function hideTip() {
  tip.classList.remove('in');
}
document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const el = e.target.closest?.('[data-tip]');
  if (el) showTip(el, e.clientX, e.clientY);
  else hideTip();
});
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  const el = e.target.closest?.('[data-tip]');
  if (el) showTip(el, e.clientX, e.clientY);
  else hideTip();
});
addEventListener('scroll', hideTip, { passive: true });

// ---------------------------------------------------------------------------
// Home

function viewHome() {
  const today = dayKey();
  const active = state.courses.filter((c) => isActive(c, today));
  const testToday = state.courses.filter((c) => c.testDate === today && c.items.length);
  const past = state.courses.filter((c) => !isActive(c, today) && !testToday.includes(c));
  const plan = simulate();
  const sum = todaySummary(plan);
  const done = todayLog();
  const s = streak();
  const doneMin = done.seconds / 60;
  const leftMin = sum.seconds / 60;
  const progress = doneMin + leftMin > 0 ? doneMin / (doneMin + leftMin) : 0;
  const todayMinutes = state.settings.minutesByDay[(new Date().getDay() + 6) % 7];
  const hasTasks = active.some((c) => c.items.length);

  let todayCard;
  if (!state.courses.length) {
    todayCard = `
      <section class="card-box hero">
        <h2>Cześć! 👋</h2>
        <p>Kujon układa ci naukę tak, żebyś na sprawdzianie pamiętał jak najwięcej, i to w czasie, który masz.</p>
        <ol class="steps">
          <li>Dodaj sprawdzian: datę i ocenę, na którą celujesz.</li>
          <li>Skopiuj gotowe polecenie do ChatGPT, Claude'a albo Gemini razem ze swoimi notatkami.</li>
          <li>Wklej odpowiedź czatu z powrotem tutaj i ucz się kilka minut dziennie.</li>
        </ol>
        <a class="btn btn-primary btn-wide" href="#/new">Dodaj pierwszy sprawdzian</a>
        <button class="btn btn-ghost btn-wide" data-act="demo">Najpierw wypróbuj na przykładzie</button>
      </section>`;
  } else if (!active.length) {
    todayCard = `
      <section class="card-box">
        <h2>Brak nadchodzących sprawdzianów</h2>
        <p class="muted">Dodaj kolejny, gdy tylko nauczyciel go zapowie. Im wcześniej, tym mniej nauki dziennie.</p>
        <a class="btn btn-primary btn-wide" href="#/new">Dodaj sprawdzian</a>
      </section>`;
  } else if (!hasTasks) {
    const c = active.find((x) => !x.items.length);
    todayCard = `
      <section class="card-box">
        <h2>Brakuje zadań</h2>
        <p class="muted">Dodaj zadania do sprawdzianu, żeby zacząć naukę.</p>
        <a class="btn btn-primary btn-wide" href="#/c/${c.id}/add">Dodaj zadania: ${esc(c.subject)}</a>
      </section>`;
  } else {
    const finished = sum.tasks === 0;
    const headline = finished
      ? done.answers ? 'Plan na dziś zrobiony! 🎉' : todayMinutes ? 'Na dziś nic nie zostało' : 'Dziś masz wolne'
      : `Dziś jeszcze ok. ${formatMinutes(Math.max(1, leftMin))}`;
    const subline = finished
      ? 'Możesz zrobić dodatkową powtórkę najsłabszych rzeczy.'
      : `${sum.tasks} ${plural(sum.tasks, 'zadanie', 'zadania', 'zadań')} · ${Object.keys(plan.today).filter((id) => plan.today[id].seconds > 0).length > 1 ? 'kilka przedmiotów' : 'jeden przedmiot'}`;
    todayCard = `
      <section class="card-box today">
        <div class="today-row">
          ${ring(progress, { size: 84, stroke: 9, label: `${Math.round(doneMin)}`, sub: 'min dziś', tip: `Dziś: ${formatMinutes(doneMin)} nauki, ${done.answers} odpowiedzi` })}
          <div>
            <h2>${headline}</h2>
            <p class="muted">${subline}</p>
          </div>
        </div>
        ${sum.short ? `<p class="warn">⚠️ Twój czas na dziś nie wystarczy na wszystko. Plan bierze najpilniejsze rzeczy, ale warto dodać trochę minut w ustawieniach.</p>` : ''}
        ${finished
          ? `<a class="btn btn-ghost btn-wide" href="#/learn/all/extra">Dodatkowa powtórka</a>`
          : `<a class="btn btn-primary btn-wide btn-big" href="#/learn/all/plan">Zacznij lekcję</a>`}
      </section>`;
  }

  const courseCard = (c) => {
    const st = courseStatus(c);
    const out = plan.outlook[c.id];
    const d = daysBetween(today, c.testDate);
    const readiness = c.items.length ? st.score / GRADE_THRESHOLD[c.targetGrade] : 0;
    const gradeInfo = c.items.length
      ? `<span class="predict" data-tip="Teraz: co wynika z tego, co już umiesz. Z planem: jeśli będziesz robić codzienny plan.">teraz ${gradeChip(st.grade)} → z planem ${gradeChip(out?.grade ?? st.grade)}</span>`
      : `<span class="muted">brak zadań, dodaj je</span>`;
    return `
      <a class="course" href="#/c/${c.id}" style="--cc:${courseColor(c)}">
        ${ring(readiness, { size: 58, stroke: 7, color: courseColor(c), label: `${Math.min(100, Math.round(readiness * 100))}%`, tip: `Gotowość do oceny ${c.targetGrade}` })}
        <div class="course-main">
          <div class="course-title">${esc(c.subject)} <span class="muted">· ${esc(c.topic)}</span></div>
          <div class="course-sub">${daysLabel(d) === 'jutro' ? '<b>Sprawdzian jutro!</b>' : `Sprawdzian ${daysLabel(d)} · ${formatDay(c.testDate)}`}</div>
          <div class="course-sub">cel ${gradeChip(c.targetGrade)} · ${gradeInfo}</div>
        </div>
      </a>`;
  };

  const testTodayCard = testToday.length ? `
    <section class="card-box luck">
      <h2>Dziś sprawdzian! Powodzenia 🍀</h2>
      <p class="muted">Wyspany mózg pamięta więcej niż zmęczony. Jeśli masz chwilę, przejrzyj najsłabsze rzeczy.</p>
      ${testToday.map((c) => `<a class="btn btn-ghost btn-wide" href="#/learn/${c.id}/extra">Szybka powtórka: ${esc(c.subject)}</a>`).join('')}
    </section>` : '';

  const chartCourses = active.filter((c) => c.items.length);
  render(`
    <header class="appbar">
      <div class="brand"><span class="logo" aria-hidden="true">📚</span> Kujon</div>
      <div class="appbar-stats">
        <span data-tip="Dni nauki z rzędu">🔥 ${s}</span>
        <span data-tip="XP zdobyte dzisiaj">⚡ ${done.xp}</span>
      </div>
    </header>
    <main class="page">
      ${testTodayCard}
      ${testToday.length && !active.length ? '' : todayCard}
      ${active.length ? `<h2 class="section">Twoje sprawdziany</h2><div class="courses">${active.sort((a, b) => a.testDate.localeCompare(b.testDate)).map(courseCard).join('')}</div>` : ''}
      ${chartCourses.length && plan.days.length > 1 ? `
        <h2 class="section">Plan nauki na kolejne dni</h2>
        <section class="card-box">
          <p class="muted small">Minuty nauki zaplanowane na każdy dzień. Kreska to czas, który masz w danym dniu, kropka to dzień przed sprawdzianem.</p>
          ${planChart(plan.days.slice(0, 28), chartCourses)}
        </section>` : ''}
      ${past.length ? `
        <details class="past"><summary>Po sprawdzianie (${past.length})</summary>
          ${past.map((c) => `<a class="course course-past" href="#/c/${c.id}" style="--cc:${courseColor(c)}"><div class="course-main"><div class="course-title">${esc(c.subject)} <span class="muted">· ${esc(c.topic)}</span></div><div class="course-sub">${formatDay(c.testDate)}</div></div></a>`).join('')}
        </details>` : ''}
    </main>
    <a class="fab" href="#/new" aria-label="Dodaj sprawdzian">＋ Sprawdzian</a>
    ${nav('home')}
  `, {
    demo: () => {
      const course = createCourse({ subject: DEMO.subject, topic: DEMO.topic, testDate: addDays(dayKey(), 7), targetGrade: 5, priority: 2 });
      addItems(course.id, DEMO.tasks);
      go('#/learn/all/plan');
    },
  });
}

// ---------------------------------------------------------------------------
// Course form (new / edit)

function viewCourseForm(id) {
  const c = id ? getCourse(id) : null;
  if (id && !c) return go('#/');
  const v = c || { subject: '', topic: '', testDate: addDays(dayKey(), 7), targetGrade: 5, priority: 2 };
  const choice = (name, values, current, label) => `
    <div class="seg-control" role="radiogroup">
      ${values.map(([val, text, title]) => `
        <label ${title ? `title="${esc(title)}"` : ''}><input type="radio" name="${name}" value="${val}" ${String(val) === String(current) ? 'checked' : ''}><span>${text}</span></label>`).join('')}
    </div>`;
  render(`
    ${topbar(c ? 'Edytuj sprawdzian' : 'Nowy sprawdzian', c ? `#/c/${c.id}` : '#/')}
    <main class="page">
      <form class="form card-box" data-form="course">
        <label>Przedmiot<input name="subject" required maxlength="40" value="${esc(v.subject)}" placeholder="np. Biologia" list="subjects"></label>
        <datalist id="subjects">${['Biologia', 'Chemia', 'Fizyka', 'Matematyka', 'Historia', 'Geografia', 'Język polski', 'Język angielski', 'Język niemiecki', 'WOS'].map((s) => `<option value="${s}">`).join('')}</datalist>
        <label>Temat / zakres<input name="topic" required maxlength="80" value="${esc(v.topic)}" placeholder="np. Układ krwionośny"></label>
        <label>Data sprawdzianu<input name="testDate" type="date" required min="${addDays(dayKey(), 1)}" value="${esc(v.testDate)}"></label>
        <fieldset><legend>Na jaką ocenę celujesz?</legend>
          ${choice('targetGrade', [2, 3, 4, 5, 6].map((g) => [g, g, GRADE_NAMES[g]]), v.targetGrade)}
          <p class="muted small">Wyższy cel to więcej zadań, trudniejsze pytania i częstsze powtórki.</p>
        </fieldset>
        <fieldset><legend>Priorytet</legend>
          ${choice('priority', [1, 2, 3].map((p) => [p, PRIORITY_NAMES[p]]), v.priority)}
          <p class="muted small">Gdy brakuje czasu, przedmioty z wyższym priorytetem dostają go więcej.</p>
        </fieldset>
        <button class="btn btn-primary btn-wide">${c ? 'Zapisz' : 'Dalej'}</button>
      </form>
      ${c ? `<button class="btn btn-danger btn-wide" data-act="delete">Usuń ten sprawdzian</button>` : ''}
    </main>`, {
    'submit-course': (fd) => {
      const data = Object.fromEntries(fd);
      data.targetGrade = Number(data.targetGrade);
      data.priority = Number(data.priority);
      if (c) {
        updateCourse(c.id, data);
        toast('Zapisano. Plan przeliczony od nowa.');
        go(`#/c/${c.id}`);
      } else {
        const created = createCourse(data);
        go(`#/c/${created.id}/add`);
      }
    },
    delete: () => {
      if (confirm(`Usunąć „${c.subject}: ${c.topic}” razem z postępami?`)) {
        deleteCourse(c.id);
        go('#/');
      }
    },
  });
}

// ---------------------------------------------------------------------------
// Adding tasks: prompt -> chatbot -> paste back

function viewAddTasks(id) {
  const c = getCourse(id);
  if (!c) return go('#/');
  const prompt = buildPrompt(c);
  render(`
    ${topbar(`Zadania: ${esc(c.subject)}`, `#/c/${c.id}`)}
    <main class="page">
      <section class="card-box">
        <h2><span class="step">1</span> Skopiuj polecenie</h2>
        <p class="muted">Jest już dopasowane do tematu i oceny, na którą celujesz.</p>
        <details class="prompt-preview"><summary>Podgląd polecenia</summary><pre>${esc(prompt)}</pre></details>
        <button class="btn btn-primary btn-wide" data-act="copy">📋 Kopiuj polecenie</button>
      </section>
      <section class="card-box">
        <h2><span class="step">2</span> Wklej je do czatu AI</h2>
        <p class="muted">Otwórz ChatGPT, Claude'a albo Gemini. Wklej polecenie, a w miejscu <b>[WKLEJ TUTAJ…]</b> wstaw swoje notatki, zakres z podręcznika albo dołącz zdjęcia zeszytu.</p>
        <div class="row-links">
          <a class="btn btn-ghost" href="https://chatgpt.com/" target="_blank" rel="noopener">ChatGPT</a>
          <a class="btn btn-ghost" href="https://claude.ai/new" target="_blank" rel="noopener">Claude</a>
          <a class="btn btn-ghost" href="https://gemini.google.com/" target="_blank" rel="noopener">Gemini</a>
        </div>
      </section>
      <section class="card-box">
        <h2><span class="step">3</span> Wklej odpowiedź czatu</h2>
        <textarea class="paste" rows="7" placeholder='Wklej tutaj całą odpowiedź, która zaczyna się od { "tasks": …' aria-label="Odpowiedź czatu"></textarea>
        <div class="parse-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide" data-act="parse">Wczytaj zadania</button>
      </section>
    </main>`, {
    copy: async () => toast((await copyText(prompt)) ? 'Skopiowano! Teraz wklej je do czatu.' : 'Nie udało się skopiować, zaznacz tekst ręcznie.'),
    parse: () => {
      const out = $('.parse-result');
      try {
        const { tasks, errors } = parseTasks($('.paste').value);
        if (!tasks.length) throw new Error(`Żadne zadanie nie jest poprawne. ${errors.slice(0, 3).join('; ')}`);
        const added = addItems(c.id, tasks);
        toast(`Dodano ${added} ${plural(added, 'zadanie', 'zadania', 'zadań')}${errors.length ? `, pominięto ${errors.length}` : ''}.`);
        if (errors.length) console.warn('Pominięte zadania:', errors);
        go(`#/c/${c.id}`);
      } catch (err) {
        out.innerHTML = `<p class="error">${esc(err.message)}</p>`;
      }
    },
  });
}

// ---------------------------------------------------------------------------
// Course detail

function viewCourse(id) {
  const c = getCourse(id);
  if (!c) return go('#/');
  const today = dayKey();
  const active = isActive(c, today);
  const d = daysBetween(today, c.testDate);
  const color = courseColor(c);

  if (!c.items.length) {
    return render(`
      ${topbar(esc(c.subject))}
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
    ${topbar(esc(c.subject))}
    <main class="page" style="--cc:${color}">
      <section class="card-box">
        <div class="course-head">
          ${ring(readiness, { size: 92, stroke: 10, color, label: `${Math.min(100, Math.round(readiness * 100))}%`, sub: 'gotowości', tip: `Umiesz ok. ${Math.round(st.score * 100)}% materiału (licząc trudniejsze zadania mocniej). Na ${c.targetGrade} potrzeba ok. ${Math.round(threshold * 100)}%.` })}
          <div>
            <h2>${esc(c.topic)}</h2>
            <p class="muted">${active || d === 0 ? `Sprawdzian ${daysLabel(d)} · ${formatDay(c.testDate)}` : `Sprawdzian był ${formatDay(c.testDate)}`}</p>
            <p>Cel ${gradeChip(c.targetGrade)} · priorytet ${PRIORITY_NAMES[c.priority].toLowerCase()}</p>
          </div>
        </div>
        ${active ? `
          <div class="predict-row">
            <div class="stat" data-tip="Ocena, jaką prawdopodobnie byś dostał, gdybyś przestał się teraz uczyć."><span>Gdyby sprawdzian był bez dalszej nauki</span><b>${gradeChip(st.grade)}</b></div>
            <div class="stat" data-tip="Ocena, jeśli będziesz codziennie robić plan w czasie z ustawień."><span>Jeśli będziesz robić plan</span><b>${gradeChip(out?.grade ?? st.grade)}</b></div>
          </div>
          ${out?.missing ? `<p class="warn">⚠️ Przy obecnym czasie nauki nie zdążysz poznać ${out.missing} ${plural(out.missing, 'zadania', 'zadań', 'zadań')}. Dodaj minut w <a href="#/settings">ustawieniach</a> albo podnieś priorytet.</p>` : ''}
          ${out && out.grade < c.targetGrade && !out.missing ? `<p class="warn">⚠️ Plan może nie wystarczyć na ${c.targetGrade}. Ucz się dodatkowo albo daj więcej czasu.</p>` : ''}
          <a class="btn btn-primary btn-wide btn-big" href="#/learn/${c.id}/${planned ? 'plan' : 'extra'}">${planned ? `Ucz się (${planned} na dziś)` : 'Dodatkowa powtórka'}</a>
        ` : d === 0
          ? `<p><b>Sprawdzian dziś. Powodzenia! 🍀</b></p><a class="btn btn-primary btn-wide" href="#/learn/${c.id}/extra">Szybka powtórka</a>`
          : `<p class="muted">Ten sprawdzian już był. Jeśli będzie poprawka, zmień datę w edycji.</p>`}
      </section>

      <h2 class="section">Co umiesz</h2>
      <section class="card-box">
        <p class="muted small">Jak dobrze będziesz pamiętać każde zadanie w dniu sprawdzianu.</p>
        ${bucketsBar(st.buckets)}
      </section>

      ${active && c.items.some((it) => it.srs) ? `
        <h2 class="section">Krzywa zapominania</h2>
        <section class="card-box">
          <p class="muted small">Tyle zapamiętanego materiału zostałoby ci w głowie, gdybyś od dziś przestał się uczyć. Powtórki podnoszą tę krzywą.</p>
          ${curveChart(forgettingCurve(c), threshold, String(c.targetGrade), color)}
        </section>` : ''}

      <h2 class="section">Najsłabsze zagadnienia</h2>
      <section class="card-box">${conceptBars(st.concepts, color)}</section>

      <section class="actions">
        <a class="btn btn-ghost" href="#/c/${c.id}/add">➕ Więcej zadań</a>
        <a class="btn btn-ghost" href="#/c/${c.id}/tasks">📄 Zadania (${c.items.length})</a>
        <button class="btn btn-ghost" data-act="share">🔗 Udostępnij klasie</button>
        <a class="btn btn-ghost" href="#/c/${c.id}/edit">✏️ Edytuj</a>
      </section>
      <div class="share-box"></div>
    </main>`, {
    share: async () => {
      const box = $('.share-box');
      const code = await encodeShare(setToJson(c));
      const url = `${location.origin}${location.pathname}#s=${code}`;
      box.innerHTML = `
        <section class="card-box">
          <h2>Udostępnij zestaw</h2>
          <p class="muted small">Link zawiera wszystkie zadania (bez twoich postępów). Każdy, kto go otworzy, doda sobie ten sprawdzian i będzie się uczył po swojemu.</p>
          <input class="share-url" readonly value="${esc(url)}" aria-label="Link do zestawu">
          <div class="row-links">
            <button class="btn btn-primary" data-act="copyLink">Kopiuj link</button>
            ${navigator.share ? '<button class="btn btn-ghost" data-act="nativeShare">Wyślij…</button>' : ''}
            <button class="btn btn-ghost" data-act="download">Pobierz plik</button>
          </div>
          ${url.length > 8000 ? '<p class="muted small">Link jest długi. Gdyby komunikator go uciął, wyślij plik i niech każdy wklei jego treść w kroku 3 dodawania zadań.</p>' : ''}
        </section>`;
      box.scrollIntoView({ behavior: 'smooth' });
      actions.copyLink = async () => toast((await copyText(url)) ? 'Link skopiowany!' : 'Skopiuj link ręcznie.');
      actions.nativeShare = () => navigator.share({ title: `${c.subject}: ${c.topic}`, text: `Zadania na sprawdzian z ${c.subject} (${c.topic})`, url }).catch(() => {});
      actions.download = () => downloadFile(`${c.subject}-${c.topic}.json`.replace(/[^\p{L}\p{N}.-]+/gu, '_'), setToJson(c));
    },
  });
}

// ---------------------------------------------------------------------------
// Task list

function viewTaskList(id) {
  const c = getCourse(id);
  if (!c) return go('#/');
  const summary = (it) => {
    switch (it.type) {
      case 'flashcard': return it.answer;
      case 'choice': return it.options[it.answer];
      case 'truefalse': return it.answer ? 'Prawda' : 'Fałsz';
      case 'cloze': return it.accept.join(' / ');
      case 'match': return it.pairs.map((p) => p.join(' → ')).join('; ');
      case 'order': return it.sequence.join(' → ');
      default: return '';
    }
  };
  render(`
    ${topbar(`Zadania: ${esc(c.subject)}`, `#/c/${c.id}`)}
    <main class="page">
      <ul class="task-list">
        ${c.items.map((it) => `
          <li>
            <div class="task-meta"><span class="chip chip-soft">${TYPE_NAMES[it.type]}</span><span class="diff" title="Trudność">${'●'.repeat(it.difficulty)}${'○'.repeat(3 - it.difficulty)}</span>${it.concept ? `<span class="muted small">${esc(it.concept)}</span>` : ''}</div>
            <div class="task-q">${esc(it.q)}</div>
            <div class="task-a muted">${esc(summary(it))}</div>
            <button class="icon-btn task-del" data-act="del:${it.id}" aria-label="Usuń zadanie">🗑</button>
          </li>`).join('')}
      </ul>
    </main>`, {
    del: (itemId) => {
      if (!confirm('Usunąć to zadanie? Przydaje się, gdy czat AI napisał coś błędnego.')) return;
      c.items = c.items.filter((it) => it.id !== itemId);
      save();
      route();
    },
  });
}

// ---------------------------------------------------------------------------
// Import from a shared link

function viewImport() {
  if (!pendingImport) return go('#/');
  const { tasks, meta } = pendingImport;
  const testDate = meta.testDate && meta.testDate > dayKey() ? meta.testDate : addDays(dayKey(), 7);
  render(`
    ${topbar('Zestaw od kolegi / koleżanki')}
    <main class="page">
      <form class="form card-box" data-form="import">
        <p>Ten link zawiera <b>${tasks.length} ${plural(tasks.length, 'zadanie', 'zadania', 'zadań')}</b>. Sprawdź dane i ustaw swój cel.</p>
        <label>Przedmiot<input name="subject" required value="${esc(meta.subject || '')}"></label>
        <label>Temat<input name="topic" required value="${esc(meta.topic || '')}"></label>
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
      pendingImport = null;
      toast('Dodano! Powodzenia 💪');
      go(`#/c/${course.id}`);
    },
  });
}

// ---------------------------------------------------------------------------
// Lesson

function viewLesson(scope, mode) {
  const ids = scope === 'all' ? state.courses.map((c) => c.id) : [scope];
  const plan = simulate();
  const entries = buildLesson(ids, mode, plan, state.settings.sessionMinutes * 60);
  if (!entries.length) {
    if (mode === 'plan') return go(`#/learn/${scope}/extra`);
    toast('Nie ma teraz nic do powtórki. Dodaj więcej zadań!');
    return go(scope === 'all' ? '#/' : `#/c/${scope}`);
  }
  render('');
  runLesson(app, entries, {
    onExit: () => go(scope === 'all' ? '#/' : `#/c/${scope}`),
    onAgain: () => {
      // Continue the plan if anything is left, otherwise extra practice.
      const left = todaySummary(simulate()).tasks;
      const next = `#/learn/${scope}/${left ? 'plan' : 'extra'}`;
      location.hash === next ? route() : go(next);
    },
  });
}

// ---------------------------------------------------------------------------
// Stats

function viewStats() {
  const days = Object.values(state.log);
  const totalXp = days.reduce((s, d) => s + d.xp, 0);
  const totalMin = days.reduce((s, d) => s + d.seconds, 0) / 60;
  const answers = days.reduce((s, d) => s + d.answers, 0);
  const correct = days.reduce((s, d) => s + d.correct, 0);
  const active = state.courses.filter((c) => isActive(c) && c.items.length);
  const plan = simulate();
  render(`
    <header class="appbar"><div class="brand">📊 Statystyki</div></header>
    <main class="page">
      <section class="stat-grid">
        <div class="stat"><span>Seria</span><b>🔥 ${streak()}</b></div>
        <div class="stat"><span>XP razem</span><b>${totalXp}</b></div>
        <div class="stat"><span>Czas nauki</span><b>${formatMinutes(totalMin)}</b></div>
        <div class="stat"><span>Poprawne odpowiedzi</span><b>${answers ? Math.round((correct / answers) * 100) : 0}%</b></div>
      </section>
      <h2 class="section">Aktywność</h2>
      <section class="card-box">${heatmap(state.log)}</section>
      ${active.length ? `
        <h2 class="section">Prognozy</h2>
        <section class="card-box">
          <table class="forecast">
            <tr><th>Sprawdzian</th><th>Kiedy</th><th>Cel</th><th>Teraz</th><th>Z planem</th></tr>
            ${active.map((c) => `<tr>
              <td><i class="dot" style="background:${courseColor(c)}"></i>${esc(c.subject)}</td>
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
      <h2 class="section">Ile masz czasu na naukę?</h2>
      <section class="card-box">
        <p class="muted small">Minuty dziennie na wszystkie przedmioty razem. Plan nigdy nie przekroczy tego czasu, a jak czasu brakuje, ostrzeże cię.</p>
        <div class="days">
          ${st.minutesByDay.map((m, i) => `
            <div class="day-row">
              <span class="day-name">${WEEKDAYS_SHORT[i]}</span>
              <button class="icon-btn" data-act="minus:${i}" aria-label="Mniej">−</button>
              <span class="day-min ${m ? '' : 'muted'}">${m ? `${m} min` : 'wolne'}</span>
              <button class="icon-btn" data-act="plus:${i}" aria-label="Więcej">+</button>
            </div>`).join('')}
        </div>
        <p class="muted small">Razem ${formatMinutes(weekly)} tygodniowo. Szybko ustaw wszystkie dni:</p>
        <div class="row-links">${presets.map(([v, l]) => `<button class="btn btn-ghost btn-sm" data-act="all:${v}">${l}${v ? ' min' : ''}</button>`).join('')}</div>
      </section>

      <h2 class="section">Lekcja</h2>
      <section class="card-box">
        <p>Długość jednej lekcji</p>
        <div class="seg-control">${[3, 5, 10, 15].map((m) => `<label><input type="radio" name="sess" value="${m}" data-act="sess:${m}" ${st.sessionMinutes === m ? 'checked' : ''}><span>${m} min</span></label>`).join('')}</div>
        <label class="switch"><input type="checkbox" data-act="sound" ${st.sound ? 'checked' : ''}> Dźwięki</label>
      </section>

      <h2 class="section">Twoje dane</h2>
      <section class="card-box">
        <p class="muted small">Wszystko jest zapisane tylko w tej przeglądarce na tym telefonie. Zrób kopię przed zmianą telefonu albo czyszczeniem danych przeglądarki.</p>
        <div class="row-links">
          <button class="btn btn-ghost" data-act="backup">💾 Zapisz kopię</button>
          <label class="btn btn-ghost">📂 Wczytaj kopię<input type="file" accept=".json,application/json" hidden data-restore></label>
        </div>
        <button class="btn btn-danger btn-wide" data-act="reset">Usuń wszystkie dane</button>
      </section>

      <h2 class="section">Jak zainstalować</h2>
      <section class="card-box small">
        <p><b>Android (Chrome):</b> menu ⋮ → „Dodaj do ekranu głównego” / „Zainstaluj aplikację”.</p>
        <p><b>iPhone (Safari):</b> przycisk Udostępnij → „Do ekranu początkowego”.</p>
        <p class="muted">Po instalacji Kujon działa też bez internetu.</p>
      </section>
    </main>
    ${nav('settings')}`, {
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
    backup: () => downloadFile(`kujon-kopia-${dayKey()}.json`, exportBackup()),
    reset: () => {
      if (confirm('Na pewno usunąć wszystkie sprawdziany i postępy? Tego nie da się cofnąć.')) {
        resetAll();
        go('#/');
      }
    },
  });

  $('[data-restore]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (!confirm('Wczytanie kopii zastąpi obecne dane. Kontynuować?')) return;
      importBackup(await file.text());
      toast('Kopia wczytana.');
      go('#/');
    } catch (err) {
      toast(err.message);
    }
  });

  function setDay(i, delta) {
    st.minutesByDay[i] = Math.max(0, Math.min(240, st.minutesByDay[i] + delta));
    save();
    route();
  }
}

// ---------------------------------------------------------------------------

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW', err));
}

route();
