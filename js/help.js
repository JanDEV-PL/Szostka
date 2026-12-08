// #/help: step-by-step guides for the harder things (making your own test with a chat,
// when the chat stops half way, fixing tasks, sharing, two devices, class and friends).

import { render, topbar } from './ui.js';

const TOPICS = {
  course: {
    icon: '📘',
    title: 'Jak zrobić własny kurs',
    lead: 'Twój sprawdzian, twoje notatki, zadania pisze czat AI. Zajmuje to ok. 5 minut.',
    steps: [
      ['Dodaj sprawdzian', 'Na ekranie głównym stuknij <b>Dodaj sprawdzian</b>. Wpisz <b>Przedmiot</b>, <b>Temat / zakres</b> (dokładnie, np. „Dział 2: cząsteczkowa budowa materii”), <b>datę</b> i ocenę, na którą celujesz. Stuknij <b>Dalej</b>.', 'form'],
      ['Skopiuj polecenie', 'Stuknij <b>📋 Kopiuj polecenie</b>. Jest już dopasowane do tematu i oceny: czat wie, ile zadań napisać i jakich.', 'copy'],
      ['Wyślij je do czatu z notatkami', 'Stuknij <b>ChatGPT</b>, <b>Claude</b> albo <b>Gemini</b>. Wklej polecenie, a w miejscu <b>[WKLEJ TUTAJ…]</b> wpisz notatki albo dołącz zdjęcia zeszytu lub podręcznika (spinacz 📎). Wyślij.', 'chat'],
      ['Skopiuj część', 'Czat wyśle wszystko w kilku krótkich częściach, bo długa wiadomość nie mieści się w schowku. Pod częścią stuknij ikonę <b>kopiowania</b> 📋.', 'file'],
      ['Wczytaj i poproś o dalej', 'W Szóstce stuknij <b>📋 Wklej odpowiedź czatu</b>. Szóstka pokaże „Część 1 z 6” i sama skopiuje „dalej”: wklej je w czacie, wyślij i powtarzaj do ostatniej części. Telefon może zapytać o dostęp do schowka: zezwól. Na Androidzie z zainstalowaną Szóstką możesz zamiast kopiować stuknąć <b>Udostępnij → Szóstka</b> pod odpowiedzią czatu.', 'load'],
      ['Ucz się!', 'Zobaczysz <b>✅ Dodano … zadań</b>. Stuknij <b>Gotowe, przejdź do sprawdzianu</b>, a potem <b>▶ Ucz się</b>. Plan na każdy dzień ułoży się sam.', 'go'],
    ],
    tips: [
      'Zdjęcia: wyraźne, całe strony, bez cienia. Im lepszy materiał, tym lepsze zadania.',
      'Później możesz dołożyć zadania: na stronie sprawdzianu <b>➕ Więcej zadań</b>. Czat dostanie listę tych, które już masz, i napisze inne.',
      'Na komputerze jest wygodniej: zrób kurs na PC, a z synchronizacją będzie też na telefonie.',
    ],
  },
  stuck: {
    icon: '🛟',
    title: 'Czat przerwał albo coś nie działa',
    lead: 'Najczęstsze kłopoty i co zrobić.',
    faq: [
      ['Czat napisał „Napisz DALEJ” albo urwał w połowie', 'Wczytaj to, co już jest (Szóstka weźmie wszystkie pełne zadania). Potem na stronie wklejania otwórz <b>Czat przerwał…?</b> → <b>📋 Kopiuj „dalej”</b>, wklej w tej samej rozmowie i wczytaj kolejną część.'],
      ['Zadań jest mniej, niż chciałem', 'Na stronie sprawdzianu stuknij <b>➕ Więcej zadań</b>. Nowe polecenie zawiera listę tego, co już masz, więc nie będzie powtórek.'],
      ['„Nic tu nie jest poprawne”', 'Skopiowany był zwykły tekst bez bloków kodu. Poproś czat: „wypisz to jeszcze raz jako bloki json” i skopiuj całą odpowiedź.'],
      ['Plik się nie wczytuje na Androidzie', 'Android potrafi zamknąć aplikację przy wyborze pliku. Otwórz plik w <b>Pliki</b> (albo Pobrane) → <b>Udostępnij</b> → <b>Szóstka</b>.'],
      ['Czat zrobił plik zamiast pisać w wiadomości', 'Poproś: „nie rób pliku, wypisz to w wiadomości”. Możesz też pobrać plik i w Szóstce otworzyć <b>Wczytaj z pliku</b>.'],
      ['W zadaniu jest błąd', 'Na stronie sprawdzianu stuknij <b>📝 Zadania</b>, znajdź zadanie i popraw je albo usuń.'],
    ],
  },
  edit: {
    icon: '✏️',
    title: 'Poprawianie zadań i lekcji',
    lead: 'Wszystko jest na stronie sprawdzianu (stuknij go na ekranie głównym).',
    steps: [
      ['Zadania', '<b>📝 Zadania</b>: lista wszystkich zadań. Stuknij zadanie, żeby je poprawić, usunąć albo dodać własne ręcznie.', 'list'],
      ['Lekcje', '<b>📖 Lekcje</b>: krótka teoria do każdego zagadnienia. Brakuje jej? Poproś czat o same lekcje, zadania zostaną.', 'book'],
      ['Data i ocena', '<b>✏️ Edytuj sprawdzian</b>: zmienisz datę, ocenę, na którą celujesz, i priorytet. Plan przeliczy się sam.', 'form'],
    ],
  },
  share: {
    icon: '🔗',
    title: 'Udostępnianie zestawu',
    lead: 'Zrobiłeś dobry zestaw? Podziel się nim.',
    steps: [
      ['Link do zestawu', 'Na stronie sprawdzianu stuknij <b>🔗 Link do zestawu</b> i wyślij link. Kto go otworzy, dostanie te same zadania i lekcje, ze swoimi postępami.', 'link'],
      ['Do grupy', 'Jeśli jesteś w grupie, stuknij <b>🏫 Wyślij do grupy</b>: zestaw zobaczy każdy z grupy.', 'class'],
    ],
  },
  sync: {
    icon: '🔄',
    title: 'Komputer i telefon',
    lead: 'Te same sprawdziany i postępy na dwóch urządzeniach.',
    steps: [
      ['Włącz na pierwszym urządzeniu', '<b>Ustawienia → 🔄 Synchronizacja z innym urządzeniem → Włącz synchronizację</b>. Potrzebna jest baza Firebase, ta sama co do grup. Jeśli jesteś w grupie, użyje jej bazy sama.', 'form'],
      ['Otwórz link na drugim', 'Wyślij sobie pokazany link (np. mailem) i otwórz go na drugim urządzeniu. Stuknij <b>Połącz</b>.', 'link'],
      ['Gotowe', 'Synchronizacja dzieje się sama: przy otwarciu aplikacji i po każdej lekcji. Na obu urządzeniach odśwież aplikację po aktualizacji.', 'go'],
    ],
  },
  league: {
    icon: '🏆',
    title: 'Grupy i liga znajomych',
    lead: 'Rywalizacja o XP w tygodniu. Zakładka <b>🏆 Liga</b>.',
    steps: [
      ['Masz link?', 'Po prostu go otwórz: Szóstka sama zapyta, czy dołączyć do grupy albo dodać znajomego. W grupach możesz być w kilku naraz.', 'link'],
      ['Zakładasz pierwszy(-a)?', 'Potrzebna jest darmowa baza Firebase od Google. Instrukcja jest w aplikacji: <b>Liga → Grupy → Załóż grupę</b> albo <b>Liga → Znajomi → Połącz z bazą</b>. Pozostali tylko klikają twój link.', 'class'],
      ['Ligi', 'Co tydzień najlepsza trzecia część awansuje, najsłabsza spada. Pięć lig: od Brązowej do Mistrzowskiej.', 'go'],
    ],
  },
};

