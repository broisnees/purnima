// Service worker for /calendar. server/src/calendar.ts fills in the version and the precache list.
// Everything the page needs is cached on install, so the calendar opens offline after one visit.
const VERSION = '__VERSION__'
const PREFIX = 'purnima-calendar-'
const CACHE = PREFIX + VERSION
const PRECACHE = __PRECACHE__
const PRECACHED = new Set(PRECACHE)

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
      // The page imports every chunk it needs at start, so taking over an open tab is safe.
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  const path = req.mode === 'navigate' && (url.pathname === '/calendar' || url.pathname === '/calendar/') ? '/calendar' : url.pathname
  if (!PRECACHED.has(path)) return
  // Cache first: the files are versioned with this worker, and a new deploy installs a new worker.
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(path).then((hit) => hit ?? fetch(req))))
})
