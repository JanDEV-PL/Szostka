// #/tutorial: a two-minute, hands-on tour for someone who has not learned anything here yet.
// Everything in it is pretend: nothing is saved but the fact that it was seen.

import { state, save } from './store.js';
import { render, go, gradeChip } from './ui.js';
import { esc } from './util.js';
import { confetti, gradeTyped } from './lesson.js';

const STEPS = ['hello', 'test', 'chat', 'pick', 'type', 'memory', 'fun', 'end'];

export const tutorialSeen = () => Boolean(state.settings.tutorial);
const markSeen = () => {
  if (state.settings.tutorial) return;
  state.settings.tutorial = true;
  save();
};

/** startDemo: creates the sample test and starts its first lesson (from main.js). */
export function viewTutorial(startDemo) {
  const t = { step: 0, days: 7, grade: 5, chat: 0, picked: null, typed: null, reviews: 0, seen: new Set() };

  const draw = () => {
    const id = STEPS[t.step];
    render(`
      <main class="page tutorial tut-${id}">
        <header class="tut-top">
          <div class="tut-dots" aria-label="Krok ${t.step + 1} z ${STEPS.length}">${STEPS.map((_, i) => `<i class="${i < t.step ? 'done' : i === t.step ? 'on' : ''}"></i>`).join('')}</div>
          ${id === 'end' ? '' : '<button class="tut-skip" data-act="skip">Pomiń</button>'}
        </header>
        <section class="tut-card" data-step="${id}">${VIEWS[id](t)}</section>
        <nav class="tut-nav">
          ${t.step ? '<button class="btn btn-ghost" data-act="back">←</button>' : ''}
          ${id === 'end' ? '' : `<button class="btn btn-primary btn-wide btn-big tut-next" data-act="next" ${ready(t) ? '' : 'disabled'}>${id === 'hello' ? 'Pokaż mi! 🚀' : 'Dalej'}</button>`}
        </nav>
      </main>`, actions);
    if (id === 'end') markSeen();
  };
  const redraw = () => {
    const card = document.querySelector('.tut-card');
    card.innerHTML = VIEWS[STEPS[t.step]](t);
    const next = document.querySelector('.tut-next');
    if (next) next.disabled = !ready(t);
  };

  const actions = {
    next: () => {
      t.step = Math.min(STEPS.length - 1, t.step + 1);
      draw();
      window.scrollTo(0, 0);
    },
    back: () => {
      t.step = Math.max(0, t.step - 1);
      draw();
    },
    skip: () => {
      markSeen();
      go('#/', { replace: true });
    },
    // Only the numbers change while the slider moves; redrawing would drop the drag.
    days: (_, el) => {
      t.days = Number(el.value);
      document.querySelector('.tut-days-n').textContent = daysText(t.days);
      document.querySelector('.tut-result').outerHTML = resultHtml(t);
    },
    grade: (g) => {
      t.grade = Number(g);
      redraw();
    },
    chat: () => {
      t.chat = 1;
      redraw();
      setTimeout(() => {
        if (t.chat !== 1 || STEPS[t.step] !== 'chat') return;
        t.chat = 2;
        redraw();
      }, 1400);
    },
    paste: () => {
      t.chat = 3;
      redraw();
    },
    pick: (i) => {
      if (t.picked != null) return;
      t.picked = Number(i);
      redraw();
    },
    retry: () => {
      t.picked = null;
      t.typed = null;
      redraw();
    },
    'submit-typed': (fd) => {
      t.typed = gradeTyped(String(fd.get('answer') || ''), ['Paryż']).rating > 0 ? 'right' : 'wrong';
      redraw();
    },
    review: () => {
      t.reviews = Math.min(3, t.reviews + 1);
      redraw();
    },
    flip: (k) => {
      t.seen.add(k);
      redraw();
    },
    demo: () => {
      markSeen();
      startDemo();
    },
    own: () => {
      markSeen();
      go('#/new');
    },
    home: () => {
      markSeen();
      go('#/', { replace: true });
    },
  };
  // The range input reports as it moves, not only when let go.
  document.addEventListener('input', function live(e) {
    if (!document.querySelector('.tutorial')) return document.removeEventListener('input', live);
    if (e.target.matches('.tut-days')) actions.days(null, e.target);
  });
  draw();
}

/** Steps that ask for something before going on. */
function ready(t) {
  const id = STEPS[t.step];
  if (id === 'chat') return t.chat === 3;
  if (id === 'pick') return t.picked === 1;
  if (id === 'type') return t.typed === 'right';
  if (id === 'memory') return t.reviews >= 1;
  if (id === 'fun') return t.seen.size >= 2;
  return true;
}