// Tiny drawings of what each step looks like.
const ART = {
  form: '<div class="ha-form"><i></i><i></i><i class="short"></i><b>Dalej</b></div>',
  copy: '<div class="ha-btn">📋 Kopiuj polecenie</div>',
  chat: '<div class="ha-chat"><span class="me">📎 zeszyt.jpg</span><span class="me">Jesteś nauczycielem…</span></div>',
  file: '<div class="ha-file"><span>📋</span><b>Kopiuj</b><small>cała odpowiedź</small></div>',
  load: '<div class="ha-btn ghost">📄 Wczytaj z pliku</div>',
  go: '<div class="ha-btn">▶ Ucz się</div>',
  list: '<div class="ha-form"><i></i><i></i><i></i></div>',
  book: '<div class="ha-file"><span>📖</span><b>Lekcja</b></div>',
  link: '<div class="ha-btn ghost">🔗 Link</div>',
  class: '<div class="ha-btn ghost">🏫 Grupy</div>',
};

export const helpRoutes = [
  [/^#\/help$/, viewHelp],
  [/^#\/help\/(\w+)$/, (id) => viewTopic(id)],
];

function viewHelp() {
  render(`
    ${topbar('❓ Poradnik', '#/')}
    <main class="page help">
      <p class="muted">Instrukcje krok po kroku. Szybki przegląd aplikacji jest w <a href="#/tutorial">samouczku (2 min)</a>.</p>
      <div class="help-list">${Object.entries(TOPICS).map(([id, t]) => `
        <a class="help-item" href="#/help/${id}"><span class="help-icon">${t.icon}</span><span><b>${t.title}</b><small class="muted">${t.lead}</small></span><span aria-hidden="true">›</span></a>`).join('')}
      </div>
    </main>`);
}

function viewTopic(id) {
  const t = TOPICS[id];
  if (!t) return viewHelp();
  render(`
    ${topbar(`${t.icon} ${t.title}`, '#/help')}
    <main class="page help">
      <p class="help-lead">${t.lead}</p>
      ${t.steps ? `<ol class="help-steps">${t.steps.map(([h, text, art], i) => `
        <li style="--i:${i}">
          <span class="help-n">${i + 1}</span>
          <div class="help-body"><b>${h}</b><p>${text}</p></div>
          ${ART[art] ? `<div class="help-art" aria-hidden="true">${ART[art]}</div>` : ''}
        </li>`).join('')}</ol>` : ''}
      ${t.faq ? `<div class="help-faq">${t.faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>` : ''}
      ${t.tips ? `<section class="card-box help-tips"><b>💡 Wskazówki</b><ul>${t.tips.map((x) => `<li>${x}</li>`).join('')}</ul></section>` : ''}
      ${id === 'course' ? '<a class="btn btn-primary btn-wide btn-big" href="#/new">➕ Dodaj sprawdzian</a><a class="btn btn-ghost btn-wide" href="#/help/stuck">🛟 Czat przerwał albo coś nie działa</a>' : ''}
      <a class="btn btn-ghost btn-wide" href="#/help">← Wszystkie instrukcje</a>
    </main>`);
}
