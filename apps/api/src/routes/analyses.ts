import { randomUUID } from 'node:crypto'
import {
  type Analysis as AnalysisSchema,
  type ArtefactIndexEntry,
  analysisStalled,
  StageName,
  type StageState,
} from '@splitune/contracts'
import type { Analysis, Artefact, ReusableStages, Song, SongSource, stageRuns } from '@splitune/db'
import type { z } from 'zod'
import { admitAnalysis, reserving } from '../admission.ts'
import { apiError } from '../errors.ts'
import { analysisKey, CONFIG_PROFILE, planAnalysis } from '../pipeline.ts'
import { type ApiDeps, authed, userRateLimit } from '../procedures.ts'

type StageRun = typeof stageRuns.$inferSelect
type Detail = NonNullable<Awaited<ReturnType<ApiDeps['repos']['analyses']['detail']>>>
type State = z.infer<typeof StageState>

// Stages reused from a base analysis (Lite → Full upgrade) and the artefacts they wrote.
const REUSED_STAGES = new Set(['decode', 'beats'])
const REUSED_KINDS = new Set(['probe', 'beats'])

// What the analysis does instead of a stage that failed (06 §6), as the worker decides it
// (stages.py `failure_fallback`); a stage that isn't here is critical and fails the analysis.
// `tag` and `sections` are no longer planned; analyses made before that still have them.
const STAGE_FALLBACK: Record<string, string> = {
  tag: 'tagger_unavailable',
  separate: 'stems_unavailable',
  stem_post: 'stems_unavailable',
  chords: 'chords_unavailable',
  sections: 'sections_novelty',
}
const fallbackOf = (stage: string) =>
  stage.startsWith('notes.') ? 'notes_unavailable' : STAGE_FALLBACK[stage]

const iso = (date: Date | null) => (date ? date.toISOString() : null)

function stateOfRun(run: StageRun): State {
  return {
    status: run.status,
    ...(run.startedAt ? { started_at: run.startedAt.toISOString() } : {}),
    ...(run.finishedAt ? { finished_at: run.finishedAt.toISOString() } : {}),
    ...(run.errorCode ? { error_code: run.errorCode } : {}),
  }
}

// A stage that never started has only its job: waiting, cancelled because a dependency failed,
// or failed before the worker could record a stage run (e.g. an invalid request).
function stateOfJob(job: Detail['jobs'][number]): State {
  const status = { queued: 'pending', running: 'running', done: 'done', failed: 'failed' } as const
  return {
    status: job.status === 'cancelled' ? 'skipped' : status[job.status],
    ...(job.errorCode ? { error_code: job.errorCode } : {}),
  }
}

function toArtefact(row: Artefact): z.infer<typeof ArtefactIndexEntry> {
  return {
    id: row.id,
    kind: row.kind,
    version: row.version,
    bytes: row.bytes,
    sha256: row.sha256,
    created_at: row.createdAt.toISOString(),
    purged_at: row.purgedAt ? row.purgedAt.toISOString() : null,
  }
}

// The analysis' own artefacts plus the decode/beats ones it reuses from its base analysis.
export function artefactIndex(detail: Detail): z.infer<typeof ArtefactIndexEntry>[] {
  const own = detail.artefacts.map(toArtefact)
  const kinds = new Set(own.map((a) => a.kind))
  const reused = (detail.base?.artefacts ?? [])
    .filter((a) => REUSED_KINDS.has(a.kind) && !kinds.has(a.kind))
    .map(toArtefact)
  return [...reused, ...own]
}

export function toAnalysis(detail: Detail): z.infer<typeof AnalysisSchema> {
  const { analysis } = detail
  const runs = new Map(detail.stages.map((run) => [run.stage, run]))
  const stages: Record<string, State> = {}
  for (const run of detail.base?.stages ?? []) {
    if (REUSED_STAGES.has(run.stage)) stages[run.stage] = stateOfRun(run)
  }
  for (const job of detail.jobs) {
    if (!StageName.safeParse(job.kind).success) continue
    const run = runs.get(job.kind as StageRun['stage'])
    const state = run ? stateOfRun(run) : stateOfJob(job)
    const fallback = state.status === 'failed' ? fallbackOf(job.kind) : undefined
    stages[job.kind] = fallback === undefined ? state : { ...state, fallback_reason: fallback }
  }
  return {
    id: analysis.id,
    song_id: analysis.songId,
    version: analysis.version,
    type: analysis.analysisType,
    requested_instrument: analysis.requestedInstrument,
    status: analysis.status,
    progress: analysis.progress,
    pipeline_version: analysis.pipelineVersion,
    stages,
    ...(detail.waitingFor === undefined ? {} : { waiting_for: detail.waitingFor }),
    artefacts: artefactIndex(detail),
    created_at: analysis.createdAt.toISOString(),
    finished_at: iso(analysis.finishedAt),
  }
}

type InstrumentName = Song['instrument']

interface StartOptions {
  songId: string
  // The part a Lite analysis is for and a song-level one needs where it needs one (the mixture
  // fallback, the summary's order); default: the song's current part.
  instrument?: InstrumentName | undefined
  type: 'full' | 'lite'
  idempotencyKey: (
    source: Exclude<SongSource, { kind: 'url_pending' }> | undefined,
    instrument: InstrumentName,
  ) => string
  baseAnalysisId?: string
  reuse?: ReusableStages | undefined
  // false: a re-run after a Splitune model upgrade, which never uses an allowance (23 §2).
  charged?: boolean
}

