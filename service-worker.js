const CACHE_NAME = 'employee-work-tracker-v8';
const SCOPE_URL = new URL('./', self.registration.scope);
const APP_URL = (path) => new URL(path, SCOPE_URL).href;
const APP_SHELL = [
  APP_URL('index.html'),
  APP_URL('manifest.json'),
  APP_URL('assets/css/styles.css'),
  APP_URL('assets/icons/favicon.svg'),
  APP_URL('assets/icons/icon-192.svg'),
  APP_URL('assets/icons/icon-512.svg'),
  APP_URL('js/app.js'),
  APP_URL('js/sync.js'),
  APP_URL('js/api.js'),
  APP_URL('js/constants.js'),
  APP_URL('js/utils.js'),
  APP_URL('js/db.js'),
  APP_URL('js/ticketManager.js'),
  APP_URL('js/analytics.js'),
  APP_URL('js/chartManager.js'),
  APP_URL('js/exportManager.js'),
  APP_URL('js/importManager.js'),
  APP_URL('js/journalManager.js'),
  APP_URL('js/stickyNotesManager.js'),
  APP_URL('js/ui.js')
];

const CDN_SHELL = [
  'https://cdn.tailwindcss.com',
  'https://cdn.jsdelivr.net/npm/chart.js',
  'https://cdn.jsdelivr.net/npm/jszip',
  'https://unpkg.com/lucide@latest'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    await Promise.allSettled(
      CDN_SHELL.map(async (url) => {
        try {
          await cache.add(url);
        } catch {
          // Best effort only; the app still works online if a CDN asset misses the cache.
        }
      })
    );
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => key === CACHE_NAME ? Promise.resolve() : caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (request.url.startsWith(SCOPE_URL.href)) {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await caches.match(request);
      if (cached) {
        return cached;
      }
      if (request.mode === 'navigate') {
        return caches.match(APP_URL('index.html'));
      }
      throw error;
    }
  })());
});
