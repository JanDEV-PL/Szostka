// A single lesson: one task at a time, instant feedback, wrong answers come back
// later in the same lesson. Only the first attempt per task updates the memory model.

import { ask } from './ui.js';
import { diagramHtml } from './diagrams.js';
import { gradeExpression } from './algebra.js';
import { esc, shuffle, normalizeAnswer, stripDiacritics, levenshtein, formatMinutes, dayKey, plural } from './util.js';
import { applyReview, taskCost, streak, guessChance } from './srs.js';
import { state, logToday, save, profileStats, levelInfo, recordSession, lessonsFor } from './store.js';
import { syncSoon } from './classroom.js';
import { courseColor } from './charts.js';
import { mountInky } from './inky.js';

const RETRY_GAP = 3;
const MAX_RETRIES = 2;
const REFRESH_AFTER = 2; // first-try misses in one concept before its lesson comes back
const PRAISE = ['Świetnie!', 'Dobrze!', 'Brawo!', 'Tak jest!', 'Super!', 'Idealnie!'];
const pickOf = (xs) => xs[Math.floor(Math.random() * xs.length)];
// Right, but with a slip (one mistake, or too slow): praise that does not say "perfect".
const ALMOST = ['Nieźle!', 'Blisko!', 'Całkiem dobrze!'];

/**
 * Puts the short theory lessons in front of the tasks: before the first new task of a
 * concept whose lesson has not been read yet, or (for practice of one chosen concept)
 * at the very start.
 */
function withTheory(entries, theoryFirst) {
  const out = [];
  const shown = new Set();
  const add = (course, concept) => {
    const key = `${course.id}|${concept}`;
    if (shown.has(key)) return;
    shown.add(key);
    for (const lesson of lessonsFor(course, concept)) {
      if (theoryFirst || !lesson.read) out.push({ course, theory: lesson, item: { id: lesson.id, type: 'theory' } });
    }
  };
  if (theoryFirst && entries.length) add(entries[0].course, entries[0].item.concept || 'Ogólne');
  for (const e of entries) {
    if (e.isNew) add(e.course, e.item.concept || 'Ogólne');
    out.push({ ...e, attempt: 0, intro: e.isNew && e.item.type === 'flashcard' });
  }
  return out;
}

/**
 * exam: { done(results) -> { passed, icon, title, text, next?: { href, label } } } turns the
 * lesson into a placement test: no lessons, no retries, results are handed to exam.done()
 * instead of being applied to the memory model.
 */
