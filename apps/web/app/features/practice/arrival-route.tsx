import { Beats, Chords, Presence, type SongDetail, Stems, Summary } from '@splitune/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { z } from 'zod'
import { client, orpc } from '@/lib/api'
import { formatDuration, formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { type InstrumentName, instrumentLabel } from '@/lib/instruments'
import { apiErrorMessage } from '@/lib/reasons'
import { meQuery } from '@/lib/session'
import {
  etaMinutes,
  family,
  overallProgress,
  remainingSeconds,
  typicalSeconds,
} from '@/lib/stage-times'
import { stageLabel } from '@/lib/stages'
import { useStalled } from '@/lib/use-stalled'
import { Button } from '@/ui/button'
import { chordText } from '@/ui/chord-chip'
import type { Stage } from '@/ui/stage-list'
import { Status } from '@/ui/status'
import { InlineError } from '@/ui/status-message'
import { toast } from '@/ui/toast'
import { uploadPercent } from '../import/upload-store'
import { statsQuery, workerStatusQuery } from '../library/queries'
import { useAnalyse } from '../library/use-analyse'
import { FocusShell } from '../shell/focus-shell'
import {
  type ArrivalChoice,
  type ArrivalChoosing,
  type ArrivalLane,
  ArrivalScreen,
} from './arrival-screen'
import {
  lanes as lanesOf,
  type Presence as PresenceBand,
  phaseOf,
  presenceOf,
  previewStart,
  spans as spansOf,
  suggestedPart,
} from './model/arrival'
import { artefactDocQuery, isWaiting, latestOf, type SongAnalysis } from './model/data'
import { oneIn } from './model/frequency'
import { type WaitingRow, waitingRows } from './model/getting-ready'
import { partList } from './model/parts'
import { pickedState } from './model/resume'
import { PracticeLoading } from './practice-loading'
import type { FetchAudio } from './practice-sound'

// The uploader loads only when an upload needs the learner.
const ResumeFilePrompt = lazy(() =>
  import('../import/resume-file').then((module) => ({ default: module.ResumeFilePrompt })),
)
const retryUpload = (songId: string) =>
  import('../import/upload-manager').then((uploads) => uploads.retryUpload(songId))
const cancelUpload = (songId: string) =>
  import('../import/upload-manager').then((uploads) => uploads.cancelUpload(songId))

// The song's route until the learner is practising (27 §3.7.3, §3.7.8, 29 §6). No practice
// provider is mounted, so there is no audio engine and no stem or notes request; it reads
// the small documents the analysis has finished so far, which practice then finds in the
// cache. A part is heard only when the learner asks. Loads on demand, outside the route's
// JS budget.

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
        ? `~${minutes} min`
        : m['stage.status.running']()
      : row.status === 'done'
        ? m['stage.status.done']()
        : row.status === 'fallback'
          ? m['stage.status.fallback']()
          : row.status === 'failed'
            ? m['stage.status.failed']()
            : m['stage.status.queued']()

// Static message calls only: a computed m[...] would bundle every message into the chunk.
const plays = (band: PresenceBand | undefined) =>
  band === 'throughout'
    ? m['practice.arrival_plays_throughout']()
    : band === 'half'
      ? m['practice.arrival_plays_half']()
      : band === 'places'
        ? m['practice.arrival_plays_places']()
        : undefined

const reads = (view: z.infer<typeof Summary>['per_instrument'][number]['recommended_view']) =>
  view === 'chords_only'
    ? m['practice.arrival_reads_chords']()
    : view === 'tab'
      ? m['practice.arrival_reads_tab']()
      : view === 'drum_grid'
        ? m['practice.arrival_reads_drums']()
        : view === 'f0'
          ? m['practice.arrival_reads_melody']()
          : m['practice.arrival_reads_notes']()

const lower = (instrument: InstrumentName) => instrumentLabel(instrument).toLowerCase()
const either = (words: string[]) =>
  new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(words)

/** How long a part is heard for before it stops by itself. */
const PREVIEW_S = 15

interface Preview {
  url: string
  /** Seconds into the song where the part comes in. */
  start: number
  /** The song's length, for the lane's playhead. */
  duration: number
}

/**
 * One part heard on its own, on request (27 §3.7.8): a plain audio element on the stem's file,
 * from where the instrument comes in, for a quarter of a minute. Asking for another part moves to
 * it; asking for the same one stops it.
 */
function usePartPreview(resolve: (instrument: InstrumentName) => Promise<Preview>) {
  const [listening, setListening] = useState<{ instrument: InstrumentName; at: number } | null>(
    null,
  )
  const [failed, setFailed] = useState(false)
  const audio = useRef<HTMLAudioElement | null>(null)
  const turn = useRef(0)
  const stop = useCallback(() => {
    turn.current += 1
    audio.current?.pause()
    setListening(null)
  }, [])
  useEffect(
    () => () => {
      turn.current += 1
      audio.current?.pause()
      audio.current = null
    },
    [],
  )
  const toggle = useCallback(
    async (instrument: InstrumentName) => {
      if (listening?.instrument === instrument) return stop()
      turn.current += 1
      const mine = turn.current
      const element = audio.current ?? new Audio()
      audio.current = element
      element.pause()
      setFailed(false)
      setListening({ instrument, at: 0 })
      try {
        const { url, start, duration } = await resolve(instrument)
        if (mine !== turn.current) return
        setListening({ instrument, at: duration > 0 ? start / duration : 0 })
        element.src = url
        element.currentTime = start
        element.ontimeupdate = () => {
          if (mine !== turn.current) return
          if (element.currentTime - start >= PREVIEW_S) return stop()
          setListening({ instrument, at: duration > 0 ? element.currentTime / duration : 0 })
        }
        element.onended = () => {
          if (mine === turn.current) stop()
        }
        await element.play()
      } catch {
        if (mine !== turn.current) return
        setFailed(true)
        setListening(null)
      }
    },
    [listening, resolve, stop],
  )
  return { listening, failed, toggle, stop }
}

export function ArrivalRoute({
  songId,
  source,
  guest,
  fetchAudio,
  onArrived,
}: {
  songId: string
  source: SongAnalysis
  guest: boolean
  /** Stories: the stems' audio without the network. */
  fetchAudio?: FetchAudio | undefined
  /** The learner's part is settled: the practice screen takes this one's place. */
  onArrived: () => void
}) {
  const { song, upload, analysis, live } = source
  const queryClient = useQueryClient()
  const waiting = isWaiting(source)
  const run =
    analysis.data ?? song.data?.finished_analysis ?? song.data?.latest_analysis ?? undefined
  // Stage timings are for signed-in learners (the route answers guests 401).
  const stats = useQuery({ ...statsQuery, enabled: !guest })
  const worker = useQuery(workerStatusQuery)
  const me = useQuery({ ...meQuery, enabled: !guest })

  // The upload finished and its analysis started: the song now names it.
  useEffect(() => {
    if (upload?.analysisId && !song.data?.latest_analysis) void song.refetch()
  }, [upload?.analysisId, song.data?.latest_analysis, song.refetch])

  // What the analysis has found so far, each read once its stage has finished.
  const entries = run?.artefacts ?? []
  const beats = useQuery(artefactDocQuery(latestOf(entries, 'beats'), Beats))
  const chords = useQuery(artefactDocQuery(latestOf(entries, 'chords'), Chords))
  const presence = useQuery(artefactDocQuery(latestOf(entries, 'presence'), Presence))
  const summaryEntry = latestOf(entries, 'summary')
  const summary = useQuery(artefactDocQuery(waiting ? undefined : summaryEntry, Summary))
  const stemsEntry = waiting ? undefined : latestOf(entries, 'stems')
  const stems = useQuery(artefactDocQuery(stemsEntry?.purged_at ? undefined : stemsEntry, Stems))

  const timings = stats.data?.stages ?? []
  const songS = song.data?.duration_s
  // While the machine is offline the song is queued: no time is promised until it is back.
  const offline = waiting && (live.waitingFor !== undefined || worker.data?.online === false)
  // Nothing has moved for so long that it won't (13 §4): the learner can start it again.
  // Not while the machine is offline: then it waits, and another run would wait beside it.
  const stopped = useStalled(waiting ? analysis.data : undefined)
  const stalled = stopped && !offline
  const analyse = useAnalyse(songId, analysis.data?.id)
  const songLevel = run !== undefined && run.type !== 'lite' && run.requested_instrument === null
  const stages: Stage[] =
    run && waiting
      ? waitingRows(run).map((row) => {
          const typical = row.id === 'notes' ? undefined : typicalSeconds(row.id, timings, songS)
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
  const minutes =
    run && waiting && !offline && !stalled
      ? etaMinutes(remainingSeconds(run, timings, songS))
      : undefined
  const current =
    stages.find((stage) => stage.status === 'running') ??
    stages.find((stage) => stage.status === 'queued')

  const duration = presence.data?.duration_s ?? song.data?.duration_s ?? null
  const lanes: ArrivalLane[] = useMemo(
    () =>
      lanesOf(run).map((lane) => {
        const found = presence.data?.instruments.find(
          (entry) => entry.instrument === lane.instrument,
        )
        const where = spansOf(found?.activity ?? [], duration)
        return { ...lane, spans: where, plays: plays(presenceOf(where)) }
      }),
    [run, presence.data, duration],
  )

  const key = chords.data?.key
  const facts = [
    song.data?.artist ? { id: 'artist', text: song.data.artist } : null,
    song.data?.duration_s ? { id: 'length', text: formatDuration(song.data.duration_s) } : null,
    beats.data
      ? {
          id: 'tempo',
          text: m['practice.arrival_tempo']({ bpm: String(Math.round(beats.data.bpm)) }),
        }
      : null,
    beats.data
      ? { id: 'metre', text: `${beats.data.meter.numerator}/${beats.data.meter.denominator}` }
      : null,
    key
      ? {
          id: 'key',
          text:
            key.mode === 'major'
              ? m['practice.key_major']({ tonic: chordText(key.tonic) })
              : m['practice.key_minor']({ tonic: chordText(key.tonic) }),
        }
      : null,
  ].filter((fact) => fact !== null)

  // The parts to choose from: known once the summary is read.
  const parts = useMemo(
    () => (waiting || !summary.data ? undefined : partList(run, summary.data)),
    [waiting, run, summary.data],
  )
  const songPart = song.data?.instrument ?? 'guitar'
  const [picked, setPicked] = useState<InstrumentName | null>(null)
  const selected = picked ?? (parts ? suggestedPart(parts, songPart) : undefined)
  // Nothing to choose: one part (or none), or the summary can't be read (none was written, the
  // read failed, or the device is offline). The song simply opens.
  const unreadable =
    summary.isError ||
    (!summary.data && summary.fetchStatus === 'paused') ||
    (!summaryEntry && !analysis.isLoading)
  const nothingToChoose =
    !waiting && (unreadable || (parts !== undefined && parts.parts.length < 2))
  useEffect(() => {
    if (nothingToChoose) onArrived()
  }, [nothingToChoose, onArrived])

  const resolve = useCallback(
    async (instrument: InstrumentName): Promise<Preview> => {
      const stem = stems.data?.stems.find(
        (entry) => entry.instrument === instrument && entry.kind === 'isolated' && !entry.empty,
      )
      if (!stem || !stemsEntry) throw new Error('no stem')
      const activity =
        presence.data?.instruments.find((entry) => entry.instrument === instrument)?.activity ?? []
      const url = fetchAudio
        ? URL.createObjectURL(
            new Blob([
              await fetchAudio(
                { kind: 'stem', artefactId: stemsEntry.id, stemId: stem.stem_id },
                new AbortController().signal,
              ),
            ]),
          )
        : (
            await client.artefacts.url({
              id: stemsEntry.id,
              stem_id: stem.stem_id,
              variant: 'aac_mp4',
            })
          ).url
      return { url, start: previewStart(activity), duration: duration ?? 0 }
    },
    [stems.data, stemsEntry, presence.data, fetchAudio, duration],
  )
  const preview = usePartPreview(resolve)

  const start = () => {
    if (!selected) return
    preview.stop()
    // The part is the song's from here on, and the song counts as opened. A read still on its way
    // could answer with the part before, so it is dropped.
    const songKey = orpc.songs.get.queryKey({ input: { id: songId } })
    void queryClient.cancelQueries({ queryKey: songKey })
    queryClient.setQueryData(
      songKey,
      (old: z.infer<typeof SongDetail> | undefined) =>
        old && {
          ...old,
          instrument: selected,
          player_state: pickedState(old.player_state, old.instrument, selected),
        },
    )
    // A practised song keeps what it was left at: only its part is sent.
    const opened = Object.keys(song.data?.player_state ?? {}).length > 0
    if (!opened || selected !== songPart) {
      void client.songs
        .update({
          id: songId,
          instrument: selected,
          ...(opened ? {} : { player_state: { position_s: 0 } }),
        })
        .then(() => queryClient.invalidateQueries({ queryKey: orpc.songs.list.key() }))
        .catch(() => undefined)
    }
    onArrived()
  }

  const choosing: ArrivalChoosing | undefined =
    parts && parts.parts.length > 1
      ? {
          choices: parts.parts.map((part): ArrivalChoice => {
            const own = summary.data?.per_instrument.find(
              (entry) => entry.instrument === part.instrument,
            )
            const low = own?.fraction_low_conf ?? 0
            return {
              instrument: part.instrument,
              reads: reads(own?.recommended_view ?? 'chords_only'),
              unsure:
                !part.chordsOnly && low > 0
                  ? m['practice.arrival_unsure']({ n: String(oneIn(low)) })
                  : undefined,
              yours: (me.data?.primary_instrument ?? songPart) === part.instrument,
              canListen:
                stems.data?.stems.some(
                  (stem) =>
                    stem.instrument === part.instrument && stem.kind === 'isolated' && !stem.empty,
                ) ?? false,
            }
          }),
          absent:
            parts.absent.length > 0
              ? m['practice.parts_absent']({ parts: either(parts.absent.map(lower)) })
              : undefined,
          selected,
          onSelect: setPicked,
          onStart: start,
          listening: preview.listening,
          onListen: (instrument) => void preview.toggle(instrument),
          listenFailed: preview.failed,
        }
      : undefined

  // One polite announcement per stage milestone (26 §13), not the whole list; then the question.
  const announcement = useRef<HTMLParagraphElement>(null)
  const { news } = live
  useEffect(() => {
    if (!news || !announcement.current) return
    // Two looks can lie several stages apart: what finished between them is said together, and an
    // ending says it all.
    const said =
      news.ended === 'finished'
        ? [m['practice.analysis_done']()]
        : news.ended === 'failed'
          ? [m['analysis.failed_title']()]
          : news.stages.map(
              ({ stage, failed }) =>
                `${stageLabel(stage)}: ${failed ? m['stage.status.failed']() : m['stage.status.done']()}`,
            )
    announcement.current.textContent = [...new Set(said)].join('. ')
  }, [news])
  const asked = choosing !== undefined
  const wasWaiting = useRef(waiting)
  useEffect(() => {
    if (asked && wasWaiting.current && announcement.current) {
      announcement.current.textContent = m['practice.arrival_chosen']()
    }
  }, [asked])

  // "Cancel upload" (13 §2): the song goes with it, for it has nothing else.
  const navigate = useNavigate()
  const [cancelling, setCancelling] = useState(false)
  const cancel = async () => {
    setCancelling(true)
    await cancelUpload(songId)
    toast.add({ title: m['upload.cancelled'](), type: 'success' })
    await navigate({ to: '/library' })
  }
  const cancelButton = (
    <Button variant="quiet" loading={cancelling} onClick={() => void cancel()}>
      {m['upload.cancel']()}
    </Button>
  )
  // Another tab or device sends the file: only the song itself says when it is in.
  useQuery({
    ...orpc.songs.get.queryOptions({ input: { id: songId } }),
    enabled: upload?.phase === 'elsewhere' && !run,
    refetchInterval: 10_000,
  })
  const sending = upload && (upload.phase === 'uploading' || upload.phase === 'completing') && !run
  // A finished song opened for the first time: until its parts are known there is nothing to
  // show but the practice screen getting ready (a song with one part goes straight on to it).
  if (!waiting && !choosing && !wasWaiting.current) return <PracticeLoading />
  return (
    <FocusShell exit={guest}>
      <p ref={announcement} aria-live="polite" className="sr-only" />
      <ArrivalScreen
        title={song.data?.title ?? ''}
        cover={{
          instrument: songPart,
          source_url: song.data?.source_url ?? null,
          duration_s: song.data?.duration_s ?? null,
          player_state: song.data?.player_state ?? {},
        }}
        facts={facts}
        lanes={lanes}
        heard={phaseOf(run) !== 'fetch'}
        step={
          run && waiting
            ? {
                label: current?.label ?? m['practice.analysing'](),
                detail: current?.detail,
                eta: minutes ? m['analysis.eta_inline']({ minutes }) : undefined,
                progress: overallProgress(run, timings, songS),
              }
            : undefined
        }
        stages={stages}
        offline={offline && run !== undefined}
        choosing={choosing}
      >
        {stalled && (
          <InlineError
            tone="warning"
            title={m['analysis.stalled']()}
            actions={
              <Button
                variant="outline"
                loading={analyse.isPending}
                onClick={() => analyse.mutate('rerun')}
              >
                {m['library.analyse_again']()}
              </Button>
            }
          />
        )}
        {(upload?.phase === 'needs_file' || upload?.phase === 'expired') && (
          <Suspense fallback={null}>
            <ResumeFilePrompt
              songId={songId}
              title={upload.title}
              expired={upload.phase === 'expired'}
              onCancel={() => void cancel()}
            />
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
              <>
                <Button variant="outline" onClick={() => void retryUpload(songId)}>
                  {m['common.retry']()}
                </Button>
                {uploadPercent(upload) < 100 && cancelButton}
              </>
            }
          />
        )}
        {upload?.phase === 'elsewhere' && !run && (
          <InlineError tone="info" title={m['upload.elsewhere']()} />
        )}
        {upload?.phase === 'waiting_online' && !run && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Status kind="offline">{m['upload.waiting_online']()}</Status>
            {cancelButton}
          </div>
        )}
        {sending && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Status kind="working" progress={uploadPercent(upload) / 100}>
              {m['upload.uploading']({ pct: formatPercent(uploadPercent(upload)) })}
            </Status>
            {cancelButton}
          </div>
        )}
      </ArrivalScreen>
    </FocusShell>
  )
}
