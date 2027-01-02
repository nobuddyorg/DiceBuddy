// Every page and the bundle are precached at install; then cache-first for hashed `_next/static/**`, network-first for the rest, one cache per build.
// A world skin's fonts are not precached: cache-first into a cache of their own that outlives builds, filled when someone picks that skin.
// A new build takes over open pages at once, but a page still runs the code it loaded: when it later loads a chunk of
// its own build (three.js on the first throw, a skin's renderer), Pages no longer has it. So the build before keeps
// its cache, from which those chunks still come, until the next build replaces it.

const CACHE_PREFIX = 'dicebuddy-';

// Each build registers `sw.js?build=<id>`; an old build's HTML still registers plain `sw.js`.
function cacheNameFor(search) {
  const build = new URLSearchParams(search).get('build') ?? 'unversioned';
  return `${CACHE_PREFIX}${build}`;
}

const CACHE_NAME = cacheNameFor(self.location.search);

// The skins' font files never change under a name: a new file gets a new name, or this version goes up.
const SKIN_CACHE = `${CACHE_PREFIX}skins-v1`;

// The prefix spares other sites' caches: every project page of an account shares one github.io origin.
function isBuildCache(key) {
  return key.startsWith(CACHE_PREFIX) && key !== SKIN_CACHE;
}

/**
 * The build caches to delete once `current` is active: all but `current` and the newest of the others, the one the
 * pages open before this build was deployed still load their chunks from. `keys` come oldest first, as
 * CacheStorage lists them (in the order they were created).
 */
function staleCaches(keys, current) {
  const older = keys.filter((key) => isBuildCache(key) && key !== current);
  return older.slice(0, -1);
}

function isSkinAsset(pathname) {
  return pathname.includes('/skins/fonts/');
}

function isHashedStaticAsset(pathname) {
  return pathname.includes('/_next/static/');
}

async function cacheFirst(request, cacheName = CACHE_NAME) {
  const cached = await caches.match(request);
  // A copy takes the request's URL; the stored one lost any fragment a worker chunk boots from.
  if (cached) return new Response(cached.body, cached);
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(cacheName);
    void cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) void cache.put(request, response.clone());
    return response;
  } catch (error) {
    // Offline: what this build served last. A client-side navigation adds `?_rsc=…` to the payload it fetches.
    const cached =
      (await cache.match(request)) ??
      (await cache.match(request, { ignoreSearch: true }));
    if (cached) return cached;
    throw error;
  }
}

// Written by scripts/precache-manifest.mjs after `next build`: the hashed bundle and every page, which only a manifest can name.
const PRECACHE_MANIFEST = 'precache.json';

// The build query is a cache buster: a CDN copy of an older manifest would name chunks this build no longer has.
function manifestUrl(scope, search) {
  return new URL(`${PRECACHE_MANIFEST}${search}`, scope).href;
}

// The start page, the manifest and the icons first, then the manifest's list; every entry resolved against the scope.
function precacheUrls(scope, manifest) {
  return [
    './',
    'site.webmanifest',
    'logo.svg',
    'favicon.ico',
    'icon-192-v2.png',
    ...manifest,
  ].map((path) => new URL(path, scope).href);
}

/** The manifest's list; undefined where none is served (`next dev`). Any other failure throws. */
async function fetchManifest(url) {
  const response = await fetch(url);
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const manifest = await response.json();
  if (!Array.isArray(manifest)) throw new Error(`${url} is not a list`);
  return manifest;
}

async function precache() {
  const { scope } = self.registration;
  const manifest = await fetchManifest(
    manifestUrl(scope, self.location.search),
  );
  if (manifest === undefined) {
    // `next dev`: the fetch strategies below fill the cache on demand instead.
    console.warn('No precache manifest: the app caches itself as it is used.');
    return;
  }
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(precacheUrls(scope, manifest));
}

self.addEventListener('install', (event) => {
  // Pages already serves only the new build, so waiting for old tabs to close protects nothing.
  self.skipWaiting();
  // A failed precache fails the install: activating anyway would delete the last build's cache and leave nothing
  // offline. The worker before stays in control, and the browser tries again on the next visit.
  event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          staleCaches(keys, CACHE_NAME).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // A GET is the only method either strategy below is safe to apply to.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Nothing else is ever fetched: no third party, by design.
  if (url.origin !== self.location.origin) return;

  if (isHashedStaticAsset(url.pathname)) event.respondWith(cacheFirst(request));
  else if (isSkinAsset(url.pathname))
    event.respondWith(cacheFirst(request, SKIN_CACHE));
  else event.respondWith(networkFirst(request));
});