export function runLesson(root, entries, { onExit, onAgain, theoryFirst = false, exam = null }) {
  const queue = exam ? entries.map((e) => ({ ...e, attempt: 0, intro: false })) : withTheory(entries, theoryFirst);
  const examResults = [];
  const total = entries.length;
  const firstResult = new Map(); // item.id -> correct on first attempt
  let doneCount = 0;
  let xp = 0;
  let combo = 0; // right answers in a row, for the streak badge
  let pos = 0;
  let current = null; // { entry, ex, started }
  let phase = 'answer'; // 'answer' | 'feedback'
  const lessonStart = Date.now();
  const entryOf = new Map(); // item.id -> entry, for the journal
  let spent = 0; // seconds actually spent on tasks
  let recorded = false;
  let examNext = ''; // where the placement result sends the student next
  const misses = new Map(); // concept key -> items missed on the first try this lesson
  let lastMiss = null; // the last wrong typed answer, while its feedback is shown
  const refreshed = new Set(); // concept keys whose lesson was already brought back

  /** Writes the lesson to the study journal once, also when it is left early. */
  function record() {
    if (recorded || !firstResult.size) return;
    recorded = true;
    const courses = {};
    for (const [id, ok] of firstResult) {
      const { item, course, isNew } = entryOf.get(id);
      const c = (courses[course.id] ??= { n: 0, ok: 0, fresh: 0, concepts: [] });
      c.n++;
      if (ok) c.ok++;
      if (isNew) c.fresh++;
      const concept = item.concept || 'Ogólne';
      if (!c.concepts.includes(concept)) c.concepts.push(concept);
    }
    const ok = [...firstResult.values()].filter(Boolean).length;
    recordSession({ at: lessonStart, sec: Math.round(spent), n: firstResult.size, ok, xp, courses });
  }

  root.innerHTML = `
    <div class="lesson">
      <header class="lesson-top">
        <button class="exit-btn" data-l="exit" aria-label="Wyjdź z lekcji">✕ <span>Wyjdź</span></button>
        <div class="progress"><div class="progress-fill"></div></div>
        <span class="lesson-xp" aria-live="polite">0 XP</span>
      </header>
      <main class="lesson-body"></main>
      <footer class="lesson-foot"></footer>
      <div class="inky-pop" aria-hidden="true"></div>
    </div>`;
  const body = root.querySelector('.lesson-body');
  const foot = root.querySelector('.lesson-foot');
  const fill = root.querySelector('.progress-fill');
  const xpEl = root.querySelector('.lesson-xp');

  // Inky pops up now and then: a few right in a row, a flame for a longer streak (it stays
  // while the streak lasts), and puts the flame out, sadly, when the streak breaks.
  const pop = root.querySelector('.inky-pop');
  let inky = null;
  const hidePop = () => pop.classList.remove('on');
  const showPop = () => { inky ||= mountInky(pop, { idle: false }); pop.classList.add('on'); return inky; };
  function inkyReacts(correct) {
    if (exam) return;
    if (correct && combo === 3) showPop().play('excited', hidePop);
    else if (correct && combo === 5) showPop().flame(true);
    else if (!correct && inky?.burning) inky.flame(false, () => inky.play('wrong', hidePop));
  }

  const onClick = (e) => {
    const act = e.target.closest('[data-l]')?.dataset.l;
    if (!act) return;
    if (act === 'exit') return confirmExit();
    if (act === 'check') return check();
    if (act === 'next') return next();
    if (act === 'home') return finishAndLeave();
    if (act === 'again') return onAgain();
    if (act === 'exam-next') {
      record();
      cleanup();
      location.replace(examNext);
      return;
    }
    if (act === 'theory') return theoryDone();
    if (act === 'help') return openHelp();
    if (act === 'help-close') return root.querySelector('.q-sheet')?.close();
    if (act === 'mine') return acceptMine();
    if (act.startsWith('rate:')) return grade(Number(act.slice(5)), { selfGraded: true });
  };
  const onKey = (e) => {
    // Buttons handle Enter natively and inputs handle their own; this covers the rest.
    if (e.key !== 'Enter' || e.target.closest('button, input, textarea')) return;
    const btn = foot.querySelector('.btn-primary:not([disabled])');
    if (btn) {
      e.preventDefault();
      btn.click();
    }
  };
  root.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  const cleanup = () => {
    root.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
  };

  async function confirmExit() {
    if (doneCount === 0 || await ask('Twoje dotychczasowe odpowiedzi zostaną zapisane.', { title: 'Zakończyć lekcję?', yes: 'Zakończ', no: 'Uczę się dalej' })) finishAndLeave();
  }

  function finishExam() {
    const answered = firstResult.size;
    const bonus = answered ? 10 : 0;
    xp += bonus;
    logToday({ xp: bonus, sessions: answered ? 1 : 0 });
    const outcome = exam.done(examResults);
    save();
    record();
    syncSoon();
    examNext = outcome.next?.href ?? '';
    fill.style.width = '100%';
    root.querySelector('.lesson-top [data-l="exit"]').style.visibility = 'hidden';
    body.innerHTML = `
      <div class="done exam-done ${outcome.passed ? 'exam-pass' : 'exam-fail'}">
        ${outcome.passed ? `<div class="done-burst" aria-hidden="true">${confetti(16)}</div>` : ''}
        <div class="done-trophy" aria-hidden="true">${outcome.icon}</div>
        <h2>${esc(outcome.title)}</h2>
        <p class="exam-text">${esc(outcome.text)}</p>
        ${outcome.html ?? ''}
        <div class="done-stats">
          <div class="stat stat-xp"><span>XP</span><b>+<span class="count" data-to="${xp}">0</span></b></div>
          <div class="stat stat-acc"><span>Wynik</span><b>${examResults.filter((r) => r.rating > 0).length}/${examResults.length}</b></div>
        </div>
      </div>`;
    animateDone(body);
    foot.className = 'lesson-foot';
    foot.innerHTML = `
      ${outcome.next ? `<button class="btn btn-ghost" data-l="exam-next">${esc(outcome.next.label)}</button>` : ''}
      <button class="btn btn-primary" data-l="home">Gotowe</button>`;
    foot.querySelector('[data-l="home"]').focus();
  }

  function finishAndLeave() {
    record();
    cleanup();
    onExit();
  }

  function theoryDone() {
    // A quick double tap must not act on the task that follows.
    if (phase !== 'theory') return;
    const { entry, started } = current;
    const seconds = Math.min(180, (Date.now() - started) / 1000);
    entry.theory.read = dayKey();
    save();
    logToday({ seconds });
    spent += seconds;
    next();
  }

  function show() {
    if (pos >= queue.length) return finish();
    const entry = queue[pos];
    if (entry.theory) return showTheory(entry);
    const variant = exam ? entry.variant ?? null : easierForm(entry);
    const shown = variant ?? entry.item;
    const ex = EXERCISES[entry.intro ? 'intro' : shown.type];
    phase = 'answer';
    const tag = exam ? '⏩ Test' : entry.intro ? 'Nowe' : entry.attempt ? 'Powtórka błędu' : entry.isNew ? 'Nowe' : '';
    body.innerHTML = `
      <div class="ex-meta">
        <span class="chip" style="--chip:${courseColor(entry.course)}">${esc(entry.course.subject)}</span>
        ${tag ? `<span class="chip chip-soft">${tag}</span>` : ''}
        ${!exam && !entry.intro && helpFor(entry) ? '<button class="q-help" data-l="help" aria-label="Wytłumacz temat" title="Wytłumacz temat">?</button>' : ''}
      </div>
      <div class="ex" data-type="${shown.type}">${shown.diagram ? diagramHtml(shown.diagram, { caption: false }) : ''}${ex.render(shown)}</div>`;
    current = { entry, ex, started: Date.now(), ctl: null, helped: false };
    current.ctl = ex.bind(body.querySelector('.ex'), shown, {
      ready: (ok) => {
        const b = foot.querySelector('[data-l="check"]');
        if (b) b.disabled = !ok;
      },
      submit: () => check(),
      grade,
    });
    foot.className = 'lesson-foot';
    foot.innerHTML = ex.footer ? ex.footer(shown) : `<button class="btn btn-primary btn-wide" data-l="check" disabled>Sprawdź</button>`;
    body.querySelector('[autofocus]')?.focus();
  }

  /** What "?" shows for a task: its own hint and the lesson of its concept. */
  function helpFor(entry) {
    const lessons = lessonsFor(entry.course, entry.item.concept || 'Ogólne');
    return entry.item.hint || lessons.length ? { hint: entry.item.hint, lessons } : null;
  }

  function openHelp() {
    if (phase !== 'answer' || !current) return;
    const help = helpFor(current.entry);
    if (!help) return;
    current.helped = true;
    root.querySelector('.q-sheet')?.remove();
    const many = help.hint && help.lessons.length;
    root.insertAdjacentHTML('beforeend', `
      <dialog class="sheet q-sheet" aria-label="Wytłumaczenie tematu">
        <div class="q-sheet-body">
          ${help.hint ? `<section class="q-hint"><b>💡 O co chodzi w tym zadaniu</b>${richText(help.hint)}</section>` : ''}
          ${help.lessons.length ? `<details class="q-lesson" ${many ? '' : 'open'}><summary>📖 Lekcja: ${esc(help.lessons[0].title)}</summary>${help.lessons.map(theoryHtml).join('')}</details>` : ''}
          <button class="btn btn-primary btn-wide" data-l="help-close">Wracam do zadania</button>
        </div>
      </dialog>`);
    const sheet = root.querySelector('.q-sheet');
    sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
    sheet.addEventListener('close', () => sheet.remove());
    sheet.showModal();
  }

  function showTheory(entry) {
    phase = 'theory';
    const { theory: l, course } = entry;
    body.innerHTML = `
      <div class="ex-meta">
        <span class="chip" style="--chip:${courseColor(course)}">${esc(course.subject)}</span>
        <span class="chip chip-soft">${entry.refresher ? '📖 Przypomnienie' : '📖 Lekcja'}</span>
      </div>
      ${entry.refresher ? '<p class="refresher-note">Dwa błędy w tym zagadnieniu. Rzuć okiem jeszcze raz, potem będzie łatwiej.</p>' : ''}
      <div class="ex" data-type="theory">${theoryHtml(l)}</div>`;
    current = { entry, started: Date.now() };
    foot.className = 'lesson-foot';
    foot.innerHTML = `<button class="btn btn-primary btn-wide" data-l="theory">${entry.refresher ? 'Jasne, wracam do zadań' : 'Rozumiem, do zadań'}</button>`;
    window.scrollTo(0, 0);
  }

  function check() {
    if (phase !== 'answer' || !current) return;
    const verdict = current.ctl.check();
    if (!verdict) return;
    grade(verdict.rating, verdict);
  }

  /** Records a result. For self-graded flashcards there is no verdict object. */
  function grade(rating, verdict = {}) {
    if (phase !== 'answer') return;
    const { entry, started } = current;
    const { item, course } = entry;
    const seconds = Math.min(90, (Date.now() - started) / 1000);
    phase = 'feedback';

    if (entry.intro) {
      // First look at a new flashcard: not graded, asked for real a bit later.
      queue.splice(Math.min(queue.length, pos + 1 + RETRY_GAP), 0, { ...entry, intro: false });
      logToday({ seconds });
      spent += seconds;
      return next();
    }

    let r = rating;
    // A correct answer that took ages is a shaky memory, not a solid one.
    if (r === 2 && !verdict.selfGraded && seconds > Math.max(25, taskCost(item) * 3)) r = 1;
    // Right after reading the explanation: good, but not yet from memory.
    const helped = current.helped && !verdict.selfGraded;
    if (r === 2 && helped) r = 1;
    const correct = r > 0;
    const first = !firstResult.has(item.id);
    spent += seconds;
    // A typed answer marked wrong may be right after all ("CHNOPS" for "CHONPS"):
    // keep what is needed to take the verdict back.
    lastMiss = !correct && verdict.typed != null
      ? { entry, first, given: verdict.typed, srs: item.srs, memory: { ...state.memory }, queued: [] }
      : null;
    if (first) {
      firstResult.set(item.id, correct);
      entryOf.set(item.id, entry);
      if (exam) examResults.push({ course, item, rating: r });
      else applyReview(course, item, r, Date.now(), verdict.guess ?? guessChance(item));
      save();
    }
    const gained = correct ? (first ? 10 : 5) : 0;
    xp += gained;
    xpEl.textContent = `${xp} XP`;
    combo = correct ? combo + 1 : 0;
    inkyReacts(correct);
    if (gained) celebrate(gained);
    logToday({ answers: 1, correct: correct ? 1 : 0, seconds, xp: gained });

    if (first && !correct && !exam) {
      const refresher = refreshAfterMisses(entry);
      lastMiss?.queued.push(...refresher);
    }
    if (correct || exam) {
      doneCount++;
    } else if (entry.attempt < MAX_RETRIES) {
      const retry = { ...entry, attempt: entry.attempt + 1 };
      queue.splice(Math.min(queue.length, pos + 1 + RETRY_GAP), 0, retry);
      lastMiss?.queued.push(retry);
    } else {
      doneCount++;
    }
    updateProgress();
    feedback(correct, { ...verdict, helped }, item, r);
    sound(correct);
  }

  /**
   * Two different tasks of one concept missed in a lesson usually means the idea itself
   * is unclear, not one fact: bring its short lesson back before the next task.
   */
  function refreshAfterMisses({ course, item }) {
    const concept = item.concept || 'Ogólne';
    const key = `${course.id}|${concept}`;
    const n = (misses.get(key) ?? 0) + 1;
    misses.set(key, n);
    if (n < REFRESH_AFTER || refreshed.has(key)) return [];
    const lessons = lessonsFor(course, concept);
    if (!lessons.length) return [];
    refreshed.add(key);
    const added = lessons.map((l) => ({ course, theory: l, refresher: true, item: { id: l.id, type: 'theory' } }));
    queue.splice(pos + 1, 0, ...added);
    return added;
  }

  /**
   * "I was right": takes back a wrong verdict on a typed answer, counts it as right and
   * accepts that answer from now on.
   */
  function acceptMine() {
    const m = lastMiss;
    if (!m || phase !== 'feedback') return;
    lastMiss = null;
    const { entry, given } = m;
    const { item, course } = entry;
    const answer = given.trim().slice(0, 100);
    // A choice task shown as type-in has no list of its own yet: harderForm reads this one.
    const accepted = (item.accept ??= []);
    if (!accepted.some((a) => normalizeAnswer(a) === normalizeAnswer(answer))) accepted.push(answer);
    if (m.first) {
      item.srs = m.srs;
      state.memory = m.memory;
      firstResult.set(item.id, true);
      if (exam) examResults.at(-1).rating = 2;
      else applyReview(course, item, 2);
      const key = `${course.id}|${item.concept || 'Ogólne'}`;
      misses.set(key, Math.max(0, (misses.get(key) ?? 1) - 1));
    }
    for (const q of m.queued) {
      const i = queue.indexOf(q, pos + 1);
      if (i > pos) queue.splice(i, 1);
      if (q.theory) refreshed.delete(`${course.id}|${item.concept || 'Ogólne'}`);
    }
    // A queued retry meant the task was not done yet.
    if (m.queued.some((q) => !q.theory)) doneCount++;
    const gained = m.first ? 10 : 5;
    xp += gained;
    xpEl.textContent = `${xp} XP`;
    logToday({ correct: 1, xp: gained });
    save();
    updateProgress();
    body.querySelector('.cloze-input')?.classList.replace('wrong', 'right');
    foot.className = 'lesson-foot fb fb-ok';
    foot.innerHTML = `
      <div class="fb-text" role="status">
        <strong>Uznane 👍</strong>
        <p class="fb-note">„${esc(answer)}” będzie odtąd zaliczane w tym zadaniu.</p>
      </div>
      <button class="btn btn-primary btn-wide" data-l="next">Dalej</button>`;
    foot.querySelector('[data-l="next"]').focus({ preventScroll: true });
  }

  function feedback(correct, verdict, item, rating = correct ? 2 : 0) {
    if (verdict.selfGraded) return next();
    const explain = item.explain ? `<p class="fb-explain">${esc(item.explain)}</p>` : '';
    const note = verdict.note ? `<p class="fb-note">${esc(verdict.note)}</p>` : '';
    const soft = !correct && verdict.soft;
    foot.className = `lesson-foot fb ${correct ? 'fb-ok' : soft ? 'fb-soft' : 'fb-bad'}`;
    foot.innerHTML = `
      <div class="fb-text" role="status">
        <strong>${soft ? 'Połączone! Poćwiczmy jeszcze raz 💪' : !correct ? 'Nie tym razem' : rating < 2 ? (verdict.note ? pickOf(ALMOST) : verdict.helped ? 'Dobrze, z podpowiedzią 💡' : 'Dobrze, ale powoli 🐢') : verdict.note ? 'Dobrze!' : pickOf(PRAISE)}</strong>
        ${!correct && !soft && verdict.solution ? `<p>Poprawnie: <b>${verdict.solution}</b></p>` : ''}
        ${note}${explain}
      </div>
      ${lastMiss ? '<button class="btn btn-ghost btn-wide btn-mine" data-l="mine">Mam dobrze, uznaj moją odpowiedź</button>' : ''}
      <button class="btn btn-primary btn-wide" data-l="next">Dalej</button>`;
    foot.querySelector('[data-l="next"]').focus({ preventScroll: true });
  }

  /** "+10" rising from the XP counter, and a badge for 3, 5, 10… right answers in a row. */
  function celebrate(gained) {
    xpEl.classList.remove('bump');
    void xpEl.offsetWidth; // restart the animation
    xpEl.classList.add('bump');
    const plus = document.createElement('span');
    plus.className = 'xp-float';
    plus.textContent = `+${gained}`;
    xpEl.append(plus);
    setTimeout(() => plus.remove(), 1000);
    if (combo >= 3 && (combo <= 5 || combo % 5 === 0)) {
      root.querySelector('.combo-badge')?.remove();
      root.insertAdjacentHTML('beforeend', `<div class="combo-badge" aria-hidden="true">🔥 ${combo} z rzędu!</div>`);
      setTimeout(() => root.querySelector('.combo-badge')?.remove(), 1600);
    }
  }

  function next() {
    lastMiss = null;
    pos++;
    show();
  }

  function updateProgress() {
    fill.style.width = `${(doneCount / Math.max(1, total)) * 100}%`;
  }

  function finish() {
    if (exam) return finishExam();
    const answered = firstResult.size;
    const right = [...firstResult.values()].filter(Boolean).length;
    const before = levelInfo(profileStats().xp);
    const bonus = answered ? 10 : 0;
    xp += bonus;
    logToday({ xp: bonus, sessions: answered ? 1 : 0 });
    record();
    syncSoon();
    const total = profileStats().xp;
    const lvl = levelInfo(total);
    const levelUp = lvl.level > before.level;
    const minutes = (Date.now() - lessonStart) / 60000;
    const accuracy = answered ? right / answered : 0;
    const s = streak();
    fill.style.width = '100%';
    root.querySelector('.lesson-top [data-l="exit"]').style.visibility = 'hidden';
    body.innerHTML = `
      <div class="done">
        <div class="done-burst" aria-hidden="true">${confetti(16)}</div>
        <div class="done-rays" aria-hidden="true"></div>
        <div class="done-inky"></div>
        <h2>${levelUp ? `Nowy poziom: ${lvl.level}!` : accuracy >= 0.9 ? 'Perfekcyjnie!' : 'Lekcja ukończona!'}</h2>
        <div class="done-stats">
          <div class="stat stat-xp"><span>XP</span><b>+<span class="count" data-to="${xp}">0</span></b></div>
          <div class="stat stat-acc"><span>Celność</span><b>${Math.round(accuracy * 100)}%</b></div>
          <div class="stat stat-time"><span>Czas</span><b>${formatMinutes(Math.max(1, minutes))}</b></div>
        </div>
        <div class="done-level">
          <div class="done-level-row"><b>Poziom ${lvl.level}</b><span class="muted small">${total - lvl.from} / ${lvl.to - lvl.from} XP</span></div>
          <div class="level-bar"><i style="width:${Math.round((levelUp ? 0 : before.progress) * 100)}%" data-to="${Math.round(lvl.progress * 100)}"></i></div>
        </div>
        <p class="done-streak">🔥 ${s} ${s === 1 ? 'dzień' : 'dni'} z rzędu</p>
      </div>`;
    animateDone(body);
    // Inky cheers at the end, a flame put out first if one is burning.
    hidePop();
    inky?.destroy();
    const cheer = accuracy >= 0.8 || levelUp ? 'excited' : 'right';
    const done = mountInky(body.querySelector('.done-inky'), { idle: false, preload: [cheer] });
    done.play(cheer, () => done.idle());
    foot.className = 'lesson-foot';
    foot.innerHTML = `
      <button class="btn btn-ghost" data-l="home">Wyjdź</button>
      <button class="btn btn-primary" data-l="again">Jeszcze jedna 🔥</button>`;
    foot.querySelector('[data-l="again"]').focus();
  }

  function sound(ok) {
    if (!state.settings.sound) return;
    try {
      const ctx = (sound.ctx ||= new AudioContext());
      const notes = ok ? [660, 880] : [220, 180];
      notes.forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = f;
        o.type = ok ? 'sine' : 'triangle';
        const t = ctx.currentTime + i * 0.09;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.15, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        o.connect(g).connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.18);
      });
    } catch { /* audio is optional */ }
    if (!ok) navigator.vibrate?.(60);
  }

  updateProgress();
  show();
}

