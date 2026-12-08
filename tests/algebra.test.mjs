// Typed algebra answers: right by value and by form.
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failed++; };
const errors = [];
const browser = await chromium.launch();
const page = await phone(browser, errors, 'alg');
await page.goto(BASE);
await welcome(page, 'Ola');

const cases = [
  ['x^2+10x+25', 'x² + 10x + 25', 2], ['x²+10x+25', 'x² + 10x + 25', 2], ['25 + 10x + x^2', 'x² + 10x + 25', 2],
  ['(x+5)^2', 'x² + 10x + 25', 'note'], ['x^2+5x+25', 'x² + 10x + 25', 0],
  ['(4x-3)(4x+3)', '(4x − 3)(4x + 3)', 2], ['(3+4x)(4x−3)', '(4x − 3)(4x + 3)', 2], ['16x^2-9', '(4x − 3)(4x + 3)', 'note'],
  ['(x²-1)(x²+1)', '(x − 1)(x + 1)(x² + 1)', 'note'], ['(x+1)(x-1)(x^2+1)', '(x − 1)(x + 1)(x² + 1)', 2],
  ['(x+1)(x-1)(x^2-x+1)(x^2+x+1)', '(x − 1)(x + 1)(x² + x + 1)(x² − x + 1)', 2],
  ['√3+√2', '√3 + √2', 2], ['sqrt(2)+sqrt3', '√3 + √2', 2], ['1/(√3-√2)', '√3 + √2', 'note'],
  ['(√5+1)/2', '(√5 + 1) / 2', 2], ['0,5√5+0,5', '(√5 + 1) / 2', 2], ['∛4+∛2+1', '∛4 + ∛2 + 1', 2],
  ['2+√3', '2 + √3', 2], ['√(7+4√3)', '2 + √3', 'note'], ['3-√2', '3 − √2', 2], ['√2-3', '3 − √2', 0],
  ['12x', '12x', 2], ['12', '12x', 0], ['(x-3)(x^2+3x+9)', '(x − 3)(x² + 3x + 9)', 2], ['(x-3)(x²-3x+9)', '(x − 3)(x² + 3x + 9)', 0],
  ['(a+3)^2', 'a² + 6a + 9', 'note'], ['9a²-12ab+4b²', '9a² − 12ab + 4b²', 2], ['9a²−12ab+4b²+0', '9a² − 12ab + 4b²', 2],
  ['abc)', 'x² + 1', 'note'],
];
const got = await page.evaluate(async (cs) => {
  const { gradeExpression } = await import('./js/algebra.js');
  return cs.map(([g, m]) => gradeExpression(g, [m]));
}, cases);
cases.forEach(([g, m, want], i) => {
  const v = got[i];
  const ok = want === 'note' ? v.rating === 0 && Boolean(v.note) : v.rating === want && (want !== 0 || !v.note || /odczytać/.test(v.note) === false);
  check(ok, `${g}  vs  ${m}  → ${v.rating}${v.note ? ` (${v.note})` : ''}`);
});

check(!errors.length, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
await browser.close();
process.exit(failed ? 1 : 0);
