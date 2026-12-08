// With a built-in database the class, the friends league and sync need no Firebase setup:
// one name for a class, one click for the league.
import fs from 'fs';
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const DB = process.env.DB || 'http://127.0.0.1:9000/?ns=demo-kujon-default-rtdb';
const errors = [];
const check = (ok, msg) => { if (!ok) throw new Error(`FAIL: ${msg}`); console.log('ok:', msg); };
const cloud = fs.readFileSync(new URL('../js/cloud.js', import.meta.url), 'utf8')
  .replace(/db: '[^']*'/, `db: '${DB}'`).replace(/apiKey: '[^']*'/, "apiKey: 'emulator-key'");

const b = await chromium.launch();
const A = await phone(b, errors, 'A');
await A.route('**/js/cloud.js', (r) => r.fulfill({ contentType: 'text/javascript', body: cloud }));
await A.goto(BASE);
await welcome(A, 'Basia', 3);

await A.goto(`${BASE}#/class/setup`);
check(!(await A.isVisible('input[name=db]')), 'the Firebase fields are folded away');
await A.fill('input[name=name]', '7c');
await A.click('button:has-text("Utwórz klasę")');
await A.waitForSelector('[data-act="invite"]', { timeout: 15000 });
check(true, 'a class is created from its name alone');
await A.screenshot({ path: `${OUT}/b01-class.png`, fullPage: true });

const B = await phone(b, errors, 'B');
await B.route('**/js/cloud.js', (r) => r.fulfill({ contentType: 'text/javascript', body: cloud }));
await B.goto(BASE);
await welcome(B, 'Kuba', 3);
await B.goto(`${BASE}#/friends`);
await B.click('button:has-text("Dołącz do ligi")');
await B.waitForSelector('.league-head', { timeout: 15000 });
check(true, 'the friends league starts with one click');

await b.close();
check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
