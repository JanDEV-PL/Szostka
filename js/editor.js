// Editing a test's tasks: the list grouped by concept, renaming (and merging) concepts,
// and a form to fix or write a single task by hand.

import { save, getCourse, lessonsFor } from './store.js';
import { TYPE_NAMES, validateTask, validateLesson } from './tasks.js';
import { render, go, route, topbar, toast, ask } from './ui.js';
import { esc, $, $$, uid, plural } from './util.js';

export const editorRoutes = [
  [/^#\/c\/([\w-]+)\/tasks$/, viewTaskList],
  [/^#\/c\/([\w-]+)\/t\/([\w-]+)$/, viewTaskForm],
  [/^#\/c\/([\w-]+)\/lesson\/([\w-]+)$/, viewLessonForm],
];

const GENERAL = 'Ogólne';
const conceptOf = (it) => it.concept || GENERAL;

/** The part of a task that decides what counts as right; changing it makes the task new again. */
const KEY_FIELDS = {
  flashcard: ['answer'], choice: ['options', 'answer'], truefalse: ['answer'], cloze: ['q', 'accept'], match: ['pairs'], order: ['sequence'],
  multi: ['options', 'answers'], sort: ['groups'], error: ['q', 'wrong', 'fix'],
};
const answerKey = (it) => JSON.stringify([it.type, ...KEY_FIELDS[it.type].map((f) => it[f])]);

function summary(it) {
  return {
    flashcard: () => it.answer,
    choice: () => it.options[it.answer],
    truefalse: () => (it.answer ? 'Prawda' : 'Fałsz'),
    cloze: () => it.accept.join(' / '),
    match: () => it.pairs.map((p) => p.join(' → ')).join('; '),
    order: () => it.sequence.join(' → '),
    multi: () => it.answers.map((i) => it.options[i]).join(', '),
    sort: () => it.groups.map((g) => `${g.name}: ${g.items.join(', ')}`).join('; '),
    error: () => `${it.wrong} → ${it.fix}`,
  }[it.type]?.() ?? '';
}

// ---------------------------------------------------------------------------
// Task list

function viewTaskList(id) {
  const c = getCourse(id);
  if (!c) return go('#/');
  const groups = new Map();
  for (const it of c.items) {
    const k = conceptOf(it);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  }
  const small = [...groups.values()].filter((g) => g.length < 3).length;
  const names = [...groups.keys()];

  render(`
    ${topbar(`${esc(c.subject)}: zadania`, `#/c/${c.id}`)}
    <main class="page">
      <section class="card-box">
        <p class="small">Stuknij zadanie, żeby je poprawić. ✏️ przy zagadnieniu zmienia jego nazwę. Wpisz nazwę innego zagadnienia, a oba się połączą.</p>
        ${small > 3 ? `<p class="warn small">${small} ${plural(small, 'zagadnienie ma', 'zagadnienia mają', 'zagadnień ma')} mniej niż 3 zadania. Połącz podobne, a ścieżka nauki będzie krótsza i czytelniejsza.</p>` : ''}
        <a class="btn btn-primary btn-wide" href="#/c/${c.id}/t/new">➕ Napisz własne zadanie</a>
      </section>
      ${[...groups].map(([name, items]) => `
        <section class="concept-group">
          <div class="concept-head">
            <h2 class="section">${esc(name)} <span class="muted small">${items.length}</span></h2>
            <button class="icon-btn" data-act="rename:${esc(name)}" aria-label="Zmień nazwę zagadnienia ${esc(name)}" title="Zmień nazwę lub połącz">✏️</button>
          </div>
          ${lessonsFor(c, name).map((l) => `<a class="lesson-link" href="#/c/${c.id}/lesson/${l.id}">📖 Lekcja: ${esc(l.title)}</a>`).join('')
            || `<a class="lesson-link muted" href="#/c/${c.id}/lesson/new-${names.indexOf(name)}">📖 ＋ Napisz lekcję do tego zagadnienia</a>`}
          <ul class="task-list">
            ${items.map((it) => `
              <li>
                <a class="task-open" href="#/c/${c.id}/t/${it.id}">
                  <div class="task-meta"><span class="chip chip-soft">${TYPE_NAMES[it.type]}</span><span class="diff" title="Trudność">${'●'.repeat(it.difficulty)}${'○'.repeat(3 - it.difficulty)}</span>${it.srs ? '<span class="muted small">✓ ćwiczone</span>' : ''}</div>
                  <div class="task-q">${esc(it.q)}</div>
                  <div class="task-a muted">${esc(summary(it))}</div>
                </a>
                <button class="icon-btn task-del" data-act="del:${it.id}" aria-label="Usuń zadanie">🗑</button>
              </li>`).join('')}
          </ul>
        </section>`).join('')}
      <datalist id="concepts">${[...groups.keys()].map((k) => `<option value="${esc(k)}">`).join('')}</datalist>
    </main>`, {
    del: async (itemId) => {
      if (!(await ask('Usunąć to zadanie razem z jego postępem?', { yes: 'Tak, usuń', danger: true }))) return;
      c.items = c.items.filter((it) => it.id !== itemId);
      save();
      route();
    },
    rename: (name) => {
      const next = prompt(`Nowa nazwa zagadnienia „${name}”.\nWpisz nazwę innego zagadnienia, żeby je połączyć:`, name);
      const clean = next?.trim().slice(0, 60);
      if (!clean || clean === name) return;
      const merging = groups.has(clean);
      for (const it of c.items) if (conceptOf(it) === name) it.concept = clean;
      for (const l of lessonsFor(c, name)) l.concept = clean;
      save();
      toast(merging ? `Połączono z „${clean}”.` : 'Zmieniono nazwę.');
      route();
    },
  });
}

// ---------------------------------------------------------------------------
// Single task form

const BLANK = {
  flashcard: { answer: '' },
  choice: { options: ['', '', '', ''], answer: 0 },
  truefalse: { answer: true },
  cloze: { accept: [] },
  match: { pairs: [['', ''], ['', ''], ['', '']] },
  order: { sequence: [] },
  multi: { options: ['', '', '', ''], answers: [] },
  sort: { groups: [{ name: '', items: [] }, { name: '', items: [] }] },
  error: { wrong: '', fix: '' },
};

const Q_LABEL = {
  flashcard: 'Pytanie (przód fiszki)',
  choice: 'Pytanie',
  truefalse: 'Zdanie do oceny',
  cloze: 'Zdanie z luką: w miejscu luki wpisz ___ (trzy podkreślniki)',
  match: 'Polecenie',
  order: 'Polecenie',
  multi: 'Pytanie',
  sort: 'Polecenie',
  error: 'Zdanie z jednym błędem',
};

function answerFields(it) {
  switch (it.type) {
    case 'flashcard':
      return `<label>Odpowiedź (tył fiszki)<textarea name="answer" rows="3" required maxlength="1000">${esc(it.answer)}</textarea></label>`;
    case 'choice':
      return `
        <fieldset><legend>Odpowiedzi: zaznacz poprawną</legend>
          <div class="rows" data-rows="options">${it.options.map((o, i) => optionRow(o, i === it.answer)).join('')}</div>
          <button type="button" class="btn btn-ghost btn-sm" data-act="addRow:options">＋ Odpowiedź</button>
        </fieldset>`;
    case 'truefalse':
      return `
        <fieldset><legend>To zdanie jest</legend>
          <div class="seg-control">
            <label><input type="radio" name="answer" value="true" ${it.answer ? 'checked' : ''}><span>Prawdziwe</span></label>
            <label><input type="radio" name="answer" value="false" ${it.answer ? '' : 'checked'}><span>Fałszywe</span></label>
          </div>
        </fieldset>`;
    case 'cloze':
      return `<label>Poprawne odpowiedzi, każda w osobnej linii<textarea name="accept" rows="3" required>${esc(it.accept.join('\n'))}</textarea>
        <span class="muted small">Wielkość liter, polskie znaki i drobne literówki są wybaczane. Dopisz inne poprawne formy, np. „kationem” i „kation”.</span></label>`;
    case 'match':
      return `
        <fieldset><legend>Pary (lewa → prawa)</legend>
          <div class="rows" data-rows="pairs">${it.pairs.map(([l, r]) => pairRow(l, r)).join('')}</div>
          <button type="button" class="btn btn-ghost btn-sm" data-act="addRow:pairs">＋ Para</button>
        </fieldset>`;
    case 'multi':
      return `
        <fieldset><legend>Odpowiedzi: zaznacz wszystkie poprawne</legend>
          <div class="rows" data-rows="options">${it.options.map((o, i) => optionRow(o, it.answers.includes(i), 'checkbox')).join('')}</div>
          <button type="button" class="btn btn-ghost btn-sm" data-act="addRow:checks">＋ Odpowiedź</button>
        </fieldset>`;
    case 'sort':
      return `<label>Grupy: każda w osobnej linii, nazwa, dwukropek i elementy po przecinku<textarea name="groups" rows="4" required placeholder="Ssaki: pies, wieloryb&#10;Ptaki: wróbel, pingwin">${esc(it.groups.filter((g) => g.name).map((g) => `${g.name}: ${g.items.join(', ')}`).join('\n'))}</textarea>
        <span class="muted small">W lekcji elementy zostaną wymieszane.</span></label>`;
    case 'error':
      return `<label>Błędny fragment (skopiuj ze zdania)<input name="wrong" required maxlength="100" value="${esc(it.wrong)}"></label>
        <label>Poprawnie<input name="fix" required maxlength="100" value="${esc(it.fix)}"></label>`;
    case 'order':
      return `<label>Elementy w POPRAWNEJ kolejności, każdy w osobnej linii<textarea name="sequence" rows="6" required>${esc(it.sequence.join('\n'))}</textarea>
        <span class="muted small">W lekcji zostaną wymieszane.</span></label>`;
  }
  return '';
}

const optionRow = (text, correct, kind = 'radio') => `
  <div class="row">
    <input type="${kind}" name="correct" aria-label="Poprawna" ${correct ? 'checked' : ''}>
    <input name="opt" maxlength="300" value="${esc(text)}" placeholder="Odpowiedź">
    <button type="button" class="icon-btn" data-act="delRow" aria-label="Usuń">✕</button>
  </div>`;

const pairRow = (l, r) => `
  <div class="row">
    <input name="left" maxlength="200" value="${esc(l)}" placeholder="Lewa">
    <span aria-hidden="true">→</span>
    <input name="right" maxlength="200" value="${esc(r)}" placeholder="Prawa">
    <button type="button" class="icon-btn" data-act="delRow" aria-label="Usuń">✕</button>
  </div>`;

const lines = (v) => String(v || '').split('\n').map((s) => s.trim()).filter(Boolean);

/** Reads the form into the raw task shape that validateTask() understands. */
function readForm(form, type) {
  const fd = new FormData(form);
  const raw = {
    type,
    q: fd.get('q'),
    concept: fd.get('concept'),
    difficulty: Number(fd.get('difficulty')),
    explain: fd.get('explain'),
    hint: fd.get('hint'),
  };
  if (type === 'flashcard') raw.answer = fd.get('answer');
  if (type === 'truefalse') raw.answer = fd.get('answer') === 'true';
  if (type === 'cloze') raw.accept = lines(fd.get('accept'));
  if (type === 'order') raw.sequence = lines(fd.get('sequence'));
  if (type === 'choice' || type === 'multi') {
    const rows = $$('[data-rows="options"] .row', form).filter((r) => r.querySelector('[name=opt]').value.trim());
    raw.options = rows.map((r) => r.querySelector('[name=opt]').value);
    if (type === 'choice') raw.answer = rows.findIndex((r) => r.querySelector('[name=correct]').checked);
    else raw.answers = rows.map((r, i) => (r.querySelector('[name=correct]').checked ? i : -1)).filter((i) => i >= 0);
  }
  if (type === 'sort') {
    raw.groups = lines(fd.get('groups')).map((line) => {
      const at = line.indexOf(':');
      return { name: line.slice(0, at).trim(), items: line.slice(at + 1).split(',').map((x) => x.trim()).filter(Boolean) };
    });
  }
  if (type === 'error') {
    raw.wrong = fd.get('wrong');
    raw.fix = fd.get('fix');
  }
  if (type === 'match') {
    raw.pairs = $$('[data-rows="pairs"] .row', form)
      .map((r) => [r.querySelector('[name=left]').value, r.querySelector('[name=right]').value])
      .filter(([l, r]) => l.trim() || r.trim());
  }
  return raw;
}

const FRIENDLY = {
  'błędnego fragmentu nie ma w zdaniu': 'Błędny fragment musi być skopiowany dokładnie ze zdania.',
  'zły numer poprawnej odpowiedzi': 'Zaznacz, która odpowiedź jest poprawna.',
  'luka bez „___” lub bez odpowiedzi': 'Wpisz ___ w miejscu luki i podaj co najmniej jedną odpowiedź.',
};

function viewTaskForm(courseId, itemId) {
  const c = getCourse(courseId);
  if (!c) return go('#/');
  const isNew = itemId === 'new';
  const original = isNew ? null : c.items.find((it) => it.id === itemId);
  if (!isNew && !original) return go(`#/c/${c.id}/tasks`);
  const concepts = [...new Set(c.items.map(conceptOf))];
  let type = original?.type ?? 'flashcard';
  const draft = original ?? { type, q: '', concept: concepts[0] ?? '', difficulty: 1, explain: '', ...BLANK[type] };

  render(`
    ${topbar(isNew ? 'Nowe zadanie' : 'Edytuj zadanie', `#/c/${c.id}/tasks`)}
    <main class="page">
      <form class="form card-box task-form" data-form="task">
        ${isNew ? `
          <label>Rodzaj zadania
            <select name="type" data-change="type">${Object.entries(TYPE_NAMES).map(([k, v]) => `<option value="${k}" ${k === type ? 'selected' : ''}>${v}</option>`).join('')}</select>
          </label>` : `<p class="muted small">Rodzaj: <b>${TYPE_NAMES[type]}</b></p>`}
        <label><span class="q-label">${Q_LABEL[type]}</span><textarea name="q" rows="3" maxlength="1000" ${['match', 'order', 'sort'].includes(type) ? '' : 'required'}>${esc(draft.q)}</textarea></label>
        <div class="answer-fields">${answerFields(draft)}</div>
        <label>Wyjaśnienie (pokazuje się po odpowiedzi)<textarea name="explain" rows="2" maxlength="1000">${esc(draft.explain)}</textarea></label>
        <label>Podpowiedź pod „?” (tłumaczy temat, bez odpowiedzi)<textarea name="hint" rows="2" maxlength="1000">${esc(draft.hint ?? '')}</textarea></label>
        <label>Zagadnienie<input name="concept" maxlength="60" list="concepts" value="${esc(draft.concept)}" placeholder="np. Izotopy"></label>
        <datalist id="concepts">${concepts.map((k) => `<option value="${esc(k)}">`).join('')}</datalist>
        <fieldset><legend>Trudność</legend>
          <div class="seg-control">${[[1, 'Łatwe'], [2, 'Średnie'], [3, 'Trudne']].map(([v, l]) => `<label><input type="radio" name="difficulty" value="${v}" ${draft.difficulty === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
        </fieldset>
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide">Zapisz</button>
      </form>
      ${isNew ? '' : '<button class="btn btn-danger btn-wide" data-act="delete">Usuń zadanie</button>'}
    </main>`, {
    type: (value) => {
      // Switching type on a new task keeps the common fields and resets the answer part.
      const form = $('.task-form');
      type = value;
      Object.assign(draft, { type, ...BLANK[type] });
      $('.answer-fields', form).innerHTML = answerFields(draft);
      $('.q-label', form).textContent = Q_LABEL[type];
      form.q.required = !['match', 'order', 'sort'].includes(type);
    },
    addRow: (kind) => {
      const box = $(`[data-rows="${kind === 'checks' ? 'options' : kind}"]`);
      const max = kind === 'checks' ? 8 : 6;
      if (box.children.length >= max) return toast(`Najwyżej ${max}.`);
      box.insertAdjacentHTML('beforeend', kind === 'options' ? optionRow('', false) : kind === 'checks' ? optionRow('', false, 'checkbox') : pairRow('', ''));
      box.lastElementChild.querySelector('input:not([type=radio])').focus();
    },
    delRow: (_, btn) => {
      const box = btn.closest('.rows');
      if (box.children.length <= 2) return toast('Muszą zostać co najmniej 2.');
      btn.closest('.row').remove();
    },
    delete: async () => {
      if (!(await ask('Usunąć to zadanie razem z jego postępem?', { yes: 'Tak, usuń', danger: true }))) return;
      c.items = c.items.filter((it) => it.id !== itemId);
      save();
      go(`#/c/${c.id}/tasks`);
    },
    'submit-task': (_, form) => {
      let task;
      try {
        task = validateTask(readForm(form, type));
      } catch (err) {
        $('.form-result').innerHTML = `<p class="error">${esc(FRIENDLY[err.message] ?? `Popraw zadanie: ${err.message}.`)}</p>`;
        return;
      }
      if (isNew) {
        c.items.push({ ...task, id: uid(), srs: null });
        toast('Dodano zadanie.');
      } else {
        // A fixed answer means the old practice was on the wrong thing: learn it afresh.
        const reset = original.srs && answerKey(original) !== answerKey(task);
        const { id, srs } = original;
        for (const k of Object.keys(original)) delete original[k];
        Object.assign(original, task, { id, srs: reset ? null : srs });
        toast(reset ? 'Zapisano. Odpowiedź się zmieniła, więc zadanie wróci jak nowe.' : 'Zapisano.');
      }
      save();
      go(`#/c/${c.id}/tasks`);
    },
  });
}

// ---------------------------------------------------------------------------
// Lesson form

function viewLessonForm(courseId, lessonId) {
  const c = getCourse(courseId);
  if (!c) return go('#/');
  const concepts = [...new Set(c.items.map(conceptOf))];
  const isNew = lessonId.startsWith('new-');
  const lesson = isNew ? null : (c.lessons || []).find((l) => l.id === lessonId);
  if (!isNew && !lesson) return go(`#/c/${c.id}/tasks`);
  const v = lesson ?? { concept: concepts[Number(lessonId.slice(4))] ?? '', title: '', text: '', points: [], example: '' };

  render(`
    ${topbar(isNew ? 'Nowa lekcja' : 'Edytuj lekcję', `#/c/${c.id}/tasks`)}
    <main class="page">
      <form class="form card-box" data-form="lesson">
        <label>Zagadnienie<input name="concept" required maxlength="60" list="concepts" value="${esc(v.concept)}"></label>
        <datalist id="concepts">${concepts.map((k) => `<option value="${esc(k)}">`).join('')}</datalist>
        <label>Tytuł<input name="title" maxlength="120" value="${esc(v.title)}" placeholder="np. Czym są izotopy"></label>
        <label>Wyjaśnienie<textarea name="text" rows="7" required maxlength="3000">${esc(v.text)}</textarea>
          <span class="muted small">Kilka prostych zdań. **Gwiazdki** pogrubiają słowo, nowa linia to nowy akapit.</span></label>
        <label>Do zapamiętania, każda rzecz w osobnej linii<textarea name="points" rows="4">${esc((v.points || []).join('\n'))}</textarea></label>
        <label>Przykład (opcjonalnie)<textarea name="example" rows="2" maxlength="1000">${esc(v.example)}</textarea></label>
        <div class="form-result" aria-live="polite"></div>
        <button class="btn btn-primary btn-wide">Zapisz</button>
      </form>
      ${isNew ? '' : '<button class="btn btn-danger btn-wide" data-act="delete">Usuń lekcję</button>'}
    </main>`, {
    delete: async () => {
      if (!(await ask('Usunąć tę lekcję? Zadania zostają.', { yes: 'Tak, usuń', danger: true }))) return;
      c.lessons = c.lessons.filter((l) => l.id !== lessonId);
      save();
      go(`#/c/${c.id}/tasks`);
    },
    'submit-lesson': (fd) => {
      let clean;
      try {
        clean = validateLesson({ ...Object.fromEntries(fd), points: lines(fd.get('points')) });
      } catch {
        $('.form-result').innerHTML = '<p class="error">Lekcja potrzebuje zagadnienia i wyjaśnienia.</p>';
        return;
      }
      if (isNew) {
        (c.lessons ||= []).push({ ...clean, id: uid(), read: null });
        toast('Dodano lekcję.');
      } else {
        Object.assign(lesson, clean);
        toast('Zapisano lekcję.');
      }
      save();
      go(`#/c/${c.id}/tasks`);
    },
  });
}
