import { describe, expect, it } from 'vitest'
import { describeKey, isSingleKeyCap } from './use-key-test'

const press = (key: string, init: { shiftKey?: boolean; code?: string } = {}) => ({
  key,
  shiftKey: false,
  code: '',
  ...init,
})

describe('what Settings says a key does (12 §8)', () => {
  it('names the side a pedal key or a learned key presses', () => {
    expect(describeKey(press('PageDown'), {}, true).side).toBe('right')
    expect(describeKey(press('PageUp'), {}, false).side).toBe('left')
    expect(describeKey(press('ArrowUp'), { pedalLeft: 'ArrowUp' }, true).side).toBe('left')
  })

  it('points an arrow from a pedal not set up yet to Change', () => {
    expect(describeKey(press('ArrowDown'), {}, true).does).toMatch(/choose Change/)
    expect(describeKey(press('ArrowDown'), { pedalLeft: 'ArrowUp' }, true).does).toMatch(/nothing/)
  })

  it('tells a single key that is off from one that never did anything', () => {
    const off = describeKey(press('c'), {}, false)
    expect(off.key).toBe('C')
    expect(off.does).toMatch(/^Off/)
    expect(describeKey(press('?', { shiftKey: true }), {}, false).does).toMatch(/^Off/)
    expect(describeKey(press('?', { shiftKey: true }), {}, true).does).toBe('Keyboard shortcuts')
    expect(describeKey(press('q'), {}, false).does).toMatch(/nothing/)
  })

  it('knows which caps the single-key switch turns off', () => {
    for (const cap of ['C', ',', '[', '4', '?', '\u21e77']) expect(isSingleKeyCap(cap)).toBe(true)
    for (const cap of ['Space', 'Home', '\u2190', '\u21e7\u2192', '\u2318 K', 'Esc', 'Page up']) {
      expect(isSingleKeyCap(cap)).toBe(false)
    }
  })
})
