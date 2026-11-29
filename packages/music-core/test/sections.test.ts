import { SectionSegment, Sections } from '@splitune/contracts'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  applySectionCorrections,
  NOVELTY_DEFAULTS,
  noveltySections,
  PART_ID,
  partLetters,
} from '../src/index.ts'
import type { Sections as SectionsDoc } from '../src/types.ts'
import { BRIDGE, CHORUS, INTRO, type SongPart, songForm, VERSE } from './song-form.ts'

const PRECHORUS = ['D:min', 'E:min', 'F:maj', 'G:maj']

// Bar index (from the first downbeat) of each part's start, and its id.
function parts(song: ReturnType<typeof songForm>) {
  const { segments } = noveltySections(song.beats, song.chords)
  return segments.map((s) => {
    const bar = s.t0 === 0 ? 0 : song.downbeats.indexOf(s.t0)
    return `${s.id}@${bar}`
  })
}

describe('noveltySections', () => {
  it('splits a pop form on its 8-bar grid, reusing letters for repeats', () => {
    const song = songForm([
      { bars: INTRO },
      { bars: VERSE, repeat: 2 },
      { bars: PRECHORUS },
      { bars: CHORUS, repeat: 2 },
      { bars: VERSE, repeat: 2 },
      { bars: PRECHORUS },
      { bars: CHORUS, repeat: 2 },
      { bars: BRIDGE, repeat: 2 },
      { bars: CHORUS, repeat: 3 },
      { bars: INTRO },
    ])
    // Six of the nine seams (4, 24, 32, 44, 52, 64). The 4-bar pre-chorus stays with its
    // neighbours: 12-bar and 4-bar parts cost more than the chords alone say here.
    expect(parts(song)).toEqual([
      'part-a1@0',
      'part-b1@4',
      'part-b2@8',
      'part-b3@24',
      'part-c1@32',
      'part-d1@40',
      'part-e1@44',
      'part-d2@52',
      'part-d3@56',
      'part-a2@64',
    ])
  })

  it('cuts repeated material into 8-bar parts with one letter (AABA)', () => {
    const song = songForm([
      { bars: VERSE, repeat: 4 },
      { bars: BRIDGE, repeat: 2 },
      { bars: VERSE, repeat: 2 },
    ])
    expect(parts(song)).toEqual(['part-a1@0', 'part-a2@8', 'part-b1@16', 'part-a3@24'])
  })

  it('tells the same chords in another order apart, and keeps an 8-bar phrase whole', () => {
    const reordered = songForm([
      { bars: VERSE, repeat: 2 },
      { bars: ['G:maj', 'C:maj', 'F:maj', 'A:min'], repeat: 2 },
      { bars: VERSE, repeat: 2 },
    ])
    expect(parts(reordered)).toEqual(['part-a1@0', 'part-b1@8', 'part-a2@16'])
    const phrase = ['C:maj', 'A:min', 'F:maj', 'G:maj', 'C:maj', 'E:min', 'F:maj', 'G:7']
    const eightBar = songForm([
      { bars: phrase, repeat: 2 },
      { bars: ['A:min', 'E:min', 'F:maj', 'C:maj'], repeat: 2 },
      { bars: phrase, repeat: 2 },
    ])
    expect(parts(eightBar)).toEqual([
      'part-a1@0',
      'part-a2@8',
      'part-b1@16',
      'part-a3@24',
      'part-a4@32',
    ])
  })

  it('reads chord changes inside a bar, a pickup and 3/4', () => {
    const halves = songForm([
      {
        bars: [
          ['A:min', 'A:min', 'G:maj', 'G:maj'],
          ['F:maj', 'F:maj', 'E:maj', 'E:maj'],
        ],
        repeat: 4,
      },
      { bars: ['C:maj', ['G:maj', 'G:maj', 'D:maj', 'D:maj']], repeat: 4 },
      {
        bars: [
          ['A:min', 'A:min', 'G:maj', 'G:maj'],
          ['F:maj', 'F:maj', 'E:maj', 'E:maj'],
        ],
        repeat: 4,
      },
    ])
    expect(parts(halves)).toEqual(['part-a1@0', 'part-b1@8', 'part-a2@16'])
    const waltz = songForm(
      [
        { bars: ['G:maj', 'C:maj', 'D:maj', 'G:maj'], repeat: 2 },
        { bars: ['E:min', 'B:min', 'C:maj', 'D:7'], repeat: 2 },
        { bars: ['G:maj', 'C:maj', 'D:maj', 'G:maj'], repeat: 2 },
      ],
      { numerator: 3, pickup: 1, bpm: 96 },
    )
    const { segments } = noveltySections(waltz.beats, waltz.chords)
    expect(parts(waltz)).toEqual([
      'part-a1@0',
      'part-a2@4',
      'part-b1@8',
      'part-a3@16',
      'part-a4@20',
    ])
    // The pickup belongs to the first part; the last part ends with the song.
    expect(segments[0]?.t0).toBe(0)
    expect(segments.at(-1)?.t1).toBe(waltz.beats.duration_s)
  })

  it('finds a 2-bar intro and joins silent edges to their neighbours', () => {
    const intro = songForm([
      { bars: ['A:min', 'A:min'] },
      { bars: VERSE, repeat: 2 },
      { bars: CHORUS, repeat: 2 },
    ])
    expect(parts(intro)).toEqual(['part-a1@0', 'part-b1@2', 'part-c1@10'])
    const silent = songForm([
      { bars: ['N', 'N'] },
      { bars: VERSE, repeat: 2 },
      { bars: CHORUS, repeat: 2 },
      { bars: ['N', 'N'] },
    ])
    expect(parts(silent)).toEqual(['part-a1@0', 'part-b1@10'])
  })

  it('is robust to one wrong chord inside a repeat', () => {
    const song = songForm([
      { bars: [...VERSE, 'A:min', 'F:maj', 'D:min', 'G:maj'] },
      { bars: VERSE },
      { bars: CHORUS, repeat: 2 },
      { bars: VERSE, repeat: 2 },
    ])
    expect(parts(song)).toEqual(['part-a1@0', 'part-b1@12', 'part-a2@20'])
  })

  it('gives no parts without chords, for one progression, or for a very short song', () => {
    const song = songForm([{ bars: VERSE, repeat: 2 }, { bars: CHORUS }])
    expect(noveltySections(song.beats, undefined).segments).toEqual([])
    expect(noveltySections(song.beats, { ...song.chords, segments: [] }).segments).toEqual([])
    const one = songForm([{ bars: ['E:7'], repeat: 32 }])
    expect(noveltySections(one.beats, one.chords).segments).toEqual([])
    const loop = songForm([{ bars: VERSE, repeat: 6 }])
    expect(noveltySections(loop.beats, loop.chords).segments).toEqual([])
    const short = songForm([{ bars: ['C:maj', 'G:maj', 'A:min'] }])
    expect(noveltySections(short.beats, short.chords).segments).toEqual([])
  })

  it('keeps boundaries on downbeats when the tempo drifts', () => {
    const song = songForm([
      { bars: VERSE, repeat: 2 },
      { bars: CHORUS, repeat: 2 },
    ])
    // Every beat 0.2 % longer than the one before; the chords follow the same grid.
    const times = song.beats.beats.map((_, i) => 0.5 + i * 0.5 * (1 + 0.002 * i))
    const timeOf = (t: number) => {
      const i = song.beats.beats.findIndex((b) => b.t === t)
      return i === -1 ? t : (times[i] as number)
    }
    const beats = {
      ...song.beats,
      beats: song.beats.beats.map((b, i) => ({ ...b, t: times[i] as number })),
      duration_s: (times.at(-1) as number) + 1,
    }
    const chords = {
      ...song.chords,
      segments: song.chords.segments.map((s) => ({ ...s, t0: timeOf(s.t0), t1: timeOf(s.t1) })),
    }
    const downbeats = beats.beats.filter((b) => b.is_downbeat).map((b) => b.t)
    const { segments } = noveltySections(beats, chords)
    expect(segments.map((s) => s.id)).toEqual(['part-a1', 'part-b1'])
    expect(downbeats).toContain(segments[1]?.t0)
    expect(segments[1]?.t0).toBeCloseTo(downbeats[8] as number, 4)
  })

  it('writes contract-valid segments whose renames apply by id', () => {
    const song = songForm([
      { bars: VERSE, repeat: 2 },
      { bars: CHORUS, repeat: 2 },
      { bars: VERSE, repeat: 2 },
    ])
    const { segments, params } = noveltySections(song.beats, song.chords)
    for (const segment of segments) {
      expect(SectionSegment.parse(segment)).toEqual(segment)
      expect(segment.label).toBe('unknown')
      expect(segment.id).toMatch(PART_ID)
    }
    expect(params).toMatchObject({
      method: 'chord_boundaries',
      min_bars: NOVELTY_DEFAULTS.minBars,
      seam_weight: NOVELTY_DEFAULTS.seamWeight,
      part_cost: NOVELTY_DEFAULTS.partCost,
    })
    const doc: SectionsDoc = Sections.parse({
      ...song.beats,
      artefact: 'sections',
      models: [],
      params,
      segments,
    })
    const renamed = applySectionCorrections(doc, [
      { op: 'set_section', segment_id: 'part-b1', label: 'chorus' },
    ])
    expect(renamed.skipped).toEqual([])
    expect(renamed.value.segments.map((s) => `${s.id}:${s.label}`)).toEqual([
      'part-a1:unknown',
      'part-b1:chorus',
      'part-a2:unknown',
    ])
  })

  it('letters parts in bijective base 26', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(partLetters)).toEqual([
      'a',
      'b',
      'z',
      'aa',
      'ab',
      'az',
      'ba',
      'zz',
      'aaa',
    ])
  })

  it('always tiles the song with downbeat-aligned parts, deterministically (property)', () => {
    const progressions = [VERSE, CHORUS, BRIDGE, INTRO, PRECHORUS, ['E:min', 'C:maj']]
    const form = fc.array(
      fc.record({
        progression: fc.integer({ min: 0, max: progressions.length - 1 }),
        repeat: fc.integer({ min: 1, max: 3 }),
      }),
      { minLength: 1, maxLength: 8 },
    )
    fc.assert(
      fc.property(form, fc.integer({ min: 0, max: 2 }), (rows, pickup) => {
        const song = songForm(
          rows.map(
            (r): SongPart => ({
              bars: progressions[r.progression] as string[],
              repeat: r.repeat,
            }),
          ),
          { pickup },
        )
        const first = noveltySections(song.beats, song.chords)
        expect(noveltySections(song.beats, song.chords)).toEqual(first)
        const { segments } = first
        if (segments.length === 0) return
        expect(segments.length).toBeGreaterThanOrEqual(2)
        expect(segments[0]?.t0).toBe(0)
        expect(segments.at(-1)?.t1).toBe(song.beats.duration_s)
        expect(new Set(segments.map((s) => s.id)).size).toBe(segments.length)
        segments.forEach((s, k) => {
          expect(s.id).toMatch(PART_ID)
          expect(s.t1).toBeGreaterThan(s.t0)
          expect(s.boundary_confidence).toBeGreaterThanOrEqual(0)
          expect(s.boundary_confidence).toBeLessThanOrEqual(1)
          if (k > 0) {
            expect(s.t0).toBe(segments[k - 1]?.t1)
            expect(song.downbeats).toContain(s.t0)
          }
        })
        // Letters appear in order: the first new letter is a, the next b, …
        const order = [...new Set(segments.map((s) => (PART_ID.exec(s.id) as string[])[1]))]
        expect(order).toEqual(order.map((_, i) => partLetters(i)))
      }),
      { numRuns: 200 },
    )
  })
})
