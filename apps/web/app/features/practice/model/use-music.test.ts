import { afterAll, describe, expect, it, vi } from 'vitest'
import type { MusicInput } from './music'
import type { MusicRequest } from './music.worker'
import { compute } from './use-music'

class FakeWorker {
  static made: FakeWorker[] = []
  onmessage?: (event: { data: unknown }) => void
  onerror?: (event: { message: string; preventDefault: () => void }) => void
  asked: MusicRequest[] = []
  terminate = vi.fn()
  constructor() {
    FakeWorker.made.push(this)
  }
  postMessage(request: MusicRequest) {
    this.asked.push(request)
  }
}
vi.stubGlobal('Worker', FakeWorker)

const input = { beats: {} } as MusicInput

describe('the music Worker', () => {
  afterAll(() => vi.unstubAllGlobals())

  it('answers those waiting when it dies, and the next request starts a new one', async () => {
    const first = compute('a', input)
    const second = compute('b', input)
    const [dead] = FakeWorker.made
    dead?.onerror?.({ message: 'out of memory', preventDefault: () => undefined })
    expect(await first).toMatchObject({ ok: false, message: 'out of memory' })
    expect(await second).toMatchObject({ ok: false })
    expect(dead?.terminate).toHaveBeenCalled()

    const again = compute('a', input)
    const [, fresh] = FakeWorker.made
    const request = fresh?.asked[0]
    fresh?.onmessage?.({ data: { id: request?.id, ok: true, output: {}, ms: 1 } })
    expect(await again).toMatchObject({ ok: true })
  })
})
