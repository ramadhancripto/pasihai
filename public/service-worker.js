/* global importScripts */
// Only the versioned static app shell is shared. Never cache API responses,
// credentials, or media behind a signed URL in Cache Storage.
importScripts('./offline-shell.js')
const CACHE_PREFIX = 'pasihai-shell-v2-'
const { version, files } = self.PASIHAI_OFFLINE_SHELL
const CACHE_NAME = `${CACHE_PREFIX}${version}`
const base = self.registration.scope
const shell = new URL('index.html', base).href
const assets = new Set(files.map((file) => new URL(file, base).href))

self.addEventListener('install', (event) => {
  // A failed download leaves the previous worker/cache in use.
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll([...assets])))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if ((key === 'pasihai-v1' || key.startsWith(CACHE_PREFIX)) && key !== CACHE_NAME) {
        await caches.delete(key)
      }
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  const isShellNavigation = request.mode === 'navigate' && (url.href.split(/[?#]/)[0] === base || url.href.split(/[?#]/)[0] === shell)
  if (!isShellNavigation && !assets.has(url.href)) return
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME)
    return (await cache.match(isShellNavigation ? shell : request)) || fetch(request)
  })())
})
