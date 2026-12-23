import type { LibrarySong } from '@splitune/contracts'
import { useQuery } from '@tanstack/react-query'
import type { z } from 'zod'
import { useAnalysisEvents } from '@/lib/analysis-events'
import { orpc } from '@/lib/api'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { canRetry, endingFailure, stageFailureMessage, stageFailures } from '@/lib/reasons'
import { currentStage, etaMinutes, remainingSeconds } from '@/lib/stage-times'
import { stageLabel } from '@/lib/stages'
import { useStalled } from '@/lib/use-stalled'
import type { StatusKind } from '@/ui/status'
import { isUploading, uploadPercent, useUploads } from '../import/upload-store'
import { statsQuery } from './queries'
import { type CardStatus, cardStatus, isInProgress } from './song-status'

type Song = z.infer<typeof LibrarySong>

export type SongState = {
  status: CardStatus
  /** The state as a glyph's shape (26 §12.2). */
  kind: StatusKind
  /** The state in a few words; none for a song that is simply ready. */
  words: string | undefined
  /** The share done, 0–1, while it is being worked on. */
  progress?: number
  /** What it means or what to do next, in one sentence. */
  detail: string | undefined
  /** The way on that runs the analysis again, when the song needs one. */
  action?: string | undefined
  /** Analysing it again can start (nothing is running, or what runs is stuck) and can help. */
  canAnalyse: boolean
}

// A song's state in words (27 §3.5). A song that is ready says nothing: being on the shelf in
// colour is how it says so.
export function useSongState(
  song: Song,
  {
    workerOffline = false,
    unavailable = false,
  }: {
    /** The processing machine is offline: queued songs say they start on their own. */
    workerOffline?: boolean
    /** Offline and needing the server (27 §4): "Needs connection". */
    unavailable?: boolean
  } = {},
): SongState {
  const upload = useUploads((s) => s.items[song.id])
  const status = cardStatus(song, isUploading(upload))
  const analysisId = song.latest_analysis?.id
  const live = isInProgress(status)
  useAnalysisEvents(live ? analysisId : undefined, song.id)
  const analysis = useQuery({
    ...orpc.analyses.get.queryOptions({ input: { id: analysisId ?? '' } }),
    enabled: Boolean(analysisId) && (live || status.kind === 'failed'),
  }).data
  const stats = useQuery({ ...statsQuery, enabled: live && status.kind !== 'ready' }).data
  // An offline machine leaves a run waiting, not stuck: another one would wait beside it.
  const stopped = useStalled(live ? analysis : undefined)
  const stalled = stopped && !workerOffline
  const failures = stageFailures(analysis)
  const canAnalyse =
    song.latest_analysis !== null &&
    (!live || stalled) &&
    (status.kind !== 'failed' || canRetry(failures))
  const base = { status, canAnalyse }

  if (unavailable) {
    return {
      ...base,
      kind: 'offline',
      words: m['library.needs_connection'](),
      detail: undefined,
    }
  }
  if (stalled) {
    return {
      ...base,
      kind: 'attention',
      words: m['library.status.stalled'](),
      detail: m['analysis.stalled'](),
      action: m['library.analyse_again'](),
    }
  }
  switch (status.kind) {
    case 'uploading': {
      const pct = upload ? uploadPercent(upload) : 0
      return {
        ...base,
        kind: 'working',
        words: m['upload.uploading']({ pct: formatPercent(pct) }),
        progress: pct / 100,
        detail: m['library.opens_when_ready'](),
      }
    }
    case 'uploading_elsewhere':
      return {
        ...base,
        kind: 'working',
        words: m['library.status.elsewhere'](),
        detail: m['library.opens_when_ready'](),
      }
    case 'upload_unfinished':
      return {
        ...base,
        kind: 'paused',
        words: m['library.status.upload_unfinished'](),
        detail: undefined,
      }
    case 'queued':
      return {
        ...base,
        kind: 'queued',
        words: m['library.status.queued'](),
        detail: workerOffline ? m['library.queued_offline']() : m['library.opens_when_ready'](),
      }
    case 'downloading':
    case 'analysing': {
      const stage = analysis && currentStage(analysis)
      const left =
        analysis && etaMinutes(remainingSeconds(analysis, stats?.stages ?? [], song.duration_s))
      return {
        ...base,
        kind: 'working',
        words: stage
          ? stageLabel(stage)
          : status.kind === 'downloading'
            ? m['library.status.downloading']()
            : m['library.filter_analysing'](),
        ...(status.kind === 'analysing'
          ? { progress: status.done / Math.max(1, status.total) }
          : {}),
        detail:
          left === undefined
            ? m['library.opens_when_ready']()
            : m['analysis.eta']({ minutes: left }),
      }
    }
    case 'failed': {
      const unused = m['library.didnt_use']()
      const failure = endingFailure(failures)
      const reason = failure ? stageFailureMessage(failure) : analysis && m['analysis.failed']()
      return {
        ...base,
        kind: 'failed',
        words: m['library.status.failed'](),
        detail: reason?.endsWith(unused) ? reason : [reason, unused].filter(Boolean).join(' '),
        action: canAnalyse ? m['library.try_again']() : undefined,
      }
    }
    case 'stems_expired':
      return {
        ...base,
        kind: 'expired',
        words: m['library.status.stems_expired'](),
        detail: m['practice.stems_expired'](),
        action: m['library.recreate_stems'](),
      }
    case 'chords_only':
      return {
        ...base,
        kind: 'partial',
        words: m['library.status.chords_only'](),
        detail: m['library.add_stems'](),
      }
    case 'partial':
      return { ...base, kind: 'attention', words: m['library.status.partial'](), detail: undefined }
    default:
      return {
        ...base,
        kind: 'ready',
        words: undefined,
        detail:
          status.again === 'parts'
            ? m['library.finding_parts']()
            : status.again === 'analysis'
              ? m['library.analysing_again']()
              : status.again === 'failed'
                ? m['analysis.again_failed']()
                : undefined,
      }
  }
}
