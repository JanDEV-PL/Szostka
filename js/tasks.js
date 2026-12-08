// Task format: the LLM prompt, parsing/validation of pasted output, and set sharing.
//
// The format the LLM writes is the same one the app stores and shares, so a set
// exported from the app can be pasted back in exactly like LLM output.

import { hasDiagram } from './diagrams.js';
import { GRADE_NAMES } from './srs.js';
import { normalizeAnswer as normalizeKey } from './util.js';

export const TYPE_NAMES = {
  flashcard: 'Fiszka',
  choice: 'Wybór',
  truefalse: 'Prawda / fałsz',
  cloze: 'Luka',
  match: 'Pary',
  order: 'Kolejność',
  multi: 'Kilka poprawnych',
  sort: 'Grupy',
  error: 'Znajdź błąd',
};

const TASKS_FOR_GRADE = { 2: 24, 3: 32, 4: 42, 5: 52, 6: 64 };
const DIFF_MIX = { 2: [55, 35, 10], 3: [50, 40, 10], 4: [40, 40, 20], 5: [30, 40, 30], 6: [25, 40, 35] };

const EXAMPLE = `{
  "lessons": [
    { "concept": "Fotosynteza", "title": "Jak roślina robi sobie jedzenie", "text": "Fotosynteza to proces, w którym roślina z dwutlenku węgla i wody wytwarza glukozę. Energię bierze ze światła, a pochłania je **chlorofil** w chloroplastach.\nUbocznym produktem jest tlen, który oddychamy.", "points": ["Substraty: CO₂ + H₂O + światło", "Produkty: glukoza + O₂", "Miejsce: chloroplasty"], "example": "6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂" }
  ],
  "tasks": [
    { "type": "flashcard", "q": "Co to jest fotosynteza?", "answer": "Proces, w którym rośliny wytwarzają glukozę z CO₂ i wody przy udziale światła.", "difficulty": 1, "concept": "Fotosynteza", "explain": "Foto = światło, synteza = tworzenie." },
    { "type": "choice", "q": "Gdzie zachodzi fotosynteza?", "options": ["W mitochondriach", "W chloroplastach", "W jądrze komórkowym", "W rybosomach"], "answer": 1, "difficulty": 1, "concept": "Fotosynteza", "explain": "Chloroplasty zawierają chlorofil.", "hint": "Fotosynteza potrzebuje zielonego barwnika, który pochłania światło. Pomyśl, w którym organellum go znajdziesz." },
    { "type": "truefalse", "q": "Produktem ubocznym fotosyntezy jest tlen.", "answer": true, "difficulty": 1, "concept": "Fotosynteza", "explain": "Tlen pochodzi z rozkładu wody." },
    { "type": "cloze", "q": "Zielony barwnik roślin to ___.", "accept": ["chlorofil"], "difficulty": 2, "concept": "Barwniki", "explain": "Chloros (gr.) = zielony." },
    { "type": "match", "q": "Połącz organellum z funkcją", "pairs": [["Mitochondrium", "Oddychanie komórkowe"], ["Chloroplast", "Fotosynteza"], ["Rybosom", "Synteza białek"]], "difficulty": 2, "concept": "Organella", "explain": "" },
    { "type": "order", "q": "Ułóż etapy od pierwszego do ostatniego", "sequence": ["Pochłonięcie światła", "Rozkład wody", "Wytworzenie ATP", "Cykl Calvina"], "difficulty": 3, "concept": "Etapy fotosyntezy", "explain": "Najpierw faza jasna, potem ciemna." },
    { "type": "multi", "q": "Które z tych są substratami fotosyntezy?", "options": ["Woda", "Tlen", "Dwutlenek węgla", "Glukoza", "Energia świetlna"], "answers": [0, 2, 4], "difficulty": 2, "concept": "Fotosynteza", "explain": "Tlen i glukoza to produkty." },
    { "type": "sort", "q": "Podziel na substraty i produkty fotosyntezy", "groups": [{ "name": "Substraty", "items": ["CO₂", "H₂O"] }, { "name": "Produkty", "items": ["O₂", "Glukoza"] }], "difficulty": 1, "concept": "Fotosynteza", "explain": "" },
    { "type": "error", "q": "Fotosynteza zachodzi w mitochondriach komórek roślinnych.", "wrong": "mitochondriach", "fix": "chloroplastach", "difficulty": 2, "concept": "Fotosynteza", "explain": "Mitochondria służą do oddychania." }
  ]
}`;

