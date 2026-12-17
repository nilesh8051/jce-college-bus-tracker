/* JCE College Bus Tracker — Lightweight Offline Shell Service Worker (Zero Cost) */
const CACHE_NAME = 'jce-bus-pwa-v20261217';
const SHELL_ASSETS = [
  './',
  './index.html',
  './student.html',
  './admin.html',
  './manifest.json',
  './manifest-admin.json',
  './css/style.css',
  './css/student.css',
  './css/admin.css',
  './js/firebase-config.js',
  './js/student.js',
  './js/student-pwa-portal.js',
  './js/admin.js',
  './assets/logo.png',
  './assets/apple-touch-icon.png',
  './assets/pwa-icon-192.png',
  './assets/pwa-icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((k) => (k !== CACHE_NAME ? caches.delete(k) : Promise.resolve()))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML/JS/CSS so Fleet Admin & UI updates take effect immediately,
  // falling back to cache when offline.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
