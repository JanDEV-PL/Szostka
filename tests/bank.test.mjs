// The public Bank lekcji on the built-in database: terms first, publish a set, someone else adds it.
import fs from 'fs';
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const DB = process.env.DB || 'http://127.0.0.1:9000/?ns=demo-kujon-default-rtdb';
const errors = [];
const check = (ok, msg) => { if (!ok) throw new Error(`FAIL: ${msg}`); console.log('ok:', msg); };
const cloud = fs.readFileSync(new URL('../js/cloud.js', import.meta.url), 'utf8')
  .replace(/db: '[^']*'/, `db: '${DB}'`).replace(/apiKey: '[^']*'/, "apiKey: 'emulator-key'");
const b = await chromium.launch();
const user = async (name) => {
  const p = await phone(b, errors, name);
  await p.context().route('**/js/cloud.js', (r) => r.fulfill({ contentType: 'text/javascript', body: cloud }));
  await p.goto(BASE);
  await welcome(p, name, 2);
  return p;
};

const A = await user('Basia');
await A.goto(`${BASE}?b#z=chemia-atom`);
await A.click('text=Dodaj do moich');
await A.waitForSelector('.course-hero');
await A.click('[data-act="publish"]');
check(await A.isDisabled('[data-act="acceptTerms"]'), 'publishing waits for the terms');
await A.check('.terms-ok');
await A.click('[data-act="acceptTerms"]');
await A.fill('.bank-about', 'Klasa 7, test z działu 1');
check(await A.isDisabled('[data-act="doPublish"]'), 'and for the publishing rules');
await A.check('.rules-ok');
await A.click('[data-act="doPublish"]');
await A.waitForSelector('.toast:has-text("Opublikowano")');
check(true, 'a set is published');

const B = await user('Kuba');
await B.goto(`${BASE}?b#/bank`);
await B.waitForSelector('.bank-terms');
await B.check('.terms-ok');
await B.click('[data-act="acceptTerms"]');
await B.waitForSelector('.bank-list .set-card');
check(/Klasa 7, test z działu 1/.test(await B.textContent('.bank-list')), 'the bank lists it with its note');
await B.screenshot({ path: `${OUT}/bank-01.png`, fullPage: true });
await B.click('.bank-list [data-act^="take:"]');
await B.waitForSelector('form[data-form=import]');
check(/82 zadania/.test(await B.textContent('form[data-form=import]')), 'another student adds it');

check(!errors.length, `no page errors ${errors.join(' | ')}`);
await b.close();