/** What a lesson must hold, the same for the first request and for lessons alone. */
const LESSON_RULES = '"concept" identyczny jak w zadaniach, "title" (krótki, chwytliwy tytuł), "text" (wyjaśnienie CAŁEGO zagadnienia prostymi zdaniami po polsku, zwykle 6–10 zdań w 2–3 akapitach oddzielonych \\n: co to jest, jak to działa i dlaczego, z nazwami, podziałami i liczbami; najważniejsze słowa w **gwiazdkach**), "points" (3–6 krótkich haseł do zapamiętania, w skrócie, a nie te same zdania co w "text"), "example" (konkretny przykład z życia, wzór albo skojarzenie, którego nie ma w "text"). Lekcja ma zawierać wszystko, o co pytają zadania z tego zagadnienia, a zadania mają sprawdzić całą lekcję.';

/** What the chat sends back: whole ```json blocks in the message itself (no files to download); never a cut set. */
const OUTPUT_RULES = (n) => `- Napisz WSZYSTKIE zadania (około ${n}) i wszystkie lekcje. NIE skracaj, nie pomijaj, nie pisz „…”, „itd.”, „i tak dalej” ani „pozostałe analogicznie”, nie pytaj o nic.
${PARTS_RULES('najpierw lekcje po najwyżej ' + PART_LESSONS + ', potem zadania po najwyżej ' + PART_TASKS, '{ "part": 1, "parts": N, "lessons": [...] } albo { "part": 2, "parts": N, "tasks": [...] }')}`;

/**
 * The answer comes in short messages, one ```json block each, sent one at a time: a phone's
 * clipboard cannot hold a long answer, and no file has to be downloaded.
 */
const PARTS_RULES = (split, shape) => `- NIE twórz plików ani linków do pobrania i nie uruchamiaj kodu.
- Uczeń kopiuje odpowiedzi na telefonie, a schowek nie mieści długich wiadomości. Dlatego wysyłaj całość w KILKU KRÓTKICH WIADOMOŚCIACH: ${split} w jednej wiadomości. Najpierw policz, ile będzie części (N).
- Każda wiadomość to dokładnie jeden kompletny, poprawny blok \`\`\`json: ${shape}. Pod blokiem napisz tylko „Napisz DALEJ” (a pod ostatnią częścią „KONIEC”), nic więcej.
- Po każdej części zatrzymaj się. Gdy uczeń napisze „dalej”, wyślij następną część, bez powtarzania tego, co już było. Nie zmniejszaj liczby zadań, żeby było mniej części.`;

/** Size of one copyable part of a chatbot answer: short enough for a phone's clipboard. */
const PART_TASKS = 12;
const PART_LESSONS = 4;

const conceptKey = (s) => String(s || '').trim().toLowerCase();
const conceptsOf = (course) => [...new Set(course.items.map((it) => it.concept || 'Ogólne'))];
const lessonConcepts = (course) => new Set((course.lessons || []).map((l) => conceptKey(l.concept)));
/** Concepts that have tasks but no lesson yet. */
export const conceptsWithoutLesson = (course) => conceptsOf(course).filter((k) => !lessonConcepts(course).has(conceptKey(k)));

/** Existing questions, so a follow-up request asks for new ones instead of repeats. */
function existingList(course, max = 80) {
  const qs = course.items.slice(0, max).map((it) => `- [${it.concept || 'Ogólne'}] ${it.q.slice(0, 90)}`);
  return qs.join('\n') + (course.items.length > max ? `\n- … i ${course.items.length - max} innych` : '');
}

