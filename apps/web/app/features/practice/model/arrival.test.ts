import { describe, expect, it } from 'vitest'
import type { InstrumentName } from '@/lib/instruments'
import {
  type ArrivalAnalysis,
  isMerged,
  type LaneState,
  lanes,
  needsPart,
  phaseOf,
  playedShare,
  presenceOf,
  previewStart,
  spans,
  suggestedPart,
} from './arrival'
import type { PartList } from './parts'

const pending = { status: 'pending' }
const running = { status: 'running' }
const done = { status: 'done' }
const absent = { status: 'skipped', error_code: 'part_absent' }

const PARTS = {
  'notes.guitar': pending,
  'notes.bass': pending,
  'notes.piano': pending,
  'notes.drums': pending,
  'notes.vocals': pending,
}

// A song-level run (29): every part is transcribed after the stems are prepared.
const run = (stages: ArrivalAnalysis['stages'], status = 'running'): ArrivalAnalysis => ({
  status,
  stages: {
    decode: done,
    beats: done,
    tag: done,
    separate: pending,
    stem_post: pending,
    chords: pending,
    ...PARTS,
    finalize: pending,
    ...stages,
  },
})

const states = (analysis: ArrivalAnalysis | undefined) =>
  Object.fromEntries(lanes(analysis).map((lane) => [lane.instrument, lane.state])) as Record<
    InstrumentName,
    LaneState
  >

describe('lanes', () => {
  it('has one lane per transcribed part, in the switcher order', () => {
    expect(lanes(run({})).map((lane) => lane.instrument)).toEqual([
      'guitar',
      'bass',
      'piano',
      'drums',
      'vocals',
    ])
  })

  it('keeps the song one line until separation starts', () => {
    const before = run({ beats: running, tag: pending })
    expect(new Set(Object.values(states(before)))).toEqual(new Set(['merged']))
    expect(isMerged(lanes(before))).toBe(true)
  })

  it('comes apart when separation starts and is found once the stems are prepared', () => {
    const separating = run({ separate: running })
    expect(new Set(Object.values(states(separating)))).toEqual(new Set(['separating']))
    expect(isMerged(lanes(separating))).toBe(false)
    // Preparing the stems is still part of pulling them out.
    expect(states(run({ separate: done, stem_post: running })).guitar).toBe('separating')
    expect(states(run({ separate: done, stem_post: done })).guitar).toBe('found')
  })

  it('says how far each part is on its own', () => {
    expect(
      states(
        run({
          separate: done,
          stem_post: done,
          'notes.guitar': done,
          'notes.bass': running,
          'notes.piano': absent,
        }),
      ),
    ).toEqual({
      guitar: 'ready',
      bass: 'writing',
      piano: 'absent',
      drums: 'found',
      vocals: 'found',
    })
  })

  it('counts a part that fell back or failed as ready: the picker says what it opens on', () => {
    const analysis = run({
      separate: done,
      stem_post: done,
      'notes.guitar': { status: 'fallback' },
      'notes.bass': { status: 'failed' },
      // Skipped for another reason than absence is not "not in this song".
      'notes.drums': { status: 'skipped', error_code: 'low_quality' },
    })
    expect(states(analysis).guitar).toBe('ready')
    expect(states(analysis).bass).toBe('ready')
    expect(states(analysis).drums).toBe('ready')
  })

  it('has every present part ready once the analysis has finished', () => {
    const finished = run({ separate: done, stem_post: done, 'notes.piano': absent }, 'done')
    expect(states(finished)).toEqual({
      guitar: 'ready',
      bass: 'ready',
      piano: 'absent',
      drums: 'ready',
      vocals: 'ready',
    })
  })

  it('reads a voice transcribed as a pitch line', () => {
    const analysis: ArrivalAnalysis = {
      status: 'running',
      stages: { separate: done, stem_post: done, 'f0.vocals': running },
    }
    expect(states(analysis)).toEqual({ vocals: 'writing' })
  })

  it('has no lanes for a song that is never taken apart, or before the run is known', () => {
    const lite: ArrivalAnalysis = {
      status: 'running',
      stages: { decode: done, beats: running, chords: pending },
    }
    expect(lanes(lite)).toEqual([])
    expect(lanes(undefined)).toEqual([])
    expect(isMerged([])).toBe(true)
  })
})

describe('phaseOf', () => {
  it('folds the stages into four phases', () => {
    expect(phaseOf(undefined)).toBe('fetch')
    expect(phaseOf({ status: 'queued', stages: {} })).toBe('fetch')
    expect(phaseOf(run({ decode: running, beats: pending, tag: pending }))).toBe('fetch')
    expect(phaseOf(run({ beats: running, tag: pending }))).toBe('listen')
    expect(phaseOf(run({ separate: running }))).toBe('separate')
    expect(phaseOf(run({ separate: done, stem_post: running }))).toBe('separate')
    expect(phaseOf(run({ separate: done, stem_post: done, chords: running }))).toBe('write')
    expect(
      phaseOf(run({ separate: done, stem_post: done, chords: done, 'notes.guitar': running })),
    ).toBe('write')
  })
})

