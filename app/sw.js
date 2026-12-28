// Hält die App-Oberfläche offline bereit. Fahrplandaten werden nie zwischengespeichert.
const CACHE = 'fahrplan-3';
const SHELL = ['./', 'style.css', 'app.js', 'lib/logic.js', 'lib/api.js', 'lib/store.js', 'lib/dom.js', 'lib/network.js', 'manifest.webmanifest', 'icons/icon.svg',
  ...[400, 500, 600].map((w) => `fonts/barlow-semi-condensed-latin-${w}-normal.woff2`)];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then((c) => c.put(request, copy)));
    }
    return response;
  }).catch(async () => (await caches.match(request)) ?? Response.error()));
});
