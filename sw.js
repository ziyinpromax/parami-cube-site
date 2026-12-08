/* Cube Train service worker — offline-first cache of local files only.
 * Bump CACHE on every release.
 * LESSON (2026-12-08, phone-proven): the v2 fix NEVER reached the user's
 * phone. The new worker only installs on reload and never ACTIVATES while
 * the old worker still controls the tab — a plain reload kept serving the
 * v1 cache forever (cube still zoomed after reload). skipWaiting() +
 * clients.claim() force the new worker to take over immediately. */
self.skipWaiting();
var CACHE = 'cube-train-v3';
var FILES = [
  './', 'index.html', 'manifest.json', 'icon.svg',
  'css/style.css', 'js/app.js', 'js/cube-core.js', 'lib/three.min.js'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});
self.addEventListener('fetch', function (e) {
  e.respondWith(caches.match(e.request).then(function (r) { return r || fetch(e.request); }));
});
