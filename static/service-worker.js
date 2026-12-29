const CACHE_NAME = 'tiksnap-shell-v1';
const APP_SHELL = [
  '/',
  '/manifest.webmanifest',
  '/style.css',
  '/ui.css',
  '/extra.css',
  '/theme.js',
  '/app.js',
  '/profile.js',
  '/preset.js',
  '/bedah.js',
  '/pwa.js',
  '/favicon.svg',
  '/icon.webp',
  '/fonts/jakarta.woff2',
  '/fonts/grotesk.woff2',
  '/icons/192.png',
  '/icons/512.png',
  '/icons/maskable.png',
  '/icons/180.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith('tiksnap-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put('/', response.clone()));
      return response;
    }).catch(async () => (await caches.match('/')) || Response.error()));
    return;
  }

  if (APP_SHELL.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((cached) => {
      const fresh = fetch(request).then((response) => {
        if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
        return response;
      });
      return cached || fresh;
    }));
  }
});
