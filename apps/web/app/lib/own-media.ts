// The learner's own song files on this device (10 §6, 24 §3): the stems and documents a finished
// analysis wrote, kept so a song practised once opens fast and plays offline. Their address names
// the bytes (`/u/{user}/a/{analysis}/v{n}/…`, 03 "Object layout") and a re-analysis writes to a new
// one, so nothing here is ever stale; the signature in the query is left off the key. Used by the
// service worker (sw.ts) and, to forget, by the page.

export const OWN_MEDIA_CACHE = 'own-media'
/** Caches that hold anything of the signed-in account. */
const ACCOUNT_CACHES = [OWN_MEDIA_CACHE, 'api', 'pages']

/** About 15 songs of 4 minutes; the least recently used files make room. */
export const OWN_MEDIA_MAX_BYTES = 500 * 1024 * 1024

const OWN_PATH = /\/u\/[^/]+\/a\/([^/]+)\/v\d+\//

/** The cache key of one of the learner's files; undefined for any other address. */
export function ownMediaKey(url: URL): string | undefined {
  return OWN_PATH.test(url.pathname) ? url.origin + url.pathname : undefined
}

type Entry = { bytes: number; usedAt: number }
type Index = Record<string, Entry>

// The sizes and last uses, as one entry of the cache itself: it goes when the cache is cleared.
const INDEX = '/own-media/index.json'

const readIndex = async (cache: Cache): Promise<Index> => {
  const stored = await cache.match(INDEX)
  return stored ? ((await stored.json().catch(() => ({}))) as Index) : {}
}
const writeIndex = (cache: Cache, index: Index) =>
  cache.put(
    INDEX,
    new Response(JSON.stringify(index), { headers: { 'content-type': 'application/json' } }),
  )

// Stems are fetched side by side: each change of the index waits for the one before it.
let turn: Promise<unknown> = Promise.resolve()
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = turn.then(work, work)
  turn = next.catch(() => undefined)
  return next
}

/** Removes the least recently used files until the rest take at most `target` bytes. */
async function evict(cache: Cache, index: Index, target: number, keep?: string) {
  let total = Object.values(index).reduce((sum, entry) => sum + entry.bytes, 0)
  const oldest = Object.entries(index).sort(([, a], [, b]) => a.usedAt - b.usedAt)
  for (const [key, entry] of oldest) {
    if (total <= target) return
    if (key === keep) continue
    await cache.delete(key)
    delete index[key]
    total -= entry.bytes
  }
}

/** A kept file, marked as used now. */
export async function recallMedia(
  cache: Cache,
  key: string,
  now = Date.now(),
): Promise<Response | undefined> {
  const hit = await cache.match(key, { ignoreVary: true })
  if (hit) {
    void inTurn(async () => {
      const index = await readIndex(cache)
      const entry = index[key]
      if (entry) await writeIndex(cache, { ...index, [key]: { ...entry, usedAt: now } })
    }).catch(() => undefined)
  }
  return hit
}

/** Keeps a whole file. A device with no room left keeps fewer, or none: playing never fails for it. */
export function keepMedia(
  cache: Cache,
  key: string,
  response: Response,
  { maxBytes = OWN_MEDIA_MAX_BYTES, now = Date.now() } = {},
): Promise<void> {
  return inTurn(async () => {
    const body = await response.blob()
    if (body.size > maxBytes) return
    const type = response.headers.get('content-type')
    const file = () => new Response(body, type ? { headers: { 'content-type': type } } : {})
    const index = await readIndex(cache)
    index[key] = { bytes: body.size, usedAt: now }
    await evict(cache, index, maxBytes, key)
    try {
      await cache.put(key, file())
    } catch {
      // The browser's own limit is lower than ours (Safari, a full disk): half of it makes room.
      const kept = Object.values(index).reduce((sum, entry) => sum + entry.bytes, 0)
      await evict(cache, index, kept / 2, key)
      try {
        await cache.put(key, file())
      } catch {
        delete index[key]
      }
    }
    await writeIndex(cache, index)
  })
}

const cachesHere = () => (typeof caches === 'undefined' ? undefined : caches)

/** Forgets these analyses' files: the song was deleted, or a newer analysis took their place. */
export async function forgetAnalyses(
  analysisIds: readonly string[],
  storage: CacheStorage | undefined = cachesHere(),
): Promise<void> {
  if (!storage || analysisIds.length === 0 || !(await storage.has(OWN_MEDIA_CACHE))) return
  const cache = await storage.open(OWN_MEDIA_CACHE)
  await inTurn(async () => {
    const index = await readIndex(cache)
    for (const request of await cache.keys()) {
      const analysis = OWN_PATH.exec(new URL(request.url).pathname)?.[1]
      if (analysis === undefined || !analysisIds.includes(analysis)) continue
      await cache.delete(request)
      delete index[request.url]
    }
    await writeIndex(cache, index)
  })
}

/** Forgets everything of the account on this device (signing out). */
export async function forgetAccount(
  storage: CacheStorage | undefined = cachesHere(),
): Promise<void> {
  if (!storage) return
  await Promise.all(ACCOUNT_CACHES.map((name) => storage.delete(name)))
}

/** An answer that signs an address, as it may be kept (24 §3): without the signature, which would
 * outlive its hour here. The bare address still finds the file in this device's caches. */
export async function withoutSignature(response: Response): Promise<Response> {
  const answer = (await response.json()) as { url?: unknown }
  if (typeof answer.url !== 'string') return Response.json(answer)
  return Response.json({ ...answer, url: answer.url.split('?')[0] })
}
