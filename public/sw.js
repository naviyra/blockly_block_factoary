// Keeps the factory working offline once it has been opened.
// Pages load from the network when possible, so updates arrive on the next visit;
// other files come from the cache straight away and are refreshed in the background.
const CACHE = 'block-factory-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add('./')).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const {request} = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const fromNetwork = fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
    }
    return response;
  });
  if (request.mode === 'navigate') {
    event.respondWith(fromNetwork.catch(() => caches.match(request).then((r) => r || caches.match('./'))));
  } else {
    // Keep the background refresh alive even when the cache answers first.
    event.waitUntil(fromNetwork.catch(() => {}));
    event.respondWith(caches.match(request).then((cached) => cached || fromNetwork));
  }
});
