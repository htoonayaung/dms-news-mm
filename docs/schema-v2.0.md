# V2.0 PWA — schema & behaviour notes

Site stays a static GitHub Pages site under the `/dms-news-mm/` subpath;
all PWA URLs are relative (`start_url: "."`, `scope: "."`, SW registered
as `sw.js`) so nothing hard-codes the subpath.

## Files
- `manifest.webmanifest` — name/short_name "DMS News MM", standalone,
  theme `#142a46` (UI hero), background `#f3f5f8` (UI bg), icons
  192 + 512 + maskable 512 PNG at repo root (`icon-192.png`,
  `icon-512.png`, `icon-maskable-512.png`) + `assets/icon.svg` fallback.
- `sw.js` — service worker at site root (scope = site root).
- `tools/generate_icons.py` — PNG icons are binary and the Muse GitHub
  snapshot push is UTF-8 only, so the four PNGs were uploaded manually
  via the GitHub web UI. They landed at **repo root on main**
  (2026-12-22, commit 21a8599: `icon-192.png`, `icon-512.png`,
  `icon-maskable-512.png`, `apple-touch-icon.png`), so manifest, SW
  precache, `index.html` apple-touch-icon and the notification icon
  all point at the root filenames — no `icons/` folder. Regenerating
  with the script writes to repo root. The daily cron never triggers
  icon generation.
- `index.html` — manifest link, `theme-color`, apple-touch-icon,
  `apple-mobile-web-app-capable`, install/notification panel markup.
- `assets/app.js` — SW registration, install prompt, iOS guidance,
  notification opt-in + new-edition check. `assets/styles.css` — panel.

## Service worker caching
- Shell (index, css, js, manifest, icons): cache-first, cache name
  `dms-shell-v2.0.0`. **Bump `VERSION` in sw.js whenever shell files
  change**, otherwise installed readers keep the old shell.
- Data (`data/*.json`, `archive/*.json`): stale-while-revalidate in
  `dms-data-v1` — last edition renders instantly and offline, then
  refreshes in the background. `?fresh=` requests (new-edition check)
  are network-first with cache fallback.
- Offline: navigation falls back to the cached shell; the cached
  edition renders with its real edition date, and the V1.4
  health/delayed banner logic still runs — stale is never shown as new.
- Daily cron is unchanged by V2.0: still data-only pushes; no SW or
  manifest edits needed per edition.

## Install
- Chromium/Android: `beforeinstallprompt` is captured; the Install
  button appears only when the browser offers it.
- iOS Safari: no install prompt exists; iOS non-standalone visitors see
  Share → Add to Home Screen guidance. Panel is dismissible
  (localStorage `dms-news-pwa-dismissed`); footer button reopens it.

## Notifications — honest limits
- Explicit opt-in button only; permission is never requested on load.
- **No push server.** This is local notification only: while the app is
  open (or reopened / brought back to foreground) it checks
  `data/health.json` and notifies once when the edition date advances
  past the last one seen (`dms-news-last-edition`).
- Nothing arrives while the app is fully closed. Real Web Push would
  need a push server + VAPID keys; on iOS it additionally requires the
  installed PWA on iOS 16.4+. Not implemented in V2.0.
- Unsupported browsers: the button is hidden/disabled with a note.
