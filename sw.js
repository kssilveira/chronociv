const CACHE_PREFIX = 'chronociv-';
const CACHE_VERSION = 'v22';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './src/styles/main.css',
  './src/main.js',
  './src/engine/actions.js',
  './src/engine/autoplay.js',
  './src/engine/definitions.js',
  './src/engine/derived.js',
  './src/engine/fast-forward.js',
  './src/engine/math.js',
  './src/engine/registries.js',
  './src/engine/simulation.js',
  './src/engine/step-cache.js',
  './src/runtime/loop.js',
  './src/runtime/manager.js',
  './src/runtime/storage.js',
  './src/runtime/tab-guard.js',
  './src/runtime/worker-client.js',
  './src/runtime/worker.js',
  './src/tutorial/cinema.js',
  './src/tutorial/director.js',
  './src/tutorial/manual-assist.js',
  './src/tutorial/overlay.js',
  './src/tutorial/script.js',
  './src/tutorial/speech.js',
  './src/ui/action-card.js',
  './src/ui/activity-log.js',
  './src/ui/activity-panel.js',
  './src/ui/building-card.js',
  './src/ui/dom.js',
  './src/ui/format.js',
  './src/ui/frame-scheduler.js',
  './src/ui/icons.js',
  './src/ui/offline-banner.js',
  './src/ui/render.js',
  './src/ui/tooltip.js',
  './src/ui/views/chronology-view.js',
  './src/ui/views/faith-view.js',
  './src/ui/views/industry-view.js',
  './src/ui/views/legacy-view.js',
  './src/ui/views/research-view.js',
  './src/ui/views/resources-sidebar.js',
  './src/ui/views/settlement-view.js',
  './src/ui/views/space-view.js',
  './src/ui/views/trade-view.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) {
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const networkResponse = await fetch(event.request);
        if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
          await cache.put(event.request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        const cached = await cache.match(event.request);
        if (cached) {
          return cached;
        }
        if (event.request.mode === 'navigate') {
          const fallback = (await cache.match('./index.html')) ?? (await cache.match('./'));
          if (fallback) {
            return fallback;
          }
        }
        return Response.error();
      }
    })(),
  );
});
