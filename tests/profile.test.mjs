// The profile editor: avatar, colour, a frame earned by level, a motto; shown on the stats
// page and the home screen, and kept for sync.
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const b = await chromium.launch();
const page = await phone(b, errors, 'P');
await page.goto(BASE);
await welcome(page, 'Ola', 5);

await page.goto(`${BASE}#/stats`);
await page.click('text=Edytuj profil');
await page.waitForSelector('form[data-form=look]');
check((await page.$$('.pf-frames .locked')).length === 5, 'at level 1 only "no frame" is open, the rest show what earns them');
check(/od poziomu 3/.test(await page.textContent('.pf-frames')) && /seria 7 dni/.test(await page.textContent('.pf-frames')), 'frames say what earns them');
check((await page.$$('.avatars input')).length >= 40, 'more avatars to choose from');
await page.click('.avatars label:has(input[value="🚀"])');
await page.click('.pf-colors label:has(input[value="night"])');
await page.fill('input[name=motto]', 'Szóstka z chemii!');
await page.press('input[name=motto]', 'Tab');
check((await page.textContent('.pf-preview .pf-avatar')).includes('🚀') && /Szóstka z chemii/.test(await page.textContent('.pf-preview')), 'the preview follows the choices');
await page.screenshot({ path: `${OUT}/pf01-editor.png`, fullPage: true });

// A frame unlocks with the level.
await page.evaluate(() => import('./js/store.js').then(({ state, flush, dayKey }) => {
  state.log['2026-01-05'] = { xp: 2000, answers: 0, correct: 0, seconds: 0, sessions: 0 };
  flush();
}));
await page.goto(`${BASE}?l#/profile`);
await page.waitForSelector('form[data-form=look]');
check(!(await page.$('.pf-frames input[value=gold][disabled]')), 'with more XP the gold frame opens');
await page.click('.pf-frames label:has(input[value="gold"])');
await page.click('.avatars label:has(input[value="🚀"])');
await page.click('.pf-colors label:has(input[value="night"])');
await page.fill('input[name=motto]', 'Szóstka z chemii!');
await page.click('button:has-text("Zapisz profil")');
await page.waitForSelector('.stat-grid');
await page.waitForSelector('.profile-card .pf-frame-gold');
check(/Szóstka z chemii/.test(await page.textContent('.profile-card')), 'the stats page shows the frame and the motto');
await page.screenshot({ path: `${OUT}/pf02-stats.png`, fullPage: true });
await page.goto(`${BASE}?h#/`);
await page.waitForSelector('.me .pf-frame-gold');
check(true, 'and the home screen too');
const shared = await page.evaluate(() => Promise.all([import('./js/store.js'), import('./js/merge.js')]).then(([{ state }, m]) => m.syncable(state).profile));
check(shared.avatar === '🚀' && shared.color === 'night' && shared.frame === 'gold' && shared.motto === 'Szóstka z chemii!', 'the look travels with sync');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
