/* Only the Rock Image ID Key files listed in offline-assets.js are intercepted. */
importScripts('./offline-assets.js');
const CONFIG = self.ROCK_OFFLINE;
const PREFIX = 'rock-id-offline-' + encodeURIComponent(new URL(self.registration.scope).pathname) + '-';
const CACHE = PREFIX + CONFIG.version;
const FILES = CONFIG.files.map(file => new URL(file.url, self.registration.scope).href);
const ALLOWED = new Set(FILES);
const SHELL = CONFIG.files.filter(file => !file.url.startsWith('fourthwall/'));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Download images explicitly from the page, with progress and resume support.
    for (const file of SHELL) {
      const url = new URL(file.url, self.registration.scope).href;
      const response = await fetch(new Request(url, { cache: 'reload' }));
      if (!response.ok) throw new Error('Offline app file unavailable: ' + file.url);
      await cache.put(url, response);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  // Keep the previous complete download until the new version is fully saved.
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'ROCK_OFFLINE_VERSION') {
    event.ports[0]?.postMessage({ version: CONFIG.version });
  } else if (event.data?.type === 'ROCK_SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
  } else if (event.data?.type === 'ROCK_CLEAN_OLD_CACHES') {
    event.waitUntil((async () => {
      const current = await caches.open(CACHE);
      const saved = new Set((await current.keys()).map(request => request.url));
      if (!FILES.every(url => saved.has(url))) return;
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)));
    })());
  }
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  url.hash = '';
  if (!ALLOWED.has(url.href)) return; // Unrelated GitHub pages and external sites are unaffected.
  if (event.request.headers.get('X-Rock-Offline-Download') === CONFIG.version) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(url.href);
    if (cached) return cached;
    try { return await fetch(event.request); }
    catch (error) {
      // A partial update may still use a file retained by the previous version.
      const older = (await caches.keys()).filter(key => key.startsWith(PREFIX) && key !== CACHE);
      for (const key of older) {
        const fallback = await (await caches.open(key)).match(url.href);
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
