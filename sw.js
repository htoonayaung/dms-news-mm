/* DMS News MM — service worker (V2.0 PWA + audit fix 2026-12-25).
   App shell: versioned cache; navigations are network-first so a new
   shell is picked up on the next online open, cache is the offline
   fallback. Bump VERSION whenever index.html, assets/app.js,
   assets/styles.css, manifest or icons change; app.js toasts
   "update ရပြီ" when a new worker takes over. Daily data-only cron
   pushes need NO version bump: data/*.json + archive/*.json are
   network-first below (short timeout, then cached copy while the
   network copy still updates the cache), so the first open of the
   day does not silently show yesterday's edition. Cached data is
   never presented as new: app.js runs its edition-date + delayed
   banner logic on whatever edition it loaded. */
const VERSION = 'v2.2.2';
const SHELL_CACHE = 'dms-shell-' + VERSION;
const DATA_CACHE = 'dms-data-v2';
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
      .then(cache => Promise.allSettled(DATA_PRECACHE.map(u => cache.add(new Request(u, { cache: 'reload' })))))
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
    /* Edition data: network-first. Online first open gets today's
       edition, not yesterday's cache. If the network is slower than
       4s and a cached copy exists, serve the cache (edition date /
       delayed banner in app.js still label it honestly) while the
       network response updates the cache for the next open. Offline:
       cached copy. ?fresh= (new-edition check) always waits. */
    const fresh = url.searchParams.has('fresh');
    const cacheKey = url.origin + url.pathname;
    event.respondWith(
      caches.open(DATA_CACHE).then(async cache => {
        const cached = await cache.match(cacheKey);
        const network = fetch(req).then(res => {
          if (res && res.ok) cache.put(cacheKey, res.clone());
          return res;
        });
        event.waitUntil(network.catch(() => {}));
        if (!cached || fresh) {
          try { return await network; }
          catch (e) { if (cached) return cached; throw e; }
        }
        const timeout = new Promise(resolve => setTimeout(() => resolve(cached), 4000));
        try { return await Promise.race([network, timeout]); }
        catch (e) { return cached; }
      })
    );
    return;
  }

  if (req.mode === 'navigate') {
    /* Network-first shell: online opens pick up UI updates right away
       (app.js toasts "update ရပြီ" on SW takeover); offline, the
       cached shell still opens the installed app. */
    event.respondWith(
      fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then(c => c.put('index.html', copy));
        }
        return res;
      }).catch(() => caches.match('index.html'))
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
