// Service Worker for DevTube Mobile & Desktop PWA (Instant Update, Bounded Cache & Offline Ready)
const CACHE_NAME = 'devtube-cache-v6';
const MAX_CACHE_ENTRIES = 90;
const NEVER_CACHE_PATHS = [
  '/version.json',
  '/live-config.json',
  '/api/',
  '/sse',
  '/manifest.json',
  '/src/',
  '/node_modules/',
  '/@',
];
let swLastSeenAnnouncementId = '';

async function trimCache(cacheName, maxItems) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxItems) {
      await cache.delete(keys[0]);
      await trimCache(cacheName, maxItems);
    }
  } catch {}
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
          for (const client of windowClients) {
            client.postMessage({ type: 'SW_UPDATED', cache: CACHE_NAME });
          }
        })
      )
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Always bypass cache for dynamic/live-sync endpoints and HTML documents
  const isNeverCache =
    event.request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html') ||
    NEVER_CACHE_PATHS.some((p) => url.pathname.startsWith(p));

  if (isNeverCache) {
    event.respondWith(
      fetch(new Request(event.request, { cache: 'no-store' })).catch(() =>
        caches.match(event.request)
      )
    );
    return;
  }

  // Network-first with background cache refresh + bounded cache trimming for static assets
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(async (cache) => {
            await cache.put(event.request, copy);
            await trimCache(CACHE_NAME, MAX_CACHE_ENTRIES);
          });
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

// Listen for explicit cache flush & foreground mobile notifications from the UI / Live Sync controller
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;
  if (data.type === 'CLEAR_CACHE') {
    caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))));
  } else if (data.type === 'MOBILE_NOTIFICATION' && data.payload) {
    const p = data.payload;
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && self.registration?.showNotification) {
      event.waitUntil(
        self.registration.showNotification(p.title || 'DevTube Update', {
          body: p.message || 'New update available on DevTube',
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: p.tag || p.id || 'devtube-mobile-alert',
          vibrate: [150, 80, 150],
          data: { url: p.url || '/', timestamp: p.timestamp || Date.now() },
        })
      );
    }
  }
});

// Background Periodic Sync for PWA/Mobile update detection
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'devtube-update-check') {
    event.waitUntil(
      fetch('/version.json?t=' + Date.now(), { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((ver) => {
          const ann = ver && ver.announcement;
          if (!ann || !ann.id || ann.id === swLastSeenAnnouncementId) return;
          swLastSeenAnnouncementId = ann.id;
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && self.registration?.showNotification) {
            return self.registration.showNotification(ann.title || 'DevTube Update Ready', {
              body: ann.message || 'New DevTube release is live.',
              icon: '/icon-192.png',
              badge: '/icon-192.png',
              tag: 'devtube-release-' + ann.id,
              data: { url: '/', timestamp: Date.now() },
            });
          }
        })
        .catch(() => {})
    );
  }
});

// Cloudflare Web Push Notification Listener
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (_) {
      data = { message: event.data.text() };
    }
  }

  const title = data.title || 'DevTube Alert';
  const options = {
    body: data.message || data.body || 'New update available on DevTube',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: {
      url: data.url || '/',
      timestamp: data.timestamp || Date.now(),
    },
    vibrate: [150, 80, 150],
    requireInteraction: false,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Notification Click Handler
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const urlToOpen = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
