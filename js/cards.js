// Flashcards of a test: every task turned into a card (question in front, answer behind) to
// flip through, and a sheet to print, cut and learn from away from the screen.
//   #/c/<id>/cards — flip, "I know it" / "again", swipe; the unknown ones come back
//   #/c/<id>/print — cards to cut out: two-sided (answers mirrored for duplex) or folded

import { state, save, getCourse } from './store.js';
import { bucketOf } from './srs.js';
import { render, go, topbar, subjectIcon } from './ui.js';
import { esc, shuffle, plural } from './util.js';
import { confetti } from './lesson.js';

export const cardRoutes = [
  [/^#\/c\/([\w-]+)\/cards$/, viewCards],
  [/^#\/c\/([\w-]+)\/print$/, viewPrint],
];

const list = (xs) => `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;

/** Any task as a card: { id, concept, front, back } with HTML on both sides. */
export function toCard(it) {
  const q = esc(it.q);
  let front = q;
  let back;
  switch (it.type) {
    case 'flashcard': back = esc(it.answer); break;
    case 'choice': back = esc(it.options[it.answer]); break;
    case 'truefalse': back = it.answer ? '✅ Prawda' : '❌ Fałsz'; break;
    case 'cloze':
      front = q.replace('___', '<span class="card-gap">…</span>');
      back = esc(it.accept[0]);
      break;
    case 'multi': back = list(it.answers.map((i) => it.options[i])); break;
    case 'match': back = list(it.pairs.map(([l, r]) => `${l} → ${r}`)); break;
    case 'order': back = `<ol>${it.sequence.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`; break;
    case 'sort': back = it.groups.map((g) => `<p><b>${esc(g.name)}:</b> ${g.items.map(esc).join(', ')}</p>`).join(''); break;
    case 'error':
      front = `Znajdź błąd: ${q}`;
      back = `<s>${esc(it.wrong)}</s> → <b>${esc(it.fix)}</b>`;
      break;
    default: back = esc(it.answer ?? '');
  }
  const long = back.replace(/<[^>]+>/g, '').length > 70; // smaller print, so it fits
  return { id: it.id, concept: it.concept || 'Ogólne', front, back, long, explain: it.explain ? esc(it.explain) : '' };
}

const conceptsOf = (c) => [...new Set(c.items.map((it) => it.concept || 'Ogólne'))];

/** Which tasks: all, one concept, or the weak and new ones. */
function pick(c, which) {
  if (which === 'weak') return c.items.filter((it) => bucketOf(c, it.srs) <= 1);
  if (which && which !== 'all') return c.items.filter((it) => (it.concept || 'Ogólne') === which);
  return c.items;
}

const filterHtml = (c, which, act) => {
  const weak = pick(c, 'weak').length;
  const opts = [['all', `Wszystkie (${c.items.length})`], ...(weak && weak < c.items.length ? [['weak', `Do powtórki (${weak})`]] : []), ...conceptsOf(c).map((k) => [k, k])];
  return `<div class="card-filter" role="radiogroup" aria-label="Które fiszki">${opts.map(([v, label]) => `<button class="chip-btn ${v === which ? 'on' : ''}" data-act="${act}:${esc(v)}" aria-pressed="${v === which}">${esc(label)}</button>`).join('')}</div>`;
};

// ---------------------------------------------------------------------------
// Flipping through

function viewCards(id) {
  const c = getCourse(id);
  if (!c) return go('#/');
  const prefs = (state.cardPrefs ??= { flip: false });
  const s = { which: 'all', deck: [], at: 0, known: 0, again: [], round: 1, total: 0, open: false };

  const start = (which = s.which) => {
    s.which = which;
    s.deck = shuffle(pick(c, which).map(toCard));
    Object.assign(s, { at: 0, known: 0, again: [], round: 1, total: s.deck.length, open: false });
    draw();
  };

  const cardHtml = () => {
    const card = s.deck[s.at];
    const [a, b] = prefs.flip ? [card.back, card.front] : [card.front, card.back];
    return `
      <div class="fc-stack" aria-live="polite">
        <button class="fc ${s.open ? 'open' : ''}" data-act="flip" aria-label="${s.open ? 'Pokaż pytanie' : 'Pokaż odpowiedź'}">
          <span class="fc-face fc-front"><small class="fc-concept">${esc(card.concept)}</small><span class="fc-text">${a}</span><small class="fc-hint">stuknij, żeby odwrócić</small></span>
          <span class="fc-face fc-back"><small class="fc-concept">${prefs.flip ? 'Pytanie' : 'Odpowiedź'}</small><span class="fc-text ${card.long && !prefs.flip ? 'long' : ''}">${b}</span>${card.explain && !prefs.flip ? `<small class="fc-explain">💡 ${card.explain}</small>` : ''}</span>
        </button>
      </div>
      <div class="fc-actions">
        <button class="btn btn-bad" data-act="again" ${s.open ? '' : 'disabled'}>🔁 Jeszcze raz</button>
        <button class="btn btn-ok" data-act="know" ${s.open ? '' : 'disabled'}>✅ Umiem</button>
      </div>
      <p class="muted small center fc-keys">Spacja: odwróć · ←: jeszcze raz · →: umiem · albo przesuń kartę palcem</p>`;
  };

  const doneHtml = () => `
    <section class="done fc-done">
      <div class="done-burst" aria-hidden="true">${confetti(16)}</div>
      <div class="big-emoji">🃏</div>
      <h2>Wszystkie umiesz!</h2>
      <p>${s.total} ${plural(s.total, 'fiszka', 'fiszki', 'fiszek')}${s.round > 1 ? ` w ${s.round} ${plural(s.round, 'rundzie', 'rundach', 'rundach')}` : ' za pierwszym razem 🏆'}.</p>
      <button class="btn btn-primary btn-wide btn-big" data-act="restart">🔁 Jeszcze raz od początku</button>
      <a class="btn btn-ghost btn-wide" href="#/learn/${c.id}/extra">▶ Sprawdź się w lekcji</a>
      <a class="btn btn-ghost btn-wide" href="#/c/${c.id}">Wróć do sprawdzianu</a>
    </section>`;

  const draw = () => {
    const left = s.deck.length - s.at;
    render(`
      ${topbar(`🃏 Fiszki: ${esc(c.subject)}`, `#/c/${c.id}`, `<a class="icon-btn" href="#/c/${c.id}/print" aria-label="Drukuj fiszki" title="Drukuj fiszki">🖨️</a>`)}
      <main class="page fc-page">
        ${filterHtml(c, s.which, 'which')}
        <div class="fc-bar">
          <span>${s.round > 1 ? `Runda ${s.round} · ` : ''}${left > 0 ? `zostało ${left}` : ''}</span>
          <span>✅ ${s.known} / ${s.total}</span>
          <label class="fc-flip" title="Najpierw odpowiedź, zgadnij pytanie"><input type="checkbox" data-act="reverse" ${prefs.flip ? 'checked' : ''}> 🔄 Odwrotnie</label>
        </div>
        <div class="fc-progress"><i style="width:${s.total ? Math.round((s.known / s.total) * 100) : 0}%"></i></div>
        <div class="fc-area">${!s.total ? '<p class="muted center">Brak zadań do fiszek.</p>' : left > 0 ? cardHtml() : doneHtml()}</div>
      </main>`, actions);
    bindSwipe();
  };

  const next = (knew) => {
    const card = s.deck[s.at];
    if (knew) s.known++;
    else s.again.push(card);
    s.at++;
    s.open = false;
    if (s.at >= s.deck.length && s.again.length) {
      // The ones not known yet come back, in a new order.
      s.deck = shuffle(s.again);
      s.again = [];
      s.at = 0;
      s.round++;
    }
    draw();
  };

  const actions = {
    flip: () => {
      s.open = !s.open;
      document.querySelector('.fc')?.classList.toggle('open', s.open);
      document.querySelectorAll('.fc-actions .btn').forEach((b) => { b.disabled = !s.open; });
    },
    know: () => next(true),
    again: () => next(false),
    which: (w) => start(w),
    restart: () => start(),
    reverse: (_, el) => {
      prefs.flip = el.checked;
      save();
      s.open = false;
      draw();
    },
  };

  // Swipe the card: right = I know it, left = again. A tap still flips it.
  function bindSwipe() {
    const el = document.querySelector('.fc');
    if (!el) return;
    let x0 = null;
    let dx = 0;
    el.addEventListener('pointerdown', (e) => { x0 = e.clientX; dx = 0; });
    el.addEventListener('pointermove', (e) => {
      if (x0 == null) return;
      dx = e.clientX - x0;
      if (Math.abs(dx) > 6) el.style.translate = `${dx}px 0`, el.style.rotate = `${dx / 20}deg`;
    });
    const end = () => {
      if (x0 == null) return;
      x0 = null;
      el.style.translate = '';
      el.style.rotate = '';
      if (Math.abs(dx) > 90) {
        el.addEventListener('click', (e) => e.stopImmediatePropagation(), { capture: true, once: true });
        next(dx > 0);
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  document.addEventListener('keydown', function keys(e) {
    if (!document.querySelector('.fc-page')) return document.removeEventListener('keydown', keys);
    if (!document.querySelector('.fc')) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); actions.flip(); }
    else if (s.open && e.key === 'ArrowRight') actions.know();
    else if (s.open && e.key === 'ArrowLeft') actions.again();
  });
  start('all');
}

// ---------------------------------------------------------------------------
// Printing

const PER_PAGE = 8; // 2 × 4 on A4

function viewPrint(id) {
  const c = getCourse(id);
  if (!c) return go('#/');
  const p = { which: 'all', mode: 'duplex' };

  const sheets = () => {
    const cards = pick(c, p.which).map(toCard);
    if (p.mode === 'fold') {
      // One sheet side: question on the left, answer on the right; fold down the middle.
      const pages = [];
      for (let i = 0; i < cards.length; i += 8) pages.push(cards.slice(i, i + 8));
      return pages.map((page) => `<section class="pr-page pr-fold">${page.map((k) => `
        <div class="pr-card front"><small>${esc(k.concept)}</small><div>${k.front}</div></div>
        <div class="pr-card back ${k.long ? 'long' : ''}"><small>Odpowiedź</small><div>${k.back}</div></div>`).join('')}</section>`).join('');
    }
    // Two-sided: fronts on one page, backs on the next, each row mirrored so they meet
    // when printed on both sides (flip on the long edge).
    const out = [];
    for (let i = 0; i < cards.length; i += PER_PAGE) {
      const page = cards.slice(i, i + PER_PAGE);
      while (page.length < PER_PAGE) page.push(null);
      out.push(`<section class="pr-page">${page.map((k) => (k ? `<div class="pr-card front"><small>${esc(k.concept)}</small><div>${k.front}</div><b class="pr-n">${cards.indexOf(k) + 1}</b></div>` : '<div class="pr-card empty"></div>')).join('')}</section>`);
      const backs = [];
      for (let r = 0; r < PER_PAGE; r += 2) backs.push(page[r + 1], page[r]);
      out.push(`<section class="pr-page">${backs.map((k) => (k ? `<div class="pr-card back ${k.long ? 'long' : ''}"><div>${k.back}</div>${k.explain ? `<small class="pr-explain">💡 ${k.explain}</small>` : ''}<b class="pr-n">${cards.indexOf(k) + 1}</b></div>` : '<div class="pr-card empty"></div>')).join('')}</section>`);
    }
    return out.join('');
  };

  const draw = () => {
    const n = pick(c, p.which).length;
    const pages = p.mode === 'fold' ? Math.ceil(n / 8) : Math.ceil(n / PER_PAGE) * 2;
    render(`
      ${topbar(`🖨️ Drukuj fiszki`, `#/c/${c.id}`)}
      <main class="page pr-setup no-print">
        <section class="card-box">
          <h2>${subjectIcon(c.subject)} ${esc(c.subject)}: ${esc(c.topic)}</h2>
          <p class="muted small">Fiszki do wycięcia: pytanie z jednej strony, odpowiedź z drugiej. ${n} ${plural(n, 'fiszka', 'fiszki', 'fiszek')}, ${pages} ${plural(pages, 'strona', 'strony', 'stron')} A4.</p>
          ${filterHtml(c, p.which, 'which')}
          <fieldset class="pr-modes"><legend>Jak drukujesz?</legend>
            <label><input type="radio" name="mode" value="duplex" data-act="mode:duplex" ${p.mode === 'duplex' ? 'checked' : ''}><span><b>Dwustronnie</b><small>Drukarka drukuje na obu stronach (odwracanie po dłuższej krawędzi). Wytnij i gotowe.</small></span></label>
            <label><input type="radio" name="mode" value="fold" data-act="mode:fold" ${p.mode === 'fold' ? 'checked' : ''}><span><b>Jednostronnie, do złożenia</b><small>Pytanie po lewej, odpowiedź po prawej. Wytnij pasek, złóż na pół i sklej.</small></span></label>
          </fieldset>
          <button class="btn btn-primary btn-wide btn-big" data-act="print" ${n ? '' : 'disabled'}>🖨️ Drukuj</button>
          <p class="muted small">W oknie drukowania wybierz A4, skala 100%, bez marginesów strony z nagłówkami. Na telefonie: zapisz jako PDF i wydrukuj później.</p>
        </section>
        <h2 class="section">Podgląd</h2>
      </main>
      <div class="pr-sheets">${sheets()}</div>`, {
      which: (w) => { p.which = w; draw(); },
      mode: (m) => { p.mode = m; draw(); },
      print: () => window.print(),
    });
  };
  draw();
}
