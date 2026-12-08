// "Share → Inkready" (Android share target): a file shared to the installed app reaches the
// add-tasks page without any file picker. Plus: a file pick lost to Android closing the app
// is explained, and the version shown in Settings matches the service worker's cache.
import fs from 'fs';
import { chromium, phone, welcome, BASE } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const set = JSON.parse(read('sets/chemia-atom.json'));
const { VERSION } = await import(new URL('../js/version.js', import.meta.url));

check(read('sw.js').includes(`const CACHE = 'szostka-v${VERSION}'`), `service worker cache matches version ${VERSION}`);
const manifest = JSON.parse(read('manifest.webmanifest'));
check(manifest.share_target?.method === 'POST' && manifest.share_target.params.files[0].name === 'file', 'manifest declares a file share target');

// Saves are debounced by 150 ms.
const courses = async (page) => (await page.waitForTimeout(300), page.evaluate(() => JSON.parse(localStorage.getItem('szostka.state.v1')).courses));

/** Does what Android does on "Share": a multipart POST navigation to the share target. */
async function share(page, name, text) {
  await page.evaluate(async ([fileName, body]) => {
    await navigator.serviceWorker.ready;
    const form = document.createElement('form');
    form.method = 'POST';
    form.enctype = 'multipart/form-data';
    form.action = './share-target';
    const input = document.createElement('input');
    input.type = 'file';
    input.name = 'file';
    const dt = new DataTransfer();
    dt.items.add(new File([body], fileName, { type: 'application/json' }));
    input.files = dt.files;
    form.append(input);
    document.body.append(form);
    form.submit();
  }, [name, text]);
  await page.waitForURL(/#\/shared$/);
}

const b = await chromium.launch();
const page = await phone(b, errors, 'SH');
await page.goto(BASE);
await welcome(page, 'Ola', 5);
// The service worker must control the page before it can catch the share.
await page.evaluate(() => navigator.serviceWorker.ready);
await page.reload();
await page.waitForFunction(() => navigator.serviceWorker.controller);

// Tasks-only file (parts one after another, as the chat saves them) into a new test.
const parts = [JSON.stringify({ lessons: set.lessons }), JSON.stringify({ tasks: set.tasks.slice(0, 40) }), JSON.stringify({ tasks: set.tasks.slice(40) })].join('\n\n');
await share(page, 'odpowiedz.json', parts);
await page.waitForSelector('.shared-list');
check(/odpowiedz\.json/.test(await page.textContent('main')) && /82 zadania i 8 lekcji/.test(await page.textContent('main')), 'shared file is received and described');
await page.click('[data-act=sharedNew]');
await page.waitForSelector('.parse-ok:has-text("odebranego pliku")');
await page.fill('input[name=subject]', 'Chemia');
await page.fill('input[name=topic]', 'Atom z udostępnienia');
await page.click('text=Dalej');
await page.waitForSelector('.parse-ok:has-text("Dodano 82 zadania")');
let list = await courses(page);
check(list.length === 1 && list[0].items.length === 82 && list[0].lessons.length === 8, 'new test created and filled from the shared file');

// Next share goes into the existing test: nothing is duplicated, and it is consumed once.
await share(page, 'jeszcze.json', JSON.stringify({ tasks: set.tasks.slice(0, 3) }));
await page.click('.shared-list [data-act^=sharedTo]');
await page.waitForSelector('.parse-ok:has-text("nic nowego")');
check((await courses(page))[0].items.length === 82, 'sharing into an existing test adds only new tasks');
await page.goto(`${BASE}?again#/shared`);
await page.waitForSelector('.toast:has-text("Nic nie odebrano")');
check(true, 'a share is used only once');

// A whole set file (with subject and topic) opens the import screen for a new test.
await share(page, 'chemia-atom.json', JSON.stringify(set));
await page.click('[data-act=sharedNew]');
await page.waitForSelector('form[data-form=import]');
check(await page.inputValue('input[name=topic]') === set.topic, 'a shared complete set goes to the import screen');

// Something that is not a chatbot answer explains itself.
await share(page, 'zakupy.txt', 'mleko, chleb');
await page.waitForSelector('main .error');
check(/zakupy\.txt/.test(await page.textContent('main .error')), 'a useless shared file says why');

// File picker lost because Android closed the app: explained after the reload.
const cid = list[0].id;
await page.goto(`${BASE}?p#/c/${cid}/add`);
await page.waitForSelector('textarea.paste');
check(!(await page.$('.parse-result .error')), 'no warning on a normal visit');
await page.evaluate(() => sessionStorage.setItem('szostka.picking', JSON.stringify({ page: 'an-earlier-page', at: Date.now() })));
await page.reload();
await page.waitForSelector('.parse-result .error');
check(/Android zamknął Inkready/.test(await page.textContent('.parse-result .error')), 'a file pick lost to a reload is explained');
await page.reload();
await page.waitForSelector('textarea.paste');
check(!(await page.$('.parse-result .error')), 'the explanation is shown only once');

// Settings show the version.
await page.goto(`${BASE}?v#/settings`);
check((await page.textContent('.app-version')).includes(`wersja ${VERSION}`), 'settings show the app version');

console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
