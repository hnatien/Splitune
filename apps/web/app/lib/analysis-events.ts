import type { Analysis } from '@splitune/contracts'
import { type Query, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { z } from 'zod'
import { errorCode, orpc } from '@/lib/api'
import { finished, orderedStages, unfinished } from '@/lib/stage-times'

type AnalysisData = z.infer<typeof Analysis>

/** What changed between two answers about one analysis, for a polite announcement (26 §13). */
export type AnalysisNews = {
  stages: { stage: string; failed: boolean }[]
  /** The run ended: with a result (complete or partial), or without one (failed, stopped). */
  ended?: 'finished' | 'failed'
}

export type AnalysisLiveState = {
  /** A runner whose worker is offline while jobs wait for it (25 §5). */
  waitingFor: 'python' | 'node' | undefined
  news: AnalysisNews | undefined
}

/** Nothing on a first look: what was already done when the page opened is not news. */
export function newsBetween(
  before: AnalysisData | undefined,
  after: AnalysisData,
): AnalysisNews | undefined {
  if (before?.id !== after.id) return undefined
  const stages = orderedStages(after).flatMap(([stage, state]) =>
    finished(state) && state.status !== 'skipped' && !finished(before.stages[stage])
      ? [{ stage, failed: state.status === 'failed' }]
      : [],
  )
  const over = unfinished(before) && !unfinished(after)
  if (stages.length === 0 && !over) return undefined
  if (!over) return { stages }
  const usable = after.status === 'done' || after.status === 'partial'
  return { stages, ended: usable ? 'finished' : 'failed' }
}

const BRISK_FOR_MS = 60_000

/** How long until the analysis is asked for again (04 "Following an analysis"). */
export const pollInterval = (watchedMs: number) => (watchedMs < BRISK_FOR_MS ? 3_000 : 10_000)

// Gone (its song was deleted) or not ours: asking again can't change the answer.
const final = (error: unknown) => ['not_found', 'forbidden'].includes(errorCode(error) ?? '')

type FollowedQuery = Query<AnalysisData, Error>

const follows = (query: FollowedQuery) =>
  !final(query.state.error) &&
  (query.state.data === undefined ? query.state.error !== null : unfinished(query.state.data))

/** The analysis, asked for again for as long as it is queued or running. `since`: when this page
 * began to watch it. */
export const followQuery = (analysisId: string | undefined, since: () => number) =>
  queryOptions({
    ...orpc.analyses.get.queryOptions({ input: { id: analysisId ?? '' } }),
    enabled: Boolean(analysisId),
    refetchInterval: (query) =>
      follows(query as FollowedQuery) ? pollInterval(Date.now() - since()) : false,
    refetchOnWindowFocus: (query) => (follows(query as FollowedQuery) ? 'always' : true),
  })

/**
 * Follows an analysis by asking for it while it is queued or running, and again as soon as the
 * window has the focus. When it ends, the song and the library are refreshed once. A finished
 * analysis is read once and never asked for again.
 */
export function useAnalysisEvents(
  analysisId: string | undefined,
  songId: string,
): AnalysisLiveState {
  const queryClient = useQueryClient()
  const watch = useRef({ id: analysisId, since: 0 })
  useEffect(() => {
    watch.current = { id: analysisId, since: Date.now() }
  }, [analysisId])
  const { data } = useQuery(followQuery(analysisId, () => watch.current.since))
  const analysis = data?.id === analysisId ? data : undefined

  const last = useRef<AnalysisData | undefined>(undefined)
  const [news, setNews] = useState<{ id: string; news: AnalysisNews }>()
  useEffect(() => {
    if (!analysis) return
    const changed = newsBetween(last.current, analysis)
    last.current = analysis
    if (changed) setNews({ id: analysis.id, news: changed })
    if (unfinished(analysis)) return
    // Ended between two looks, or before this page looked at all while its song still says it runs.
    const songKey = orpc.songs.get.queryKey({ input: { id: songId } })
    const latest = queryClient.getQueryData(songKey)?.latest_analysis
    if (changed?.ended || (latest?.id === analysis.id && unfinished(latest))) {
      void queryClient.invalidateQueries({ queryKey: songKey })
      void queryClient.invalidateQueries({ queryKey: orpc.songs.list.key() })
    }
  }, [analysis, songId, queryClient])

  return {
    waitingFor: analysis && unfinished(analysis) ? analysis.waiting_for : undefined,
    news: news?.id === analysisId ? news?.news : undefined,
  }
}
