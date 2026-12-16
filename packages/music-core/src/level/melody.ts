import { type BeatGrid, PPQ, timeToTick } from '../grid/beatgrid.ts'

// Levels for a sung melody (23, 21 V13). Deterministic; the UI explains each rule.
// - as_transcribed: every note as it was sung.
// - simplified: the main notes of the tune.
//   - An ornament is a note shorter than a quarter of a beat. It joins the note it leads into
//     when the two touch (a scoop: that note starts where the ornament did), otherwise the note
//     it trails (that note lasts until the ornament ends). An ornament that touches neither stays.
//   - Then neighbours on one pitch that touch become one note.
//   Two notes touch when less than an eighth of a beat lies between them.
// - chords_only: no notes: the chords, the phrases and the measured voice stay on the page.
// Kept notes keep their ids, so fixes still point at them.

export type MelodyLevel = 'chords_only' | 'simplified' | 'as_transcribed'

export interface MelodyLevelNote {
  id: string
  pitch: number
  t0: number
  t1: number
}

/** An ornament is shorter than this many ticks. */
export const ORNAMENT_TICKS = PPQ / 4
/** Two notes touch when fewer ticks than this lie between them. */
export const TOUCH_TICKS = PPQ / 8

/** The notes at a level; `notes` by onset, one at a time. */
export function melodyAtLevel<T extends MelodyLevelNote>(
  notes: readonly T[],
  level: MelodyLevel,
  grid: BeatGrid,
): T[] {
  if (level === 'as_transcribed') return [...notes]
  if (level === 'chords_only') return []
  const ticks = (t: number) => timeToTick(grid, t)
  const touch = (a: T, b: T) => ticks(b.t0) - ticks(a.t1) < TOUCH_TICKS
  const short = (n: T) => ticks(n.t1) - ticks(n.t0) < ORNAMENT_TICKS
  const kept: T[] = []
  // What the next kept note takes over from the ornaments before it.
  let lead: number | null = null
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i] as T
    const next = notes[i + 1]
    const last = kept[kept.length - 1]
    if (short(note)) {
      if (next !== undefined && touch(note, next)) {
        lead ??= note.t0
        continue
      }
      if (last !== undefined && lead === null && touch(last, note)) {
        kept[kept.length - 1] = { ...last, t1: Math.max(last.t1, note.t1) }
        continue
      }
    }
    kept.push(lead === null ? note : { ...note, t0: lead })
    lead = null
  }
  const out: T[] = []
  for (const note of kept) {
    const last = out[out.length - 1]
    if (last !== undefined && last.pitch === note.pitch && touch(last, note)) {
      out[out.length - 1] = { ...last, t1: Math.max(last.t1, note.t1) }
    } else {
      out.push(note)
    }
  }
  return out
}
