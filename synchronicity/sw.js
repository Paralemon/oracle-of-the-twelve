// Service worker — makes the Synchronicity Detector installable and fully
// offline-capable (it runs entirely on-device; only the optional quantum source
// needs the network). Bump CACHE when shipping changes.
const CACHE = 'synchronicity-v1';

const SHELL = [
  './',
  './index.html',
  './app.js',
  './stats.js',
  './rng.js',
  './store.js',
  './audio.js',
  './field.js',
  './intention.js',
  './journal.js',
  './method.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-180.png',
  './icon-512-maskable.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // Never cache the quantum-entropy proxy — it must be fresh every time.
  if (new URL(req.url).pathname.includes('/api/')) return;

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => hit);
    })
  );
});