const daysText = (d) => `${d} ${d === 1 ? 'dzień' : 'dni'}`;
const resultHtml = (t) => `
    <div class="tut-result">
      <span>Twój plan</span>
      <b>ok. ${minutesFor(t.days, t.grade)} min dziennie</b>
      <small>${t.days >= 7 ? 'Wcześnie dodany sprawdzian = mało nauki dziennie 😌' : t.days <= 2 ? 'Na ostatnią chwilę trzeba więcej 😅 Dodawaj wcześniej!' : 'Przesuń suwak i zobacz, jak zmienia się czas.'}</small>
    </div>`;
const minutesFor = (days, grade) => Math.max(5, Math.round((40 + 30 * (grade - 2)) / days + 2));
const PREDICT = [1, 2, 4, 6]; // the grade the pretend memory would get, review by review

const VIEWS = {
  hello: () => `
    <div class="tut-big">🎓</div>
    <h2>Cześć${state.profile.name ? `, ${esc(state.profile.name)}` : ''}!</h2>
    <p>W 2 minuty pokażę ci, jak Szóstka pomaga dostać lepszą ocenę, ucząc się po kilka minut dziennie.</p>
    <p class="muted small">Wszystko tutaj jest na niby, klikaj śmiało.</p>`,

  test: (t) => `
    <div class="tut-step">Krok 1</div>
    <h2>Dodajesz sprawdzian 📅</h2>
    <p>Podajesz datę i ocenę, na którą celujesz. Resztę planuje aplikacja.</p>
    <label class="tut-field">Sprawdzian za <b class="tut-days-n">${daysText(t.days)}</b>
      <input class="tut-days" type="range" min="1" max="21" value="${t.days}" aria-label="Za ile dni sprawdzian"></label>
    <div class="tut-field">Celuję w
      <div class="tut-grades">${[3, 4, 5, 6].map((g) => `<button class="${g === t.grade ? 'on' : ''}" data-act="grade:${g}" aria-pressed="${g === t.grade}">${gradeChip(g)}</button>`).join('')}</div>
    </div>
    ${resultHtml(t)}`,

  chat: (t) => `
    <div class="tut-step">Krok 2</div>
    <h2>Zadania robi czat 🤖</h2>
    <p>Kopiujesz gotowe polecenie do ChatGPT, Claude'a albo Gemini razem ze zdjęciem notatek. Odpowiedź wklejasz tutaj.</p>
    <div class="tut-chat">
      <div class="tut-msg me">📸 notatki-biologia.jpg<br>„Zrób mi zadania na sprawdzian…”</div>
      ${t.chat >= 1 ? `<div class="tut-msg bot">${t.chat === 1 ? '<span class="typing"><i></i><i></i><i></i></span>' : '{ "tasks": [ … 18 zadań … ] }'}</div>` : ''}
      ${t.chat === 3 ? '<div class="tut-msg ok">✅ Dodano 18 zadań i 4 lekcje!</div>' : ''}
    </div>
    ${t.chat === 0 ? '<button class="btn btn-ghost btn-wide tut-do" data-act="chat">📋 Kopiuj polecenie i wyślij do czatu</button>' : ''}
    ${t.chat === 2 ? '<button class="btn btn-ghost btn-wide tut-do" data-act="paste">📥 Wklej odpowiedź czatu</button>' : ''}`,

  pick: (t) => {
    const opts = ['6', '8', '10', '4'];
    return `
    <div class="tut-step">Krok 3</div>
    <h2>Uczysz się w krótkich lekcjach ✏️</h2>
    <p>Spróbuj, to prawdziwe zadanie:</p>
    <div class="tut-task">
      <h3>Ile nóg ma pająk? 🕷️</h3>
      <div class="options">${opts.map((o, i) => `<button class="option ${t.picked === i ? (i === 1 ? 'right' : 'wrong') : ''} ${t.picked != null && t.picked !== i && i === 1 ? 'right' : ''}" data-act="pick:${i}" ${t.picked != null ? 'disabled' : ''}><kbd>${i + 1}</kbd>${o}</button>`).join('')}</div>
    </div>
    ${t.picked === 1 ? '<p class="tut-win">+10 XP 🎉 Za dobre odpowiedzi rosną punkty i poziom.</p>' : ''}
    ${t.picked != null && t.picked !== 1 ? '<p class="tut-oops">Pająk to nie owad: ma 8 nóg. Błędy wracają w tej samej lekcji, żeby je poprawić. <button class="btn btn-ghost btn-sm" data-act="retry">Jeszcze raz</button></p>' : ''}`;
  },

  type: (t) => `
    <div class="tut-step">Krok 3½</div>
    <h2>Wybrać to nie to samo co wiedzieć ✍️</h2>
    <p>Gdy coś już umiesz, trzeba wpisać odpowiedź. Literówki i brak polskich znaków są OK.</p>
    <form class="tut-task" data-form="typed">
      <h3>Stolica Francji?</h3>
      <input name="answer" class="cloze-input type-in ${t.typed ?? ''}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="np. paryz" ${t.typed === 'right' ? 'disabled' : ''} aria-label="Odpowiedź">
      ${t.typed === 'right' ? '' : '<button class="btn btn-primary btn-wide">Sprawdź</button>'}
    </form>
    ${t.typed === 'right' ? '<p class="tut-win">Tak jest! Wpisana odpowiedź liczy się mocniej niż wybrana. 💪</p>' : ''}
    ${t.typed === 'wrong' ? '<p class="tut-oops">Prawie! Podpowiedź: P…ż. Spróbuj jeszcze raz.</p>' : ''}`,

  memory: (t) => {
    // Pretend memory: each review makes forgetting slower.
    const S = [1, 3, 8, 30][t.reviews];
    const pts = Array.from({ length: 29 }, (_, i) => {
      const d = i / 4; // a week to the test
      return `${(10 + d * 40).toFixed(1)},${(110 - 95 * Math.exp(-d / S)).toFixed(1)}`;
    }).join(' ');
    const left = Math.round(100 * Math.exp(-7 / S));
    return `
    <div class="tut-step">Krok 4</div>
    <h2>Aplikacja pilnuje, żebyś nie zapomniał 🧠</h2>
    <p>Zapominamy szybko. Każda powtórka w dobrym momencie sprawia, że pamięć trzyma dłużej. Aplikacja sama wie, co i kiedy powtórzyć.</p>
    <div class="tut-curve">
      <svg viewBox="0 0 300 125" role="img" aria-label="Ile pamiętasz po 14 dniach: ${left}%">
        <line x1="10" y1="110" x2="290" y2="110" class="axis"/>
        <line x1="290" y1="12" x2="290" y2="110" class="test-line"/>
        <text x="286" y="10" text-anchor="end" class="axis">sprawdzian</text>
        <polyline points="${pts}" class="curve"/>
      </svg>
      <div class="tut-memo"><span>Pamiętasz w dniu testu</span><b>${left}%</b>${gradeChip(PREDICT[t.reviews])}</div>
    </div>
    ${t.reviews < 3 ? `<button class="btn btn-ghost btn-wide tut-do" data-act="review">🔁 Zrób powtórkę (${t.reviews}/3)</button>` : '<p class="tut-win">Szóstka! 🏆 Tak działa nauka po trochu.</p>'}`;
  },

  fun: (t) => {
    const cards = [
      ['inky', '💧', 'Inky', 'Kropla atramentu kibicuje ci na lekcjach. Przy długiej serii zamienia się w płomień.'],
      ['games', '🎮', 'Gry', 'Meteory, tunel i arena: gry na pytaniach z twoich sprawdzianów.'],
      ['league', '🏆', 'Liga', 'Rywalizuj ze znajomymi albo klasą o XP w tygodniu.'],
      ['streak', '🔥', 'Seria', 'Ucz się codziennie, a seria dni rośnie.'],
    ];
    return `
    <div class="tut-step">Krok 5</div>
    <h2>Nauka się opłaca 🎁</h2>
    <p>Stuknij karty i odkryj, co czeka${t.seen.size >= 2 ? '.' : ' (co najmniej dwie).'}</p>
    <div class="tut-cards">${cards.map(([k, icon, name, text]) => `
      <button class="tut-flip ${t.seen.has(k) ? 'open' : ''}" data-act="flip:${k}">
        <span class="tut-icon">${icon}</span><b>${name}</b>${t.seen.has(k) ? `<small>${text}</small>` : '<small class="muted">stuknij</small>'}
      </button>`).join('')}</div>`;
  },

  end: () => `
    <div class="done-burst" aria-hidden="true">${confetti(18)}</div>
    <div class="tut-big">🥳</div>
    <h2>Gotowe! Umiesz już wszystko</h2>
    <p>Wypróbuj na przykładowym sprawdzianie z biologii albo od razu dodaj swój.</p>
    <div class="tut-end">
      <button class="btn btn-primary btn-wide btn-big" data-act="demo">▶ Wypróbuj na przykładzie</button>
      <button class="btn btn-ghost btn-wide" data-act="own">➕ Dodaj swój sprawdzian</button>
      <a class="btn btn-ghost btn-wide" href="#/help/course">📘 Jak zrobić własny kurs (instrukcja)</a>
      <button class="btn btn-ghost btn-wide" data-act="home">Do ekranu głównego</button>
    </div>`,
};
