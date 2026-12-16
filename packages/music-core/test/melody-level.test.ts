import { describe, expect, it } from 'vitest'
import { buildMelody, createBeatGrid, melodyAtLevel } from '../src/index.ts'
import { makeBeats, makeNotes } from './helpers.ts'

// 120 BPM from 0.5 s: a beat is 0.5 s, so an ornament is under 0.125 s and notes touch when
// under 0.0625 s apart.
const beats = makeBeats({ bpm: 120, bars: 8 })
const grid = createBeatGrid(beats)
const note = (id: string, pitch: number, t0: number, t1: number) => ({ id, pitch, t0, t1 })
const shape = (notes: { id: string; pitch: number; t0: number; t1: number }[]) =>
  notes.map((n) => [n.id, n.pitch, n.t0, n.t1])

describe('melodyAtLevel', () => {
  const line = [note('a', 60, 1, 1.45), note('b', 62, 1.5, 1.95), note('c', 64, 2, 2.9)]

  it('keeps every note as sung, and none at chords only', () => {
    expect(melodyAtLevel(line, 'as_transcribed', grid)).toEqual(line)
    expect(melodyAtLevel(line, 'chords_only', grid)).toEqual([])
  })

  it('leaves a line without ornaments or repeats alone at simplified', () => {
    expect(melodyAtLevel(line, 'simplified', grid)).toEqual(line)
  })

  it('gives a scoop to the note it leads into, which starts where the scoop did', () => {
    const notes = [note('s', 58, 0.9, 1), note('a', 60, 1, 1.45)]
    expect(shape(melodyAtLevel(notes, 'simplified', grid))).toEqual([['a', 60, 0.9, 1.45]])
  })

  it('gives a run of ornaments to the note they lead into', () => {
    const notes = [note('s', 57, 0.8, 0.9), note('t', 58, 0.9, 1), note('a', 60, 1, 1.45)]
    expect(shape(melodyAtLevel(notes, 'simplified', grid))).toEqual([['a', 60, 0.8, 1.45]])
  })

  it('gives a trailing ornament to the note before it, which lasts until it ends', () => {
    const notes = [note('a', 60, 1, 1.45), note('o', 61, 1.45, 1.55), note('b', 64, 2, 2.4)]
    expect(shape(melodyAtLevel(notes, 'simplified', grid))).toEqual([
      ['a', 60, 1, 1.55],
      ['b', 64, 2, 2.4],
    ])
  })

  it('keeps a short note that touches nothing: a staccato syllable is part of the tune', () => {
    const notes = [note('a', 60, 1, 1.4), note('x', 62, 1.6, 1.7), note('b', 64, 2, 2.4)]
    expect(melodyAtLevel(notes, 'simplified', grid)).toEqual(notes)
  })

  it('joins neighbours on one pitch that touch, and keeps them apart across a gap', () => {
    const notes = [
      note('a', 64, 1, 1.3),
      note('b', 64, 1.33, 1.8),
      note('c', 64, 2.2, 2.6),
      note('d', 65, 2.62, 3),
    ]
    expect(shape(melodyAtLevel(notes, 'simplified', grid))).toEqual([
      ['a', 64, 1, 1.8],
      ['c', 64, 2.2, 2.6],
      ['d', 65, 2.62, 3],
    ])
  })

  it('measures an ornament in beats, so a slow song allows a longer one', () => {
    const slow = createBeatGrid(makeBeats({ bpm: 60, bars: 4 }))
    const notes = [note('s', 58, 1.8, 2), note('a', 60, 2, 2.9)]
    // 0.2 s is under a quarter of a one-second beat, and over a quarter of a half-second one.
    expect(melodyAtLevel(notes, 'simplified', slow)).toHaveLength(1)
    expect(melodyAtLevel(notes, 'simplified', grid)).toHaveLength(2)
  })
})

describe('buildMelody at a level', () => {
  const sung = makeNotes(
    [
      { onset_s: 0.5, offset_s: 0.95, pitch_midi: 60 },
      { onset_s: 1, offset_s: 1.45, pitch_midi: 62 },
      { onset_s: 1.5, offset_s: 1.95, pitch_midi: 64 },
      { onset_s: 2, offset_s: 2.9, pitch_midi: 65 },
      { onset_s: 4.4, offset_s: 4.5, pitch_midi: 58 },
      { onset_s: 4.5, offset_s: 4.95, pitch_midi: 60 },
      { onset_s: 5, offset_s: 5.45, pitch_midi: 62 },
      { onset_s: 5.5, offset_s: 5.95, pitch_midi: 64 },
      { onset_s: 6, offset_s: 6.9, pitch_midi: 65 },
    ],
    'vocals',
  )

  it('is as transcribed unless asked', () => {
    const melody = buildMelody(sung, beats)
    expect(melody.level).toBe('as_transcribed')
    expect(melody.notes).toHaveLength(9)
    expect(melody.sung).toBe(9)
  })

  it('letters the phrases of the simplified notes, where a scoop no longer hides a repeat', () => {
    expect(buildMelody(sung, beats).phrases.map((p) => p.letter)).toEqual(['A', 'B'])
    const simple = buildMelody(sung, beats, {}, { level: 'simplified' })
    expect(simple.notes).toHaveLength(8)
    expect(simple.sung).toBe(9)
    expect(simple.phrases.map((p) => [p.from, p.to, p.letter, p.repeat])).toEqual([
      [0, 3, 'A', false],
      [4, 7, 'A', true],
    ])
  })

  it('keeps the phrases, the range and the count at chords only, with no notes', () => {
    const chords = buildMelody(sung, beats, {}, { level: 'chords_only' })
    expect(chords.notes).toEqual([])
    expect(chords.sung).toBe(9)
    expect(chords.range).toEqual(buildMelody(sung, beats).range)
    expect(chords.phrases.map((p) => [p.t0, p.from, p.to, p.first])).toEqual([
      [0.5, 0, -1, -1],
      [4.4, 0, -1, -1],
    ])
  })
})
