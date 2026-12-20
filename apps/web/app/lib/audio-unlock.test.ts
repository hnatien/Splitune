import { CONTEXT_SAMPLE_RATE } from '@splitune/audio-engine'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { primeAudio, takePrimedAudio, UNLOCK_SAMPLE_RATE } from './audio-unlock.ts'

class FakeContext {
  static made: FakeContext[] = []
  state: 'suspended' | 'running' | 'closed' = 'suspended'
  options: AudioContextOptions
  resume = vi.fn(async () => {
    this.state = 'running'
  })
  close = vi.fn(async () => {
    this.state = 'closed'
  })
  constructor(options: AudioContextOptions) {
    this.options = options
    FakeContext.made.push(this)
  }
}

afterEach(() => {
  takePrimedAudio()
  FakeContext.made = []
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('audio unlock', () => {
  it('opens the context at the engine rate, so the engine can play into it', () => {
    expect(UNLOCK_SAMPLE_RATE).toBe(CONTEXT_SAMPLE_RATE)
    vi.stubGlobal('AudioContext', FakeContext)
    primeAudio()
    const [context] = FakeContext.made
    expect(context?.options).toEqual({
      latencyHint: 'interactive',
      sampleRate: CONTEXT_SAMPLE_RATE,
    })
    expect(context?.resume).toHaveBeenCalledOnce()
  })

  it('hands the context over once', () => {
    vi.stubGlobal('AudioContext', FakeContext)
    primeAudio()
    expect(takePrimedAudio()).toBe(FakeContext.made[0])
    expect(takePrimedAudio()).toBeNull()
  })

  it('a second press wakes the same context instead of opening another', () => {
    vi.stubGlobal('AudioContext', FakeContext)
    primeAudio()
    primeAudio()
    expect(FakeContext.made).toHaveLength(1)
    expect(FakeContext.made[0]?.resume).toHaveBeenCalledTimes(2)
  })

  it('closes a context no practice screen claimed', () => {
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', FakeContext)
    primeAudio()
    vi.advanceTimersByTime(60_000)
    expect(FakeContext.made[0]?.close).toHaveBeenCalledOnce()
    expect(takePrimedAudio()).toBeNull()
  })

  it('does nothing where there is no Web Audio, or it refuses the rate', () => {
    primeAudio()
    expect(takePrimedAudio()).toBeNull()
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('NotSupportedError')
        }
      },
    )
    primeAudio()
    expect(takePrimedAudio()).toBeNull()
  })
})
