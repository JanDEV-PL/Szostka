// Typed algebra answers: "(x+3)^2", "x²+6x+9", "√3+√2", "2(x−1)(x+1)".
// An answer is right when it equals the model answer for every value of the letters (checked
// at a few random points) and is written in the same form: expanded, factored, with no root
// left in a denominator, no root of a sum, as the model is.

const SUP = { '⁰': 0, '¹': 1, '²': 2, '³': 3, '⁴': 4, '⁵': 5, '⁶': 6, '⁷': 7, '⁸': 8, '⁹': 9 };

function tokenize(src) {
  const s = String(src ?? '')
    .replace(/sqrt|pierw/gi, '√').replace(/cbrt/gi, '∛')
    .replace(/[−–—]/g, '-').replace(/[·×*]/g, '*').replace(/:/g, '/').replace(/\s+/g, '');
  const out = [];
  for (let i = 0; i < s.length;) {
    const c = s[i];
    const num = /^\d+(?:[.,]\d+)?/.exec(s.slice(i));
    if (num) { out.push({ t: 'num', v: Number(num[0].replace(',', '.')) }); i += num[0].length; continue; }
    if (c in SUP) {
      let j = i; let v = '';
      while (j < s.length && s[j] in SUP) v += SUP[s[j++]];
      out.push({ t: '^' }, { t: 'num', v: Number(v) });
      i = j; continue;
    }
    if (/[a-z]/i.test(c)) { out.push({ t: 'var', v: c.toLowerCase() }); i++; continue; }
    if ('+-*/^()√∛'.includes(c)) { out.push({ t: c }); i++; continue; }
    if (c === '[' || c === '{') { out.push({ t: '(' }); i++; continue; }
    if (c === ']' || c === '}') { out.push({ t: ')' }); i++; continue; }
    throw new Error(`znak ${c}`);
  }
  return out;
}

// Grammar: sum := term (('+'|'-') term)* ; term := unary (('*'|'/'|implicit) unary)* ;
// unary := '-' unary | power ; power := atom ('^' unary)? ; atom := num | var | '(' sum ')' | root atom
export function parse(src) {
  const tk = tokenize(src);
  let i = 0;
  const peek = () => tk[i]?.t;
  const eat = (t) => { if (peek() !== t) throw new Error(`oczekiwano ${t}`); i++; };
  const startsAtom = (t) => t === 'num' || t === 'var' || t === '(' || t === '√' || t === '∛';
  function sum() {
    const terms = [{ sign: 1, n: term() }];
    while (peek() === '+' || peek() === '-') { const sign = tk[i++].t === '+' ? 1 : -1; terms.push({ sign, n: term() }); }
    return terms.length === 1 && terms[0].sign === 1 ? terms[0].n : { k: 'sum', terms };
  }
  function term() {
    const fs = [{ div: false, n: unary() }];
    for (;;) {
      if (peek() === '*' || peek() === '/') { const div = tk[i++].t === '/'; fs.push({ div, n: unary() }); }
      else if (startsAtom(peek())) fs.push({ div: false, n: unary() });
      else break;
    }
    return fs.length === 1 ? fs[0].n : { k: 'prod', fs };
  }
  function unary() {
    if (peek() === '-') { i++; return { k: 'neg', a: unary() }; }
    if (peek() === '+') { i++; return unary(); }
    return power();
  }
  function power() {
    const base = atom();
    if (peek() === '^') { i++; return { k: 'pow', a: base, b: peek() === '-' ? unary() : atom() }; }
    return base;
  }
  function atom() {
    const t = tk[i++];
    if (!t) throw new Error('koniec');
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'var') return { k: 'var', v: t.v };
    if (t.t === '(') { const n = sum(); eat(')'); return { k: 'group', a: n }; }
    if (t.t === '√' || t.t === '∛') return { k: 'root', n: t.t === '√' ? 2 : 3, a: power() };
    throw new Error(`nieoczekiwane ${t.t}`);
  }
  const tree = sum();
  if (i !== tk.length) throw new Error('nadmiar');
  return tree;
}