// ---------------------------------------------------------------------------
// Exercise types. Each: render(item) -> html, bind(el, item, api) -> { check() }.
// check() returns { rating, solution?, note? } or null if nothing is selected.

const pickable = (el, sel, api, { multi = false } = {}) => {
  el.addEventListener('click', (e) => {
    const b = e.target.closest(sel);
    if (!b || b.disabled) return;
    if (!multi) el.querySelectorAll(sel).forEach((x) => x.classList.toggle('picked', x === b));
    api.ready(true);
  });
};

/** Lesson text: escaped, then **bold** and paragraphs. */
const richText = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').split(/\n+/).filter(Boolean).map((p) => `<p>${p}</p>`).join('');

export function theoryHtml(l) {
  return `
    <article class="theory">
      <p class="ex-kicker">${esc(l.concept)}</p>
      <h2>${esc(l.title)}</h2>
      ${richText(l.text)}
      ${l.diagram ? diagramHtml(l.diagram) : ''}
      ${l.points?.length ? `<div class="theory-points"><b>Zapamiętaj</b><ul>${l.points.map((p) => `<li>${richText(p).replace(/^<p>|<\/p>$/g, '')}</li>`).join('')}</ul></div>` : ''}
      ${l.example ? `<div class="theory-example"><b>Przykład</b>${richText(l.example)}</div>` : ''}
    </article>`;
}

