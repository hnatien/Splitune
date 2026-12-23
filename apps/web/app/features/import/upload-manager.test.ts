import type { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PendingUpload } from './upload-db'

// The upload manager with Uppy and the part uploader as they are; the API, storage's PUTs,
// IndexedDB and Web Locks stand in.

const PART = 8

class ApiFailure extends Error {
  readonly code: string | undefined
  readonly data: Record<string, unknown>
  constructor(code: string | undefined, data: Record<string, unknown> = {}) {
    super(code ?? 'network')
    this.code = code
    this.data = data
  }
}

const api = {
  songs: { create: vi.fn(), delete: vi.fn(), get: vi.fn() },
  uploads: { create: vi.fn(), refreshParts: vi.fn(), complete: vi.fn() },
  analyses: { create: vi.fn() },
}
vi.mock('@/lib/api', () => ({
  client: api,
  errorCode: (error: unknown) => (error as { code?: string }).code,
  errorData: (error: unknown) => (error as { data?: object }).data ?? {},
  orpc: {
    songs: {
      get: { queryKey: ({ input }: { input: { id: string } }) => ['song', input.id] },
      list: { key: () => ['songs'] },
    },
  },
}))
vi.mock('@/lib/reload-me', () => ({ reloadMe: async () => undefined }))
vi.mock('@/lib/track', () => ({ track: () => undefined }))
vi.mock('./hash', () => ({ hashFile: async (file: File) => `sha-${file.size}` }))

/** What IndexedDB holds, across "page loads" (vi.resetModules). */
const disk = new Map<string, PendingUpload>()
vi.mock('./upload-db', () => ({
  createUploadDb: () => ({
    put: async (upload: PendingUpload) => void disk.set(upload.uploadId, upload),
    get: async (id: string) => disk.get(id),
    all: async () => [...disk.values()],
    addPart: async (id: string, part: { n: number; etag: string }) => {
      const upload = disk.get(id)
      if (upload) disk.set(id, { ...upload, parts: [...upload.parts, part] })
    },
    delete: async (id: string) => void disk.delete(id),
  }),
}))

/** The PUTs storage has seen, and how it answers them. */
let puts: string[] = []
let put: (url: string) => { status: number } | 'never' = () => ({ status: 200 })

