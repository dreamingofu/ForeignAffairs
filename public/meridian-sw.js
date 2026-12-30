// Minimal Meridian Web Push service worker.
// Intentionally has no caches and no fetch interception.
const DEFAULT_URL = './?mode=live#/watchlist';

function safeSameOriginUrl(rawUrl, origin) {
  try {
    const resolved = new URL(String(rawUrl || DEFAULT_URL), `${origin}/`);
    if (resolved.origin !== origin) return new URL(DEFAULT_URL, `${origin}/`).href;
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') {
      return new URL(DEFAULT_URL, `${origin}/`).href;
    }
    return resolved.href;
  } catch {
    return new URL(DEFAULT_URL, `${origin}/`).href;
  }
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json() || {};
    } catch {
      try {
        payload = { body: event.data.text() };
      } catch {
        payload = {};
      }
    }
  }
  const title = typeof payload.title === 'string' && payload.title.trim() ? payload.title : 'Meridian alert';
  const body = typeof payload.body === 'string' ? payload.body : '';
  const tag = typeof payload.tag === 'string' && payload.tag ? payload.tag : 'meridian-watch';
  const url = safeSameOriginUrl(payload.url, self.location.origin);
  const testMatch = /^meridian-test-([0-9a-f]{32})$/.exec(tag);

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, {
        body,
        tag,
        data: { url },
      });
      if (!testMatch) return;
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        let sameOrigin = false;
        try {
          sameOrigin = new URL(client.url).origin === self.location.origin;
        } catch {
          sameOrigin = false;
        }
        if (sameOrigin && typeof client.postMessage === 'function') {
          client.postMessage({ type: 'meridian-test-shown', id: testMatch[1] });
        }
      }
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = safeSameOriginUrl(event.notification.data?.url, self.location.origin);
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of list) {
      let sameOrigin = false;
      try {
        sameOrigin = new URL(client.url).origin === self.location.origin;
      } catch {
        sameOrigin = false;
      }
      if (!sameOrigin) continue;
      if (typeof client.focus === 'function') await client.focus();
      if (typeof client.navigate === 'function') await client.navigate(targetUrl);
      return;
    }
    if (typeof self.clients.openWindow === 'function') {
      await self.clients.openWindow(targetUrl);
    }
  })());
});