const EXERCISES = {
  intro: {
    render: (it) => `
      <p class="ex-kicker">Nowa fiszka — zapamiętaj</p>
      <div class="card card-intro"><div class="card-front">${esc(it.q)}</div><hr><div class="card-back">${esc(it.answer)}</div></div>
      ${it.explain ? `<p class="hint">💡 ${esc(it.explain)}</p>` : ''}`,
    bind: () => ({ check: () => null }),
    footer: () => `<button class="btn btn-primary btn-wide" data-l="rate:2">Zapamiętane, dalej</button>`,
  },

  flashcard: {
    render: (it) => `
      <p class="ex-kicker">Przypomnij sobie odpowiedź</p>
      <div class="card"><div class="card-front">${esc(it.q)}</div><div class="card-back" hidden>${esc(it.answer)}</div></div>
      <label class="recall">
        <span class="muted small">Wpisz, co pamiętasz (możesz pominąć)</span>
        <textarea class="recall-input" rows="2" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Twoja odpowiedź"></textarea>
      </label>`,
    bind(el, it, api) {
      const input = el.querySelector('.recall-input');
      const button = () => el.closest('.lesson').querySelector('.lesson-foot [data-l="check"]');
      input.addEventListener('input', () => {
        const b = button();
        if (b) b.textContent = input.value.trim() ? 'Sprawdź' : 'Pokaż odpowiedź';
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && input.value.trim()) {
          e.preventDefault();
          e.stopPropagation();
          api.submit();
        }
      });
      return {
        check() {
          const typed = input.value.trim();
          const back = el.querySelector('.card-back');
          back.hidden = false;
          el.querySelector('.card').classList.add('flipped');
          if (typed) {
            // What the student wrote next to the answer, with the answer's words they got marked.
            const { html, hit, of } = markRecalled(it.answer, typed);
            back.innerHTML = html;
            input.closest('.recall').outerHTML = `
              <div class="recall-mine"><span class="muted small">Twoja odpowiedź</span><p>${esc(typed)}</p>
              ${of ? `<p class="muted small">Trafione ważne słowa: <b>${hit} z ${of}</b></p>` : ''}</div>`;
          } else {
            input.closest('.recall').remove();
          }
          const foot = el.closest('.lesson').querySelector('.lesson-foot');
          foot.innerHTML = `
            <p class="foot-hint">${typed ? 'Porównaj i oceń uczciwie:' : 'Jak poszło?'}</p>
            <div class="rate">
              <button class="btn btn-bad" data-l="rate:0">Nie wiedziałem</button>
              <button class="btn btn-ghost" data-l="rate:1">Z trudem</button>
              <button class="btn btn-ok" data-l="rate:2">Wiedziałem</button>
            </div>`;
          return null;
        },
      };
    },
    // Self-graded: reveal first, then the rating buttons call grade() directly.
    footer: () => `<button class="btn btn-primary btn-wide" data-l="check">Pokaż odpowiedź</button>`,
  },

  // A flashcard answered by picking its answer among other cards' answers.
  'flash-pick': {
    render: (it) => `<p class="ex-kicker">Wybierz poprawną odpowiedź</p><h3 class="ex-q">${esc(it.q)}</h3><div class="options options-long"></div>`,
    bind(el, it, api) {
      return pickOne(el, it, api);
    },
  },

  choice: {
    render(it) {
      return `<p class="ex-kicker">Wybierz poprawną odpowiedź</p><h3 class="ex-q">${esc(it.q)}</h3><div class="options"></div>`;
    },
    bind(el, it, api) {
      return pickOne(el, it, api);
    },
  },

  truefalse: {
    render: (it) => `
      <p class="ex-kicker">Prawda czy fałsz?</p><h3 class="ex-q">${esc(it.q)}</h3>
      <div class="options options-row">
        <button class="option" data-v="true"><kbd>1</kbd>Prawda</button>
        <button class="option" data-v="false"><kbd>2</kbd>Fałsz</button>
      </div>`,
    bind(el, it, api) {
      pickable(el, '.option', api);
      keyPick(el, '.option', api);
      return {
        check() {
          const picked = el.querySelector('.option.picked');
          if (!picked) return null;
          const ok = (picked.dataset.v === 'true') === it.answer;
          lock(el, '.option', (b) => ((b.dataset.v === 'true') === it.answer ? 'right' : b === picked ? 'wrong' : ''));
          return { rating: ok ? 2 : 0, solution: it.answer ? 'Prawda' : 'Fałsz' };
        },
      };
    },
  },

  cloze: {
    render(it) {
      const gap = it.q.indexOf('___');
      const before = it.q.slice(0, gap);
      const after = it.q.slice(gap + 3);
      return `<p class="ex-kicker">Uzupełnij lukę</p>
        <p class="cloze">${esc(before)}<input class="cloze-input${it.math ? ' math-input' : ''}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${it.math ? 'Wyrażenie' : 'Brakujące słowo'}" autofocus>${esc(after)}</p>
        ${it.math ? `<div class="math-keys" aria-label="Symbole">${MATH_KEYS.map((k) => `<button type="button" class="math-key" data-k="${k}">${k}</button>`).join('')}</div>` : ''}`;
    },
    bind(el, it, api) {
      const input = el.querySelector('input');
      input.size = Math.max(6, ...it.accept.map((a) => a.length + 1));
      input.addEventListener('input', () => api.ready(input.value.trim().length > 0));
      // Symbols a phone keyboard hides: put at the caret, keyboard stays where it was.
      el.querySelectorAll('.math-key').forEach((b) => b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const at = input.selectionStart ?? input.value.length;
        input.value = input.value.slice(0, at) + b.dataset.k + input.value.slice(input.selectionEnd ?? at);
        input.focus();
        input.setSelectionRange(at + b.dataset.k.length, at + b.dataset.k.length);
        input.dispatchEvent(new Event('input'));
      }));
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && input.value.trim()) {
          e.preventDefault();
          e.stopPropagation();
          api.submit();
        }
      });
      return {
        check() {
          const given = input.value;
          if (!given.trim()) return null;
          const verdict = it.math ? gradeExpression(given, it.accept) : gradeTyped(given, it.accept);
          input.disabled = true;
          input.classList.add(verdict.rating > 0 ? 'right' : 'wrong');
          return { ...verdict, typed: given, solution: esc(it.accept[0]) };
        },
      };
    },
  },

  // A choice task the student already knows: now the answer is typed, not picked.
  'type-in': {
    render: (it) => `<p class="ex-kicker">Umiesz to? Wpisz odpowiedź ✍️</p><h3 class="ex-q">${esc(it.q)}</h3>
      <input class="cloze-input type-in" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Twoja odpowiedź" placeholder="Twoja odpowiedź" autofocus>`,
    bind(el, it, api) {
      const input = el.querySelector('input');
      input.addEventListener('input', () => api.ready(input.value.trim().length > 0));
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && input.value.trim()) {
          e.preventDefault();
          e.stopPropagation();
          api.submit();
        }
      });
      return {
        check() {
          const given = input.value;
          if (!given.trim()) return null;
          const verdict = gradeTyped(given, it.accept);
          input.disabled = true;
          input.classList.add(verdict.rating > 0 ? 'right' : 'wrong');
          // Typed, so nothing to guess: counts in full.
          return { ...verdict, typed: given, solution: esc(it.accept[0]), guess: 0 };
        },
      };
    },
  },

  // A new cloze, the first time: the missing word picked from a few, typed later on.
  'cloze-bank': {
    render(it) {
      const gap = it.q.indexOf('___');
      return `<p class="ex-kicker">Wybierz brakujące słowo</p>
        <p class="cloze">${esc(it.q.slice(0, gap))}<span class="gap" aria-label="luka">?</span>${esc(it.q.slice(gap + 3))}</p>
        <div class="options options-row bank"></div>`;
    },
    bind(el, it, api) {
      const ctl = pickOne(el, it, api, '.bank');
      el.addEventListener('click', (e) => {
        const b = e.target.closest('.option');
        if (b && !b.disabled) el.querySelector('.gap').textContent = it.options[b.dataset.i];
      });
      return ctl;
    },
  },

  multi: {
    render: (it) => `<p class="ex-kicker">Zaznacz wszystkie poprawne</p><h3 class="ex-q">${esc(it.q)}</h3><div class="options"></div>`,
    bind(el, it, api) {
      const order = shuffle(it.options.map((_, i) => i));
      el.querySelector('.options').innerHTML = order
        .map((i) => `<button class="option option-check" data-i="${i}" aria-pressed="false">${esc(it.options[i])}</button>`)
        .join('');
      el.addEventListener('click', (e) => {
        const b = e.target.closest('.option');
        if (!b || b.disabled) return;
        b.classList.toggle('picked');
        b.setAttribute('aria-pressed', b.classList.contains('picked'));
        api.ready(!!el.querySelector('.option.picked'));
      });
      return {
        check() {
          const picked = new Set([...el.querySelectorAll('.option.picked')].map((b) => Number(b.dataset.i)));
          if (!picked.size) return null;
          const right = new Set(it.answers);
          const wrong = [...picked].filter((i) => !right.has(i)).length + it.answers.filter((i) => !picked.has(i)).length;
          lock(el, '.option', (b) => {
            const i = Number(b.dataset.i);
            return right.has(i) ? (picked.has(i) ? 'right' : 'missed') : picked.has(i) ? 'wrong' : '';
          });
          return {
            rating: wrong === 0 ? 2 : wrong === 1 && it.options.length >= 5 ? 1 : 0,
            note: wrong ? `Pomyłki: ${wrong}` : '',
            solution: it.answers.map((i) => esc(it.options[i])).join(', '),
          };
        },
      };
    },
  },

  // Groups: drag a tile into a group (mouse or finger), or pick it and tap the group / press 1–4.
  sort: {
    render: (it) => `
      <p class="ex-kicker">${esc(it.q)}</p>
      <div class="sort-groups">${it.groups.map((g, gi) => `
        <div class="sort-group" data-g="${gi}"><button class="sort-name" data-g="${gi}"><kbd>${gi + 1}</kbd>${esc(g.name)}</button><div class="sort-items"></div></div>`).join('')}
      </div>
      <div class="sort-pool"></div>`,
    bind(el, it, api) {
      const pool = el.querySelector('.sort-pool');
      const groups = [...el.querySelectorAll('.sort-group')];
      const hint = () => document.querySelector('.foot-hint');
      const all = shuffle(it.groups.flatMap((g, gi) => g.items.map((t) => [t, gi])));
      pool.innerHTML = all.map(([t, gi]) => `<button class="tile" data-g="${gi}">${esc(t)}</button>`).join('');
      let picked = null;
      let done = false;
      const pick = (tile) => {
        picked?.classList.remove('picked');
        picked = tile;
        picked?.classList.add('picked');
        el.classList.toggle('sorting', !!picked);
        const h = hint();
        if (h) h.innerHTML = picked ? `<b>${esc(picked.textContent)}</b> → stuknij grupę albo przeciągnij${matchMedia('(hover: hover)').matches ? ` (klawisze 1–${groups.length})` : ''}` : 'Gotowe? Sprawdź. Stuknij element w grupie, żeby go cofnąć.';
      };
      const place = (tile, group) => {
        if (group) group.querySelector('.sort-items').append(tile);
        else pool.append(tile);
        tile.classList.remove('picked');
        if (picked === tile) picked = null;
        pick(group ? picked ?? pool.firstElementChild : tile);
        api.ready(!pool.children.length);
      };
      el.addEventListener('click', (e) => {
        if (done || dragged) return;
        const tile = e.target.closest('.tile');
        const group = e.target.closest('.sort-group');
        if (tile && tile.parentElement === pool) return pick(tile === picked ? null : tile);
        if (tile && !picked) return place(tile, null); // a sorted one, with nothing to place, goes back
        if (group && picked) place(picked, group);
      });

      // Drag and drop with pointer events: works the same for a mouse and a finger.
      let drag = null;
      let dragged = false;
      const groupAt = (x, y) => document.elementFromPoint(x, y)?.closest('.sort-group, .sort-pool');
      el.addEventListener('pointerdown', (e) => {
        const tile = e.target.closest('.tile');
        if (done || !tile || e.button > 0) return;
        drag = { tile, x: e.clientX, y: e.clientY, ghost: null, id: e.pointerId };
        dragged = false;
      });
      const move = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (!drag.ghost) {
          if (Math.hypot(dx, dy) < 8) return;
          const r = drag.tile.getBoundingClientRect();
          drag.ghost = drag.tile.cloneNode(true);
          drag.ghost.classList.add('sort-ghost');
          Object.assign(drag.ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px` });
          document.body.append(drag.ghost);
          drag.tile.classList.add('dragging');
          el.classList.add('sorting');
        }
        e.preventDefault();
        drag.ghost.style.translate = `${dx}px ${dy}px`;
        const over = groupAt(e.clientX, e.clientY);
        groups.forEach((g) => g.classList.toggle('over', g === over));
      };
      const drop = (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const { tile, ghost } = drag;
        drag = null;
        groups.forEach((g) => g.classList.remove('over'));
        if (!ghost) return;
        dragged = true;
        setTimeout(() => { dragged = false; }); // swallow the click that ends the drag
        ghost.remove();
        tile.classList.remove('dragging');
        const over = e.type === 'pointerup' && groupAt(e.clientX, e.clientY);
        if (over?.classList.contains('sort-group')) place(tile, over);
        else if (over === pool && tile.parentElement !== pool) place(tile, null);
        else pick(picked);
      };
      const touchMove = (e) => drag?.ghost && e.cancelable && e.preventDefault(); // no page scroll while dragging
      const keys = (e) => {
        const n = Number(e.key);
        if (!done && picked && n >= 1 && n <= groups.length) place(picked, groups[n - 1]);
      };
      document.addEventListener('pointermove', move, { passive: false });
      document.addEventListener('pointerup', drop);
      document.addEventListener('pointercancel', drop);
      document.addEventListener('touchmove', touchMove, { passive: false });
      document.addEventListener('keydown', keys);
      const gone = new MutationObserver(() => {
        if (el.isConnected) return;
        gone.disconnect();
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', drop);
        document.removeEventListener('pointercancel', drop);
        document.removeEventListener('touchmove', touchMove);
        document.removeEventListener('keydown', keys);
        document.querySelector('.sort-ghost')?.remove();
      });
      gone.observe(document.body, { childList: true, subtree: true });
      queueMicrotask(() => pick(pool.firstElementChild));
      return {
        check() {
          if (pool.children.length) return null;
          done = true;
          pick(null);
          const h = hint();
          if (h) h.textContent = '';
          let wrong = 0;
          for (const t of el.querySelectorAll('.sort-items .tile')) {
            const ok = t.dataset.g === t.closest('.sort-group').dataset.g;
            if (!ok) wrong++;
            t.disabled = true;
            t.classList.add(ok ? 'right' : 'wrong');
          }
          return {
            rating: wrong === 0 ? 2 : wrong === 1 ? 1 : 0,
            note: wrong ? `Źle przydzielone: ${wrong}` : '',
            solution: it.groups.map((g) => `<b>${esc(g.name)}:</b> ${g.items.map(esc).join(', ')}`).join('<br>'),
          };
        },
      };
    },
    footer: () => `<p class="foot-hint">Przeciągnij element do grupy albo stuknij element, a potem grupę.</p><button class="btn btn-primary btn-wide" data-l="check" disabled>Sprawdź</button>`,
  },

  // The wrong part can be a few words: then all of them are to be marked.
  error: {
    render(it) {
      const [from, to] = errorSpan(it);
      const words = it.q.split(/\s+/);
      const n = Math.max(1, to - from);
      return `<p class="ex-kicker">${n > 1 ? `Znajdź błąd: zaznacz ${n} ${plural(n, 'słowo', 'słowa', 'słów')}` : 'Znajdź błąd i stuknij go'}</p>
        <p class="error-text">${words.map((w, i) => `<button class="word" data-i="${i}" data-bad="${i >= from && i < to ? 1 : 0}">${esc(w)}</button>`).join(' ')}</p>`;
    },
    bind(el, it, api) {
      const [from, to] = errorSpan(it);
      const n = Math.max(1, to - from);
      let marks = 0;
      if (n === 1) pickable(el, '.word', api);
      else {
        el.addEventListener('click', (e) => {
          const w = e.target.closest('.word');
          if (!w || w.disabled) return;
          const on = !w.classList.contains('picked');
          // Never more marked than the error has words: the oldest mark gives way.
          const marked = [...el.querySelectorAll('.word.picked')];
          if (on && marked.length >= n) marked.sort((a, b) => a.dataset.t - b.dataset.t)[0].classList.remove('picked');
          w.classList.toggle('picked', on);
          w.dataset.t = ++marks;
          api.ready(!!el.querySelector('.word.picked'));
        });
      }
      return {
        check() {
          const picked = [...el.querySelectorAll('.word.picked')];
          if (!picked.length) return null;
          const hits = picked.filter((b) => b.dataset.bad === '1').length;
          const ok = hits === n && picked.length === n;
          lock(el, '.word', (b) => (b.dataset.bad === '1' ? 'wrong-word' : picked.includes(b) ? 'miss' : ''));
          return {
            rating: ok ? 2 : 0,
            note: ok ? `Poprawnie: ${it.wrong} → ${it.fix}` : n > 1 && hits ? `Trafione słowa: ${hits} z ${n}` : '',
            solution: `<s>${esc(it.wrong)}</s> → ${esc(it.fix)}`,
          };
        },
      };
    },
  },

  match: {
    render: (it) => `<p class="ex-kicker">Połącz w pary 🔗</p>${it.q ? `<h3 class="ex-q">${esc(it.q)}</h3>` : ''}<p class="match-how">Stuknij coś z lewej, potem pasującą rzecz z prawej.</p><div class="match"><svg class="match-lines" aria-hidden="true"></svg><div class="match-col" data-side="l"></div><div class="match-col" data-side="r"></div></div>`,
    bind(el, it, api) {
      const left = shuffle(it.pairs.map((p, i) => [p[0], i]));
      const right = shuffle(it.pairs.map((p, i) => [p[1], i]));
      el.querySelector('[data-side="l"]').innerHTML = left.map(([t, i]) => `<button class="tile" data-i="${i}">${esc(t)}</button>`).join('');
      el.querySelector('[data-side="r"]').innerHTML = right.map(([t, i]) => `<button class="tile" data-i="${i}">${esc(t)}</button>`).join('');
      let sel = { l: null, r: null };
      let mistakes = 0;
      let matched = 0;
      const lines = drawLines(el.querySelector('.match'));
      el.addEventListener('click', (e) => {
        const tile = e.target.closest('.tile');
        if (!tile || tile.disabled) return;
        const side = tile.parentElement.dataset.side;
        sel[side]?.classList.remove('picked');
        sel[side] = sel[side] === tile ? null : tile;
        sel[side]?.classList.add('picked');
        if (!sel.l || !sel.r) return;
        const { l, r } = sel;
        sel = { l: null, r: null };
        // Compare by text, not position: "NaCl → Jonowe" and "MgO → Jonowe" share a tile text,
        // and either "Jonowe" tile is a right answer for both.
        if (sameAnswer(it.pairs[l.dataset.i][1], it.pairs[r.dataset.i][1])) {
          const color = `var(--c${(matched % 8) + 1})`;
          for (const t of [l, r]) {
            t.classList.remove('picked');
            t.classList.add('right', 'paired');
            t.style.setProperty('--pc', color);
            t.disabled = true;
          }
          lines.add(l, r, color);
          if (++matched === it.pairs.length) api.submit();
        } else {
          mistakes++;
          for (const t of [l, r]) {
            t.classList.remove('picked');
            t.classList.add('shake');
            setTimeout(() => t.classList.remove('shake'), 400);
          }
          navigator.vibrate?.(40);
        }
      });
      return {
        check() {
          if (matched < it.pairs.length) return null;
          return {
            // Every pair ends up joined, so this is never shown as plain wrong: a few slips
            // make it "hard", guessing through most pairs brings it back like a miss.
            rating: mistakes === 0 ? 2 : mistakes < it.pairs.length ? 1 : 0,
            soft: true,
            note: mistakes ? `Pomyłki: ${mistakes}${mistakes < it.pairs.length ? '' : ' – zadanie wróci jeszcze w tej lekcji'}` : '',
            solution: it.pairs.map(([a, b]) => `${esc(a)} → ${esc(b)}`).join('<br>'),
          };
        },
      };
    },
    footer: () => `<p class="foot-hint">Stuknij element po lewej, potem pasujący po prawej.</p>`,
  },

  order: {
    render: (it) => `<p class="ex-kicker">${esc(it.q)}</p><ol class="order-answer" aria-label="Twoja kolejność"></ol><div class="order-pool"></div>`,
    bind(el, it, api) {
      const pool = el.querySelector('.order-pool');
      const ans = el.querySelector('.order-answer');
      let mixed = shuffle(it.sequence.map((t, i) => [t, i]));
      // Never present the solution already in order.
      if (mixed.every(([, i], k) => i === k)) mixed = [...mixed.slice(1), mixed[0]];
      pool.innerHTML = mixed.map(([t, i]) => `<button class="tile" data-i="${i}">${esc(t)}</button>`).join('');
      el.addEventListener('click', (e) => {
        const tile = e.target.closest('.tile');
        if (!tile || tile.disabled) return;
        if (tile.parentElement === pool) {
          const li = document.createElement('li');
          li.append(tile);
          ans.append(li);
        } else {
          const li = tile.parentElement;
          pool.append(tile);
          li.remove();
        }
        api.ready(pool.children.length === 0);
      });
      return {
        check() {
          if (pool.children.length) return null;
          const tiles = [...ans.querySelectorAll('.tile')];
          const ok = tiles.every((t, k) => Number(t.dataset.i) === k);
          tiles.forEach((t, k) => {
            t.disabled = true;
            t.classList.add(Number(t.dataset.i) === k ? 'right' : 'wrong');
          });
          return { rating: ok ? 2 : 0, solution: it.sequence.map((s, k) => `${k + 1}. ${esc(s)}`).join('<br>') };
        },
      };
    },
  },
};

/** One right option among several (choice, and the easier forms of other tasks). */
function pickOne(el, it, api, sel = '.options') {
  const order = shuffle(it.options.map((_, i) => i));
  el.querySelector(sel).innerHTML = order
    .map((i, k) => `<button class="option" data-i="${i}"><kbd>${k + 1}</kbd>${esc(it.options[i])}</button>`)
    .join('');
  pickable(el, '.option', api);
  keyPick(el, '.option', api);
  return {
    check() {
      const picked = el.querySelector('.option.picked');
      if (!picked) return null;
      const ok = Number(picked.dataset.i) === it.answer;
      lock(el, '.option', (b) => (Number(b.dataset.i) === it.answer ? 'right' : b === picked ? 'wrong' : ''));
      return { rating: ok ? 2 : 0, solution: esc(it.options[it.answer]), ...(it.guess != null && { guess: it.guess }) };
    },
  };
}

/**
 * Other answers of the same kind in a course, for wrong options: the same concept first,
 * never one that would also be right.
 */
export function distractors(course, item, valueOf, exclude) {
  const bad = new Set(exclude.map(normalizeAnswer));
  const seen = new Set();
  const same = [];
  const rest = [];
  for (const x of course.items) {
    const v = x.id === item.id ? null : valueOf(x);
    const k = v && normalizeAnswer(v);
    if (!k || bad.has(k) || seen.has(k)) continue;
    seen.add(k);
    ((x.concept || '') === (item.concept || '') ? same : rest).push(v);
  }
  return [...shuffle(same), ...shuffle(rest)];
}

/** A task as one right answer among `others`, marked with how guessable that is. */
export function asChoice(item, type, right, others, n = 4) {
  const options = shuffle([right, ...others.slice(0, n - 1)]);
  return { ...item, type, options, answer: options.indexOf(right), guess: 1 / options.length };
}

/**
 * Variety that also eases the start: a new cloze is first met with the word to pick, not
 * to type; every other review of a flashcard asks to pick its answer instead of self-rating.
 * Both count as weaker evidence, by their chance of guessing.
 */
const MATH_KEYS = ['²', '³', '√', '∛', '(', ')', '−', '/'];

function easierForm({ item, course, attempt }) {
  if (attempt) return null;
  if (knows(item)) return harderForm(item);
  if (item.type === 'cloze' && !item.srs && !item.math) {
    const others = distractors(course, item, (x) => (x.type === 'cloze' ? x.accept[0] : null), item.accept);
    if (others.length >= 2) return asChoice(item, 'cloze-bank', item.accept[0], others);
  }
  if (item.type === 'flashcard' && item.srs && item.srs.reps % 2 === 1) {
    const others = distractors(course, item, (x) => (x.type === 'flashcard' ? x.answer : null), [item.answer]);
    if (others.length >= 3) return asChoice(item, 'flash-pick', item.answer, others);
  }
  return null;
}

/**
 * Known by the app's reckoning: right a few times, memory holding for over a day. Picking
 * from a list is not the same as knowing, so from then on such a task asks to type.
 */
export const knows = (item) => Boolean(item.srs && !item.srs.skipped && item.srs.reps >= 2 && item.srs.S >= 1.2);
// Only answers that can be typed on a phone keyboard: no subscripts, units like m³, symbols.
const typeable = (a) => typeof a === 'string' && a.length <= 40 && a.trim().split(/\s+/).length <= 5 && !/[^\p{L}\p{Nd}\s,.\-–()%/']/u.test(a);

/** A known choice task, with the answer to type instead of pick. */
export function harderForm(item) {
  if (item.type !== 'choice') return null;
  const right = item.options?.[item.answer];
  if (!typeable(right)) return null;
  return { ...item, type: 'type-in', accept: [right, ...(item.accept ?? [])] };
}

const STOPWORDS = new Set(['oraz', 'albo', 'jest', 'które', 'który', 'która', 'przez', 'tylko', 'jako', 'jego', 'jej', 'ich', 'tego', 'tych', 'się', 'może', 'można', 'gdy', 'kiedy', 'czyli', 'także', 'również', 'bardzo']);
const wordKey = (w) => stripDiacritics(normalizeAnswer(w));
const commonPrefix = (a, b) => {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
};
// Polish inflects: "węgiel" and "węgla", "tlen" and "tlenu" are the same word here.
const sameWord = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && commonPrefix(a, b) >= Math.max(3, Math.min(a.length, b.length) - 2));

/** The answer with the important words the student recalled marked, and how many. */
export function markRecalled(answer, typed) {
  const mine = typed.split(/[^\p{L}\p{N}]+/u).map(wordKey).filter(Boolean);
  let hit = 0;
  let of = 0;
  const html = answer.split(/([\p{L}\p{N}]+)/u).map((part, i) => {
    if (i % 2 === 0) return esc(part);
    const w = wordKey(part);
    // Long words, numbers and symbols like "C", "Na" or "DNA" carry the meaning.
    const important = (w.length >= 4 && !STOPWORDS.has(w)) || /^\d+$/.test(part) || /^[A-Z][a-z]?$|^[A-Z]{2,}$/.test(part);
    if (!important) return esc(part);
    of++;
    if (!mine.some((m) => sameWord(m, w))) return esc(part);
    hit++;
    return `<mark>${esc(part)}</mark>`;
  }).join('');
  return { html, hit, of };
}

/** Word positions [from, to) of the mistake in a find-the-error task. */
export function errorSpan(it) {
  const clean = (w) => normalizeAnswer(w);
  const words = it.q.split(/\s+/).map(clean);
  const bad = it.wrong.split(/\s+/).map(clean);
  for (let i = 0; i + bad.length <= words.length; i++) {
    if (bad.every((b, k) => words[i + k] === b)) return [i, i + bad.length];
  }
  return [-1, -1];
}

/**
 * Lines between matched tiles of a pairs task, drawn in an SVG over the two columns and
 * redrawn when the layout changes (rotation, text wrapping).
 */
function drawLines(box) {
  const svg = box.querySelector('.match-lines');
  const pairs = [];
  const redraw = () => {
    const at = box.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${at.width} ${at.height}`);
    svg.innerHTML = pairs.map(({ l, r, color }) => {
      const a = l.getBoundingClientRect();
      const b = r.getBoundingClientRect();
      const x1 = a.right - at.left;
      const y1 = a.top + a.height / 2 - at.top;
      const x2 = b.left - at.left;
      const y2 = b.top + b.height / 2 - at.top;
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}"/><circle cx="${x1}" cy="${y1}" r="4" fill="${color}"/><circle cx="${x2}" cy="${y2}" r="4" fill="${color}"/>`;
    }).join('');
  };
  const watch = new ResizeObserver(() => (box.isConnected ? redraw() : watch.disconnect()));
  watch.observe(box);
  return {
    add(l, r, color) {
      pairs.push({ l, r, color });
      redraw();
    },
  };
}