class FakeXhr {
  upload: { onprogress?: (event: { loaded: number }) => void } = {}
  status = 0
  onload?: () => void
  onerror?: () => void
  onabort?: () => void
  #url = ''
  open(_method: string, url: string) {
    this.#url = url
  }
  getResponseHeader() {
    return `etag-${this.#url}`
  }
  abort() {
    this.onabort?.()
  }
  send() {
    puts.push(this.#url)
    const answer = put(this.#url)
    if (answer === 'never') return
    queueMicrotask(() => {
      this.status = answer.status
      this.onload?.()
    })
  }
}

/** Web Locks for one browser: `held` are the ones another tab has. */
const held = new Map<string, Promise<void>>()
const locks = {
  request: async (name: string, ...rest: unknown[]) => {
    const work = rest.at(-1) as (lock: object | null) => Promise<void>
    const options = (rest.length > 1 ? rest[0] : {}) as { ifAvailable?: boolean }
    if (held.has(name)) {
      if (options.ifAvailable) return work(null)
      await held.get(name)
    }
    return work({ name })
  },
}

const file = (bytes: number, name = 'song.mp3') =>
  new File([new Uint8Array(bytes)], name, { type: 'audio/mpeg' })

const partUrls = (id: string, bytes: number) =>
  Array.from({ length: Math.ceil(bytes / PART) }, (_, i) => ({ n: i + 1, url: `${id}/${i + 1}` }))

const stored = (patch: Partial<PendingUpload> = {}): PendingUpload => ({
  uploadId: 'up-1',
  songId: 'song-1',
  title: 'Song',
  type: 'full',
  fileSha256: 'sha-20',
  bytes: 20,
  partSize: PART,
  parts: [],
  file: file(20),
  createdAt: Date.now(),
  ...patch,
})
const allParts = [1, 2, 3].map((n) => ({ n, etag: `e${n}` }))

const request = {
  file: file(20),
  fileSha256: 'sha-20',
  title: 'Song',
  sourceKind: 'upload',
  type: 'full',
} as const

type Uploads = typeof import('./upload-manager')
let uploads: Uploads
let phase: (songId?: string) => string | undefined
const refreshed = vi.fn(async (_filter: { queryKey: unknown }) => undefined)

/** A page load: nothing in memory, the same disk. */
async function openPage() {
  vi.resetModules()
  uploads = await import('./upload-manager')
  uploads.connectUploads({ invalidateQueries: refreshed } as unknown as QueryClient)
  const { useUploads } = await import('./upload-store')
  phase = (songId = 'song-1') => useUploads.getState().items[songId]?.phase
}

beforeEach(async () => {
  disk.clear()
  held.clear()
  refreshed.mockClear()
  puts = []
  put = () => ({ status: 200 })
  vi.stubGlobal('navigator', { onLine: true, locks })
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('indexedDB', {})
  vi.stubGlobal('XMLHttpRequest', FakeXhr)
  for (const group of Object.values(api)) for (const fn of Object.values(group)) fn.mockReset()
  api.songs.create.mockResolvedValue({ song_id: 'song-1' })
  api.songs.delete.mockResolvedValue(undefined)
  api.songs.get.mockResolvedValue({ latest_analysis: null })
  api.uploads.create.mockResolvedValue({
    upload_id: 'up-1',
    part_size: PART,
    parts: partUrls('up-1', 20),
  })
  api.uploads.refreshParts.mockImplementation(
    async ({ id, part_numbers }: { id: string; part_numbers: number[] }) => ({
      parts: part_numbers.map((n) => ({ n, url: `${id}/${n}` })),
    }),
  )
  api.uploads.complete.mockResolvedValue({ status: 'uploaded' })
  api.analyses.create.mockResolvedValue({ analysis_id: 'an-1' })
  await openPage()
})
afterEach(() => vi.unstubAllGlobals())

describe('importing a file', () => {
  it('sends every part, completes the upload and asks for the analysis', async () => {
    expect(await uploads.startImport(request)).toBe('song-1')
    await vi.waitFor(() => expect(phase()).toBe('done'))
    expect([...puts].sort()).toEqual(['up-1/1', 'up-1/2', 'up-1/3'])
    expect(api.uploads.complete).toHaveBeenCalledWith({
      id: 'up-1',
      parts: [1, 2, 3].map((n) => ({ n, etag: `etag-up-1/${n}` })),
    })
    expect(api.analyses.create).toHaveBeenCalledWith({ song_id: 'song-1', type: 'full' })
    await vi.waitFor(() => expect(disk.size).toBe(0))
  })

  it('leaves no empty song behind when the upload cannot be opened', async () => {
    api.uploads.create.mockRejectedValue(new ApiFailure('rate_limited'))
    await expect(uploads.startImport(request)).rejects.toMatchObject({ code: 'rate_limited' })
    expect(api.songs.delete).toHaveBeenCalledWith({ id: 'song-1' })
    expect(phase()).toBeUndefined()
  })
})

describe('retrying', () => {
  it('completes again when completing was what failed', async () => {
    api.uploads.complete.mockRejectedValueOnce(new ApiFailure(undefined))
    await uploads.startImport(request)
    await vi.waitFor(() => expect(phase()).toBe('failed'))
    expect(api.analyses.create).not.toHaveBeenCalled()

    await uploads.retryUpload('song-1')
    expect(api.uploads.complete).toHaveBeenCalledTimes(2)
    expect(phase()).toBe('done')
    expect(puts).toHaveLength(3)
  })

  it('asks only for the analysis when the file is already in', async () => {
    api.analyses.create.mockRejectedValueOnce(new ApiFailure('analysis_cap_reached'))
    await uploads.startImport(request)
    await vi.waitFor(() => expect(phase()).toBe('failed'))

    await uploads.retryUpload('song-1')
    expect(phase()).toBe('done')
    expect(api.uploads.complete).toHaveBeenCalledTimes(1)
  })

  it('sends the parts again when storage refused them', async () => {
    api.uploads.complete.mockRejectedValueOnce(new ApiFailure('invalid_input'))
    await uploads.startImport(request)
    await vi.waitFor(() => expect(phase()).toBe('failed'))
    await uploads.retryUpload('song-1')
    expect(phase()).toBe('done')
    expect(puts).toHaveLength(6)
  })
})

describe('resuming after a reload', () => {
  it('sends only the parts that are missing', async () => {
    disk.set('up-1', stored({ parts: allParts.slice(0, 2) }))
    await uploads.resumePendingUploads()
    expect(puts).toEqual(['up-1/3'])
    expect(phase()).toBe('done')
  })

  it('goes on with the others when one cannot go on', async () => {
    disk.set('bad', stored({ uploadId: 'bad', songId: 'song-bad', parts: allParts }))
    disk.set('gone', stored({ uploadId: 'gone', songId: 'song-gone', parts: allParts }))
    disk.set('up-1', stored({ parts: allParts }))
    api.uploads.complete.mockImplementation(async ({ id }: { id: string }) => {
      if (id === 'bad') throw new ApiFailure('internal_error')
      if (id === 'gone') throw new ApiFailure('not_found')
      return { status: 'uploaded' }
    })
    await uploads.resumePendingUploads()
    expect(phase('song-bad')).toBe('failed')
    expect(phase('song-1')).toBe('done')
    // Its song was deleted meanwhile: nothing is left to say.
    expect(phase('song-gone')).toBeUndefined()
    expect([...disk.keys()]).toEqual(['bad'])
  })

  it('asks for the file where the browser could not keep it', async () => {
    disk.set('up-1', stored({ file: undefined, parts: allParts.slice(0, 1) }))
    await uploads.resumePendingUploads()
    expect(phase()).toBe('needs_file')
    await expect(uploads.resumeWithFile('song-1', file(21))).rejects.toThrow()
    await uploads.resumeWithFile('song-1', file(20))
    await vi.waitFor(() => expect(phase()).toBe('done'))
    expect([...puts].sort()).toEqual(['up-1/2', 'up-1/3'])
  })
})

describe('an upload older than 7 days', () => {
  const old = Date.now() - 8 * 24 * 3600 * 1000

  it('asks for the file and starts over with it', async () => {
    disk.set('up-1', stored({ createdAt: old, parts: allParts.slice(0, 2) }))
    await uploads.resumePendingUploads()
    expect(phase()).toBe('expired')
    expect(puts).toEqual([])
    // Half a gigabyte is not kept for an upload that can't go on.
    expect(disk.get('up-1')?.file).toBeUndefined()

    api.uploads.create.mockResolvedValue({
      upload_id: 'up-2',
      part_size: PART,
      parts: partUrls('up-2', 12),
    })
    await uploads.resumeWithFile('song-1', file(12))
    await vi.waitFor(() => expect(phase()).toBe('done'))
    expect([...puts].sort()).toEqual(['up-2/1', 'up-2/2'])
    expect(api.songs.create).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(disk.size).toBe(0))
  })

  it('is recognised by the answer of the server too', async () => {
    disk.set('up-1', stored({ parts: allParts }))
    api.uploads.complete.mockRejectedValue(new ApiFailure('conflict', { reason: 'upload_expired' }))
    await uploads.resumePendingUploads()
    expect(phase()).toBe('expired')
  })

  it('is forgotten when its song is gone', async () => {
    disk.set('up-1', stored({ createdAt: old }))
    api.songs.get.mockRejectedValue(new ApiFailure('not_found'))
    await uploads.resumePendingUploads()
    expect(phase()).toBeUndefined()
    expect(disk.size).toBe(0)
  })
})

describe('cancelling', () => {
  it('stops the transfer and removes the song and the stored copy', async () => {
    put = () => 'never'
    await uploads.startImport(request)
    await vi.waitFor(() => expect(puts).toHaveLength(3))
    await uploads.cancelUpload('song-1')
    expect(api.songs.delete).toHaveBeenCalledWith({ id: 'song-1' })
    expect(phase()).toBeUndefined()
    expect(disk.size).toBe(0)
    expect(api.uploads.complete).not.toHaveBeenCalled()
  })

  it('removes the song later when the server cannot be reached', async () => {
    put = () => 'never'
    await uploads.startImport(request)
    await vi.waitFor(() => expect(puts).toHaveLength(3))
    api.songs.delete.mockRejectedValueOnce(new ApiFailure(undefined))
    await uploads.cancelUpload('song-1')
    expect(phase()).toBeUndefined()
    expect(disk.get('up-1')).toMatchObject({ cancelled: true, file: undefined })

    await openPage()
    await uploads.resumePendingUploads()
    expect(api.songs.delete).toHaveBeenCalledTimes(2)
    expect(phase()).toBeUndefined()
    expect(disk.size).toBe(0)
  })
})

describe('two tabs', () => {
  it('leaves the upload to the tab that has it, and goes on where that one stopped', async () => {
    let release: () => void = () => undefined
    held.set(
      'splitune-upload:up-1',
      new Promise<void>((done) => {
        release = done
      }),
    )
    disk.set('up-1', stored())
    const resuming = uploads.resumePendingUploads()
    await vi.waitFor(() => expect(phase()).toBe('elsewhere'))
    expect(puts).toEqual([])

    // The other tab closes with two parts sent.
    disk.set('up-1', stored({ parts: allParts.slice(0, 2) }))
    held.clear()
    release()
    await resuming
    expect(puts).toEqual(['up-1/3'])
    expect(phase()).toBe('done')
  })

  it('refreshes the song when the other tab finished it', async () => {
    let release: () => void = () => undefined
    held.set(
      'splitune-upload:up-1',
      new Promise<void>((done) => {
        release = done
      }),
    )
    disk.set('up-1', stored())
    const resuming = uploads.resumePendingUploads()
    await vi.waitFor(() => expect(phase()).toBe('elsewhere'))
    disk.clear()
    release()
    await resuming
    expect(puts).toEqual([])
    expect(phase()).toBeUndefined()
    expect(refreshed).toHaveBeenCalledWith({ queryKey: ['song', 'song-1'] })
  })

  it('goes ahead in a browser without Web Locks', async () => {
    vi.stubGlobal('navigator', { onLine: true })
    disk.set('up-1', stored())
    await uploads.resumePendingUploads()
    expect(phase()).toBe('done')
  })
})
