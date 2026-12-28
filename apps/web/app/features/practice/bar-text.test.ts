import { describe, expect, it } from 'vitest'
import { barAndBeat, nextChordLabel } from './bar-text'

describe('barAndBeat', () => {
  it('counts bars from 1 with the beat after a point', () => {
    expect(barAndBeat({ bar: 0, beat: 1 })).toBe('1.1')
    expect(barAndBeat({ bar: 25, beat: 3 })).toBe('26.3')
  })

  it('shows the lead-in before the first bar as a dash, not as bar 0', () => {
    expect(barAndBeat({ bar: -1, beat: 4 })).toBe('–')
  })
})

describe('nextChordLabel', () => {
  it('counts the beats while they can be counted, then names the bar', () => {
    expect(nextChordLabel(1, 4)).toBe('Next · next beat')
    expect(nextChordLabel(3, 4)).toBe('Next · in 3 beats')
    expect(nextChordLabel(9, 4)).toBe('Next · bar 5')
  })
})
