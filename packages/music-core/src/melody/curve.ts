import type { Notes } from '../types.ts'

/** The measured pitch of the voice (step 23): what the Melody view draws behind the notes. */
export interface MelodyCurve {
  /** Frame i is at i * hop seconds. */
  hop: number
  /** Fractional MIDI pitch per frame; 0 where the voice is not there. */
  pitch: Float32Array
  /** 1 where the tracker is sure of the voice, 0 where it is only probably there. */
  sure: Uint8Array
}

/** Voicing probability from which a frame is drawn, and from which it is drawn as sure, when the
 * notes artefact doesn't say (its `voicing_off` / `voicing_on` params). */
export const CURVE_VOICING = { shown: 0.3, sure: 0.5 }
// Shorter stretches of voice than this are tracker flicker, not singing.
const MIN_RUN_S = 0.05
// The range a sung pitch can have (C2 to C7): anything else is a tracker slip.
const HZ = { low: 65, high: 2100 }

const threshold = (params: Notes['params'], key: string, fallback: number) => {
  const value = (params as Record<string, unknown>)[key]
  return typeof value === 'number' && value > 0 && value < 1 ? value : fallback
}

/** The notes artefact's `f0` track as a curve, or null when it has none (analyses from before
 * step 23, and every instrument but vocals). */
export function melodyCurve(notes: Notes): MelodyCurve | null {
  const track = notes.f0
  if (!track || track.hz.length === 0) return null
  const shown = threshold(notes.params, 'voicing_off', CURVE_VOICING.shown)
  const sureFrom = Math.max(shown, threshold(notes.params, 'voicing_on', CURVE_VOICING.sure))
  const n = Math.min(track.hz.length, track.voicing_prob.length)
  const pitch = new Float32Array(n)
  const sure = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const hz = track.hz[i] as number
    const voicing = track.voicing_prob[i] as number
    if (voicing < shown || hz < HZ.low || hz > HZ.high) continue
    pitch[i] = 69 + 12 * Math.log2(hz / 440)
    sure[i] = voicing >= sureFrom ? 1 : 0
  }
  const shortest = Math.max(1, Math.round(MIN_RUN_S / track.hop_s))
  let start = -1
  for (let i = 0; i <= n; i++) {
    const voiced = i < n && (pitch[i] as number) > 0
    if (voiced && start < 0) start = i
    if (!voiced && start >= 0) {
      if (i - start < shortest) {
        pitch.fill(0, start, i)
        sure.fill(0, start, i)
      }
      start = -1
    }
  }
  return { hop: track.hop_s, pitch, sure }
}
