import {
  type AnalysisLike,
  family,
  finished,
  orderedStages,
  type StageStateLike,
} from '@/lib/stage-times'

// The steps of the waiting screen (27 §3.7.3, 29 §6). Pure, so every rule is a table test; the
// components only render the answer. How long is left is lib/stage-times.ts.

export type RowStatus = 'queued' | 'running' | 'done' | 'fallback' | 'failed'

export interface WaitingRow {
  /** The stage; `notes` is every part's transcription as one row. */
  id: string
  status: RowStatus
  /** The stages in the row and how many of them have finished. */
  done: number
  total: number
  /** The row's one stage was skipped. */
  skipped: boolean
}

const ROW_STATUS: Record<string, RowStatus> = {
  running: 'running',
  done: 'done',
  fallback: 'fallback',
  failed: 'failed',
}

const TRANSCRIBING = new Set(['notes', 'f0'])

/**
 * The waiting screen's steps in the order a learner meets them. A song-level analysis transcribes
 * every part: those stages are one row ("Transcribing the parts"), running from the first one
 * that starts until the last has finished, so the list keeps one length whatever the song has.
 */
export function waitingRows(analysis: AnalysisLike): WaitingRow[] {
  const rows: WaitingRow[] = []
  let parts: WaitingRow | undefined
  let partStates: StageStateLike[] = []
  for (const [stage, state] of orderedStages(analysis)) {
    if (!TRANSCRIBING.has(family(stage))) {
      rows.push({
        id: stage,
        status: ROW_STATUS[state.status] ?? 'queued',
        done: finished(state) ? 1 : 0,
        total: 1,
        skipped: state.status === 'skipped',
      })
      continue
    }
    if (!parts) {
      parts = { id: 'notes', status: 'queued', done: 0, total: 0, skipped: false }
      rows.push(parts)
      partStates = []
    }
    partStates.push(state)
    parts.total += 1
    if (finished(state)) parts.done += 1
    const started = partStates.some((s) => s.status === 'running') || parts.done > 0
    parts.status =
      parts.done < parts.total
        ? started
          ? 'running'
          : 'queued'
        : partStates.some((s) => s.status === 'failed')
          ? 'failed'
          : partStates.some((s) => s.status === 'fallback')
            ? 'fallback'
            : 'done'
  }
  return rows
}

/** "about 1 in 3": a probability or share as the nearest of 1 in 2 / 3 / 4 / 5 / 10 / 20. */
export function oneInBand(share: number): number | undefined {
  if (!(share > 0)) return undefined
  const bands = [2, 3, 4, 5, 10, 20]
  const target = 1 / share
  return bands.reduce((best, band) =>
    Math.abs(Math.log(band / target)) < Math.abs(Math.log(best / target)) ? band : best,
  )
}