function evaluate(n, env) {
  switch (n.k) {
    case 'num': return n.v;
    case 'var': return env[n.v] ?? NaN;
    case 'group': return evaluate(n.a, env);
    case 'neg': return -evaluate(n.a, env);
    case 'pow': return evaluate(n.a, env) ** evaluate(n.b, env);
    case 'root': { const x = evaluate(n.a, env); return n.n === 3 ? Math.cbrt(x) : Math.sqrt(x); }
    case 'sum': return n.terms.reduce((s, t) => s + t.sign * evaluate(t.n, env), 0);
    case 'prod': return n.fs.reduce((p, f) => (f.div ? p / evaluate(f.n, env) : p * evaluate(f.n, env)), 1);
  }
  return NaN;
}

const vars = (n, set = new Set()) => {
  if (n.k === 'var') set.add(n.v);
  for (const c of [n.a, n.b, ...(n.terms ?? []).map((t) => t.n), ...(n.fs ?? []).map((f) => f.n)]) if (c) vars(c, set);
  return set;
};
const some = (n, test) => test(n) || [n.a, n.b, ...(n.terms ?? []).map((t) => t.n), ...(n.fs ?? []).map((f) => f.n)].some((c) => c && some(c, test));
const strip = (n) => (n.k === 'group' ? strip(n.a) : n.k === 'neg' ? strip(n.a) : n);

const hasGroup = (n) => n.k === 'group' ? true
  : n.k === 'root' ? hasGroup(n.a.k === 'group' ? n.a.a : n.a)
    : [n.a, n.b, ...(n.terms ?? []).map((t) => t.n), ...(n.fs ?? []).map((f) => f.n)].some((c) => c && hasGroup(c));

/** The features of how an expression is written, that the model answer fixes. */
function shape(n) {
  const top = strip(n);
  const hasVar = (x) => vars(x).size > 0;
  return {
    // Brackets that hold something back from being multiplied out; a root's own are not those.
    parens: hasGroup(n),
    // Non-constant factors of the whole: 2(x − 1)(x + 1) has two.
    factors: top.k === 'prod' && top.fs.every((f) => !f.div) ? top.fs.filter((f) => hasVar(f.n)).reduce((k, f) => k + (strip(f.n).k === 'pow' ? evaluate(strip(f.n).b, {}) : 1), 0)
      : top.k === 'pow' && hasVar(top.a) ? evaluate(top.b, {}) : hasVar(top) ? 1 : 0,
    rootDown: some(n, (x) => x.k === 'prod' && x.fs.some((f) => f.div && some(f.n, (y) => y.k === 'root'))),
    rootOfSum: some(n, (x) => x.k === 'root' && some(x.a, (y) => y.k === 'sum')),
  };
}

/**
 * Grades a typed expression against model answers. rating 2 = right; 0 with a note when it is
 * equal but not in the asked form, so the student knows what is missing.
 */
export function gradeExpression(given, accepted) {
  let g;
  try { g = parse(given); } catch { return { rating: 0, note: 'Nie umiem odczytać tego wyrażenia. Potęgi wpisuj jako ² albo ^2, pierwiastek jako √.' } }
  let best = { rating: 0 };
  for (const a of accepted) {
    let m;
    try { m = parse(a); } catch { continue; }
    const names = [...new Set([...vars(m), ...vars(g)])];
    let equal = true;
    for (let k = 0; k < 6 && equal; k++) {
      const env = Object.fromEntries(names.map((v, j) => [v, 0.6 + ((k * 7 + j * 3) % 11) * 0.37 + k * 0.11]));
      const x = evaluate(g, env); const y = evaluate(m, env);
      equal = Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= 1e-7 * Math.max(1, Math.abs(y));
    }
    if (!equal) continue;
    const sg = shape(g); const sm = shape(m);
    const why = !sm.rootDown && sg.rootDown ? 'bez pierwiastka w mianowniku'
      : !sm.rootOfSum && sg.rootOfSum ? 'bez pierwiastka z sumy (uprość go)'
        : sm.factors >= 2 && sg.factors < sm.factors ? `jako iloczyn ${sm.factors} czynników (rozłóż do końca)`
          : !sm.parens && sg.parens ? 'bez nawiasów (wymnóż wszystko)' : '';
    if (!why) return { rating: 2 };
    best = { rating: 0, note: `Wartość się zgadza, ale zapisz wynik ${why}.` };
  }
  return best;
}
