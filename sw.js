// Offline support (app shell cached, network first so updates land quickly)
// and study reminders that work while the app is closed.
const CACHE = 'szostka-v19';
const DATA_CACHE = 'szostka-data'; // written by js/reminders.js, survives app updates
const DATA_URL = './reminder.json';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/main.js', './js/store.js', './js/srs.js', './js/tasks.js', './js/charts.js', './js/lesson.js', './js/util.js', './js/demo.js', './js/ui.js', './js/class.js', './js/classroom.js', './js/profile.js', './js/reminders.js', './js/journal.js', './js/editor.js', './firebase/database.rules.json', './fonts/nunito-latin-wght-normal.woff2', './fonts/nunito-latin-ext-wght-normal.woff2',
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
