import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { apiErrorMessage } from '@/lib/reasons'
import { stageLabel } from '@/lib/stages'
import { Button } from '@/ui/button'
import type { Stage } from '@/ui/stage-list'
import { Status } from '@/ui/status'
import { InlineError } from '@/ui/status-message'
import { uploadPercent } from '../import/upload-store'
import { statsQuery, workerStatusQuery } from '../library/queries'
import { FocusShell } from '../shell/focus-shell'
import type { SongAnalysis } from './model/data'
import {
  currentStage,
  etaMinutes,
  family,
  overallProgress,
  remaining,
  type WaitingRow,
  waitingRows,
} from './model/getting-ready'
import { WaitingScreen } from './waiting-screen'

// The uploader loads only when an upload needs the learner.
const ResumeFilePrompt = lazy(() =>
  import('../import/resume-file').then((module) => ({ default: module.ResumeFilePrompt })),
)
const retryUpload = (songId: string) =>
  import('../import/upload-manager').then((uploads) => uploads.retryUpload(songId))

// The song's route while its analysis is queued or running (29 §6): the focus shell with the way
// back, and the waiting screen. No practice provider is mounted, so there is no audio engine, no
// stem, source audio or notes request and nothing to play. The route swaps it for the practice
// screen when the analysis has finished. Loads on demand, outside the route's JS budget.

const label = (row: WaitingRow, songLevel: boolean) =>
  row.id === 'notes' && row.total > 1
    ? m['stage.notes_parts']()
    : family(row.id) === 'separate' && songLevel
      ? m['stage.separate_song']()
      : stageLabel(row.id)

function detail(row: WaitingRow, songLevel: boolean): string | undefined {
  switch (family(row.id)) {
    case 'url_import':
      return m['stage.detail.url_import']()
    case 'decode':
      return m['stage.detail.decode']()
    case 'beats':
      return m['stage.detail.beats']()
    case 'tag':
      return m['stage.detail.tag']()
    case 'separate':
      return songLevel ? m['stage.detail.separate_song']() : undefined
    case 'stem_post':
      return m['stage.detail.stem_post']()
    case 'chords':
      return m['stage.detail.chords']()
    case 'notes':
      return row.total > 1
        ? m['stage.detail.notes_parts']({ done: String(row.done), total: String(row.total) })
        : m['stage.detail.notes']()
    case 'finalize':
      return m['stage.detail.finalize_notes']()
    default:
      return undefined
  }
}

const statusText = (row: WaitingRow, minutes: string | undefined) =>
  row.skipped
    ? m['stage.status.skipped']()
    : row.status === 'running'
      ? minutes
        ? `~${minutes} min`
        : m['stage.status.running']()
      : row.status === 'done'
        ? m['stage.status.done']()
        : row.status === 'fallback'
          ? m['stage.status.fallback']()
          : row.status === 'failed'
            ? m['stage.status.failed']()
            : m['stage.status.queued']()

export function WaitingRoute({
  songId,
  source,
  guest,
}: {
  songId: string
  source: SongAnalysis
  guest: boolean
}) {
  const { song, upload, analysis, live } = source
  const run = analysis.data
  // Stage timings are for signed-in learners (the route answers guests 401).
  const stats = useQuery({ ...statsQuery, enabled: !guest })
  const worker = useQuery(workerStatusQuery)

  // The upload finished and its analysis started: the song now names it.
  useEffect(() => {
    if (upload?.analysisId && !song.data?.latest_analysis) void song.refetch()
  }, [upload?.analysisId, song.data?.latest_analysis, song.refetch])

  // One polite announcement per stage milestone (26 §13), not the whole list.
  const announcement = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const event = live.lastEvent
    if (!event || !announcement.current) return
    if (event.type === 'stage.completed' || event.type === 'stage.failed') {
      const status =
        event.type === 'stage.completed' ? m['stage.status.done']() : m['stage.status.failed']()
      announcement.current.textContent = `${stageLabel(event.stage)}: ${status}`
    } else if (event.type === 'analysis.done') {
      announcement.current.textContent = m['practice.analysis_done']()
    }
  }, [live.lastEvent])

  const timings = stats.data?.stages ?? []
  // While the machine is offline the song is queued: no time is promised until it is back.
  const offline = live.waitingFor !== undefined || worker.data?.online === false
  const songLevel = run !== undefined && run.type !== 'lite' && run.requested_instrument === null
  const stages: Stage[] = run
    ? waitingRows(run).map((row) => {
        const typical =
          row.id === 'notes'
            ? undefined
            : timings.find((timing) => timing.stage === row.id)?.median_s
        return {
          id: row.id,
          label: label(row, songLevel),
          status: row.status,
          statusText: statusText(row, offline ? undefined : etaMinutes(typical)),
          // What a step does is said while it runs; a finished one is just done.
          detail: row.status === 'running' ? detail(row, songLevel) : undefined,
        }
      })
    : []
  const minutes = run && !offline ? etaMinutes(remaining(run, timings)) : undefined
  const running = run ? currentStage(run) : undefined
  const sending = upload && (upload.phase === 'uploading' || upload.phase === 'completing') && !run
  return (
    <FocusShell exit={guest}>
      <p ref={announcement} aria-live="polite" className="sr-only" />
      <WaitingScreen
        title={song.data?.title ?? ''}
        artist={song.data?.artist}
        lead={
          run?.type === 'lite' ? m['practice.waiting_lead_lite']() : m['practice.waiting_lead']()
        }
        stages={stages}
        progress={run ? overallProgress(run, timings) : 0}
        eta={minutes ? m['analysis.eta_inline']({ minutes }) : undefined}
        current={running ? stageLabel(running) : undefined}
        offline={offline && run !== undefined}
      >
        {upload?.phase === 'needs_file' && (
          <Suspense fallback={null}>
            <ResumeFilePrompt songId={songId} title={upload.title} />
          </Suspense>
        )}
        {upload?.phase === 'failed' && (
          <InlineError
            title={
              upload.errorCode === 'upload_failed'
                ? m['upload.failed']()
                : apiErrorMessage(
                    upload.errorCode as Parameters<typeof apiErrorMessage>[0],
                    upload.errorData,
                  )
            }
            actions={
              <Button variant="outline" onClick={() => void retryUpload(songId)}>
                {m['common.retry']()}
              </Button>
            }
          />
        )}
        {upload?.phase === 'waiting_online' && !run && (
          <Status kind="offline">{m['upload.waiting_online']()}</Status>
        )}
        {sending && (
          <Status kind="working" progress={uploadPercent(upload) / 100}>
            {m['upload.uploading']({ pct: formatPercent(uploadPercent(upload)) })}
          </Status>
        )}
      </WaitingScreen>
    </FocusShell>
  )
}
