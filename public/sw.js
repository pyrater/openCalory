// openCalory Vanilla PWA Service Worker (Zero-dependency, Next.js 16 Turbopack compatible)
const CACHE_NAME = 'opencalory-v7';

const PRECACHE_ASSETS = [

  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/data/catalog-manifest.json',
  '/wasm/sqlite3.wasm',
  '/wasm/fts-ranker.wasm',
  '/wasm/catalog-worker.js',
];

// Cache only a credential-free shell; OPFS stores the catalog itself.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          [
            ...PRECACHE_ASSETS.map((url) => cache.add(url)),
            fetch(new URL('/', self.location.origin).href, { credentials: 'omit' }).then((response) => {
              if (response.status === 200 && !response.redirected) return cache.put('/', response);
            }),
          ]
        )
      )
      .then(() => self.skipWaiting())
  );
});

// Activate: clean up obsolete caches, claim active clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => /^opencalory-v\d+$/.test(key) && key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Fetch: strategy routing
self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') {
    return;
  }

  const url = new URL(event.request.url);

  // Only handle same-origin requests
  if (url.origin !== self.location.origin) {
    return;
  }


  if (event.request.headers?.get('RSC') === '1' || url.searchParams.has('_rsc')) return;

  // APIs and the compressed archive are never written to Cache Storage.
  if (url.pathname.startsWith('/api/') || url.pathname === '/data/food-catalog.db.gz') {
    event.respondWith(fetch(event.request));
    return;
  }

  // Never persist server-rendered HTML: it may contain session-specific data.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() =>
        caches.open(CACHE_NAME).then((cache) => cache.match('/'))
      )
    );
    return;
  }

  if (url.pathname === '/wasm/sqlite3.wasm' || url.pathname === '/wasm/fts-ranker.wasm' || url.pathname === '/wasm/catalog-worker.js') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cachedResponse = await cache.match(event.request);
        if (cachedResponse) {
          return cachedResponse;
        }
        try {
          const response = await fetch(event.request);
          if (response.status === 200) {
            await cache.put(event.request, response.clone()).catch(() => undefined);
          }
          return response;
        } catch (error) {
          const fallback = await cache.match(url.pathname);
          if (fallback) return fallback;
          throw error;
        }
      })
    );
    return;
  }

  // Do not cache other workers/WASM or fetches that could return private HTML.
  if (!['script', 'style', 'image', 'font', 'manifest'].includes(event.request.destination)) return;

  // Public static resources: stale-while-revalidate.
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.match(event.request).then((cachedResponse) => {
        const fetchPromise = fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              cache.put(event.request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch((error) => {
            if (cachedResponse) return cachedResponse;
            throw error;
          });

        if (cachedResponse) {
          event.waitUntil(fetchPromise);
          return cachedResponse;
        }

        return fetchPromise;
      });
    })
  );
});
