import { describe, expect, it } from 'vitest'
import { hearsAnswer, soundOf } from './fix-listen'

describe('soundOf', () => {
  it('plays a note against the part alone and a chord against the whole song', () => {
    expect(soundOf('both', { chord: false, stems: true, alone: null })).toBe('part')
    expect(soundOf('both', { chord: true, stems: true, alone: null })).toBe('song')
  })
  it('follows the learner once they said which', () => {
    expect(soundOf('recording', { chord: true, stems: true, alone: true })).toBe('part')
    expect(soundOf('recording', { chord: false, stems: true, alone: false })).toBe('song')
  })
  it('is the whole song where the parts were not split', () => {
    expect(soundOf('both', { chord: false, stems: false, alone: true })).toBe('song')
  })
  it('is silent under the answer alone, which every other choice but the recording also plays', () => {
    expect(soundOf('answer', { chord: false, stems: true, alone: null })).toBe('silent')
    expect(['recording', 'both', 'answer'].map((h) => hearsAnswer(h as 'both'))).toEqual([
      false,
      true,
      true,
    ])
  })
})
