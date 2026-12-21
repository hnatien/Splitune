import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearReturn,
  markReturning,
  type PracticeReturn,
  readReturn,
  saveReturn,
} from './fix-return'

// The note Practice leaves for the Fix page (12 §4) is restored only on the way back.
const store = new Map<string, string>()
vi.stubGlobal('sessionStorage', {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
})

const LEFT: PracticeReturn = {
  part: 'guitar',
  positionS: 12.5,
  loop: { startBar: 4, endBar: 5 },
  loopOn: true,
  clipId: null,
  speedPct: 80,
  mix: undefined,
  view: 'tab',
  forceTab: false,
  level: 'as_transcribed',
  capo: 0,
  tool: 'mix',
  toolOpen: true,
}

describe('the way back from the Fix page', () => {
  beforeEach(() => store.clear())

  it('gives the Fix page the note at once, and Practice only once it is sent back', () => {
    saveReturn('song', LEFT)
    expect(readReturn('song')).toEqual(LEFT)
    expect(readReturn('song', { returning: true })).toBeUndefined()
    markReturning('song')
    expect(readReturn('song', { returning: true })).toEqual(LEFT)
  })

  it('forgets a note from hours ago, and one cleared once restored', () => {
    saveReturn('song', LEFT)
    markReturning('song')
    expect(readReturn('song', { returning: true, now: Date.now() + 4 * 3_600_000 })).toBeUndefined()
    clearReturn('song')
    expect(readReturn('song')).toBeUndefined()
  })

  it('marks nothing when nothing was left', () => {
    markReturning('song')
    expect(readReturn('song', { returning: true })).toBeUndefined()
  })
})
