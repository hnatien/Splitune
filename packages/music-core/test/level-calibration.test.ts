import { describe, expect, it } from 'vitest'
import {
  bassRoots,
  confidenceBand,
  createBeatGrid,
  DEFAULT_BANDS,
  PPQ,
  recordedBands,
  simplifyChords,
  simplifyGuitar,
} from '../src/index.ts'
import { makeBeats, makeChords, makeDrums, makeNotes } from './helpers.ts'

describe('level simplification', () => {
  const notes = [
    { id: 'on', pitch: 60, confidence: 0.9, onTick: 0, offTick: 240 },
    { id: 'off', pitch: 62, confidence: 0.9, onTick: 480, offTick: 720 },
    { id: 'low', pitch: 64, confidence: 0.2, onTick: PPQ, offTick: PPQ + 240 },
    { id: 'med', pitch: 65, confidence: 0.5, onTick: 2 * PPQ, offTick: 2 * PPQ + 240 },
  ]

  it('applies the guitar levels', () => {
    expect(simplifyGuitar(notes, 'chords_only')).toEqual([])
    expect(simplifyGuitar(notes, 'as_transcribed')).toEqual(notes)
    expect(simplifyGuitar(notes, 'simplified').map((n) => n.id)).toEqual(['on', 'med'])
  })

  it('simplifies chord labels only at the simplified level', () => {
    const chords = makeChords([{ t0: 0, t1: 1, label: 'A:min7/b7' }]).segments
    expect(simplifyChords(chords, 'simplified')[0]?.label).toBe('A:min')
    expect(simplifyChords(chords, 'as_transcribed')[0]?.label).toBe('A:min7/b7')
  })

  it('puts one bass root on each downbeat of a chord segment', () => {
    const grid = createBeatGrid(makeBeats({ bars: 4, start: 0 }))
    const chords = makeChords([
      { t0: 0, t1: 4, label: 'A:min' },
      { t0: 4, t1: 5, label: 'G:maj/3' },
      { t0: 5, t1: 6, label: 'C:maj' },
    ]).segments
    const roots = bassRoots(chords, grid, [], { lowest: 28, highest: 52 })
    expect(roots.map((r) => [r.id, r.pitch, r.onTick / PPQ])).toEqual([
      ['root:c0000@0', 33, 0],
      ['root:c0000@1', 33, 4],
      ['root:c0001@2', 35, 8],
      ['root:c0002@2', 36, 10],
    ])
  })

  it('ends a bass root on the grid of its bar when the chord changes inside a swing bar', () => {
    const grid = createBeatGrid(makeBeats({ bars: 2, start: 0 }))
    // The chord ends a quarter into beat 3: 720 ticks past a swung beat cannot be written.
    const chords = makeChords([{ t0: 0, t1: 1.125, label: 'A:min' }]).segments
    const end = (swing: number[]) =>
      bassRoots(chords, grid, [], { lowest: 28, highest: 52 }, swing)[0]?.offTick
    expect(end([])).toBe(2 * PPQ + 240)
    expect(end([0])).toBe(2 * PPQ + 320)
  })
})

describe('calibration lookup', () => {
  it('bands calibrated confidence', () => {
    expect(confidenceBand(0.7)).toBe('high')
    expect(confidenceBand(0.4)).toBe('medium')
    expect(confidenceBand(0.39)).toBe('low')
  })

  it('reads the bands a stage recorded, falling back to the defaults', () => {
    const bands = { high: 0.8, medium: 0.5 }
    const notes = makeNotes([])
    expect(recordedBands({ ...notes, params: { calibration: { bands } } })).toEqual(bands)
    expect(recordedBands({ ...makeDrums([]), params: { calibration: { bands } } })).toEqual(bands)
    expect(recordedBands({ ...makeChords([]), params: { calibration: { bands } } })).toEqual(bands)
    expect(recordedBands({ ...notes, params: { calibration: { bands: { high: 2 } } } })).toEqual(
      DEFAULT_BANDS,
    )
    expect(recordedBands(undefined)).toEqual(DEFAULT_BANDS)
  })
})
