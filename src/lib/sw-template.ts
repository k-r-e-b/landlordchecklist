/**
 * Service worker source, generated at build time with the list of files to precache.
 * Only same-origin GET requests outside /api/ are handled; postcodes.io lookups always go to the network.
 */
export function serviceWorkerSource(version: string, files: string[], base: string): string {
  return `/* Landlord Register-Ready service worker: offline support after first load. */
const CACHE = 'lrr-${version}';
const BASE = ${JSON.stringify(base)};
const PRECACHE = ${JSON.stringify(files.map((f) => base + f))};

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('lrr-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    // Network first for pages (fresh dates and copy), falling back to the cached page offline.
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          if (res.ok) caches.open(CACHE).then((c) => c.put(url.pathname, copy));
          return res;
        })
        .catch(() =>
          caches.match(url.pathname, { ignoreSearch: true })
            .then((r) => r || caches.match(url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname + '/'))
            .then((r) => r || caches.match(BASE + 'app/'))
            .then((r) => r || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })),
        ),
    );
    return;
  }

  // Cache first for hashed assets and other static files.
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    })),
  );
});
`;
}
