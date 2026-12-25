// The service worker: keeps the app shell on the phone so it opens at once, even without signal.
// vite.config.ts fills in the version and the file list at build time. API calls are never touched.
const VERSION = '__VERSION__';
const FILES = __FILES__;
// Pictures of exercises and of the body scan live in a cache of their own. Its name changes only when a picture does, so it
// survives app updates. A missing picture can never stop the app from installing.
const DEMO_CACHE = '__DEMO_VERSION__';
const DEMO_FILES = __DEMO_FILES__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== DEMO_CACHE && k !== 'voice').map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // The page keeps recordings in a cache of its own.
  if (new URL(request.url).pathname.includes('/voice/')) return;
  if (/\/(demos|moves)\//.test(new URL(request.url).pathname)) return event.respondWith(demo(request));
  const wanted = request.mode === 'navigate' ? './index.html' : request;
  event.respondWith(caches.match(wanted, { ignoreSearch: true }).then((hit) => hit || fetch(request)));
});

async function demo(request) {
  const cache = await caches.open(DEMO_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

// The page asks for the rest of the pictures once it has nothing better to do.
self.addEventListener('message', (event) => {
  if (event.data !== 'fetch-demos') return;
  event.waitUntil(
    (async () => {
      for (const file of DEMO_FILES) {
        try {
          await demo(new Request(file));
        } catch {
          return; // no signal; another time
        }
      }
    })(),
  );
});
