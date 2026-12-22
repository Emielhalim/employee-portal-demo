/* Service worker for the Employee Self Service demo.
   Nothing to bump by hand when a page changes. Every same-origin file is
   network-first: online, the visitor gets the current file from the server and
   the cache is refreshed with it; offline, the cache answers. A new sw.js takes
   over immediately instead of waiting for every tab to close.

   The cache name only changes when a precached file (an icon, the manifest)
   is replaced, so a phone drops the old copies instead of keeping them. */

var CACHE = 'ess-app-v1';
var FONT_CACHE = 'ess-fonts';

var ROOT = new URL('./', self.location).href;

var PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon-180.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(PRECACHE.map(function (url) {
        return fetch(url, { cache: 'reload' }).then(function (response) {
          if (response && response.ok) return cache.put(url, response);
        }).catch(function () { /* offline during install: keep what is cached */ });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  var keep = [CACHE, FONT_CACHE];
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf('ess-') === 0 && keep.indexOf(key) === -1) return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function fromCache(request) {
  return caches.match(request, { ignoreSearch: true });
}

function put(cacheName, request, response) {
  if (!response) return;
  var copy = response.clone();
  caches.open(cacheName).then(function (cache) { cache.put(request, copy); });
}

/* Ask the server, stepping around the browser's own HTTP cache so a file edited
   a minute ago is never answered from a stale local copy. */
function fetchFresh(request) {
  try {
    return fetch(request, { cache: 'no-cache' });
  } catch (err) {
    return fetch(request);
  }
}

/* Network first, cache as the offline fallback. */
function networkFirst(request, cacheName) {
  return fetchFresh(request).then(function (response) {
    if (response && (response.ok || response.type === 'opaque')) put(cacheName, request, response);
    return response;
  }).catch(function () {
    return fromCache(request).then(function (hit) {
      if (hit) return hit;
      throw new Error('offline and not cached: ' + request.url);
    });
  });
}

/* Fonts: serve cached, refresh in the background. */
function staleWhileRevalidate(request, cacheName) {
  return fromCache(request).then(function (hit) {
    var refresh = fetch(request).then(function (response) {
      if (response && (response.ok || response.type === 'opaque')) put(cacheName, request, response);
      return response;
    }).catch(function () { return hit; });
    return hit || refresh;
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url = new URL(request.url);

  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(request, CACHE).catch(function () {
      if (request.mode === 'navigate') {
        return caches.match(new URL('index.html', ROOT).href).then(function (hit) {
          return hit || caches.match(ROOT);
        });
      }
      throw new Error('offline and not cached');
    }));
    return;
  }

  if (/(^|\.)fonts\.googleapis\.com$/.test(url.hostname) || /(^|\.)fonts\.gstatic\.com$/.test(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request, FONT_CACHE));
  }
});
