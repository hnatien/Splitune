import { type BeatGrid, beatLabel, PPQ, timeToTick } from '../grid/beatgrid.ts'
import { parseChord, simplifyToTriad } from '../harmony/chordtools.ts'
import type { ChordSegment } from '../types.ts'

// Piano levels for the notes (21 V13, step 19). Deterministic; the UI explains each rule.
// - as_transcribed: every note, in the hand it was given.
// - simplified:
//   - Right hand: the melody only. Each note moves to its nearest beat; the note played nearest to
//     a beat is the melody there, the highest of those played together. The rest is dropped.
//   - Left hand: block chords from the chord labels, each a root-position triad around C3,
//     struck where its chord starts and again every two beats and at each bar line. Where the
//     song has no chord labels the left hand keeps the note nearest to each beat instead, the
//     lowest of those played together.
//   - Rhythm: every note is a quarter or a half note. A note lasts two beats when it was held
//     that long (to the nearest beat), there is room before the next note of its hand and the
//     bar line is not in the way; otherwise one.
// Kept notes keep their ids, so fixes still point at them. A block-chord note does not exist in
// notes.piano: its id is `chord:{segment_id}@{beat}:{n}` and it is marked `generated`.

export type PianoLevel = 'simplified' | 'as_transcribed'

export interface PianoLevelNote {
  id: string
  pitch: number
  hand: 'left' | 'right'
  onTick: number
  offTick: number
  confidence: number
}

export type LevelledPianoNote<T extends PianoLevelNote> =
  | (T & { generated?: undefined })
  | (PianoLevelNote & { generated: true })

/** The lowest root of a block chord: G2, so a triad's top stays at or under D4. */
export const BLOCK_CHORD_FLOOR = 43

const HALF = 2

/** Whether the bar line falls right after beat `beat` (a note there can't last two beats). */
const endsBar = (grid: BeatGrid, beat: number) => beatLabel(grid, beat + 1).beat === 1

/**
 * One note per beat, as quarter and half notes: the one played nearest to it, so a high passing
 * note off the beat does not take a melody note's place; `pick` decides between equals.
 */
function lineOnBeats<T extends PianoLevelNote>(
  notes: readonly T[],
  grid: BeatGrid,
  pick: (a: T, b: T) => T,
): T[] {
  const byBeat = new Map<number, T>()
  for (const note of notes) {
    const beat = Math.round(note.onTick / PPQ) + 0 // + 0 turns -0 into 0
    const held = byBeat.get(beat)
    const nearer =
      held === undefined
        ? -1
        : Math.abs(note.onTick - beat * PPQ) - Math.abs(held.onTick - beat * PPQ)
    if (held === undefined || nearer < 0) byBeat.set(beat, note)
    else if (nearer === 0) byBeat.set(beat, pick(held, note))
  }
  const beats = [...byBeat.keys()].sort((a, b) => a - b)
  return beats.map((beat, i) => {
    const note = byBeat.get(beat) as T
    const next = beats[i + 1]
    const held = Math.round((note.offTick - note.onTick) / PPQ)
    const room = next === undefined ? HALF : next - beat
    const length = held >= HALF && room >= HALF && !endsBar(grid, beat) ? HALF : 1
    return { ...note, onTick: beat * PPQ, offTick: (beat + length) * PPQ }
  })
}

const higher = <T extends PianoLevelNote>(a: T, b: T): T =>
  b.pitch > a.pitch || (b.pitch === a.pitch && b.confidence > a.confidence) ? b : a
const lower = <T extends PianoLevelNote>(a: T, b: T): T =>
  b.pitch < a.pitch || (b.pitch === a.pitch && b.confidence > a.confidence) ? b : a

/** The left hand's block chords from the chord labels. */
export function blockChords(
  segments: readonly ChordSegment[],
  grid: BeatGrid,
): (PianoLevelNote & { generated: true })[] {
  const out: (PianoLevelNote & { generated: true })[] = []
  for (const segment of segments) {
    const parsed = parseChord(simplifyToTriad(segment.label))
    if (parsed === null || parsed.kind !== 'chord') continue
    const root = BLOCK_CHORD_FLOOR + ((parsed.root - BLOCK_CHORD_FLOOR + 120) % 12)
    const pitches = parsed.pitchClasses
      .map((pc) => root + ((pc - parsed.root + 12) % 12))
      .sort((a, b) => a - b)
    const start = Math.round(timeToTick(grid, segment.t0) / PPQ) + 0
    const end = Math.round(timeToTick(grid, segment.t1) / PPQ)
    for (let beat = start; beat < end; ) {
      const length = beat + 1 >= end || endsBar(grid, beat) ? 1 : HALF
      pitches.forEach((pitch, n) => {
        out.push({
          id: `chord:${segment.id}@${beat}:${n}`,
          pitch,
          hand: 'left',
          onTick: beat * PPQ,
          offTick: (beat + length) * PPQ,
          confidence: segment.confidence,
          generated: true,
        })
      })
      beat += length
    }
  }
  return out
}

/** The notes a level shows, by onset then pitch. `chords` are the chord labels in effect. */
export function pianoAtLevel<T extends PianoLevelNote>(
  notes: readonly T[],
  level: PianoLevel,
  grid: BeatGrid,
  chords?: readonly ChordSegment[],
): LevelledPianoNote<T>[] {
  if (level === 'as_transcribed') return [...notes]
  const melody = lineOnBeats(
    notes.filter((n) => n.hand === 'right'),
    grid,
    higher,
  )
  const labelled = chords?.some((s) => parseChord(s.label)?.kind === 'chord') ?? false
  const left: LevelledPianoNote<T>[] = labelled
    ? blockChords(chords ?? [], grid)
    : lineOnBeats(
        notes.filter((n) => n.hand === 'left'),
        grid,
        lower,
      )
  return [...melody, ...left].sort(
    (a, b) => a.onTick - b.onTick || a.pitch - b.pitch || (a.id < b.id ? -1 : 1),
  )
}
