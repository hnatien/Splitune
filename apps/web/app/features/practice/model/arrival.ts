import { INSTRUMENTS, type InstrumentName } from '@/lib/instruments'
import { currentStage, family, finished } from './getting-ready'
import { MIXER_ORDER } from './mixer'
import type { PartList } from './parts'

// A song arrives (27 §3.7.3, §3.7.8): what the route shows from the moment a song is added until
// the learner is practising their part. While the analysis runs, the song is one line that comes
// apart into a lane per instrument; each lane then says how far that part is. When it has
// finished, the same lanes are the parts to choose from. Pure, so every rule is a table test;
// the components only render the answer.

export interface ArrivalStage {
  status: string
  error_code?: string | null | undefined
}

export interface ArrivalAnalysis {
  status: string
  stages: Record<string, ArrivalStage>
}

/**
 * How far one instrument's part is:
 * - `merged`: still inside the song (separation has not started);
 * - `separating`: being pulled out of the mix;
 * - `found`: on its own, waiting to be written down;
 * - `writing`: being transcribed;
 * - `ready`: done, whatever the outcome (the picker says what it opens on);
 * - `absent`: the analysis looked for it and it is not in the song.
 */
export type LaneState = 'merged' | 'separating' | 'found' | 'writing' | 'ready' | 'absent'

export interface Lane {
  instrument: InstrumentName
  state: LaneState
}

const ABSENT = 'part_absent'
const TERMINAL = new Set(['done', 'partial'])

const notesStage = (analysis: ArrivalAnalysis, instrument: InstrumentName) =>
  analysis.stages[`notes.${instrument}`] ??
  (instrument === 'vocals' ? analysis.stages['f0.vocals'] : undefined)

/** One lane per part the analysis transcribes, in the switcher's order. An analysis that
 * separates nothing (Lite) has none: the song stays one line. */
export function lanes(analysis: ArrivalAnalysis | undefined): Lane[] {
  if (!analysis) return []
  const { separate: split, stem_post: post } = analysis.stages
  const prepared = post ?? split
  return INSTRUMENTS.flatMap((instrument): Lane[] => {
    const notes = notesStage(analysis, instrument)
    if (!notes) return []
    const state: LaneState =
      notes.status === 'skipped' && notes.error_code === ABSENT
        ? 'absent'
        : finished(notes) || TERMINAL.has(analysis.status)
          ? 'ready'
          : notes.status === 'running'
            ? 'writing'
            : !split || split.status === 'pending'
              ? 'merged'
              : finished(prepared)
                ? 'found'
                : 'separating'
    return [{ instrument, state }]
  })
}

/** The song is still one line: nothing has been pulled apart yet. */
export const isMerged = (list: readonly Lane[]) =>
  list.length === 0 || list.every((lane) => lane.state === 'merged')

/** The four things the analysis does, in the learner's words (the ten stages fold into them). */
export type Phase = 'fetch' | 'listen' | 'separate' | 'write'

const PHASE: Record<string, Phase> = {
  url_import: 'fetch',
  decode: 'fetch',
  beats: 'listen',
  tag: 'listen',
  separate: 'separate',
  stem_post: 'separate',
}

/** The phase of the stage working now (or next up); `write` once only the writing is left. */
export function phaseOf(analysis: ArrivalAnalysis | undefined): Phase {
  if (!analysis || Object.keys(analysis.stages).length === 0) return 'fetch'
  const stage = currentStage(analysis)
  return stage === undefined ? 'write' : (PHASE[family(stage)] ?? 'write')
}

export interface Span {
  /** 0–1 of the song. */
  start: number
  end: number
}

/**
 * Where an instrument plays, as shares of the song, for its lane: the activity of its stem with
 * neighbours closer than `gap` (a share of the song) joined, so a lane is a handful of marks
 * whatever the song's length. Empty without a length.
 */
export function spans(
  activity: readonly { t0: number; t1: number }[],
  duration: number | null | undefined,
  gap = 0.008,
): Span[] {
  if (!duration || duration <= 0) return []
  const clamp = (seconds: number) => Math.min(1, Math.max(0, seconds / duration))
  const out: Span[] = []
  for (const { t0, t1 } of [...activity].sort((a, b) => a.t0 - b.t0)) {
    const start = clamp(t0)
    const end = clamp(t1)
    if (end <= start) continue
    const last = out.at(-1)
    if (last && start - last.end <= gap) last.end = Math.max(last.end, end)
    else out.push({ start, end })
  }
  return out
}

/** The share of the song an instrument plays in, 0–1. */
export const playedShare = (list: readonly Span[]) =>
  Math.min(
    1,
    list.reduce((sum, span) => sum + (span.end - span.start), 0),
  )

/** How much of the song a part plays in, in three plain bands; undefined when it is not known. */
export type Presence = 'throughout' | 'half' | 'places'

export function presenceOf(list: readonly Span[]): Presence | undefined {
  const share = playedShare(list)
  if (share <= 0) return undefined
  return share >= 0.7 ? 'throughout' : share >= 0.35 ? 'half' : 'places'
}

/** Seconds into the song where a preview of the part starts: the start of its longest stretch,
 * so the first thing heard is the instrument and not the silence before it comes in. */
export function previewStart(activity: readonly { t0: number; t1: number }[]): number {
  let best: { t0: number; t1: number } | undefined
  for (const span of activity) {
    if (!best || span.t1 - span.t0 > best.t1 - best.t0) best = span
  }
  return best ? best.t0 : 0
}

/** The part the picker opens on: the song's own part (the learner's instrument) when the song
 * has it, else the first part it has in mixer order. Undefined for a song with no part. */
export function suggestedPart(
  list: PartList,
  songPart: InstrumentName,
): InstrumentName | undefined {
  const present = list.parts.map((part) => part.instrument)
  if (present.includes(songPart)) return songPart
  return MIXER_ORDER.find((instrument) => present.includes(instrument)) ?? present[0]
}

/**
 * The song should open on the part picker: it has never been practised (its saved player state is
 * the column's empty default) and its analysis is a finished song-level one, so there can be
 * parts to choose from. Whether there are two or more is known once the summary is read.
 */
export function needsPart(
  song: { player_state: object } | undefined,
  run:
    | { type: string; status: string; requested_instrument: string | null | undefined }
    | null
    | undefined,
): boolean {
  if (!song || Object.keys(song.player_state).length > 0) return false
  return (
    run != null &&
    run.type !== 'lite' &&
    run.requested_instrument == null &&
    TERMINAL.has(run.status)
  )
}
