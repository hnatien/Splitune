import type { Instrument, PracticeLevel } from '@splitune/contracts'
import type { z } from 'zod'
import type { Mix } from './mixer'
import type { Fingering } from './music'

// The way back from the Fix page (12 §4, 27 §3.8): Practice is left as the learner had it, so it
// is written down as they leave for it and read back when they return. Per tab (sessionStorage)
// and per song. Practice restores it only on the way back (`markReturning`), so a note left by a
// Fix page closed some other way never changes a later visit; one older than a few hours never
// counts.

export interface PracticeReturn {
  part: z.infer<typeof Instrument>
  positionS: number
  loop: { startBar: number; endBar: number } | null
  loopOn: boolean
  clipId: string | null
  speedPct: number
  mix: Mix | undefined
  view: 'tab' | 'notes' | 'staff' | 'chords' | null
  forceTab: boolean
  level: z.infer<typeof PracticeLevel>
  capo: number
  tuningMidi?: readonly number[] | undefined
  fingeringMode?: Fingering | undefined
  /** The tool dialog as it was: Loop or Mix, and whether it was open. */
  tool: 'loop' | 'mix'
  toolOpen: boolean
}

const MAX_AGE_MS = 3 * 60 * 60 * 1000
const keyOf = (songId: string) => `splitune.practice-return.${songId}`

interface Stored {
  at: number
  state: PracticeReturn
  returning?: boolean
}

export function saveReturn(songId: string, state: PracticeReturn) {
  try {
    const stored: Stored = { at: Date.now(), state }
    sessionStorage.setItem(keyOf(songId), JSON.stringify(stored))
  } catch {
    // Storage blocked: the song's saved state (13 §5) still brings back most of it.
  }
}

function read(songId: string): Stored | undefined {
  try {
    const stored = sessionStorage.getItem(keyOf(songId))
    return stored ? (JSON.parse(stored) as Stored) : undefined
  } catch {
    return undefined
  }
}

/** The note, if it is recent; with `returning`, only once the Fix page has sent the learner back. */
export function readReturn(
  songId: string,
  { returning = false, now = Date.now() }: { returning?: boolean; now?: number } = {},
): PracticeReturn | undefined {
  const stored = read(songId)
  if (!stored || now - stored.at > MAX_AGE_MS) return undefined
  if (returning && !stored.returning) return undefined
  return stored.state
}

/** The Fix page's Done, Esc or "Back to practice": the next Practice of this song restores it. */
export function markReturning(songId: string) {
  const stored = read(songId)
  if (!stored) return
  try {
    sessionStorage.setItem(keyOf(songId), JSON.stringify({ ...stored, returning: true }))
  } catch {
    // Storage blocked: nothing was saved either.
  }
}

export function clearReturn(songId: string) {
  try {
    sessionStorage.removeItem(keyOf(songId))
  } catch {
    // Nothing to clear.
  }
}
