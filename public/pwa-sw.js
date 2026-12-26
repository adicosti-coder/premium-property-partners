// RealTrust PWA Service Worker
// Handles caching, offline support, and push notifications

// Base version: bump when changing SW behavior. The build stamps the
// commit/build minute onto it (plugins/vite-stamp-service-worker.ts), so
// every publish changes these bytes and open tabs reload onto the new bundle.
const SW_VERSION = '2026-12-26-1';
const CACHE_NAME = `realtrust-cache-${SW_VERSION}`;
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/favicon.ico',
  '/placeholder.svg',
];

const IMMUTABLE_ASSET_PATTERN = /\/assets\/.*\.(?:js|css|map|woff2?|ttf|otf)$/i;

// Install event - cache static assets
self.addEventListener('install', (event) => {
  // Cache each shell asset on its own: the atomic addAll() call, so one
  // failed asset (a redirect, a 404 after a publish) rejects the whole
  // install, the new worker never activates, controllerchange never
  // fires and an open tab stays on the previous bundle indefinitely
  // (25.12.2026: phone still on the PR #195 bundle through four
  // publishes). A missing offline asset must not block activation.
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          STATIC_ASSETS.map((asset) =>
            cache.add(new Request(asset, { cache: 'reload' })),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

// Allow the page to trigger immediate activation of the updated SW
self.addEventListener('message', (event) => {
  const data = event.data;
  if (data && data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Activate event - clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys().then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name)),
        ),
      ),
      self.clients.claim(),
    ]),
  );
});

// Fetch event - network first, cache fallback
self.addEventListener('fetch', (event) => {
  // Skip non-GET requests
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  
  // Skip external requests
  if (!event.request.url.startsWith(self.location.origin)) return;
  
  // Skip API requests
  if (event.request.url.includes('/functions/') || event.request.url.includes('/rest/')) return;

  // Build checks from an open Admin tab must see the document exactly as
  // served now, never a cached shell, and must not pollute the cache
  // with one entry per check.
  if (url.searchParams.has('build-check')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }));
    return;
  }

  // Never cache hashed bundles/fonts — browser cache handles them better and
  // SW caching here can cause stale chunk mismatches after deployments.
  if (
    IMMUTABLE_ASSET_PATTERN.test(url.pathname) ||
    ['script', 'style', 'worker', 'font'].includes(event.request.destination)
  ) {
    return;
  }

  // Skip large media files (video) – partial 206 responses break Cache Storage
  if (event.request.url.match(/\.(mp4|webm|ogg|avi|mov)(\?|$)/i)) return;

  // Documents revalidate against the network: fetch() alone would honour the
  // HTTP cache (max-age + stale-while-revalidate) and serve the previous
  // bundle's HTML first after a publish.
  const isDocument = event.request.mode === 'navigate' || event.request.destination === 'document';

  event.respondWith(
    fetch(event.request, isDocument ? { cache: 'no-cache' } : undefined)
      .then((response) => {
        // Clone response for caching – only cache full 200 responses
        if (response.ok && response.status === 200) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      })
      .catch(() => {
        // Fallback to cache
        return caches.match(event.request).then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse;
          }
          // Return offline shell only for full document navigations
          if (event.request.mode === 'navigate' || event.request.destination === 'document') {
            return caches.match('/');
          }
          return new Response('Offline', { status: 503 });
        });
      })
  );
});

// Push notification handling
self.addEventListener('push', (event) => {
  if (!event.data) return;

  const data = event.data.json();
  
  const options = {
    body: data.body || 'Noutăți de la RealTrust!',
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    tag: data.tag || 'realtrust-notification',
    data: {
      url: data.url || '/',
    },
    actions: [
      { action: 'view', title: 'Vezi' },
      { action: 'dismiss', title: 'Închide' }
    ],
    vibrate: [100, 50, 100],
    requireInteraction: false,
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'RealTrust', options)
  );
});

// Notification click handling
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') return;

  const url = event.notification.data?.url || '/';
  
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(self.location.origin) && 'focus' in client) {
            client.navigate(url);
            return client.focus();
          }
        }
        if (clients.openWindow) {
          return clients.openWindow(url);
        }
      })
  );
});

// Background sync for offline form submissions
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-forms') {
    event.waitUntil(syncForms());
  }
});

async function syncForms() {
  // Get pending form submissions from IndexedDB
  // and retry sending them
  console.log('[SW] Syncing offline forms...');
}
