import { describe, expect, it } from 'vitest'
import { chordAnswers, noteAnswers, placeOf } from './answers'

const STANDARD = [64, 59, 55, 50, 45, 40]

describe('chordAnswers', () => {
  const alternatives = ['E:min', 'G:7', 'D:maj', 'B:min'].map((label, i) => ({
    label,
    name: label,
    prob: 0.3 - i * 0.05,
  }))

  it('puts what is written first, then at most three other guesses, most likely first', () => {
    const answers = chordAnswers({ label: 'G:maj', name: 'G', bass: 'B', alternatives })
    expect(answers.map((a) => a.id)).toEqual(['now', 'alt:E:min', 'alt:G:7', 'alt:D:maj'])
    expect(answers[0]).toEqual({ id: 'now', label: 'G:maj', name: 'G', bass: 'B' })
  })

  it('is what is written alone when the model had no other guess', () => {
    expect(chordAnswers({ label: 'G:maj', name: 'G', alternatives: [] })).toHaveLength(1)
  })
})

describe('noteAnswers', () => {
  it('offers the fret below and above on the same string, and no note at all', () => {
    // C3 on string 5, fret 3.
    expect(noteAnswers({ pitch: 48, place: { string: 5, fret: 3 } }, STANDARD)).toEqual([
      { id: 'now', place: { string: 5, fret: 3 } },
      { id: 'lower', place: { string: 5, fret: 2 } },
      { id: 'higher', place: { string: 5, fret: 4 } },
      { id: 'gone' },
    ])
  })

  it('takes the next string for the note below an open one', () => {
    const answers = noteAnswers({ pitch: 45, place: { string: 5, fret: 0 } }, STANDARD)
    expect(answers[1]).toEqual({ id: 'lower', place: { string: 6, fret: 4 } })
  })

  it('leaves out a note the instrument does not have', () => {
    const lowest = noteAnswers({ pitch: 40, place: { string: 6, fret: 0 } }, STANDARD)
    expect(lowest.map((a) => a.id)).toEqual(['now', 'higher', 'gone'])
  })

  it('asks about the octave when that is the doubt', () => {
    const answers = noteAnswers({ pitch: 57, place: { string: 3, fret: 2 } }, STANDARD, {
      octave: true,
    })
    expect(answers).toEqual([
      { id: 'now', place: { string: 3, fret: 2 } },
      { id: 'octave-down', place: { string: 5, fret: 0 } },
      { id: 'octave-up', place: { string: 1, fret: 5 } },
      { id: 'gone' },
    ])
  })
})

describe('placeOf', () => {
  it('stays on the string for a note beside it, and changes string for one far up it', () => {
    expect(placeOf(51, { string: 5, fret: 5 }, STANDARD)).toEqual({ string: 5, fret: 6 })
    expect(placeOf(57, { string: 5, fret: 5 }, STANDARD)).toEqual({ string: 4, fret: 7 })
  })
  it('is null out of the instrument’s range', () => {
    expect(placeOf(30, { string: 6, fret: 0 }, STANDARD)).toBeNull()
  })
})
