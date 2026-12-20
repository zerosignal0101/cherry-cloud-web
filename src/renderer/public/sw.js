/**
 * Service worker for the installable app shell.
 *
 * API, media and WebSocket traffic stay outside the cache so this worker never
 * holds private conversation data: only the static document, hashed build
 * assets, icons and the manifest are cached. Bump CACHE_VERSION when any
 * unhashed file under `public/` changes.
 */
const CACHE_PREFIX = 'cherry-pwa'
const CACHE_VERSION = 'v1'

const SHELL_CACHE = `${CACHE_PREFIX}-shell-${CACHE_VERSION}`
const ASSET_CACHE = `${CACHE_PREFIX}-assets-${CACHE_VERSION}`
const STATIC_CACHE = `${CACHE_PREFIX}-static-${CACHE_VERSION}`

const SHELL_KEY = '/index.html'
const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png'
]
const STATIC_PATHS = new Set(['/manifest.webmanifest', '/favicon.ico', '/apple-touch-icon.png'])

function isCacheable(response) {
  return response.ok && !response.redirected && !(response.headers.get('cache-control') ?? '').includes('no-store')
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(request)
  if (cached) return cached

  const response = await fetch(request)
  if (isCacheable(response) && response.type === 'basic') {
    await cache.put(request, response.clone())
  }
  return response
}

async function handleNavigation(request) {
  const cache = await caches.open(SHELL_CACHE)
  try {
    const response = await fetch(request)
    if (isCacheable(response)) {
      await cache.put(SHELL_KEY, response.clone())
    }
    return response
  } catch {
    const cached = await cache.match(SHELL_KEY)
    if (cached) return cached
    return Response.error()
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE)
      await Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' })
          if (isCacheable(response)) await cache.put(url, response)
        })
      )

      // Prefer a real SPA shell; the login gate runs without a session, so a
      // redirect to /login is not a usable offline fallback.
      try {
        const response = await fetch(SHELL_KEY, { credentials: 'same-origin', cache: 'no-store' })
        if (isCacheable(response)) {
          const shell = await caches.open(SHELL_CACHE)
          await shell.put(SHELL_KEY, response)
        }
      } catch {
        // The first navigation after activation will cache the shell instead.
      }
    })()
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE, ASSET_CACHE, STATIC_CACHE])
      const keys = await caches.keys()
      await Promise.all(
        keys.filter((key) => key.startsWith(`${CACHE_PREFIX}-`) && !keep.has(key)).map((key) => caches.delete(key))
      )
      await self.clients.claim()
    })()
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) return

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request))
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request, ASSET_CACHE))
    return
  }

  if (url.pathname.startsWith('/icons/') || STATIC_PATHS.has(url.pathname)) {
    event.respondWith(cacheFirst(request, STATIC_CACHE))
  }
})
