import { describe, expect, it } from 'vitest'
import {
  BLOCK_CHORD_FLOOR,
  blockChords,
  buildPianoScore,
  createBeatGrid,
  type PianoLevelNote,
  PPQ,
  pianoAtLevel,
} from '../src/index.ts'
import { makeBeats, makeChords, makeNotes } from './helpers.ts'

// 120 BPM from 0.5 s: beat k starts at 0.5 + k / 2 s, tick k * PPQ.
const grid = (options?: Parameters<typeof makeBeats>[0]) => createBeatGrid(makeBeats(options))
const note = (
  id: string,
  hand: 'left' | 'right',
  pitch: number,
  onBeats: number,
  beats: number,
  confidence = 0.9,
): PianoLevelNote => ({
  id,
  hand,
  pitch,
  onTick: Math.round(onBeats * PPQ),
  offTick: Math.round((onBeats + beats) * PPQ),
  confidence,
})
const shape = (notes: readonly PianoLevelNote[]) =>
  notes.map((n) => [n.id, n.pitch, n.onTick / PPQ, (n.offTick - n.onTick) / PPQ])

describe('piano levels', () => {
  it('leaves every note alone as transcribed', () => {
    const notes = [note('a', 'right', 72, 0.25, 0.5), note('b', 'left', 40, 0, 3)]
    expect(pianoAtLevel(notes, 'as_transcribed', grid())).toEqual(notes)
  })

  it('keeps the note played nearest to each beat as the melody, the highest of a chord', () => {
    const out = pianoAtLevel(
      [
        note('low', 'right', 64, 0, 1),
        note('top', 'right', 72, 0, 1),
        note('late', 'right', 74, 0.4, 0.5), // rounds to beat 0, and is higher: a passing note
        note('next', 'right', 76, 1.1, 0.5),
      ],
      'simplified',
      grid(),
    )
    expect(shape(out)).toEqual([
      ['top', 72, 0, 1],
      ['next', 76, 1, 1],
    ])
  })

  it('writes only quarter and half notes', () => {
    const out = pianoAtLevel(
      [
        note('short', 'right', 60, 0, 0.25), // a sixteenth becomes a quarter
        note('held', 'right', 62, 1, 2), // two beats, room and no bar line: a half
        note('long', 'right', 64, 4, 4), // a whole note is cut to a half
        note('tight', 'right', 65, 6, 2), // held, but the next note comes a beat later
        note('after', 'right', 67, 7, 2), // held, but the bar ends after beat 7
      ],
      'simplified',
      grid(),
    )
    expect(shape(out)).toEqual([
      ['short', 60, 0, 1],
      ['held', 62, 1, 2],
      ['long', 64, 4, 2],
      ['tight', 65, 6, 1],
      ['after', 67, 7, 1],
    ])
    for (const n of out) expect([PPQ, 2 * PPQ]).toContain(n.offTick - n.onTick)
  })

  it('plays the chord labels as root-position triads in the left hand', () => {
    const chords = makeChords([
      { t0: 0.5, t1: 2.5, label: 'C:maj7' }, // beats 0–3: one bar of 4
      { t0: 2.5, t1: 3, label: 'A:min/b3' }, // one beat
      { t0: 3, t1: 4.5, label: 'N' }, // no chord: the hand rests
    ]).segments
    const out = blockChords(chords, grid())
    // C major from C3 (the seventh is dropped), struck twice in the bar as half notes.
    expect(shape(out)).toEqual([
      [`chord:${chords[0]?.id}@0:0`, 48, 0, 2],
      [`chord:${chords[0]?.id}@0:1`, 52, 0, 2],
      [`chord:${chords[0]?.id}@0:2`, 55, 0, 2],
      [`chord:${chords[0]?.id}@2:0`, 48, 2, 2],
      [`chord:${chords[0]?.id}@2:1`, 52, 2, 2],
      [`chord:${chords[0]?.id}@2:2`, 55, 2, 2],
      // A minor in root position (the slash bass is dropped), a quarter.
      [`chord:${chords[1]?.id}@4:0`, 45, 4, 1],
      [`chord:${chords[1]?.id}@4:1`, 48, 4, 1],
      [`chord:${chords[1]?.id}@4:2`, 52, 4, 1],
    ])
    expect(out.every((n) => n.generated && n.hand === 'left')).toBe(true)
    expect(Math.min(...out.map((n) => n.pitch))).toBeGreaterThanOrEqual(BLOCK_CHORD_FLOOR)
  })

  it('strikes a chord again at the bar line and never holds one across it', () => {
    // Bars of three: a chord over two bars is half + quarter, twice.
    const chords = makeChords([{ t0: 0.5, t1: 3.5, label: 'G:maj' }]).segments
    const roots = blockChords(chords, grid({ numerator: 3 })).filter((n) => n.pitch === 43)
    expect(roots.map((n) => [n.onTick / PPQ, (n.offTick - n.onTick) / PPQ])).toEqual([
      [0, 2],
      [2, 1],
      [3, 2],
      [5, 1],
    ])
  })

  it('replaces the left hand with the block chords and keeps its bass line without labels', () => {
    const notes = [
      note('melody', 'right', 72, 0, 1),
      note('bass', 'left', 36, 0, 4),
      note('fill', 'left', 43, 0, 0.5),
    ]
    const chords = makeChords([{ t0: 0.5, t1: 2.5, label: 'C:maj' }]).segments
    const withChords = pianoAtLevel(notes, 'simplified', grid(), chords)
    expect(withChords.filter((n) => n.hand === 'left').every((n) => n.generated)).toBe(true)
    expect(withChords.find((n) => n.id === 'melody')).toMatchObject({ onTick: 0, offTick: PPQ })
    const without = pianoAtLevel(notes, 'simplified', grid())
    expect(shape(without.filter((n) => n.hand === 'left'))).toEqual([['bass', 36, 0, 2]])
    // Labels that name no chord count as none.
    const silent = makeChords([{ t0: 0.5, t1: 2.5, label: 'N' }]).segments
    expect(pianoAtLevel(notes, 'simplified', grid(), silent)).toEqual(without)
  })

  it('reaches the roll and the staff through buildPianoScore', () => {
    const notes = makeNotes(
      [
        { id: 'm0', onset_s: 0.5, offset_s: 0.75, pitch_midi: 76 },
        { id: 'm1', onset_s: 0.75, offset_s: 1, pitch_midi: 79 },
        { id: 'm2', onset_s: 1.5, offset_s: 2.5, pitch_midi: 77 },
        { id: 'l0', onset_s: 0.5, offset_s: 2.5, pitch_midi: 41 },
      ],
      'piano',
    )
    const beats = makeBeats({ bars: 1 })
    const chords = makeChords([{ t0: 0.5, t1: 2.5, label: 'F:maj' }])
    const full = buildPianoScore(notes, beats, {}, { chords })
    expect(full.level).toBe('as_transcribed')
    expect(full.notes.map((n) => n.id)).toEqual(['l0', 'm0', 'm1', 'm2'])
    const simple = buildPianoScore(notes, beats, {}, { chords, level: 'simplified' })
    expect(simple.level).toBe('simplified')
    // m1 sounds an eighth after beat 0: it rounds onto beat 1 and stays, m0 keeps beat 0.
    expect(simple.notes.filter((n) => !n.generated).map((n) => [n.id, n.t0, n.t1])).toEqual([
      ['m0', 0.5, 1],
      ['m1', 1, 1.5],
      ['m2', 1.5, 2.5],
    ])
    expect(simple.notes.filter((n) => n.generated).map((n) => n.pitch)).toEqual([
      53, 57, 60, 53, 57, 60,
    ])
    expect(simple.sustain).toEqual([])
    // The staff is written from the levelled notes: every rendered note is one of them.
    const ids = new Set(simple.notes.map((n) => n.id))
    expect(simple.noteMap.length).toBeGreaterThan(0)
    expect(simple.noteMap.every((ref) => ids.has(ref.noteId))).toBe(true)
    expect(simple.alphaTex).not.toBe(full.alphaTex)
  })
})
