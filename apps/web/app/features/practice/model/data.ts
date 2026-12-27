import {
  type ArtefactIndexEntry,
  Beats,
  Chords,
  DrumNotes,
  type Instrument,
  instrumentProfile,
  Notes,
  Stems,
  Summary,
} from '@splitune/contracts'
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import type { z } from 'zod'
import { useAnalysisEvents } from '@/lib/analysis-events'
import { client, errorCode, orpc } from '@/lib/api'
import { useUploads } from '../../import/upload-store'
import { needsPart } from './arrival'
import { effectiveOps, type Op, useCorrections } from './corrections'
import { openingPart, partList } from './parts'

// What the practice screen reads (29 §6): the song, the finished analysis it practises on, the
// part on screen and that part's artefact documents. Artefacts are immutable per version, so
// documents are cached for the page's lifetime.

type Entry = z.infer<typeof ArtefactIndexEntry>

export function latestOf(entries: readonly Entry[], kind: string): Entry | undefined {
  return entries
    .filter((e) => e.kind === kind)
    .reduce<Entry | undefined>(
      (best, e) => (!best || e.version > best.version ? e : best),
      undefined,
    )
}

export class ArtefactUnreadable extends Error {}

export function artefactDocQuery<S extends z.ZodType>(entry: Entry | undefined, schema: S) {
  return queryOptions({
    queryKey: ['artefact-doc', entry?.id ?? 'none'],
    enabled: entry !== undefined,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async ({ signal }): Promise<z.infer<S>> => {
      if (!entry) throw new ArtefactUnreadable('no artefact')
      const { url } = await client.artefacts.url({ id: entry.id }, { signal })
      const res = await fetch(url, { signal })
      if (!res.ok) throw new ArtefactUnreadable(`HTTP ${res.status}`)
      const parsed = schema.safeParse(await res.json())
      if (!parsed.success) throw new ArtefactUnreadable(parsed.error.message)
      return parsed.data
    },
  })
}

/** Server ops (rev order) plus this device's pending ones for an artefact, and the server rev. */
export function useOps(entry: Entry | undefined): { ops: Op[]; rev: number; ready: boolean } {
  const server = useQuery({
    ...orpc.artefacts.listCorrections.queryOptions({ input: { id: entry?.id ?? '' } }),
    enabled: entry !== undefined,
  })
  const pending = useCorrections((state) => state.pending)
  const records = server.data?.ops
  // One list until the edits change: the music and the notation's marks are rebuilt from it.
  const ops = useMemo(
    () => effectiveOps(records ?? [], pending, entry?.id),
    [records, pending, entry?.id],
  )
  return {
    ops,
    rev: records?.at(-1)?.rev ?? 0,
    ready: entry === undefined || server.isSuccess || server.isError,
  }
}

const UNFINISHED = new Set(['queued', 'running'])

/**
 * The song and the analysis its route shows (29 §6): the latest one, or, while a newer run has not
 * finished ("Find the other parts", Analyse again), the finished one before it, which stays
 * practisable. `rerun` is that newer run while it is queued or running; when it finishes the song
 * is refetched and moves to it.
 */
export function useSongAnalysis(songId: string) {
  const song = useQuery(orpc.songs.get.queryOptions({ input: { id: songId } }))
  const upload = useUploads((state) => state.items[songId])
  const latest = song.data?.latest_analysis
  const finished = song.data?.finished_analysis
  const analysisId = finished?.id ?? latest?.id ?? upload?.analysisId
  const analysis = useQuery({
    ...orpc.analyses.get.queryOptions({ input: { id: analysisId ?? '' } }),
    enabled: Boolean(analysisId),
  })
  const live = useAnalysisEvents(analysisId, songId)
  const rerunId = finished && latest && UNFINISHED.has(latest.status) ? latest.id : undefined
  useAnalysisEvents(rerunId, songId)
  return { song, upload, analysis, live, rerun: rerunId !== undefined }
}

/** Whether the song's route shows the waiting screen (29 §6): its only analysis is queued or
 * running, or its upload is still on the way to one. A song with a finished analysis never
 * waits. */
export function isWaiting({ song, upload, analysis }: SongAnalysis) {
  if (!song.data || song.data.finished_analysis) return false
  const status = analysis.data?.status ?? song.data.latest_analysis?.status
  if (status !== undefined) return UNFINISHED.has(status)
  return upload !== undefined
}

/** The song can't be shown: it never loaded, or it is gone. A later read that fails (a dropped
 * connection) leaves the song that is on screen, and its music, alone (27 §4). */
export const songFailed = ({ song }: SongAnalysis) =>
  song.isLoadingError || errorCode(song.error) === 'not_found'

/**
 * Whether the song's route asks which part the learner plays before it opens (27 §3.7.8): a
 * song-level analysis has finished, and the song was opened from the library (`asked`) or has never
 * been practised (nothing is saved in its player state). Whether it has more than one part is known only once its summary is read,
 * which the arrival route does.
 */
export function awaitsPart({ song, analysis }: SongAnalysis, asked = false) {
  const data = song.data
  return needsPart(data, analysis.data ?? data?.finished_analysis ?? data?.latest_analysis, asked)
}

export type SongAnalysis = ReturnType<typeof useSongAnalysis>

