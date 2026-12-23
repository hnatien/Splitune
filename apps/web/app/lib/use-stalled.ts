import { type Analysis, analysisStalled, lastChangeAt, STALLED_AFTER_MS } from '@splitune/contracts'
import { useEffect, useReducer } from 'react'
import type { z } from 'zod'

/** Whether a running analysis has stopped moving (13 §4). Asking the server again brings the same
 * answer and so no new render: the clock has to. */
export function useStalled(analysis: z.infer<typeof Analysis> | undefined): boolean {
  const [, look] = useReducer((n: number) => n + 1, 0)
  const stalled = analysis !== undefined && analysisStalled(analysis)
  useEffect(() => {
    if (analysis?.status !== 'running' || stalled) return
    const left = lastChangeAt(analysis) + STALLED_AFTER_MS - Date.now()
    const timer = setTimeout(look, Math.max(1_000, left))
    return () => clearTimeout(timer)
  }, [analysis, stalled])
  return stalled
}
