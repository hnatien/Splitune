import { type StageFailure, stageFailures } from '@/lib/reasons'
import type { PracticeData } from './model/data'

// Failures of the analysis the practice screen shows (banners for fallbacks, the failure card for a
// failed run). Kept light, in the route chunk; the failure message itself loads on demand
// (analysis-notice.tsx).
export const analysisFailures = (data: PracticeData): StageFailure[] =>
  stageFailures(data.analysis.data)
