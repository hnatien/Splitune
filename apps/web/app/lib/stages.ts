import type { Analysis, StageTiming } from '@splitune/contracts'
import type { z } from 'zod'
import { m } from '@/lib/i18n'

type AnalysisData = z.infer<typeof Analysis>
type Timing = z.infer<typeof StageTiming>

// Pipeline stages in the order a learner meets them (06 §1; url_import first for links).
const ORDER = [
  'url_import',
  'decode',
  'beats',
  'tag',
  'separate',
  'stem_post',
  'chords',
  'notes',
  'f0',
  'sections',
  'lyrics',
  'finalize',
]

const rank = (stage: string) => {
  const index = ORDER.indexOf(stage.split('.')[0] ?? stage)
  return index === -1 ? ORDER.length : index
}

export function stageLabel(stage: string): string {
  const family = stage.split('.')[0]
  switch (family) {
    case 'url_import':
      return m['stage.url_import']()
    case 'decode':
      return m['stage.decode']()
    case 'beats':
      return m['stage.beats']()
    case 'tag':
      return m['stage.tag']()
    case 'separate':
      return m['stage.separate']()
    case 'stem_post':
      return m['stage.stem_post']()
    case 'chords':
      return m['stage.chords']()
    case 'notes':
    case 'f0':
      return m['stage.notes']()
    case 'finalize':
      return m['stage.finalize']()
    default:
      return m['stage.other']()
  }
}

/**
 * Remaining time from recent median stage times (13 §4): pending stages count in full, the running
 * one minus what it has used. Undefined when any remaining stage has no recent timing, because a
 * guess would be a fake progress bar.
 */
export function remainingSeconds(
  analysis: AnalysisData,
  timings: Timing[],
  now: number = Date.now(),
): number | undefined {
  const median = new Map(timings.map((t) => [t.stage, t.median_s]))
  let total = 0
  for (const [stage, state] of Object.entries(analysis.stages)) {
    if (state.status !== 'pending' && state.status !== 'running') continue
    const typical = median.get(stage as Timing['stage'])
    if (typical === undefined) return undefined
    const used =
      state.status === 'running' && state.started_at
        ? (now - Date.parse(state.started_at)) / 1000
        : 0
    total += Math.max(0, typical - used)
  }
  return total
}

/** The stage working now (or next up), for the compact library card. */
export function currentStage(analysis: AnalysisData): string | undefined {
  const entries = Object.entries(analysis.stages).sort(([a], [b]) => rank(a) - rank(b))
  return (
    entries.find(([, s]) => s.status === 'running')?.[0] ??
    entries.find(([, s]) => s.status === 'pending')?.[0]
  )
}
