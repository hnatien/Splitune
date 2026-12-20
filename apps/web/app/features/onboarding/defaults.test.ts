import { describe, expect, it } from 'vitest'
import { answersOf, examplePractice, tabLevelFor } from './defaults'
import { borrowsGuitar, type ExampleSong, exampleFor, examplesFor } from './examples'

const example = {
  instrument: 'guitar',
  loop: { start_bar: 4, end_bar: 7 },
  speed_pct: { just_started: 70, few_songs: 80, returning: 80 },
} as ExampleSong

describe('onboarding defaults', () => {
  it('loops the suggested bars (1-based) with the part loud at the level’s speed', () => {
    expect(examplePractice(example, 'guitar', 'just_started')).toEqual({
      loop: '5-8',
      speed: 70,
      mix: 'your-part',
      level: 'simplified',
    })
    expect(examplePractice(example, 'guitar', 'few_songs')).toMatchObject({
      speed: 80,
      level: 'as_transcribed',
    })
    // Skipped questions count as "just started".
    expect(examplePractice(example, null, null)).toMatchObject({ speed: 70 })
  })

  it('simplifies by instrument: bass roots for beginners, chords for other instruments', () => {
    expect(tabLevelFor('bass', 'bass', 'just_started')).toBe('roots')
    expect(tabLevelFor('bass', 'bass', 'returning')).toBe('full')
    expect(tabLevelFor('other', 'guitar', 'few_songs')).toBe('chords_only')
    expect(tabLevelFor('piano', 'guitar', null)).toBe('chords_only')
  })
})

describe('answersOf', () => {
  it('starts a visitor on guitar, just started, and keeps what they chose', () => {
    expect(answersOf({})).toEqual({ instrument: 'guitar', level: 'just_started' })
    expect(answersOf({ instrument: 'bass' })).toEqual({ instrument: 'bass', level: 'just_started' })
    expect(answersOf({ instrument: 'other', level: 'returning' })).toEqual({
      instrument: 'other',
      level: 'returning',
    })
  })
})

describe('exampleFor', () => {
  const song = (id: string, instrument: string, part: string) =>
    ({ id, instrument, part }) as ExampleSong
  const examples = [
    song('riff', 'guitar', 'riff'),
    song('rhythm', 'guitar', 'rhythm'),
    song('bass', 'bass', 'bass_line'),
  ]

  it('gives beginners chords and others the riff, on their own instrument', () => {
    expect(exampleFor(examples, 'guitar', 'just_started')?.id).toBe('rhythm')
    expect(exampleFor(examples, 'guitar', 'few_songs')?.id).toBe('riff')
    expect(exampleFor(examples, 'bass', 'just_started')?.id).toBe('bass')
    // Borrowing the guitar ones, any level gets the chords: practice opens them chords only.
    expect(exampleFor(examples, 'other', null)?.id).toBe('rhythm')
    expect(exampleFor(examples, 'piano', 'returning')?.id).toBe('rhythm')
    expect(exampleFor([], 'guitar', null)).toBeUndefined()
  })

  it('offers only the instrument’s own examples, and the guitar ones for something else', () => {
    expect(examplesFor(examples, 'guitar').map((e) => e.id)).toEqual(['riff', 'rhythm'])
    expect(examplesFor(examples, 'bass').map((e) => e.id)).toEqual(['bass'])
    expect(examplesFor(examples, 'other').map((e) => e.id)).toEqual(['riff', 'rhythm'])
    expect(examplesFor([song('bass', 'bass', 'bass_line')], 'other').map((e) => e.id)).toEqual([
      'bass',
    ])
  })

  it('says which instruments borrow the guitar examples', () => {
    expect(borrowsGuitar(examples, 'other')).toBe(true)
    expect(borrowsGuitar(examples, 'drums')).toBe(true)
    expect(borrowsGuitar(examples, 'guitar')).toBe(false)
    expect(borrowsGuitar(examples, 'bass')).toBe(false)
    expect(borrowsGuitar([song('bass', 'bass', 'bass_line')], 'other')).toBe(false)
  })

  it('gives piano, drums and vocals their own example once there is one', () => {
    const all = [
      ...examples,
      song('keys', 'piano', 'piano_part'),
      song('groove', 'drums', 'drum_groove'),
      song('melody', 'vocals', 'vocal_melody'),
    ]
    for (const [instrument, id] of [
      ['piano', 'keys'],
      ['drums', 'groove'],
      ['vocals', 'melody'],
    ] as const) {
      expect(examplesFor(all, instrument).map((e) => e.id)).toEqual([id])
      expect(exampleFor(all, instrument, 'just_started')?.id).toBe(id)
      expect(exampleFor(all, instrument, 'returning')?.id).toBe(id)
    }
    // Until then (and for "Something else" always) the guitar ones stand in.
    expect(examplesFor(examples, 'piano').map((e) => e.id)).toEqual(['riff', 'rhythm'])
    expect(examplesFor(all, 'other').map((e) => e.id)).toEqual(['riff', 'rhythm'])
  })
})