export function buildPrompt(course) {
  const grade = course.targetGrade;
  const more = course.items.length > 0;
  const n = more ? Math.max(15, Math.round((TASKS_FOR_GRADE[grade] ?? 30) * 0.6)) : TASKS_FOR_GRADE[grade] ?? 30;
  const [a, b, c] = DIFF_MIX[grade] ?? DIFF_MIX[4];
  const concepts = `${Math.max(3, Math.round(n / 7))}–${Math.max(5, Math.round(n / 4))}`;
  return `Jesteś doświadczonym nauczycielem przedmiotu: ${course.subject}. Przygotuj zestaw zadań do nauki na sprawdzian dla ucznia.

Temat sprawdzianu: ${course.topic}
Uczeń celuje w ocenę ${grade} (${GRADE_NAMES[grade]}).

Materiał (notatki / zakres z podręcznika):
"""
[WKLEJ TUTAJ SWOJE NOTATKI, ZAKRES MATERIAŁU ALBO DOŁĄCZ ZDJĘCIA NOTATEK]
"""

Wymagania:
${more ? `- Uczeń ma już te zadania (NIE powtarzaj ich, napisz NOWE, sprawdzające inne rzeczy albo te same z innej strony):
${existingList(course)}
- Około ${n} nowych zadań po polsku. Używaj tych samych nazw zagadnień co wyżej, a nowe zagadnienia dodawaj tylko dla nieobjętego materiału.
- Lekcje ("lessons") napisz tylko dla zagadnień, które nie mają jeszcze lekcji${conceptsWithoutLesson(course).length ? `: ${conceptsWithoutLesson(course).join(', ')}` : ' (wszystkie już mają, więc "lessons" może być puste)'}, oraz dla nowych zagadnień.` : `- Około ${n} zadań po polsku, pokrywających CAŁY materiał, nie tylko początek.`}
- "lessons": ${more ? 'lekcja' : 'dla KAŻDEGO zagadnienia jedna'} lekcja, którą uczeń przeczyta przed zadaniami. ${LESSON_RULES}
- Każde zadanie sprawdza jedną konkretną rzecz i każde INNĄ. Nie pytaj o ten sam fakt kilka razy w różnych formach (np. fiszka, luka i prawda/fałsz o tym samym), tylko sprawdź kolejny fakt z materiału. To samo dotyczy różnych zagadnień: jeden fakt sprawdzaj tylko w jednym z nich.
- Pokryj CAŁY materiał: każde pojęcie, proces, podział, przykład i zależność z notatek ma swoje zadanie. Zadania mają sprawdzać nie tylko definicje, ale też rozumienie (dlaczego, co się stanie, gdy…, porównania).
- "concept" to nazwa zagadnienia (2–4 słowa), czyli działu materiału, a nie pojedynczego faktu. ${more ? 'Każde zagadnienie ma mieć co najmniej 3 zadania. Pisz' : `Podziel materiał na ${concepts} zagadnień, każde z co najmniej 3 zadaniami, i pisz`} ich nazwy zawsze identycznie (np. wszystkie zadania o izotopach mają "concept": "Izotopy"). Aplikacja robi z nich ścieżkę nauki.
- "difficulty": 1 = podstawy (definicje, fakty), 2 = zrozumienie i zastosowanie, 3 = trudne, łączenie wiadomości. Proporcje mniej więcej ${a}% / ${b}% / ${c}%.
- Mieszaj typy, żeby nauka była ciekawa: "flashcard" do pojęć i faktów, "choice" do odróżniania podobnych rzeczy, "truefalse" do typowych błędnych przekonań, "cloze" do kluczowych terminów, "match" do przyporządkowań (2–6 par), "order" do etapów, procesów i chronologii (3–7 elementów), "multi" gdy poprawnych odpowiedzi jest kilka, "sort" do podziału na 2–3 grupy (4–10 elementów razem), "error" do wyłapywania typowych pomyłek.
- W "multi" "answers" to lista numerów WSZYSTKICH poprawnych odpowiedzi (od 0), co najmniej jedna poprawna i jedna błędna.
- W "error" "q" to zdanie z jednym błędem merytorycznym, "wrong" to dokładnie ten błędny fragment (1–3 słowa, skopiowany ze zdania), a "fix" to poprawna wersja. Zdanie musi dać się poprawić tylko w tym jednym miejscu: bez porównań i zależności typu „gdy X rośnie, Y spada”, które można naprawić, zmieniając dowolną stronę.
- W "choice" złe odpowiedzi mają być wiarygodne (typowe pomyłki uczniów). "answer" to numer poprawnej odpowiedzi liczony od 0.
- W "cloze" zaznacz dokładnie jedną lukę jako ___ (trzy podkreślniki), a w "accept" podaj WSZYSTKIE odpowiedzi, które nauczyciel by uznał (krótkie, 1–3 słowa, łatwe do wpisania na telefonie): synonimy, formy gramatyczne, skróty w każdej spotykanej kolejności liter (np. "CHONPS" i "CHNOPS"), zapis słowny i liczbowy.
- W "match" każdy element po prawej stronie ma być inny (bez powtórek typu dwa razy „Jonowe”).
- "order" tylko wtedy, gdy kolejność jest jednoznaczna (etapy procesu, chronologia). Podaj elementy w POPRAWNEJ kolejności — aplikacja sama je wymiesza.
- "explain": 1–2 zdania wyjaśnienia albo skojarzenie/mnemotechnika ułatwiająca zapamiętanie.
- "hint": 1–3 zdania, które tłumaczą temat zadania (pojęcie, regułę, wzór, jak do tego dojść), ale NIE podają odpowiedzi. Uczeń widzi je po kliknięciu „?”, zanim odpowie.
- Wzory pisz zwykłym tekstem (np. a² + b² = c², √2, H₂O), bez LaTeX-a.
- Trzymaj się materiału i nie wymyślaj faktów. Jeśli materiał jest skąpy, uzupełnij go standardową wiedzą szkolną.
${OUTPUT_RULES(n)}

Dokładny format (przykład):
${EXAMPLE}`;
}

