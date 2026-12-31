const CACHE_NAME = 'flechettes-v4-cache-v75';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './logo.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/logo-base.png',
  './assets/logo-dart.png',
  './css/tokens.css',
  './css/layout.css',
  './css/components.css',
  './css/game.css',
  './css/training.css',
  './js/main.js',
  './js/constants.js',
  './js/state.js',
  './js/storage.js',
  './js/audio.js',
  './js/pwa.js',
  './js/boardGeometry.js',
  './js/checkout.js',
  './js/bot.js',
  './js/stats.js',
  './js/games/entities.js',
  './js/games/x01.js',
  './js/games/cricket.js',
  './js/games/horloge.js',
  './js/games/ko.js',
  './js/games/naval.js',
  './js/games/decathlon.js',
  './js/games/minigolf.js',
  './js/games/bowling.js',
  './js/games/matchController.js',
  './js/games/custom/schema.js',
  './js/games/custom/engine.js',
  './js/training/drills.js',
  './js/training/svgBoard.js',
  './js/training/controller.js',
  './js/ui/feedback.js',
  './js/ui/navigation.js',
  './js/ui/home.js',
  './js/ui/setup.js',
  './js/ui/logoAnim.js',
  './js/ui/navalPlace.js',
  './js/ui/gameBoard.js',
  './js/ui/minigolfBoard.js',
  './js/ui/bowlingBoard.js',
  './js/ui/win.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // HTML, CSS et modules JS : réseau prioritaire sans cache HTTP, repli cache hors-ligne
  const isCodeOrDoc =
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.js');

  if (isCodeOrDoc) {
    event.respondWith(
      fetch(event.request.url, { cache: 'no-cache' })
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            const cacheKey = event.request.mode === 'navigate' ? './index.html' : event.request;
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy));
          }
          return response;
        })
        .catch(() => {
          if (event.request.mode === 'navigate' || url.pathname.endsWith('.html')) {
            return caches.match('./index.html', { ignoreSearch: true })
              .then((cached) => cached || caches.match('./', { ignoreSearch: true }))
              .then((cached) => cached || new Response('', { status: 503, statusText: 'Offline' }));
          }
          return caches.match(event.request, { ignoreSearch: true })
            .then((cached) => cached || new Response('', { status: 503, statusText: 'Offline' }));
        })
    );
    return;
  }

  // Ressources lourdes/statiques (logo, manifest) : cache prioritaire + filet hors-ligne
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached || new Response('', { status: 503, statusText: 'Offline' }));
    })
  );
});
