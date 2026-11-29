import type { Beats, Chords } from '../src/types.ts'
import { makeBeats, makeChords } from './helpers.ts'

// A synthetic song for the sections fallback: parts of whole bars, each bar one chord (or one per
// beat when given as an array), on a constant-tempo grid with an optional pickup.
export type BarChords = string | readonly string[]

export interface SongPart {
  bars: readonly BarChords[]
  repeat?: number
}

export function songForm(
  parts: readonly SongPart[],
  options: { bpm?: number; numerator?: number; pickup?: number; start?: number } = {},
): { beats: Beats; chords: Chords; downbeats: number[] } {
  const bars = parts.flatMap((p) => Array.from({ length: p.repeat ?? 1 }, () => p.bars).flat())
  const numerator = options.numerator ?? 4
  const pickup = options.pickup ?? 0
  const beats = makeBeats({
    bars: bars.length,
    numerator,
    pickup,
    ...(options.bpm === undefined ? {} : { bpm: options.bpm }),
    ...(options.start === undefined ? {} : { start: options.start }),
  })
  const period = 60 / beats.bpm
  const firstDownbeat = beats.first_downbeat_t
  const segments: { t0: number; t1: number; label: string }[] = []
  if (pickup > 0) segments.push({ t0: 0, t1: firstDownbeat, label: 'N' })
  bars.forEach((bar, k) => {
    const t0 = firstDownbeat + k * numerator * period
    const labels = typeof bar === 'string' ? [bar] : bar
    const step = (numerator * period) / labels.length
    labels.forEach((label, j) => {
      const start = Math.round((t0 + j * step) * 1e6) / 1e6
      const end = Math.round((t0 + (j + 1) * step) * 1e6) / 1e6
      const last = segments.at(-1)
      if (last !== undefined && last.label === label && last.t1 === start) last.t1 = end
      else segments.push({ t0: start, t1: end, label })
    })
  })
  const chords = { ...makeChords(segments), duration_s: beats.duration_s }
  const downbeats = beats.beats.filter((b) => b.is_downbeat).map((b) => b.t)
  return { beats, chords, downbeats }
}

// Common progressions, one chord per bar.
export const VERSE = ['A:min', 'F:maj', 'C:maj', 'G:maj']
export const CHORUS = ['F:maj', 'G:maj', 'E:min', 'A:min']
export const BRIDGE = ['D:min', 'D:min', 'E:7', 'E:7']
export const INTRO = ['A:min', 'A:min', 'A:min', 'A:min']
