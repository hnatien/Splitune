import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist'
import {
  CacheableResponsePlugin,
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  Serwist,
  StaleWhileRevalidate,
} from 'serwist'
import {
  keepMedia,
  OWN_MEDIA_CACHE,
  ownMediaKey,
  recallMedia,
  withoutSignature,
} from './lib/own-media'

// The service worker (10 §6, Serwist). Song media, the learner's own and the examples', is keyed
// without the expiring signature, so a song played once practises offline. A new version waits
// until the page asks it to take over (never mid-practice, 27 §3.11).

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined
  }
}

declare const self: ServiceWorkerGlobalScope

const sameOrigin = (url: URL) => url.origin === self.location.origin
// Auth is never cached, nor an answer that holds a signed address (24 §3)…
const UNCACHED_API = /^\/v1\/(?:auth\/|events$|me\/export$|songs\/[^/]+\/media$)/
// …but these name a file the media caches may have: they are kept without the signature.
const MEDIA_ADDRESS = /^\/v1\/(?:artefacts|examples)\/[^/]+\/url$/

// Pages: network-first. Pages reached by client-side navigation never pass through here as
// navigations, so the page asks for the ones worth having offline (lib/pwa.ts, CACHE_PAGE).
const pages = new NetworkFirst({
  cacheName: 'pages',
  networkTimeoutSeconds: 4,
  plugins: [new ExpirationPlugin({ maxEntries: 32 })],
})

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST ?? [],
  precacheOptions: { cleanupOutdatedCaches: true },
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      matcher: ({ request, url }) => request.mode === 'navigate' && sameOrigin(url),
      handler: pages,
    },
    {
      // No time limit: with a connection, however slow, only the signed answer is of use.
      matcher: ({ request, url }) =>
        request.method === 'GET' && sameOrigin(url) && MEDIA_ADDRESS.test(url.pathname),
      handler: new NetworkFirst({
        cacheName: 'api',
        plugins: [
          {
            cacheWillUpdate: async ({ response }) =>
              response.status === 200 ? withoutSignature(response) : null,
          },
          new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 30 * 86_400 }),
        ],
      }),
    },
    {
      matcher: ({ request, url }) =>
        request.method === 'GET' &&
        sameOrigin(url) &&
        url.pathname.startsWith('/v1/') &&
        !UNCACHED_API.test(url.pathname),
      handler: new NetworkFirst({
        cacheName: 'api',
        networkTimeoutSeconds: 6,
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 30 * 86_400 }),
        ],
      }),
    },
    {
      // Hashed build files (WASM, workers, alphaTab, its Bravura font) never change under a URL.
      matcher: ({ url }) =>
        sameOrigin(url) &&
        (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/')),
      handler: new CacheFirst({
        cacheName: 'engine',
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 365 * 86_400 }),
        ],
      }),
    },
    {
      matcher: ({ request, url }) =>
        request.method === 'GET' && !sameOrigin(url) && url.pathname.includes('/assets/examples/'),
      handler: new CacheFirst({
        cacheName: 'example-media',
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 90 * 86_400 }),
          // Each build has its own prefix, so the path names the bytes; the query is a signature.
          { cacheKeyWillBeUsed: async ({ request }) => request.url.split('?')[0] ?? request.url },
        ],
      }),
    },
    {
      // The learner's own stems and documents, read whole by fetch. A media element asks for
      // ranges of an answer it can't read here, so its requests go to the network as they are.
      matcher: ({ request, url }) =>
        request.method === 'GET' &&
        request.mode === 'cors' &&
        !request.headers.has('range') &&
        ownMediaKey(url) !== undefined,
      handler: async ({ request, url, event }) => {
        const key = ownMediaKey(url) as string
        const cache = await caches.open(OWN_MEDIA_CACHE).catch(() => undefined)
        const kept = cache && (await recallMedia(cache, key).catch(() => undefined))
        if (kept) return kept
        const response = await fetch(request)
        if (cache && response.status === 200) {
          event.waitUntil(keepMedia(cache, key, response.clone()).catch(() => undefined))
        }
        return response
      },
    },
    {
      matcher: ({ request, url }) => sameOrigin(url) && request.destination === 'image',
      handler: new StaleWhileRevalidate({ cacheName: 'images' }),
    },
  ],
})

// Versions before this one kept the signed answers whole: those go.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open('api')
      for (const request of await cache.keys()) {
        const { pathname } = new URL(request.url)
        if (UNCACHED_API.test(pathname)) await cache.delete(request)
        if (!MEDIA_ADDRESS.test(pathname)) continue
        const kept = await cache.match(request)
        const answer = (await kept?.json().catch(() => ({}))) as { url?: string } | undefined
        if (answer?.url?.includes('?')) await cache.delete(request)
      }
    })().catch(() => undefined),
  )
})

self.addEventListener('message', (event) => {
  const data = event.data as { type?: string; url?: unknown } | null
  if (data?.type === 'SKIP_WAITING') void self.skipWaiting()
  if (data?.type === 'CACHE_PAGE' && typeof data.url === 'string') {
    const url = new URL(data.url, self.location.origin)
    if (!sameOrigin(url)) return
    const request = new Request(url, {
      credentials: 'same-origin',
      headers: { accept: 'text/html' },
    })
    event.waitUntil(pages.handle({ request, event }).catch(() => undefined))
  }
})

serwist.addEventListeners()
