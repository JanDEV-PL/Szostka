// Offline support (app shell cached, network first so updates land quickly)
// and study reminders that work while the app is closed.
const CACHE = 'szostka-v76'; // keep the number equal to VERSION in js/version.js
const DATA_CACHE = 'szostka-data'; // written by js/reminders.js, survives app updates
const DATA_URL = './reminder.json';
const SHARE_URL = './shared.json'; // a file or text shared to the app, picked up by #/shared
const MAX_SHARE = 2_000_000;
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/main.js', './js/store.js', './js/srs.js', './js/tasks.js', './js/charts.js', './js/lesson.js', './js/util.js', './js/demo.js', './js/ui.js', './js/class.js', './js/classroom.js', './js/profile.js', './js/reminders.js', './js/journal.js', './js/editor.js', './js/games.js', './js/arcade.js', './js/arena.js',
  './js/inky.js', './js/inky-eyes.js', './js/bank.js', './js/tutorial.js', './js/help.js', './js/tiers.js', './js/cards.js', './js/person.js', './js/diagrams.js', './js/art.js', './js/cloud.js', './js/merge.js', './js/sync.js', './js/friends.js', './js/league.js', './js/version.js', './firebase/database.rules.json', './fonts/nunito-latin-wght-normal.woff2', './fonts/nunito-latin-ext-wght-normal.woff2',
  './icons/icon.svg', './icons/icon-192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== DATA_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share-target')) {
    e.respondWith(receiveShare(e.request));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Revalidate with the server so a fresh deploy is not hidden behind the HTTP cache
  // (GitHub Pages caches for 10 minutes). Navigations cannot take a RequestInit.
  const req = e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))),
  );
});

// ---------------------------------------------------------------------------
// Share target: "Share → Szóstka" from a file manager or another app (Android).
// No file picker involved, so it works even when Android closes the app meanwhile.

async function receiveShare(request) {
  let payload;
  try {
    const form = await request.formData();
    const file = form.get('file');
    if (file && typeof file !== 'string') {
      payload = file.size > MAX_SHARE
        ? { error: 'Ten plik jest za duży jak na tekst z czatu.', name: file.name }
        : { text: await file.text(), name: file.name };
    } else {
      payload = { text: [form.get('title'), form.get('text'), form.get('url')].filter(Boolean).join('\n'), name: '' };
    }
  } catch (err) {
    payload = { error: `Nie udało się odebrać pliku (${err.message}).`, name: '' };
  }
  const cache = await caches.open(DATA_CACHE);
  await cache.put(SHARE_URL, new Response(JSON.stringify({ ...payload, at: Date.now() }), { headers: { 'Content-Type': 'application/json' } }));
  return Response.redirect(new URL('./#/shared', self.registration.scope).href, 303);
}

// ---------------------------------------------------------------------------
// Reminders

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

async function checkReminder() {
  const cache = await caches.open(DATA_CACHE);
  const data = await cache.match(DATA_URL).then((r) => r?.json()).catch(() => null);
  if (!data?.notify) return;
  const now = new Date();
  const today = dayKey(now);
  if (data.notified === today) return;
  const [h, m] = String(data.time || '17:00').split(':').map(Number);
  if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return;

  const plan = data.days?.[today];
  const left = plan ? plan.min - (data.studied?.[today] || 0) : 0;
  const tomorrow = dayKey(new Date(now.getTime() + 86_400_000));
  const test = data.tests?.find((t) => t.date === tomorrow);
  if (left < 2 && !test) return;

  const title = test ? `Jutro sprawdzian: ${test.subject} 📝` : 'Czas na powtórkę 📚';
  const body = left >= 2
    ? `Plan na dziś: ok. ${left} min (${plan.subjects.join(', ')}). Powtórka teraz utrwali to, czego się nauczyłeś.`
    : 'Zrób krótką powtórkę najsłabszych rzeczy.';
  await self.registration.showNotification(title, {
    body,
    tag: 'szostka-reminder',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    data: { url: './#/learn/all/plan' },
  });
  await cache.put(DATA_URL, new Response(JSON.stringify({ ...data, notified: today }), { headers: { 'Content-Type': 'application/json' } }));
}

self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'szostka-reminder') e.waitUntil(checkReminder());
});

self.addEventListener('message', (e) => {
  if (e.data?.type === 'check-reminder') e.waitUntil(checkReminder());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find((w) => w.url.startsWith(self.registration.scope));
    if (win) {
      await win.focus();
      return win.navigate(url).catch(() => {});
    }
    return self.clients.openWindow(url);
  })());
});