/** Asks only for lessons for the concepts a course already has tasks in. */
export function buildLessonsPrompt(course) {
  const missing = conceptsWithoutLesson(course);
  const concepts = missing.length ? missing : conceptsOf(course);
  const sample = concepts.map((k) => {
    const qs = course.items.filter((it) => conceptKey(it.concept || 'Ogólne') === conceptKey(k)).slice(0, 4).map((it) => `   - ${it.q.slice(0, 100)}`);
    return `- ${k}\n${qs.join('\n')}`;
  }).join('\n');
  return `Jesteś doświadczonym nauczycielem przedmiotu: ${course.subject}. Uczeń przygotowuje się do sprawdzianu „${course.topic}” i celuje w ocenę ${course.targetGrade}.

Ma już zadania podzielone na zagadnienia (pod każdym przykładowe pytania):
${sample}

Napisz do każdego z tych zagadnień jedną lekcję, którą uczeń przeczyta przed rozwiązywaniem zadań.
- ${LESSON_RULES}
- Lekcja z jednego zagadnienia nie powtarza tego, co jest w lekcji innego.
- Wzory zwykłym tekstem (np. H₂O, a² + b²), bez LaTeX-a. Nie wymyślaj faktów.
- Napisz lekcje do WSZYSTKICH ${concepts.length} zagadnień: nie skracaj i nie pomijaj żadnego.
${PARTS_RULES('najwyżej ' + PART_LESSONS + ' lekcje', '{ "part": 1, "parts": N, "lessons": [...] }')}

Format jednej części:
{ "part": 1, "parts": N, "lessons": [ { "concept": "...", "title": "...", "text": "...", "points": ["...", "..."], "example": "..." } ] }`;
}

// ---------------------------------------------------------------------------
// Parsing

const TYPE_ALIASES = {
  flashcard: 'flashcard', fiszka: 'flashcard', card: 'flashcard',
  choice: 'choice', wybor: 'choice', 'wybór': 'choice', mcq: 'choice', abcd: 'choice', quiz: 'choice',
  truefalse: 'truefalse', tf: 'truefalse', prawda_falsz: 'truefalse', 'true_false': 'truefalse',
  cloze: 'cloze', luka: 'cloze', fill: 'cloze', gap: 'cloze',
  match: 'match', pary: 'match', pairs: 'match', matching: 'match',
  order: 'order', kolejnosc: 'order', 'kolejność': 'order', sequence: 'order', ordering: 'order',
  multi: 'multi', multiple: 'multi', checkbox: 'multi', wielokrotny: 'multi',
  sort: 'sort', groups: 'sort', grupy: 'sort', categorize: 'sort', categories: 'sort', kategorie: 'sort',
  error: 'error', mistake: 'error', blad: 'error', 'błąd': 'error', find_error: 'error',
};

