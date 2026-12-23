import { z } from 'zod'
import type { Chords, ConfidenceBand, DrumNotes, Notes } from '../types.ts'

export interface BandThresholds {
  high: number
  medium: number
}

// Used when no calibration table is available (proposal until P2 fits real tables).
export const DEFAULT_BANDS: BandThresholds = { high: 0.7, medium: 0.4 }

// A stage records the calibration bands it used in params.calibration.bands (08). Notes and chords
// come from different models, so each artefact is judged by its own.
const RecordedBands = z.object({
  calibration: z.object({
    bands: z.object({ high: z.number().min(0).max(1), medium: z.number().min(0).max(1) }),
  }),
})

export function recordedBands(artefact: Notes | DrumNotes | Chords | undefined): BandThresholds {
  const parsed = RecordedBands.safeParse(artefact?.params)
  return parsed.success ? parsed.data.calibration.bands : DEFAULT_BANDS
}

export function confidenceBand(
  confidence: number,
  bands: BandThresholds = DEFAULT_BANDS,
): ConfidenceBand {
  if (confidence >= bands.high) return 'high'
  if (confidence >= bands.medium) return 'medium'
  return 'low'
}
