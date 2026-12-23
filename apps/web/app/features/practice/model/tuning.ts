import { type DrumNotes, type Notes, pcName, type Spelling, TUNINGS } from '@splitune/music-core'
import type { MusicOptions } from './music'

// The tuning picker's rules (07 §6.1): what a part can be tuned to, and when the analysis's guess is
// worth showing. The guess is only offered; the tab takes one by itself just on strong evidence
// (music-core TUNING_SUGGESTION_MIN_CONFIDENCE).

export type TuningId = keyof typeof TUNINGS
type Midi = readonly number[]

const PICKS: Record<'guitar' | 'bass', readonly TuningId[]> = {
  guitar: [
    'guitar_standard',
    'guitar_half_step_down',
    'guitar_full_step_down',
    'guitar_drop_d',
    'guitar_drop_c_sharp',
    'guitar_drop_c',
  ],
  bass: [
    'bass4_standard',
    'bass4_half_step_down',
    'bass4_full_step_down',
    'bass4_drop_d',
    'bass5_standard',
  ],
}

export const tuningPicks = (instrument: string): readonly TuningId[] =>
  instrument === 'bass' ? PICKS.bass : PICKS.guitar

const same = (a: Midi, b: Midi) => a.length === b.length && a.every((pitch, i) => pitch === b[i])

/** The picker's entry for these open strings, or none for a tuning it doesn't list. */
export const tuningId = (instrument: string, midi: Midi): TuningId | undefined =>
  tuningPicks(instrument).find((id) => same(TUNINGS[id], midi))

/** The open strings from the lowest up, as players say them: "D A D G B E". */
export function tuningLetters(midi: Midi, id?: TuningId): string {
  // Tuned down a half step is written in flats (E♭); drop C♯ in its own sharps.
  const spelling: Spelling = id === 'guitar_drop_c_sharp' ? 'sharp' : 'flat'
  return [...midi]
    .reverse()
    .map((pitch) =>
      pcName(pitch % 12, spelling)
        .replace('b', '♭')
        .replace('#', '♯'),
    )
    .join(' ')
}

// The notes stage's own rule for a tuning worth naming (stage_notes tuning_min_low_share): analyses
// made before it have guesses that rest on a stray low note.
const MIN_LOW_SHARE = 0.01
const MIN_CONFIDENCE = 0.3
const MIN_DURATION_S = 0.1

/** The tuning the recording sounds like, while the learner has not picked one and the tab is not
 * already written in it. */
export function openSuggestion(
  notes: Notes | DrumNotes | undefined,
  options: Pick<MusicOptions, 'tuningMidi'>,
  written: Midi | undefined,
): Midi | undefined {
  if (!notes || 'hits' in notes || !written || options.tuningMidi) return undefined
  const suggested = notes.tuning?.suggested?.tuning_midi
  if (!suggested || same(suggested, written)) return undefined
  const standard = TUNINGS[notes.instrument === 'bass' ? 'bass4_standard' : 'guitar_standard']
  const lowest = standard[standard.length - 1] ?? 0
  const solid = notes.notes.filter(
    (n) => n.confidence >= MIN_CONFIDENCE && n.offset_s - n.onset_s >= MIN_DURATION_S,
  )
  const low = solid.filter((n) => n.pitch_midi < lowest)
  return low.length > 0 && low.length >= MIN_LOW_SHARE * solid.length ? suggested : undefined
}
