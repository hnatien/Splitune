import notes from '@splitune/contracts/fixtures/notes.guitar.json'
import { type Notes, TUNINGS } from '@splitune/music-core'
import { describe, expect, it } from 'vitest'
import { openSuggestion, tuningId, tuningLetters, tuningPicks } from './tuning'

const first = (notes as Notes).notes[0]
if (!first) throw new Error('empty fixture')

/** `low` notes of 100 below the low E, and drop D suggested. */
const riff = (low: number): Notes => ({
  ...(notes as Notes),
  tuning: {
    a4_cents: 0,
    a4_strength: 0.9,
    suggested: { name: 'drop_d', tuning_midi: [...TUNINGS.guitar_drop_d], confidence: 0.4 },
  },
  notes: Array.from({ length: 100 }, (_, i) => ({
    ...first,
    id: `n${i}`,
    onset_s: i / 2,
    offset_s: i / 2 + 0.4,
    confidence: 0.8,
    pitch_midi: i < low ? 38 : 45,
  })),
})
const STANDARD = TUNINGS.guitar_standard

describe('the tuning picker', () => {
  it('names the tunings of its instrument, a five-string bass among them', () => {
    expect(tuningPicks('guitar')).not.toContain('bass5_standard')
    expect(tuningId('bass', [43, 38, 33, 28, 23])).toBe('bass5_standard')
    expect(tuningId('guitar', [62, 59, 55, 50, 43, 38])).toBeUndefined()
  })

  it('reads the strings from the lowest up', () => {
    expect(tuningLetters(TUNINGS.guitar_drop_d)).toBe('D A D G B E')
    expect(tuningLetters(TUNINGS.guitar_half_step_down)).toBe('E♭ A♭ D♭ G♭ B♭ E♭')
    expect(tuningLetters(TUNINGS.guitar_drop_c_sharp, 'guitar_drop_c_sharp')).toBe(
      'C♯ G♯ C♯ F♯ A♯ D♯',
    )
  })

  it('suggests a tuning until the learner decides or the tab is written in it', () => {
    expect(openSuggestion(riff(5), {}, STANDARD)).toEqual(TUNINGS.guitar_drop_d)
    expect(openSuggestion(riff(5), { tuningMidi: STANDARD }, STANDARD)).toBeUndefined()
    expect(openSuggestion(riff(5), {}, TUNINGS.guitar_drop_d)).toBeUndefined()
    expect(openSuggestion(notes as Notes, {}, STANDARD)).toBeUndefined()
  })

  it('says nothing where the suggestion rests on no low notes', () => {
    expect(openSuggestion(riff(0), {}, STANDARD)).toBeUndefined()
  })
})
