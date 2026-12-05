// sw.js — Skyshard service worker (contract 11).
// Precaches every file the game needs with a versioned cache name;
// cache-first for app files, network-first for evidence/stats.json;
// old caches removed on activate. Bump VERSION to invalidate everything.

const VERSION = '4';
const CACHE = `skyshard-${VERSION}`;
const STATS_URL = 'evidence/stats.json';

// Every file the game needs to boot and run fully offline.
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
  './src/main.js',
  './src/world.js',
  './src/blocks.js',
  './src/noise.js',
  './src/mesher.js',
  './src/physics.js',
  './src/raycast.js',
  './src/render.js',
  './src/hud.js',
  './src/stats.js',
  './src/input.js',
  './src/touch.js',
  './src/fx.js',
  './src/sfx.js',
  './src/updrafts.js',
  './vendor/three.module.js',
  './vendor/three.core.js',
  STATS_URL,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // stats.json: network-first so fresh telemetry wins; cache as offline fallback.
  if (url.pathname.endsWith('/' + STATS_URL)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || Response.error()))
    );
    return;
  }

  // App files: cache-first.
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(() => caches.match('./index.html').then((hit2) => hit2 || Response.error()));
    })
  );
});