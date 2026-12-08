/* Cube Train service worker — offline-first cache of local files only.
 * Bump CACHE on every release: the old worker serves its cached files
 * forever otherwise (the fix of 2026-12-08 was invisible until the
 * cache name changed). */
var CACHE = 'cube-train-v2';
var FILES = [
  './', 'index.html', 'manifest.json', 'icon.svg',
  'css/style.css', 'js/app.js', 'js/cube-core.js', 'lib/three.min.js'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }));
});
self.addEventListener('fetch', function (e) {
  e.respondWith(caches.match(e.request).then(function (r) { return r || fetch(e.request); }));
});
