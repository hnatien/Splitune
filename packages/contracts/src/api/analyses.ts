import { z } from 'zod'
import { Instrument } from '../analysis/common.ts'
import { StageState } from '../analysis/manifest.ts'
import { ArtefactIndexEntry } from './artefacts.ts'

// What the client asks for (23-plans-free-and-paid.md §2); a Free user's first full request is
// recorded as the Welcome analysis.
export const AnalysisType = z.enum(['full', 'lite'])
export const AnalysisKind = z.enum(['welcome', 'full', 'lite'])
export const AnalysisStatus = z.enum([
  'queued',
  'running',
  'done',
  'partial',
  'failed',
  'cancelled',
])

// A Full analysis is song-level (29 §5): it works out every part, so `instrument` doesn't scope
// it and may be left out (the song's current part then stands in where one is needed: the
// mixture fallback, the order of the summary, a Lite analysis' instrument).
export const CreateAnalysisInput = z.object({
  song_id: z.uuid(),
  instrument: Instrument.optional(),
  type: AnalysisType,
})

export const AnalysisAccepted = z.object({ analysis_id: z.uuid(), status: AnalysisStatus })

export const Analysis = z.object({
  id: z.uuid(),
  song_id: z.uuid(),
  version: z.number().int().positive(),
  type: AnalysisKind,
  // null: a song-level analysis (every part, 29); an instrument: a part-level one (Lite, or a
  // Full analysis made before song-level analysis).
  requested_instrument: Instrument.nullable(),
  status: AnalysisStatus,
  progress: z.number().min(0).max(1),
  pipeline_version: z.string(),
  stages: z.record(z.string(), StageState),
  // The runner a runnable job of a queued or running analysis is waiting for, because none of its
  // workers has a fresh heartbeat (25 §5); absent otherwise.
  waiting_for: z.enum(['python', 'node']).optional(),
  artefacts: z.array(ArtefactIndexEntry),
  created_at: z.iso.datetime(),
  finished_at: z.iso.datetime().nullable(),
})