function lock(el, sel, cls) {
  el.querySelectorAll(sel).forEach((b) => {
    b.disabled = true;
    const c = cls(b);
    if (c) b.classList.add(c);
  });
}

/** Number keys pick options (desktop convenience). Removed automatically with the element. */
function keyPick(el, sel, api) {
  const handler = (e) => {
    if (!el.isConnected) return document.removeEventListener('keydown', handler);
    const n = Number(e.key);
    const opts = el.querySelectorAll(sel);
    if (n >= 1 && n <= opts.length && !opts[n - 1].disabled) {
      opts.forEach((o, k) => o.classList.toggle('picked', k === n - 1));
      api.ready(true);
    }
  };
  document.addEventListener('keydown', handler);
}

const sameAnswer = (a, b) => normalizeAnswer(a) === normalizeAnswer(b);

/** "12,5", "12.5 m", "≈ 12.50" as 12.5; null when it is not a number (maybe with a unit). */
export function numberOf(s) {
  const m = String(s ?? '').trim().replace(/^[≈~=]\s*/, '').replace(/\s+/g, '').match(/^([−-]?\d+(?:[.,]\d+)?)(?:[a-zA-Z°%/²³·µ]*[a-zA-Z°%/²³µ])?$/);
  return m ? Number(m[1].replace(',', '.').replace('−', '-')) : null;
}