// Generous caps keep a malicious set from freezing the phone with giant strings.
const str = (v) => (v == null ? '' : String(v).trim().slice(0, 1000));
const strList = (v) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

/**
 * Long answers sometimes stop mid-task. Cuts back to the last complete object and
 * closes the open lists, so everything that did arrive can still be used.
 */
function salvage(body) {
  if (body[0] !== '{') return null;
  let cut = body.length;
  for (let tries = 0; tries < 300; tries++) {
    cut = body.lastIndexOf('}', cut - 1);
    if (cut <= 0) return null;
    const head = body.slice(0, cut + 1).replace(/,\s*$/, '');
    // Close whatever is still open, innermost first.
    const stack = [];
    let inStr = false;
    for (let i = 0; i < head.length; i++) {
      const ch = head[i];
      if (inStr) {
        if (ch === '\\') i++;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') inStr = true;
      else if (ch === '{' || ch === '[') stack.push(ch);
      else if (ch === '}' || ch === ']') stack.pop();
    }
    if (inStr) continue;
    const closing = stack.reverse().map((ch) => (ch === '{' ? '}' : ']')).join('');
    try {
      const data = JSON.parse(head + closing);
      if (data && typeof data === 'object') return Object.assign(data, { truncated: true });
    } catch { /* try an earlier cut */ }
  }
  return null;
}

/** Pulls the JSON object out of whatever the chatbot returned (fences, prose, trailing commas). */
export function extractJson(text) {
  let t = String(text || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const start = t.search(/[[{]/);
  if (start < 0) throw new Error('Nie widzę tu żadnego JSON-a. Wklej całą odpowiedź czatu.');
  const open = t[start];
  const end = t.lastIndexOf(open === '{' ? '}' : ']');
  if (end <= start) throw new Error('JSON jest ucięty: czat chyba nie dokończył odpowiedzi. Poproś go: „dokończ”.');
  const body = t.slice(start, end + 1);
  try {
    return JSON.parse(body);
  } catch {
    const salvaged = salvage(body);
    if (salvaged) return salvaged;
    // Common LLM slip-ups: trailing commas and smart quotes.
    const repaired = body.replace(/,\s*([}\]])/g, '$1').replace(/[“”„]/g, '"');
    try {
      return JSON.parse(repaired);
    } catch (err) {
      throw new Error(`JSON ma błąd składni (${err.message}). Poproś czat: „popraw JSON”.`);
    }
  }
}

/** Checks and cleans one task (also used by the task editor). Throws with a reason. */
export function validateTask(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('to nie jest obiekt');
  const type = TYPE_ALIASES[str(raw.type || raw.typ).toLowerCase()];
  if (!type) throw new Error(`nieznany typ „${str(raw.type || raw.typ)}”`);
  const q = str(raw.q ?? raw.question ?? raw.front ?? raw.pytanie ?? raw.text ?? raw.statement);
  const base = {
    type,
    q,
    difficulty: Math.min(3, Math.max(1, Math.round(Number(raw.difficulty ?? raw.trudnosc) || 2))),
    concept: str(raw.concept ?? raw.zagadnienie).slice(0, 60),
    explain: str(raw.explain ?? raw.explanation ?? raw.wyjasnienie),
    // A drawn figure from the app's own set (js/diagrams.js), by name.
    ...(hasDiagram(str(raw.diagram)) && { diagram: str(raw.diagram) }),
  };
  const hint = str(raw.hint ?? raw.podpowiedz ?? raw.wskazowka);
  if (hint) base.hint = hint;

  switch (type) {
    case 'flashcard': {
      const answer = str(raw.answer ?? raw.back ?? raw.a);
      if (!q || !answer) throw new Error('fiszka bez przodu lub tyłu');
      return { ...base, answer };
    }
    case 'choice': {
      const options = strList(raw.options ?? raw.odpowiedzi);
      if (!q || options.length < 2 || options.length > 6) throw new Error('wybór wymaga pytania i 2–6 odpowiedzi');
      let answer = raw.answer ?? raw.correct ?? raw.poprawna;
      if (typeof answer === 'string') {
        const letter = answer.trim().toUpperCase();
        answer = /^[A-F]$/.test(letter) && !options.includes(answer.trim())
          ? letter.charCodeAt(0) - 65
          : /^\d+$/.test(letter) ? Number(letter) : options.indexOf(answer.trim());
      }
      if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) throw new Error('zły numer poprawnej odpowiedzi');
      // Other wordings a typed answer may use once the task is asked without options.
      const accept = strList(raw.accept);
      return { ...base, options, answer, ...(accept.length ? { accept } : {}) };
    }
    case 'truefalse': {
      let answer = raw.answer ?? raw.prawda;
      if (typeof answer === 'string') {
        const v = answer.trim().toLowerCase();
        answer = ['true', 'prawda', 'tak', 'p'].includes(v) ? true : ['false', 'fałsz', 'falsz', 'nie', 'f'].includes(v) ? false : null;
      }
      if (!q || typeof answer !== 'boolean') throw new Error('prawda/fałsz bez zdania lub odpowiedzi');
      return { ...base, answer };
    }
    case 'cloze': {
      let accept = strList(raw.accept);
      if (!accept.length && raw.answer != null) accept = Array.isArray(raw.answer) ? strList(raw.answer) : [str(raw.answer)];
      const text = q.replace(/_{3,}|\[\s*\.\.\.\s*\]|\.{3,}/, '___');
      if (!text.includes('___') || !accept.length) throw new Error('luka bez „___” lub bez odpowiedzi');
      // math: the answer is an expression, graded by value and form (js/algebra.js).
      return { ...base, q: text, accept, ...(raw.math === true && { math: true }) };
    }
    case 'match': {
      const pairs = (Array.isArray(raw.pairs ?? raw.pary) ? (raw.pairs ?? raw.pary) : [])
        .map((p) => (Array.isArray(p) ? [str(p[0]), str(p[1])] : [str(p?.left), str(p?.right)]))
        .filter(([l, r]) => l && r);
      if (pairs.length < 2) throw new Error('pary wymagają co najmniej 2 par');
      // The right side may repeat ("NaCl → Jonowe", "MgO → Jonowe"): the lesson compares by text.
      // A repeated left side would make the answer ambiguous.
      if (new Set(pairs.map((p) => p[0])).size !== pairs.length) throw new Error('pary mają powtórzony lewy element');
      if (new Set(pairs.map((p) => p[1])).size < 2) throw new Error('pary mają tylko jedną odpowiedź po prawej');
      return { ...base, q: q || 'Połącz w pary', pairs: pairs.slice(0, 6) };
    }
    case 'order': {
      const sequence = strList(raw.sequence ?? raw.items ?? raw.elementy);
      if (sequence.length < 3 || new Set(sequence).size !== sequence.length) throw new Error('kolejność wymaga 3+ różnych elementów');
      return { ...base, q: q || 'Ułóż we właściwej kolejności', sequence: sequence.slice(0, 8) };
    }
    case 'multi': {
      const options = strList(raw.options ?? raw.odpowiedzi);
      const list = raw.answers ?? raw.correct ?? raw.answer;
      const answers = [...new Set((Array.isArray(list) ? list : [list]).map(Number))].filter((i) => Number.isInteger(i) && i >= 0 && i < options.length).sort((a, b) => a - b);
      if (!q || options.length < 3 || options.length > 8) throw new Error('„kilka poprawnych” wymaga pytania i 3–8 odpowiedzi');
      if (!answers.length || answers.length === options.length) throw new Error('„kilka poprawnych” wymaga co najmniej jednej poprawnej i jednej błędnej odpowiedzi');
      return { ...base, options, answers };
    }
    case 'sort': {
      const groups = (Array.isArray(raw.groups ?? raw.grupy) ? (raw.groups ?? raw.grupy) : [])
        .map((g) => ({ name: str(g?.name ?? g?.nazwa).slice(0, 60), items: strList(g?.items ?? g?.elementy).slice(0, 8) }))
        .filter((g) => g.name && g.items.length);
      const all = groups.flatMap((g) => g.items.map(normalizeKey));
      if (groups.length < 2 || groups.length > 4) throw new Error('grupy wymagają 2–4 grup z elementami');
      if (all.length < 3 || new Set(all).size !== all.length) throw new Error('grupy wymagają 3+ różnych elementów');
      return { ...base, q: q || 'Przydziel do grup', groups };
    }
    case 'error': {
      const wrong = str(raw.wrong ?? raw.error ?? raw.blad ?? raw['błąd']);
      const fix = str(raw.fix ?? raw.correct ?? raw.poprawnie);
      if (!q || !wrong || !fix) throw new Error('„znajdź błąd” wymaga zdania, błędnego fragmentu i poprawki');
      const words = q.split(/\s+/).map(normalizeKey);
      const bad = wrong.split(/\s+/).map(normalizeKey);
      const found = words.some((_, i) => bad.every((b, k) => words[i + k] === b));
      if (!found) throw new Error('błędnego fragmentu nie ma w zdaniu');
      return { ...base, wrong, fix };
    }
  }
  throw new Error('nieobsługiwany typ');
}

const LESSON_TEXT_MAX = 3000;

/** Checks and cleans one lesson. Throws with a reason. */
export function validateLesson(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('to nie jest obiekt');
  const concept = str(raw.concept ?? raw.zagadnienie).slice(0, 60);
  const text = String(raw.text ?? raw.body ?? raw.content ?? raw.tekst ?? raw.tresc ?? '').trim().slice(0, LESSON_TEXT_MAX);
  if (!concept || !text) throw new Error('lekcja bez zagadnienia lub treści');
  return {
    concept,
    title: str(raw.title ?? raw.tytul ?? raw.tytuł).slice(0, 120) || concept,
    text,
    points: strList(raw.points ?? raw.punkty ?? raw.keyPoints).slice(0, 8),
    example: str(raw.example ?? raw.przyklad ?? raw.przykład),
    // A drawn diagram from the app's own set (js/diagrams.js), by name.
    ...(hasDiagram(str(raw.diagram)) && { diagram: str(raw.diagram) }),
  };
}

/**
 * Parses pasted text into { tasks, lessons, errors, meta, truncated }; meta carries
 * subject/topic/testDate when the text is a shared set. A chatbot answer may come in
 * several ```json parts (pasted at once or one by one): each is read on its own and
 * the results are merged.
 */
export function parseTasks(text) {
  let blocks = String(text || '').split(/```(?:json)?/i).filter((_, i) => i % 2 === 1).filter((b) => /[[{]/.test(b));
  // Parts without fences (typical in a file the chat saved): one JSON object after another.
  if (blocks.length <= 1) blocks = topLevelValues(blocks[0] ?? String(text || ''));
  if (blocks.length <= 1) return parseOne(text);
  const out = { tasks: [], lessons: [], errors: [], meta: {}, truncated: false };
  let firstError = null;
  blocks.forEach((block, n) => {
    try {
      const r = parseOne(block);
      out.tasks.push(...r.tasks);
      out.lessons.push(...r.lessons);
      out.errors.push(...r.errors.map((e) => `część ${n + 1}, ${e}`));
      for (const [k, v] of Object.entries(r.meta)) if (v && (!out.meta[k] || (k === 'part' && v > out.meta[k]))) out.meta[k] = v;
      if (r.meta.part) (out.meta.partsSeen ??= []).push(r.meta.part);
      out.truncated ||= r.truncated;
    } catch (err) {
      firstError ??= err;
      out.errors.push(`część ${n + 1}: ${err.message}`);
    }
  });
  if (!out.tasks.length && !out.lessons.length && firstError) throw firstError;
  if (out.tasks.length > 500) throw new Error('Za dużo zadań naraz (maksymalnie 500).');
  return out;
}

/**
 * Splits text into its top-level JSON values ({…} {…} …), ignoring anything in between.
 * An unfinished last value is kept, so a cut-off answer can still be salvaged.
 */
function topLevelValues(text) {
  const out = [];
  let depth = 0;
  let start = -1;
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === '\\') i++;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') {
      if (depth > 0) inStr = true;
    } else if (ch === '{' || ch === '[') {
      if (depth++ === 0) start = i;
    } else if ((ch === '}' || ch === ']') && depth > 0 && --depth === 0) {
      out.push(text.slice(start, i + 1));
      start = -1;
    }
  }
  if (depth > 0 && start >= 0) out.push(text.slice(start));
  return out;
}

/** "3", 3 or "3/8" as 3; anything else as 0. */
const partNo = (v) => Math.min(Math.max(parseInt(v, 10) || 0, 0), 99);

/** [{ lessons }, { tasks }, …]: a list of parts rather than a list of tasks. */
const isPartList = (data) => Array.isArray(data) && data.length > 0
  && data.every((x) => x && typeof x === 'object' && !Array.isArray(x) && !x.type && (Array.isArray(x.tasks) || Array.isArray(x.lessons)));

function parseOne(text) {
  let data = extractJson(text);
  if (isPartList(data)) data = { lessons: data.flatMap((x) => x.lessons ?? []), tasks: data.flatMap((x) => x.tasks ?? []) };
  const found = Array.isArray(data) ? data : data.tasks ?? data.zadania ?? data.items;
  const list = Array.isArray(found) ? found : [];
  const rawLessons = Array.isArray(data) ? [] : data.lessons ?? data.lekcje ?? [];
  if (!list.length && !(Array.isArray(rawLessons) && rawLessons.length)) throw new Error('W JSON-ie nie ma listy „tasks” ani „lessons”.');
  const tasks = [];
  const lessons = [];
  const errors = [];
  if (list.length > 500) throw new Error('Za dużo zadań naraz (maksymalnie 500).');
  if (Array.isArray(rawLessons)) {
    rawLessons.slice(0, 60).forEach((raw, i) => {
      try {
        lessons.push(validateLesson(raw));
      } catch (err) {
        errors.push(`lekcja #${i + 1}: ${err.message}`);
      }
    });
  }
  list.forEach((raw, i) => {
    try {
      tasks.push(validateTask(raw));
    } catch (err) {
      errors.push(`#${i + 1}: ${err.message}`);
    }
  });
  const meta = Array.isArray(data) ? {} : {
    subject: str(data.subject),
    topic: str(data.topic),
    testDate: /^\d{4}-\d{2}-\d{2}$/.test(str(data.testDate)) ? str(data.testDate) : '',
    part: partNo(data.part),
    parts: partNo(data.parts),
  };
  return { tasks, lessons, errors, meta, truncated: Boolean(data.truncated) };
}

