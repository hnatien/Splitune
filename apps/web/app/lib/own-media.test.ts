import { beforeEach, describe, expect, it } from 'vitest'
import {
  forgetAccount,
  forgetAnalyses,
  keepMedia,
  OWN_MEDIA_CACHE,
  ownMediaKey,
  recallMedia,
  withoutSignature,
} from './own-media'

const ORIGIN = 'https://bucket.example'

/** Cache Storage as far as this module uses it. `room`: the bytes the browser allows. */
class FakeCache {
  readonly files = new Map<string, Response>()
  readonly room: number

  constructor(room = Number.POSITIVE_INFINITY) {
    this.room = room
  }

  #url = (key: string | Request) =>
    typeof key === 'string' ? new URL(key, 'https://app.example').href : key.url

  async match(key: string | Request) {
    return this.files.get(this.#url(key))?.clone()
  }
  async put(key: string | Request, response: Response) {
    const url = this.#url(key)
    let used = 0
    for (const [other, file] of this.files) {
      if (other !== url) used += (await file.clone().arrayBuffer()).byteLength
    }
    if (used + (await response.clone().arrayBuffer()).byteLength > this.room) {
      throw new DOMException('no room', 'QuotaExceededError')
    }
    this.files.set(url, response)
  }
  async delete(key: string | Request) {
    return this.files.delete(this.#url(key))
  }
  async keys() {
    return [...this.files.keys()].map((url) => new Request(url))
  }
}

class FakeStorage {
  readonly named = new Map<string, FakeCache>()
  async has(name: string) {
    return this.named.has(name)
  }
  async open(name: string) {
    const cache = this.named.get(name) ?? new FakeCache()
    this.named.set(name, cache)
    return cache
  }
  async delete(name: string) {
    return this.named.delete(name)
  }
}

const key = (analysis: string, stem: string) =>
  `${ORIGIN}/bucket/u/user-1/a/${analysis}/v1/stems/${stem}.m4a`
const file = (bytes: number) => new Response(new Uint8Array(bytes))

describe("the learner's own media on the device", () => {
  let store: FakeStorage
  let fake: FakeCache
  let cache: Cache
  const stored = () =>
    [...fake.files.keys()].filter((url) => url.startsWith(ORIGIN)).map((url) => url.slice(-10))

  beforeEach(async () => {
    store = new FakeStorage()
    fake = await store.open(OWN_MEDIA_CACHE)
    cache = fake as unknown as Cache
  })

  it('names a file by its address without the signature', () => {
    const url = new URL(`${key('a1', 'guitar')}?X-Amz-Signature=abc`)
    expect(ownMediaKey(url)).toBe(key('a1', 'guitar'))
    expect(ownMediaKey(new URL(`${ORIGIN}/u/user-1/raw/up1/source.mp3`))).toBeUndefined()
    expect(ownMediaKey(new URL(`${ORIGIN}/assets/examples/riff/1/stems/a.m4a`))).toBeUndefined()
  })

  it('makes room by letting the least recently used files go', async () => {
    await keepMedia(cache, key('a1', 'one'), file(400), { maxBytes: 1000, now: 1 })
    await keepMedia(cache, key('a1', 'two'), file(400), { maxBytes: 1000, now: 2 })
    // Played again: now the second is the older one.
    expect((await recallMedia(cache, key('a1', 'one'), 3))?.status).toBe(200)
    await keepMedia(cache, key('a1', 'six'), file(400), { maxBytes: 1000, now: 4 })
    expect(await recallMedia(cache, key('a1', 'two'))).toBeUndefined()
    expect(await recallMedia(cache, key('a1', 'one'))).toBeDefined()
    expect(await recallMedia(cache, key('a1', 'six'))).toBeDefined()
  })

  it('counts files that arrive side by side', async () => {
    await Promise.all(
      ['one', 'two', 'six'].map((stem, i) =>
        keepMedia(cache, key('a1', stem), file(400), { maxBytes: 1000, now: i }),
      ),
    )
    expect(stored()).toHaveLength(2)
  })

  it('never fails when the browser has no room', async () => {
    fake = new FakeCache(1_000)
    cache = fake as unknown as Cache
    await keepMedia(cache, key('a1', 'one'), file(400), { now: 1 })
    await keepMedia(cache, key('a1', 'two'), file(300), { now: 2 })
    await keepMedia(cache, key('a1', 'six'), file(400), { now: 3 })
    expect(await cache.match(key('a1', 'six'))).toBeDefined()
    expect(await cache.match(key('a1', 'one'))).toBeUndefined()
    await expect(
      keepMedia(cache, key('a1', 'big'), file(5_000), { now: 4 }),
    ).resolves.toBeUndefined()
  })

  it("forgets a deleted song's files and leaves the others", async () => {
    await keepMedia(cache, key('a1', 'one'), file(10))
    await keepMedia(cache, key('a2', 'two'), file(10))
    await forgetAnalyses(['a1'], store as unknown as CacheStorage)
    expect(await cache.match(key('a1', 'one'))).toBeUndefined()
    expect(await cache.match(key('a2', 'two'))).toBeDefined()
  })

  it('forgets everything of the account on signing out, and nothing else', async () => {
    for (const name of ['api', 'pages', 'example-media']) await store.open(name)
    await forgetAccount(store as unknown as CacheStorage)
    expect([...store.named.keys()]).toEqual(['example-media'])
  })

  it('keeps an answer about a file without its signature', async () => {
    const answer = Response.json({
      url: `${key('a1', 'one')}?X-Amz-Signature=abc`,
      expires_at: 'x',
    })
    expect(await (await withoutSignature(answer)).json()).toEqual({
      url: key('a1', 'one'),
      expires_at: 'x',
    })
  })
})