export function gradeTyped(given, accepted) {
  // A number is right when it is close to the expected value (rounding allowed), never by
  // a near spelling: "125" is not "12,5", and "21" is not "12".
  const want = accepted.map(numberOf).filter((n) => n !== null);
  if (want.length && want.length === accepted.length) {
    const got = numberOf(given);
    if (got === null) return { rating: 0 };
    return { rating: want.some((w) => Math.abs(got - w) <= Math.max(Math.abs(w) * 0.015, 0.011)) ? 2 : 0 };
  }
  const g = normalizeAnswer(given);
  const gLoose = stripDiacritics(g);
  let best = { rating: 0 };
  for (const a of accepted) {
    const n = normalizeAnswer(a);
    if (g === n) return { rating: 2 };
    if (gLoose === stripDiacritics(n)) best = { rating: 2, note: `Uważaj na polskie znaki: ${a}` };
    else if (best.rating === 0) {
      const dist = levenshtein(gLoose, stripDiacritics(n));
      const allowed = n.length >= 8 ? 2 : n.length >= 4 ? 1 : 0;
      if (dist <= allowed) best = { rating: 1, note: `Prawie! Poprawna pisownia: ${a}` };
    }
  }
  return best;
}

export function confetti(n) {
  return Array.from({ length: n }, (_, i) => {
    const angle = (i / n) * Math.PI * 2;
    const dist = 90 + Math.random() * 70;
    return `<i style="--dx:${Math.round(Math.cos(angle) * dist)}px;--dy:${Math.round(Math.sin(angle) * dist)}px"></i>`;
  }).join('');
}

/** XP count-up and level bar fill on the summary screen. */
function animateDone(root) {
  const counter = root.querySelector('.count');
  const target = Number(counter.dataset.to);
  const start = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - start) / 700);
    counter.textContent = String(Math.round(target * (1 - (1 - k) ** 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  const bar = root.querySelector('.level-bar i'); // not on the placement test result
  if (bar) setTimeout(() => { bar.style.width = `${bar.dataset.to}%`; }, 250);
}
