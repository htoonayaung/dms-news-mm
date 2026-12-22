/* DMS News MM — service worker (V2.0 PWA + market tab shell v2.1.0).
   App shell: cache-first, versioned. Bump VERSION whenever index.html,
   assets/app.js, assets/styles.css, manifest or icons change, or readers
   keep the old shell. Daily data-only cron pushes need NO version bump:
   data/*.json + archive/*.json use stale-while-revalidate below, so the
   last edition shows instantly/offline and refreshes in the background.
   Cached data is never presented as new: app.js still runs its edition
   date + health/delayed-banner logic on whatever edition it loaded. */
const VERSION = 'v2.1.0';
const SHELL_CACHE = 'dms-shell-' + VERSION;
const DATA_CACHE = 'dms-data-v1';
const SHELL = [
  './',
  'index.html',
  'assets/styles.css',
  'assets/app.js',
  'assets/icon.svg',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png'
];

/* Current edition data is precached too: on the very first visit the
   page fetches data before the SW controls it, so without this an
   immediate offline reload would have shell but no edition. Archive
   edition files are cached stale-while-revalidate when viewed. */
const DATA_PRECACHE = [
  'data/latest.json',
  'data/health.json',
  'data/market.json',
  'data/archive-index.json'
];

self.addEventListener('install', event => {
  /* Per-file adds: one missing icon must not kill the whole install. */
  event.waitUntil(Promise.all([
    caches.open(SHELL_CACHE)
      .then(cache => Promise.allSettled(SHELL.map(u => cache.add(u)))),
    caches.open(DATA_CACHE)
      .then(cache => Promise.allSettled(DATA_PRECACHE.map(u => cache.add(u))))
  ]).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(k => k !== SHELL_CACHE && k !== DATA_CACHE)
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

function isData(url) {
  return /\/(data|archive)\/[^/]+\.json$/.test(url.pathname);
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; /* images etc: network */

  if (isData(url)) {
    /* Edition data: stale-while-revalidate. A ?fresh= request (the
       new-edition check in app.js) goes network-first so a just-published
       edition is detected, falling back to cache when offline. */
    const fresh = url.searchParams.has('fresh');
    const cacheKey = url.origin + url.pathname;
    event.respondWith(
      caches.open(DATA_CACHE).then(async cache => {
        const cached = await cache.match(cacheKey);
        const network = fetch(req).then(res => {
          if (res && res.ok) cache.put(cacheKey, res.clone());
          return res;
        });
        if (fresh) {
          try { return await network; }
          catch (e) { if (cached) return cached; throw e; }
        }
        event.waitUntil(network.catch(() => {}));
        if (cached) return cached;
        return network;
      })
    );
    return;
  }

  if (req.mode === 'navigate') {
    /* Offline fallback: cached shell. Online, cache-first shell keeps the
       installed app instant; shell updates arrive via VERSION bump. */
    event.respondWith(
      caches.match('index.html').then(cached => cached || fetch(req))
    );
    return;
  }

  /* Shell assets (css/js/manifest/icons): cache-first. */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then(c => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
