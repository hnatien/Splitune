import { describe, expect, it } from 'vitest'
import { examplePractice } from './defaults'
import { borrowsGuitar, type ExampleSong, examplesFor } from './examples'
import { phrasePath } from './phrase-picture'

const song = (patch: Partial<ExampleSong>) =>
  ({
    instrument: 'guitar',
    level: 'just_started',
    loop: { start_bar: 4, end_bar: 7 },
    speed_pct: 70,
    ...patch,
  }) as ExampleSong

describe('examplePractice', () => {
  it('loops the song’s phrase (1-based) with the part loud at the song’s own speed', () => {
    expect(examplePractice(song({}), 'guitar')).toEqual({
      loop: '5-8',
      speed: 70,
      mix: 'your-part',
      level: 'simplified',
    })
    expect(examplePractice(song({ level: 'few_songs', speed_pct: 80 }), 'guitar')).toMatchObject({
      speed: 80,
      level: 'as_transcribed',
    })
  })

  it('writes a bass line in full, and a borrowed guitar song as chords', () => {
    const level = (patch: Partial<ExampleSong>, instrument: ExampleSong['instrument'] | null) =>
      examplePractice(song(patch), instrument).level
    expect(level({ instrument: 'bass' }, 'bass')).toBe('full')
    expect(level({ level: 'few_songs' }, 'other')).toBe('chords_only')
    expect(level({}, 'piano')).toBe('chords_only')
    expect(level({}, null)).toBe('simplified')
  })
})

describe('the shelf of an instrument', () => {
  const examples = [
    song({ id: 'chords' }),
    song({ id: 'riff' }),
    song({ id: 'line', instrument: 'bass' }),
  ]
  const ids = (list: ExampleSong[]) => list.map((e) => e.id)

  it('is its own songs, in the manifest’s order, else the guitar ones', () => {
    expect(ids(examplesFor(examples, 'guitar'))).toEqual(['chords', 'riff'])
    expect(ids(examplesFor(examples, 'bass'))).toEqual(['line'])
    expect(ids(examplesFor(examples, 'other'))).toEqual(['chords', 'riff'])
    expect(ids(examplesFor(examples.slice(2), 'other'))).toEqual(['line'])
  })

  it('says which instruments borrow the guitar songs', () => {
    expect(borrowsGuitar(examples, 'other')).toBe(true)
    expect(borrowsGuitar(examples, 'guitar')).toBe(false)
    expect(borrowsGuitar(examples, 'bass')).toBe(false)
    expect(borrowsGuitar(examples.slice(2), 'other')).toBe(false)
  })
})

describe('phrasePath', () => {
  it('draws high notes high, and a drum hit as a dot', () => {
    expect(
      phrasePath([
        [0, 0.5, 1],
        [0.5, 0, 0],
      ]),
    ).toBe('M14 0h472M514 100h0.1')
  })
})
