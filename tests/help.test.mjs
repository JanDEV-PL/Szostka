// The guide: how to make your own test step by step, what to do when the chat stops, and the
// "go on" request; the prompt asks the chat for a file and never a cut set.
import { chromium, phone, welcome, BASE, OUT } from './lib.mjs';

const errors = [];
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`);
  console.log('ok:', msg);
};
const b = await chromium.launch();
const page = await phone(b, errors, 'H');
await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await page.goto(BASE);
await welcome(page, 'Ola', 5);
await page.click('.hero-help');
await page.waitForSelector('.help-steps');
check((await page.$$('.help-steps li')).length === 6 && /Wklej odpowiedź czatu/.test(await page.textContent('.help-steps')), 'the course guide has six steps, with the one-tap paste');
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/help01-course.png`, fullPage: true });
await page.click('text=Czat przerwał albo coś nie działa');
await page.waitForSelector('.help-faq details');
await page.click('.help-faq summary >> nth=0');
check(/Kopiuj „dalej”/.test(await page.textContent('.help-faq')), 'the stuck guide explains "dalej"');
await page.goto(`${BASE}#/help`);
await page.waitForSelector('.help-item');
check((await page.$$('.help-item')).length >= 6, 'the guide lists its topics');

// The add-tasks page: the prompt wants a file, and "dalej" can be copied.
await page.goto(`${BASE}#/new`);
await page.fill('input[name=subject]', 'Fizyka');
await page.fill('input[name=topic]', 'Gęstość');
await page.click('text=Dalej');
await page.waitForSelector('textarea.paste');
const prompt = await page.textContent('.prompt-preview pre');
check(/NIE twórz plików/.test(prompt) && /NIE skracaj/.test(prompt) && !/napisz mniej zadań/.test(prompt), 'the prompt asks for blocks in the message and a whole set');
await page.click('.chat-stuck summary');
await page.click('[data-act=more]');
check(/^Dalej\. Wyślij następną część/.test(await page.evaluate(() => navigator.clipboard.readText())), '"dalej" is copied for the chat');
console.log('errors', JSON.stringify(errors));
await b.close();
if (errors.length) process.exit(1);
