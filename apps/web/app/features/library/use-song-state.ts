import type { LibrarySong } from '@splitune/contracts'
import { useQuery } from '@tanstack/react-query'
import type { z } from 'zod'
import { orpc } from '@/lib/api'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { stageFailureMessage } from '@/lib/reasons'
import { currentStage, remainingSeconds, stageLabel } from '@/lib/stages'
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
}

// A song's state in words (27 §3.5): what is happening to it and how long is left ("Isolating your
// part · about 3 min left"), why it failed and that it cost nothing, or what the learner can do.
// A song that is ready says nothing: being on the shelf in colour is how it says so.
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
  // A practisable song being analysed again says so in one fixed line: no stage is read for it.
  const live = isInProgress(status) && status.kind !== 'ready'
  const analysis = useQuery({
    ...orpc.analyses.get.queryOptions({ input: { id: analysisId ?? '' } }),
    enabled: Boolean(analysisId) && (live || status.kind === 'failed'),
    refetchInterval: live ? 5_000 : false,
  }).data
  const stats = useQuery({ ...statsQuery, enabled: live }).data

  if (unavailable) {
    return { status, kind: 'offline', words: m['library.needs_connection'](), detail: undefined }
  }
  switch (status.kind) {
    case 'uploading': {
      const pct = upload ? uploadPercent(upload) : 0
      return {
        status,
        kind: 'working',
        words: m['upload.uploading']({ pct: formatPercent(pct) }),
        progress: pct / 100,
        detail: m['library.opens_when_ready'](),
      }
    }
    case 'upload_unfinished':
      return {
        status,
        kind: 'paused',
        words: m['library.status.upload_unfinished'](),
        detail: undefined,
      }
    case 'queued':
      return {
        status,
        kind: 'queued',
        words: m['library.status.queued'](),
        detail: workerOffline ? m['library.queued_offline']() : m['library.opens_when_ready'](),
      }
    case 'downloading':
    case 'analysing': {
      const stage = analysis && currentStage(analysis)
      const left = analysis && remainingSeconds(analysis, stats?.stages ?? [])
      return {
        status,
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
            : m['analysis.eta']({ minutes: String(Math.max(1, Math.ceil(left / 60))) }),
      }
    }
    case 'failed': {
      const failed =
        analysis && Object.entries(analysis.stages).find(([, s]) => s.status === 'failed')
      const reason = failed
        ? stageFailureMessage({ stage: failed[0], errorCode: failed[1].error_code })
        : analysis && m['analysis.failed']()
      return {
        status,
        kind: 'failed',
        words: m['library.status.failed'](),
        detail: [reason, m['library.didnt_use']()].filter(Boolean).join(' '),
      }
    }
    case 'stems_expired':
      return {
        status,
        kind: 'expired',
        words: m['library.status.stems_expired'](),
        detail: m['practice.stems_expired'](),
      }
    case 'chords_only':
      return {
        status,
        kind: 'partial',
        words: m['library.status.chords_only'](),
        detail: m['library.add_stems'](),
      }
    case 'partial':
      return { status, kind: 'attention', words: m['library.status.partial'](), detail: undefined }
    default:
      return {
        status,
        kind: 'ready',
        words: undefined,
        detail:
          status.again === 'parts'
            ? m['library.finding_parts']()
            : status.again === 'analysis'
              ? m['library.analysing_again']()
              : undefined,
      }
  }
}
