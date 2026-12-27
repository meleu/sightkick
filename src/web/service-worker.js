/**
 * Keeps a copy of the app in the browser, so that it opens with no internet.
 *
 * Each version of the app has its own copy. A new version is stored while the
 * old one is in use, and replaces it once every window of the app is closed. So
 * don't call `skipWaiting` here: it would swap versions during a Song.
 *
 * The build adds `APP_VERSION` and `APP_FILES`. See scripts/service-worker.mts.
 */
/* global APP_VERSION, APP_FILES */

const { scope } = self.registration;
// Other sites can share this origin, so only caches with this prefix are ours.
const CACHE_PREFIX = `sightkick ${scope} `;
const CACHE_NAME = CACHE_PREFIX + APP_VERSION;

async function storeApp() {
  const cache = await caches.open(CACHE_NAME);

  // Revalidated, so that a new version is never stored with a file of the old one.
  await cache.addAll(
    APP_FILES.map(
      (file) => new Request(new URL(file, scope), { cache: 'no-cache' }),
    ),
  );
}

async function removeOldVersions() {
  // An even newer version may be filling its cache. It cleans up when it's used.
  if (self.registration.installing) {
    return;
  }

  const names = await caches.keys();

  await Promise.all(
    names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)),
  );
}

async function answer(request) {
  const url = new URL(request.url);

  url.search = '';
  // Names the open Song, and is still part of the address here.
  url.hash = '';

  const file = url.href === scope ? new URL('index.html', scope) : url;
  const cache = await caches.open(CACHE_NAME);

  return (await cache.match(file, { ignoreVary: true })) ?? fetch(request);
}

self.addEventListener('install', (event) => {
  event.waitUntil(storeApp());
});

self.addEventListener('activate', (event) => {
  // The first visit starts without a service worker, so it is taken over here.
  event.waitUntil(removeOldVersions().then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Enchor is left to the browser.
  if (request.method === 'GET' && request.url.startsWith(scope)) {
    event.respondWith(answer(request));
  }
});
