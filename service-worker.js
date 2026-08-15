const CACHE_NAME = 'employee-work-tracker-v10';

self.addEventListener('install', (event) => {
  // Skip waiting immediately so the new SW activates without needing a tab close.
  self.skipWaiting();
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Cache app shell — best effort, don't block install on failure.
    await Promise.allSettled([
      'index.html', 'manifest.json', 'assets/css/styles.css',
      'js/app.js', 'js/sync.js', 'js/api.js', 'js/constants.js',
      'js/utils.js', 'js/db.js', 'js/ticketManager.js', 'js/analytics.js',
      'js/chartManager.js', 'js/exportManager.js', 'js/importManager.js',
      'js/journalManager.js', 'js/stickyNotesManager.js', 'js/ui.js',
      'js/badges.js', 'js/widget.js'
    ].map(path => cache.add(new URL(path, self.registration.scope).href).catch(() => {})));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Delete ALL caches — ensures no stale JS survives across versions.
    const keys = await caches.keys();
    await Promise.all(keys.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  // For JS module files: network-first so fixes always load immediately.
  const url = new URL(request.url);
  const isLocal = url.origin === self.location.origin;
  if (isLocal && url.pathname.endsWith('.js')) {
    event.respondWith(
      fetch(request).catch(() => caches.match(request))
    );
    return;
  }
  // For everything else: network-first with cache fallback.
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (isLocal) {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone());
      }
      return response;
    } catch {
      const cached = await caches.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') return caches.match(new URL('index.html', self.registration.scope).href);
      throw new Error('Offline and not cached');
    }
  })());
});
