/* Cache only this app's public shell. Keep other apps' caches intact. */
const PREFIX = 'xmum-helper:' + self.registration.scope + ':';
const VERSION = PREFIX + '2026-11-30-v5';
const SHELL = ['./', 'index.html', 'attendance.html', 'enhancements.css', 'image-import.js', 'campus-map.webp', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
const shellURLs = new Set(SHELL.map(path => new URL(path, self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== VERSION).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  url.search = '';
  if (request.method !== 'GET' || !shellURLs.has(url.href)) return;
  const cachePromise = caches.open(VERSION);
  const network = fetch(request).then(async response => {
    if (response.ok) await (await cachePromise).put(url.href, response.clone());
    return response;
  }).catch(() => null);
  // Register lifetime work synchronously, including the completed cache write.
  event.waitUntil(network);
  event.respondWith(cachePromise.then(async cache => {
    const cached = await cache.match(url.href);
    if (cached) return cached;
    const response = await network;
    return response || (request.mode === 'navigate' && await cache.match(new URL('index.html', self.registration.scope).href)) || Response.error();
  }));
});
