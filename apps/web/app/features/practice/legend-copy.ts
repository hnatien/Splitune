import { m } from '@/lib/i18n'
import type { usePractice } from './practice-context'

// The legend's words (26 §5), for the unsure chip and the Display popover.

export const legendLabels = () => ({
  showUncertainty: m['practice.show_uncertainty'](),
  high: m['practice.sure'](),
  medium: m['practice.probably'](),
  low: m['practice.unsure'](),
  edited: m['practice.edited'](),
})

/** The transcription's model version, which the legend names. */
export const modelVersion = (data: ReturnType<typeof usePractice>['data']) =>
  data.notes.data?.models[0]?.version ??
  data.chords.data?.models[0]?.version ??
  data.analysis.data?.pipeline_version ??
  ''
