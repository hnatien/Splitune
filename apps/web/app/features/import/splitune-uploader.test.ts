import Uppy from '@uppy/core'
import type { Body } from '@uppy/core/utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClient } from '@/lib/api'
import {
  SplituneUploader,
  UploadAbortedError,
  type UploadedPart,
  type UploadMeta,
} from './splitune-uploader'

const PART = 8

let puts: { url: string; bytes: number }[] = []
let answer: (url: string) => number | 'never' = () => 200

class FakeXhr {
  upload = {}
  status = 0
  onload?: () => void
  onabort?: () => void
  #url = ''
  open(_method: string, url: string) {
    this.#url = url
  }
  getResponseHeader() {
    return 'etag'
  }
  abort() {
    this.onabort?.()
  }
  send(body: Blob) {
    puts.push({ url: this.#url, bytes: body.size })
    const status = answer(this.#url)
    if (status === 'never') return
    queueMicrotask(() => {
      this.status = status
      this.onload?.()
    })
  }
}

const refreshParts = vi.fn()

function setUp(bytes: number, sent: UploadedPart[] = []) {
  const parts = [...sent]
  const uppy = new Uppy<UploadMeta, Body>()
  uppy.use(SplituneUploader, {
    api: { uploads: { refreshParts } } as unknown as ApiClient,
    store: { parts: () => parts, add: (_id, part) => void parts.push(part) },
    initialUrls: new Map(),
    backoffMs: 0,
  })
  const fileId = uppy.addFile({
    name: 'song.mp3',
    type: 'audio/mpeg',
    data: new File([new Uint8Array(bytes)], 'song.mp3'),
    meta: { uploadId: 'up-1', partSize: PART },
  })
  const ended = new Promise<Error | 'sent'>((resolve) => {
    uppy.on('upload-success', () => resolve('sent'))
    uppy.on('upload-error', (_file, error) => resolve(error as Error))
  })
  void uppy.upload().catch(() => undefined)
  const plugin = uppy.getPlugin<SplituneUploader>('SplituneUploader')
  return { parts, ended, abort: () => plugin?.abort(fileId) }
}

describe('SplituneUploader', () => {
  beforeEach(() => {
    puts = []
    answer = () => 200
    refreshParts.mockReset()
    refreshParts.mockImplementation(async ({ part_numbers }: { part_numbers: number[] }) => ({
      parts: part_numbers.map((n) => ({ n, url: `part-${n}` })),
    }))
    vi.stubGlobal('navigator', { onLine: true })
    vi.stubGlobal('window', new EventTarget())
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sends the missing parts, the last one shorter', async () => {
    const { ended, parts } = setUp(20, [{ n: 1, etag: 'a' }])
    expect(await ended).toBe('sent')
    expect(refreshParts).toHaveBeenCalledWith({ id: 'up-1', part_numbers: [2, 3] })
    expect(puts).toEqual([
      { url: 'part-2', bytes: 8 },
      { url: 'part-3', bytes: 4 },
    ])
    expect(parts.map((part) => part.n).sort()).toEqual([1, 2, 3])
  })

  it('tries a part again and signs an expired address again', async () => {
    const tries: Record<string, number> = {}
    answer = (url) => {
      tries[url] = (tries[url] ?? 0) + 1
      if (url === 'part-1' && tries[url] === 1) return 500
      return url === 'part-2' && tries[url] === 1 ? 403 : 200
    }
    const { ended } = setUp(16)
    expect(await ended).toBe('sent')
    expect(tries).toEqual({ 'part-1': 2, 'part-2': 2 })
    expect(refreshParts).toHaveBeenLastCalledWith({ id: 'up-1', part_numbers: [2] })
  })

  it('says why storage has no place for a part any more', async () => {
    answer = () => 404
    refreshParts.mockResolvedValueOnce({ parts: [{ n: 1, url: 'part-1' }] })
    refreshParts.mockRejectedValue(new Error('not_found'))
    const { ended } = setUp(8)
    expect(await ended).toMatchObject({ message: 'not_found' })
    expect(puts).toHaveLength(1)
  })

  it('stops the other parts when one fails for good', async () => {
    answer = (url) => (url === 'part-1' ? 500 : 'never')
    const { ended, parts } = setUp(24)
    expect(await ended).toMatchObject({ status: 500 })
    expect(puts.filter((put) => put.url === 'part-1')).toHaveLength(4)
    expect(parts).toEqual([])
  })

  it('ends as aborted when it is stopped', async () => {
    answer = () => 'never'
    const { ended, abort } = setUp(16)
    await vi.waitFor(() => expect(puts).toHaveLength(2))
    abort()
    expect(await ended).toBeInstanceOf(UploadAbortedError)
  })
})
