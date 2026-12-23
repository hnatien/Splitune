import type { z } from 'zod'
import type { Analysis } from './analyses.ts'

// A running analysis without a stage change for this long is taken as stuck (13 §4): the longest
// stage timeout (separate) is 25 min. The app then offers "Analyse again", which is never charged.
export const STALLED_AFTER_MS = 30 * 60_000

/** When the analysis last moved: created, or a stage started or finished. */
export function lastChangeAt(
  analysis: Pick<z.infer<typeof Analysis>, 'created_at' | 'stages'>,
): number {
  return Math.max(
    ...[
      analysis.created_at,
      ...Object.values(analysis.stages).flatMap((s) => [s.started_at, s.finished_at]),
    ].flatMap((at) => (at ? [Date.parse(at)] : [])),
  )
}

/** Stuck: running, waiting for no offline worker, and nothing has changed for 30 minutes. */
export function analysisStalled(
  analysis: Pick<z.infer<typeof Analysis>, 'created_at' | 'stages' | 'status' | 'waiting_for'>,
  now: number = Date.now(),
): boolean {
  return (
    analysis.status === 'running' &&
    analysis.waiting_for === undefined &&
    now - lastChangeAt(analysis) >= STALLED_AFTER_MS
  )
}
