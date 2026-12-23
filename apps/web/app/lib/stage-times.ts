// The one reading of an analysis' stages (13 §4, 27 §3.7.3): their order, the one working now, how
// far the run is and how long is left. Pure, so every rule is a table test; the waiting screen and
// the library both say what this answers.
//
// Time left: every stage that has not finished counts at its full typical time, so the estimate
// only changes when a stage finishes and never creeps to 99 %; it's a padded range when uncertain
// ("about 3–5 min"); and there is none while a remaining stage has no typical time yet.

export interface StageStateLike {
  status: string
}

export interface AnalysisLike {
  status: string
  stages: Record<string, StageStateLike>
}

export interface TimingLike {
  stage: string
  median_s: number
  seconds_per_minute?: number | undefined
}

const FINISHED = new Set(['done', 'fallback', 'failed', 'skipped'])

// In the order a learner meets them (06 §1; url_import first for links).
const ORDER = [
  'url_import',
  'decode',
  'beats',
  'separate',
  'stem_post',
  'chords',
  'notes',
  'f0',
  'finalize',
]

// Stages the pipeline no longer plans. An older analysis still lists them; the app says nothing
// about them, so they never hold up its progress or its time left.
const RETIRED = new Set(['tag', 'sections', 'lyrics'])

/** `notes` of `notes.guitar`. */
export const family = (stage: string) => stage.split('.')[0] ?? stage

const rank = (stage: string) => {
  const index = ORDER.indexOf(family(stage))
  return index === -1 ? ORDER.length : index
}

/** The stages the app speaks of, in the order a learner meets them. */
export function orderedStages<S extends StageStateLike>(analysis: {
  stages: Record<string, S>
}): [string, S][] {
  return Object.entries(analysis.stages)
    .filter(([stage]) => !RETIRED.has(family(stage)))
    .sort(([a], [b]) => rank(a) - rank(b))
}

export const finished = (state: StageStateLike | undefined) =>
  state !== undefined && FINISHED.has(state.status)

/** The analysis is queued or running. */
export const unfinished = (analysis: { status: string } | null | undefined) =>
  analysis?.status === 'queued' || analysis?.status === 'running'

/** The stage working now (or next up). */
export function currentStage(analysis: AnalysisLike): string | undefined {
  const stages = orderedStages(analysis)
  return (
    stages.find(([, s]) => s.status === 'running')?.[0] ?? stages.find(([, s]) => !finished(s))?.[0]
  )
}

/**
 * What a stage usually takes, in seconds: its time per minute of song where that and the song's
 * length are known, else the median of its recent runs, whatever those songs' lengths were.
 */
export function typicalSeconds(
  stage: string,
  timings: readonly TimingLike[],
  songS?: number | null,
): number | undefined {
  const timing =
    timings.find((t) => t.stage === stage) ?? timings.find((t) => t.stage === family(stage))
  if (timing?.seconds_per_minute !== undefined && songS) {
    return (timing.seconds_per_minute * songS) / 60
  }
  return timing?.median_s
}

// What has to end before a stage can start (06 §1), by family. `serial` stages share the one
// processor that runs models, so they also wait for each other; the rest run beside them.
const NEEDS: Record<string, readonly string[]> = {
  decode: ['url_import'],
  beats: ['decode'],
  separate: ['decode'],
  stem_post: ['separate'],
  chords: ['beats', 'separate'],
  notes: ['beats', 'separate'],
  f0: ['beats', 'separate'],
}
const SERIAL = new Set(['beats', 'separate', 'chords', 'notes', 'f0'])

/**
 * Seconds until the analysis has finished: the stages still to do, laid out as the pipeline runs
 * them, so work that overlaps is counted once. 0 when every stage has finished; undefined when
 * one of them has no typical time yet, because a guess would be a fake progress bar.
 */
export function remainingSeconds(
  analysis: AnalysisLike,
  timings: readonly TimingLike[],
  songS?: number | null,
): number | undefined {
  const ends = new Map<string, number>()
  let modelsFree = 0
  let last = 0
  for (const [stage, state] of orderedStages(analysis)) {
    if (finished(state)) continue
    const typical = typicalSeconds(stage, timings, songS)
    if (typical === undefined) return undefined
    const kind = family(stage)
    // finalize, and any stage this list doesn't know, comes after everything before it.
    const needs = NEEDS[kind]
    const ready = needs ? Math.max(0, ...needs.map((need) => ends.get(need) ?? 0)) : last
    const start = SERIAL.has(kind) ? Math.max(ready, modelsFree) : ready
    const end = start + typical
    if (SERIAL.has(kind)) modelsFree = end
    ends.set(kind, Math.max(end, ends.get(kind) ?? 0))
    last = Math.max(last, end)
  }
  return last
}

/**
 * Whole minutes for "about {minutes} min left": one number for short or certain waits, a padded
 * range ("3–5") once several minutes are left (−20 % / +25 %).
 */
export function etaMinutes(seconds: number | undefined): string | undefined {
  if (seconds === undefined || seconds <= 0) return undefined
  const minutes = Math.max(1, Math.ceil(seconds / 60))
  if (seconds < 150) return String(minutes)
  const low = Math.max(1, Math.floor((seconds * 0.8) / 60))
  const high = Math.ceil((seconds * 1.25) / 60)
  return low < high ? `${low}–${high}` : String(minutes)
}

/** Overall progress 0–99 from finished stages weighted by their typical times (equal weights
 * where no timing exists); 100 only when every stage has finished. */
export function overallProgress(
  analysis: AnalysisLike,
  timings: readonly TimingLike[],
  songS?: number | null,
): number {
  const stages = orderedStages(analysis)
  if (stages.length === 0) return 0
  const weight = (stage: string) => Math.max(1, typicalSeconds(stage, timings, songS) ?? 1)
  const total = stages.reduce((sum, [stage]) => sum + weight(stage), 0)
  const done = stages.reduce(
    (sum, [stage, state]) => sum + (finished(state) ? weight(stage) : 0),
    0,
  )
  if (done >= total) return 100
  return Math.min(99, Math.floor((done / total) * 100))
}