describe('spans', () => {
  it('turns activity into shares of the song, in order', () => {
    expect(
      spans(
        [
          { t0: 50, t1: 100 },
          { t0: 0, t1: 25 },
        ],
        100,
      ),
    ).toEqual([
      { start: 0, end: 0.25 },
      { start: 0.5, end: 1 },
    ])
  })

  it('joins neighbours closer than the gap and keeps the rest apart', () => {
    expect(
      spans(
        [
          { t0: 0, t1: 10 },
          { t0: 10.5, t1: 20 },
          { t0: 30, t1: 40 },
        ],
        100,
      ),
    ).toEqual([
      { start: 0, end: 0.2 },
      { start: 0.3, end: 0.4 },
    ])
  })

  it('clamps to the song and drops what has no length', () => {
    expect(
      spans(
        [
          { t0: -5, t1: 10 },
          { t0: 40, t1: 40 },
          { t0: 90, t1: 130 },
        ],
        100,
      ),
    ).toEqual([
      { start: 0, end: 0.1 },
      { start: 0.9, end: 1 },
    ])
  })

  it('is empty without a length', () => {
    expect(spans([{ t0: 0, t1: 10 }], 0)).toEqual([])
    expect(spans([{ t0: 0, t1: 10 }], null)).toEqual([])
    expect(spans([{ t0: 0, t1: 10 }], undefined)).toEqual([])
  })
})

describe('presenceOf', () => {
  it('says how much of the song a part plays in, in three bands', () => {
    expect(presenceOf([{ start: 0, end: 0.7 }])).toBe('throughout')
    expect(
      presenceOf([
        { start: 0, end: 0.2 },
        { start: 0.5, end: 0.7 },
      ]),
    ).toBe('half')
    expect(presenceOf([{ start: 0.1, end: 0.3 }])).toBe('places')
    expect(presenceOf([])).toBeUndefined()
  })

  it('never counts more than the whole song', () => {
    expect(
      playedShare([
        { start: 0, end: 0.8 },
        { start: 0.5, end: 1 },
      ]),
    ).toBe(1)
  })
})

describe('previewStart', () => {
  it('starts where the part plays longest, not at the silence before it', () => {
    expect(
      previewStart([
        { t0: 4, t1: 6 },
        { t0: 20, t1: 60 },
        { t0: 70, t1: 80 },
      ]),
    ).toBe(20)
    expect(previewStart([])).toBe(0)
  })
})

describe('suggestedPart', () => {
  const list = (...instruments: string[]) =>
    ({
      parts: instruments.map((instrument) => ({ instrument, chordsOnly: false })),
      absent: [],
      older: false,
    }) as unknown as PartList

  it("is the learner's instrument when the song has it", () => {
    expect(suggestedPart(list('guitar', 'bass', 'vocals'), 'bass')).toBe('bass')
  })

  it('is the first part the song has, in mixer order, when it does not', () => {
    expect(suggestedPart(list('bass', 'vocals'), 'piano')).toBe(
      suggestedPart(list('vocals', 'bass'), 'piano'),
    )
    expect(['bass', 'vocals']).toContain(suggestedPart(list('bass', 'vocals'), 'piano'))
  })

  it('is undefined for a song with no part', () => {
    expect(suggestedPart(list(), 'guitar')).toBeUndefined()
  })
})

describe('needsPart', () => {
  const song = { player_state: {} }
  const finished = { type: 'full', status: 'done', requested_instrument: null }

  it('asks a finished song-level song that has never been practised', () => {
    expect(needsPart(song, finished)).toBe(true)
    expect(needsPart(song, { ...finished, status: 'partial' })).toBe(true)
  })

  it('asks a practised song only when it was opened from the library', () => {
    const practised = { player_state: { position_s: 71 } }
    expect(needsPart(practised, finished)).toBe(false)
    expect(needsPart(practised, finished, true)).toBe(true)
  })

  it('does not ask while the analysis runs or when it failed', () => {
    for (const status of ['queued', 'running', 'failed', 'cancelled']) {
      expect(needsPart(song, { ...finished, status })).toBe(false)
      expect(needsPart(song, { ...finished, status }, true)).toBe(false)
    }
  })

  it('does not ask for a Lite song or one analysed for a single part', () => {
    expect(needsPart(song, { ...finished, type: 'lite' })).toBe(false)
    expect(needsPart(song, { ...finished, type: 'lite' }, true)).toBe(false)
    expect(needsPart(song, { ...finished, requested_instrument: 'guitar' })).toBe(false)
  })

  it('does not ask before the song or its analysis is known', () => {
    expect(needsPart(undefined, finished)).toBe(false)
    expect(needsPart(song, undefined)).toBe(false)
    expect(needsPart(song, null)).toBe(false)
  })
})