// Every Full analysis is song-level (29 §5): it requests no instrument and works out every part.
// A Lite one has no parts and stays tied to the instrument it was asked for.
export function requestedInstrument(
  type: 'full' | 'lite',
  instrument: InstrumentName,
): InstrumentName | null {
  return type === 'full' ? null : instrument
}

// A URL song without a finished download gets a fresh url_import ahead of its graph.
const DOWNLOAD_VIDEO_DEFAULT = true

async function start(deps: ApiDeps, userId: string, options: StartOptions) {
  const found = await deps.repos.analyses.source(userId, options.songId)
  if (!found) throw apiError('not_found')
  const { source } = found
  const instrument = options.instrument ?? found.song.instrument
  if (source === undefined) {
    throw apiError('conflict', {
      message: 'The song has no uploaded audio yet.',
      details: { reason: 'source_not_ready' },
    })
  }
  const flags = await deps.flags.all()
  const admission = await admitAnalysis(deps, userId, options.type, {
    charged: options.charged ?? true,
  })
  const ready = source.kind === 'url_pending' ? undefined : source
  const reuse = ready === undefined ? undefined : options.reuse
  const created = await reserving(admission, () =>
    deps.repos.analyses.create(
      userId,
      options.songId,
      {
        pipelineVersion: deps.config.pipelineVersion,
        configProfile: CONFIG_PROFILE,
        requestedInstrument: requestedInstrument(options.type, instrument),
        analysisType: admission.kind,
        idempotencyKey: options.idempotencyKey(ready, instrument),
        ...(options.baseAnalysisId === undefined && reuse === undefined
          ? {}
          : { baseAnalysisId: options.baseAnalysisId ?? reuse?.analysisId }),
      },
      (analysis) =>
        planAnalysis({
          userId,
          analysis,
          type: options.type,
          part: instrument,
          source:
            ready === undefined
              ? { download: { importId: randomUUID(), video: DOWNLOAD_VIDEO_DEFAULT } }
              : { rawKey: ready.rawKey },
          reuse,
          priority: admission.priority,
          flags,
        }),
      admission.charge,
    ),
  )
  if (!created) throw apiError('not_found')
  if (created.created) {
    await recordRequested(deps, userId, {
      type: admission.kind,
      instrument,
      source: source.kind === 'upload' ? 'file' : 'link',
    })
  }
  return { analysis_id: created.analysis.id, status: created.analysis.status }
}

// analysis_requested (16 §2), once per new run. Best effort: the run exists either way.
export async function recordRequested(
  deps: ApiDeps,
  userId: string,
  props: {
    type: Analysis['analysisType']
    instrument: InstrumentName
    source: 'file' | 'link'
  },
): Promise<void> {
  try {
    await deps.repos.analytics.record(deps.analyticsHash(userId), [
      { name: 'analysis_requested', props },
    ])
  } catch {
    // Analytics never fails a request (16 §6).
  }
}

const analysesLimited = authed.use(userRateLimit('analyses'))

export const analyses = {
  create: analysesLimited.analyses.create.handler(async ({ context, input }) => {
    const { deps, userId } = context
    // Idempotent per source, type and pipeline (03 "Keys"; audio_hash is unknown before decode,
    // so the upload or download stands in for it), and for a Lite analysis per instrument. A
    // Full one covers every part, so asking again for another instrument returns the same run
    // (29 §4). A failed run is retried with POST /v1/analyses/{id}/rerun.
    const reuse = await deps.repos.analyses.reusableStages(userId, input.song_id)
    return start(deps, userId, {
      songId: input.song_id,
      instrument: input.instrument,
      type: input.type,
      reuse,
      idempotencyKey: (source, instrument) =>
        analysisKey([
          userId,
          source ? `${source.kind}:${source.id}` : `song:${input.song_id}`,
          ...(input.type === 'full' ? [] : [instrument]),
          input.type,
          deps.config.pipelineVersion,
          CONFIG_PROFILE,
        ]),
    })
  }),

  get: authed.analyses.get.handler(async ({ context, input }) => {
    const detail = await context.deps.repos.analyses.detail(context.userId, input.id)
    if (!detail) throw apiError('not_found')
    return toAnalysis(detail)
  }),

  // Re-analyses with the current pipeline as the song's next version; the old version's
  // artefacts stay; a Full re-run is song-level whatever the previous run was (29 §5), which is
  // how an older song gets its other parts. Repeats with the same Idempotency-Key return the
  // same run. A re-run the
  // learner asks for uses an allowance; one after a Splitune model upgrade (a new pipeline
  // version), of a run whose stems the sweeper removed or of one that is stuck (13 §4) doesn't,
  // and is never refused.
  rerun: analysesLimited.analyses.rerun.handler(async ({ context, input }) => {
    const { deps, userId } = context
    const detail = await deps.repos.analyses.detail(userId, input.id)
    if (!detail) throw apiError('not_found')
    const previous = detail.analysis
    // "Re-create stems" after the sweeper removed them (15 §3) is free too: nothing the learner did.
    const stemsPurged = detail.artefacts.some((a) => a.kind === 'stems' && a.purgedAt !== null)
    const request = context.idempotencyKey ?? randomUUID()
    return start(deps, userId, {
      songId: previous.songId,
      // Lite: the instrument it was for. Full: the song's current part.
      instrument:
        previous.analysisType === 'lite' ? (previous.requestedInstrument ?? undefined) : undefined,
      type: previous.analysisType === 'lite' ? 'lite' : 'full',
      charged:
        previous.pipelineVersion === deps.config.pipelineVersion &&
        !stemsPurged &&
        !analysisStalled(toAnalysis(detail)),
      idempotencyKey: () => analysisKey([userId, 'rerun', previous.id, request]),
    })
  }),
}
