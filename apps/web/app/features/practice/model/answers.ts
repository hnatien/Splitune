import type { ChordModel } from './view-model'

// The Fix page's answers (12 §4): what a spot could be instead of what is written, as few as will
// do. The first is always what is written now; the learner hears each over the recording and keeps
// or changes. The chord model gives its other guesses; for a note nothing is stored, so the answers
// are the ways a transcription is usually wrong: a fret beside it, an octave out, or not there.

export interface ChordAnswer {
  /** `now`, or `alt:{Harte label}`. */
  id: string
  label: string
  bass?: string | undefined
  name: string
  /** How likely the model found it; none for what is written. */
  prob?: number
}

const OTHER_CHORDS = 3

export function chordAnswers(
  chord: Pick<ChordModel, 'label' | 'bass' | 'name' | 'alternatives'>,
): ChordAnswer[] {
  return [
    { id: 'now', label: chord.label, bass: chord.bass, name: chord.name },
    ...chord.alternatives
      .slice(0, OTHER_CHORDS)
      .map(({ label, name, prob }) => ({ id: `alt:${label}`, label, name, prob })),
  ]
}

export interface Place {
  string: number
  fret: number
}

export type NoteAnswerId = 'now' | 'lower' | 'higher' | 'octave-down' | 'octave-up' | 'gone'

export interface NoteAnswer {
  id: NoteAnswerId
  /** Where it is played; none when the note is not there at all. */
  place?: Place
}

const FRETS = 24

/**
 * Where a pitch is easiest to reach from `near`: the place that moves the hand least, and the same
 * string when it is as good. Null when no string has it. `tuning[0]` is string 1.
 */
export function placeOf(pitch: number, near: Place, tuning: readonly number[]): Place | null {
  let best: Place | null = null
  let least = Number.POSITIVE_INFINITY
  tuning.forEach((open, index) => {
    const fret = pitch - open
    if (fret < 0 || fret > FRETS) return
    const string = index + 1
    // An open string takes no hand at all, so it is as near as the next fret.
    const travel = fret === 0 ? 1 : Math.abs(fret - near.fret)
    const cost = string === near.string ? travel - 1 : travel + Math.abs(string - near.string) / 10
    if (cost < least) {
      least = cost
      best = { string, fret }
    }
  })
  return best
}

export function noteAnswers(
  note: { pitch: number; place: Place },
  tuning: readonly number[],
  options: { octave?: boolean } = {},
): NoteAnswer[] {
  const steps: [NoteAnswerId, number][] = options.octave
    ? [
        ['octave-down', -12],
        ['octave-up', 12],
      ]
    : [
        ['lower', -1],
        ['higher', 1],
      ]
  return [
    { id: 'now', place: note.place },
    ...steps.flatMap(([id, step]): NoteAnswer[] => {
      const place = placeOf(note.pitch + step, note.place, tuning)
      return place ? [{ id, place }] : []
    }),
    { id: 'gone' },
  ]
}
