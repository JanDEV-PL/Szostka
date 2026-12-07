// Task format: the LLM prompt, parsing/validation of pasted output, and set sharing.
//
// The format the LLM writes is the same one the app stores and shares, so a set
// exported from the app can be pasted back in exactly like LLM output.

import { GRADE_NAMES } from './srs.js';

export const TYPE_NAMES = {
  flashcard: 'Fiszka',
  choice: 'Wybór',
  truefalse: 'Prawda / fałsz',
  cloze: 'Luka',
  match: 'Pary',
  order: 'Kolejność',
};

const TASKS_FOR_GRADE = { 2: 15, 3: 20, 4: 30, 5: 40, 6: 50 };
const DIFF_MIX = { 2: [55, 35, 10], 3: [50, 40, 10], 4: [40, 40, 20], 5: [30, 40, 30], 6: [25, 40, 35] };

const EXAMPLE = `{
  "tasks": [
    { "type": "flashcard", "q": "Co to jest fotosynteza?", "answer": "Proces, w którym rośliny wytwarzają glukozę z CO₂ i wody przy udziale światła.", "difficulty": 1, "concept": "Fotosynteza", "explain": "Foto = światło, synteza = tworzenie." },
    { "type": "choice", "q": "Gdzie zachodzi fotosynteza?", "options": ["W mitochondriach", "W chloroplastach", "W jądrze komórkowym", "W rybosomach"], "answer": 1, "difficulty": 1, "concept": "Fotosynteza", "explain": "Chloroplasty zawierają chlorofil." },
    { "type": "truefalse", "q": "Produktem ubocznym fotosyntezy jest tlen.", "answer": true, "difficulty": 1, "concept": "Fotosynteza", "explain": "Tlen pochodzi z rozkładu wody." },
    { "type": "cloze", "q": "Zielony barwnik roślin to ___.", "accept": ["chlorofil"], "difficulty": 2, "concept": "Barwniki", "explain": "Chloros (gr.) = zielony." },
    { "type": "match", "q": "Połącz organellum z funkcją", "pairs": [["Mitochondrium", "Oddychanie komórkowe"], ["Chloroplast", "Fotosynteza"], ["Rybosom", "Synteza białek"]], "difficulty": 2, "concept": "Organella", "explain": "" },
    { "type": "order", "q": "Ułóż etapy od pierwszego do ostatniego", "sequence": ["Pochłonięcie światła", "Rozkład wody", "Wytworzenie ATP", "Cykl Calvina"], "difficulty": 3, "concept": "Etapy fotosyntezy", "explain": "Najpierw faza jasna, potem ciemna." }
  ]
}`;

export function buildPrompt(course) {
  const grade = course.targetGrade;
  const n = TASKS_FOR_GRADE[grade] ?? 30;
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
- Około ${n} zadań po polsku, pokrywających CAŁY materiał, nie tylko początek.
- Każde zadanie sprawdza jedną konkretną rzecz.
- "concept" to nazwa zagadnienia (2–4 słowa), czyli działu materiału, a nie pojedynczego faktu. Podziel materiał na ${concepts} zagadnień, każde z co najmniej 3 zadaniami, i pisz ich nazwy zawsze identycznie (np. wszystkie zadania o izotopach mają "concept": "Izotopy"). Aplikacja robi z nich ścieżkę nauki.
- "difficulty": 1 = podstawy (definicje, fakty), 2 = zrozumienie i zastosowanie, 3 = trudne, łączenie wiadomości. Proporcje mniej więcej ${a}% / ${b}% / ${c}%.
- Mieszaj typy: "flashcard" do pojęć i faktów, "choice" do odróżniania podobnych rzeczy, "truefalse" do typowych błędnych przekonań, "cloze" do kluczowych terminów, "match" do przyporządkowań (2–6 par), "order" do etapów, procesów i chronologii (3–7 elementów).
- W "choice" złe odpowiedzi mają być wiarygodne (typowe pomyłki uczniów). "answer" to numer poprawnej odpowiedzi liczony od 0.
- W "cloze" zaznacz dokładnie jedną lukę jako ___ (trzy podkreślniki), a w "accept" podaj wszystkie akceptowalne odpowiedzi (krótkie, 1–3 słowa, łatwe do wpisania na telefonie).
- W "match" każdy element po prawej stronie ma być inny (bez powtórek typu dwa razy „Jonowe”).
- "order" tylko wtedy, gdy kolejność jest jednoznaczna (etapy procesu, chronologia). Podaj elementy w POPRAWNEJ kolejności — aplikacja sama je wymiesza.
- "explain": 1–2 zdania wyjaśnienia albo skojarzenie/mnemotechnika ułatwiająca zapamiętanie.
- Wzory pisz zwykłym tekstem (np. a² + b² = c², √2, H₂O), bez LaTeX-a.
- Trzymaj się materiału i nie wymyślaj faktów. Jeśli materiał jest skąpy, uzupełnij go standardową wiedzą szkolną.
- Odpowiedz WYŁĄCZNIE poprawnym JSON-em w bloku \`\`\`json, bez żadnego tekstu przed ani po.

Dokładny format (przykład):
${EXAMPLE}`;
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
};

// Generous caps keep a malicious set from freezing the phone with giant strings.
const str = (v) => (v == null ? '' : String(v).trim().slice(0, 1000));
const strList = (v) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

/** Pulls the JSON object out of whatever the chatbot returned (fences, prose, trailing commas). */
export function extractJson(text) {
  let t = String(text || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const start = t.search(/[[{]/);
  if (start < 0) throw new Error('Nie widzę tu żadnego JSON-a. Wklej całą odpowiedź czatu.');
  const open = t[start];
  const end = t.lastIndexOf(open === '{' ? '}' : ']');
  if (end <= start) throw new Error('JSON jest ucięty — czat chyba nie dokończył odpowiedzi. Poproś go: „dokończ”.');
  const body = t.slice(start, end + 1);
  try {
    return JSON.parse(body);
  } catch {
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
  };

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
      return { ...base, options, answer };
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
      return { ...base, q: text, accept };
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
  }
  throw new Error('nieobsługiwany typ');
}

/**
 * Parses pasted text. Returns { tasks, errors, meta } where meta carries
 * subject/topic/testDate when the text is a shared set.
 */
export function parseTasks(text) {
  const data = extractJson(text);
  const list = Array.isArray(data) ? data : data.tasks ?? data.zadania ?? data.items;
  if (!Array.isArray(list) || !list.length) throw new Error('W JSON-ie nie ma listy „tasks”.');
  const tasks = [];
  const errors = [];
  if (list.length > 500) throw new Error('Za dużo zadań naraz (maksymalnie 500).');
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
  };
  return { tasks, errors, meta };
}

// ---------------------------------------------------------------------------
// Sharing a set (no server: the whole set travels inside the link)

const TASK_FIELDS = ['type', 'q', 'answer', 'options', 'accept', 'pairs', 'sequence', 'difficulty', 'concept', 'explain'];

export function setToJson(course) {
  const tasks = course.items.map((it) => Object.fromEntries(TASK_FIELDS.filter((f) => it[f] !== undefined && it[f] !== '').map((f) => [f, it[f]])));
  return JSON.stringify({ subject: course.subject, topic: course.topic, testDate: course.testDate, tasks });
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

