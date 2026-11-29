const CACHE_NAME = 'arogya-opd-v11-demographics';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './records.js',
  './drafts.js',
  './issued.js',
  './output.js',
  './clinic.js',
  './validation.js',
  './backup.js',
  './storage.js',
  './updates.js',
  './continuity.js',
  './demographics.js',
  './vendor/tailwind.css',
  './vendor/fontawesome-6.4.0.css',
  './vendor/html2pdf-0.10.1.min.js',
  './webfonts/fa-solid-900.woff2',
  './webfonts/fa-regular-400.woff2',
  './webfonts/fa-brands-400.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );

});

self.addEventListener('message', event => {
  if (event.data?.type !== 'APPLY_UPDATE' || !event.ports[0]) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    const others = windows.filter(client => client.id !== event.source?.id && client.url.startsWith(self.registration.scope));
    if (others.length) {
      event.ports[0].postMessage({ok: false, message: 'Close other Arogya tabs or windows, then try again.'});
      return;
    }
    event.ports[0].postMessage({ok: true});
    await self.skipWaiting();
  })());
});

self.addEventListener('activate' , (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((k) => {
          if (k.startsWith('arogya-') && k !== CACHE_NAME) {
            return caches.delete(k);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.open(CACHE_NAME).then(cache => cache.match(event.request)).then((cachedResponse) => {
      return cachedResponse || fetch(event.request).catch(() => {
        return event.request.mode === 'navigate' ? caches.open(CACHE_NAME).then(cache => cache.match('./index.html')) : Response.error();
      });
    })
  );
});