// ---------------------------------------------------------------------------
// Sharing a set (no server: the whole set travels inside the link)

const TASK_FIELDS = ['type', 'q', 'answer', 'answers', 'options', 'accept', 'pairs', 'sequence', 'groups', 'wrong', 'fix', 'difficulty', 'concept', 'explain'];

export function setToJson(course) {
  const tasks = course.items.map((it) => Object.fromEntries(TASK_FIELDS.filter((f) => it[f] !== undefined && it[f] !== '').map((f) => [f, it[f]])));
  const lessons = (course.lessons || []).map(({ concept, title, text, points, example }) => ({ concept, title, text, points, example }));
  return JSON.stringify({ subject: course.subject, topic: course.topic, testDate: course.testDate, ...(lessons.length ? { lessons } : {}), tasks });
}

const fromB64Url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0));

const MAX_SET_BYTES = 2_000_000;

/** Streams bytes through a (de)compressor, refusing outputs that balloon (zip bombs). */
async function pipe(bytes, stream) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_SET_BYTES) {
      reader.cancel();
      throw new Error('Zestaw jest podejrzanie duży.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function chunkedB64(bytes) {
  // String.fromCharCode(...bytes) overflows the stack on large arrays.
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function encodeShare(json) {
  const raw = new TextEncoder().encode(json);
  if ('CompressionStream' in window) return 'z' + chunkedB64(await pipe(raw, new CompressionStream('deflate-raw')));
  return 'j' + chunkedB64(raw);
}

export async function decodeShare(code) {
  const bytes = fromB64Url(code.slice(1));
  if (code[0] === 'z') return new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw')));
  if (code[0] === 'j') {
    if (bytes.length > MAX_SET_BYTES) throw new Error('Zestaw jest podejrzanie duży.');
    return new TextDecoder().decode(bytes);
  }
  throw new Error('Nieznany format linku.');
}