export function usePracticeData(
  source: SongAnalysis,
  /** The part to open on (the Fix page's, or the one Practice was left on for it). */
  openOn?: z.infer<typeof Instrument>,
) {
  const { song, upload, analysis, live, rerun } = source
  const shown = song.data?.finished_analysis ?? song.data?.latest_analysis
  const entries = analysis.data?.artefacts ?? shown?.artefacts ?? []
  const summaryEntry = latestOf(entries, 'summary')
  const summary = useQuery(artefactDocQuery(summaryEntry, Summary))
  // The part on screen (29 §6): the one chosen here, else the song's, else (that one absent) the
  // first part the song has.
  const [chosen, setPart] = useState<z.infer<typeof Instrument> | null>(openOn ?? null)
  const parts = useMemo(
    () => partList(analysis.data ?? shown ?? undefined, summary.data),
    [analysis.data, shown, summary.data],
  )
  const songPart = song.data?.instrument ?? 'guitar'
  const instrument = chosen ?? openingPart(parts, songPart)
  const stemsEntry = latestOf(entries, 'stems')
  // Stems the sweeper removed after 180 days unused (15 §3): the song's own audio plays instead,
  // and the banner offers "Re-create stems".
  const stemsExpired = Boolean(stemsEntry?.purged_at)
  const own = usePartNotes(entries, summaryEntry, summary.data, instrument)
  // The part being switched to (29 §6): its notes and edits are read while the part before it is
  // still on screen, so the switch shows the new part's notation at once.
  const [ahead, setAhead] = useState<z.infer<typeof Instrument> | null>(null)
  const next = usePartNotes(entries, summaryEntry, summary.data, ahead)
  const entry = {
    beats: latestOf(entries, 'beats'),
    stems: stemsExpired ? undefined : stemsEntry,
    chords: latestOf(entries, 'chords'),
    notes: own.entry.notes,
    summary: summaryEntry,
  }
  const beats = useQuery(artefactDocQuery(entry.beats, Beats))
  const stems = useQuery(artefactDocQuery(entry.stems, Stems))
  const chords = useQuery(artefactDocQuery(entry.chords, Chords))
  const notes = own.notes
  // The other parts' notes are fetched ahead, so a switch finds them in the cache.
  const queryClient = useQueryClient()
  useEffect(() => {
    for (const part of parts.parts) {
      const notesOf = instrumentProfile(part.instrument).notes
      const other = latestOf(entries, `notes.${part.instrument}`)
      if (part.instrument === instrument || !notesOf || !other || !summaryEntry) continue
      void queryClient.prefetchQuery(
        artefactDocQuery(other, notesOf.schema === 'hits' ? DrumNotes : Notes),
      )
    }
  }, [parts, entries, instrument, summaryEntry, queryClient])
  const ops = {
    beats: useOps(entry.beats),
    chords: useOps(entry.chords),
    notes: own.ops,
  }
  return {
    song,
    upload,
    analysis,
    live,
    entry,
    beats,
    stems,
    chords,
    notes,
    summary,
    ops,
    instrument,
    /** The part the song is saved on; `instrument` differs after a switch here. */
    songPart,
    parts,
    setPart,
    /** The part being prepared for a switch, with its notes and their edits. */
    ahead: ahead === null ? undefined : { instrument: ahead, ...next },
    setAhead,
    /** A newer analysis is running while this one is practised (29 §6). */
    rerun,
    stemsExpired,
  }
}

export type PracticeData = ReturnType<typeof usePracticeData>

/** One part's notes: the entries, the document and its edits. Nothing is read for `null`. */
function usePartNotes(
  entries: readonly Entry[],
  summaryEntry: Entry | undefined,
  summary: z.infer<typeof Summary> | undefined,
  part: z.infer<typeof Instrument> | null,
) {
  const profile = part === null ? undefined : instrumentProfile(part)
  const entry = { notes: part === null ? undefined : latestOf(entries, `notes.${part}`) }
  // Notes appear with the summary, finalize's last file (27 §3.7.3), for every part alike: no tab
  // is stored, it is built here. Notes finalize could not read are left alone.
  const view = summary?.per_instrument.find((p) => p.instrument === part)
  const ready =
    profile?.notes && summaryEntry && view?.reasons.includes('notes_unavailable') !== true
  const notes = useQuery(
    artefactDocQuery(
      ready ? entry.notes : undefined,
      profile?.notes?.schema === 'hits' ? DrumNotes : Notes,
    ),
  )
  return { entry, notes, ops: useOps(entry.notes) }
}

/** Bytes of one stem's audio (AAC in MP4 decodes in every Tier 1 browser). */
export async function stemBytes(stemsArtefactId: string, stemId: string, signal?: AbortSignal) {
  const { url } = await client.artefacts.url(
    { id: stemsArtefactId, stem_id: stemId, variant: 'aac_mp4' },
    signal ? { signal } : {},
  )
  const res = await fetch(url, signal ? { signal } : {})
  if (!res.ok) throw new ArtefactUnreadable(`HTTP ${res.status}`)
  return res.arrayBuffer()
}

/** Bytes of the song's own audio (before stems exist, or a Lite analysis). */
export async function sourceBytes(songId: string, signal?: AbortSignal) {
  const { url } = await client.songs.mediaUrl(
    { id: songId, kind: 'source' },
    signal ? { signal } : {},
  )
  const res = await fetch(url, signal ? { signal } : {})
  if (!res.ok) throw new ArtefactUnreadable(`HTTP ${res.status}`)
  return res.arrayBuffer()
}

export type { Entry as ArtefactEntry }
