import { createHash } from 'node:crypto'
import {
  type AnalysisType,
  type FlagKey,
  INSTRUMENTS,
  type Instrument,
  instrumentProfile,
  type JobEvent,
  type NotesStage,
} from '@splitune/contracts'
import type { Analysis, AnalysisPlan, PlannedJob, ReusableStages } from '@splitune/db'
import { artefactKey, rawUploadKey, rawVideoKey, renderKey } from '@splitune/storage'
import type { z } from 'zod'

// Stage graphs of an analysis (01 §3, 06 §2, 23 §2) as jobs for the Postgres queue. Payloads are
// StageRequests in the shapes services/ml expects (`devtools.stage_request`); edges follow
// packages/db README "Analysis graphs": hard where a stage can't run without its input, soft where
// it has a fallback, and finalize soft-depends on everything so it always decides the outcome.
//
//   full: [url_import →] decode → {beats, tag} → separate → stem_post → {chords, notes.<i>, sections}
//         → finalize
//   lite: [url_import →] decode → beats → chords (mixture) → finalize
//
// A full analysis is song-level when it requests no instrument (29 §3.1): `separate` runs without
// a target (`scope: song`, and the song's current part as `part`), every part with a notes stage
// gets `notes.<i>`, and finalize takes them all, the current part first. Only that part's notes
// stage is `required`: it alone transcribes the mixture when separation fails, the others end
// skipped. With a requested instrument the plan is part-level, as before song-level analysis: one
// target, one notes stage. Lite is always part-level.
//
// sections (allin1, 21 V3) reads the decoded mixture and snaps to the beats; its soft edge to
// stem_post only orders it after separation on the GPU slot. finalize may write `sections.json`
// itself: the music-core fallback ("Part A/B/C") when the stage failed, and always in Lite, which
// runs no allin1 job (owner decision, s41a). So sections never changes done / partial, and its job
// gets one attempt: a retried timeout would hold `analysis.done` back for a stage with a fallback.

type Event = z.infer<typeof JobEvent>
type InstrumentName = z.infer<typeof Instrument>

export const CONFIG_PROFILE = 'personal'

export interface DownloadRequest {
  importId: string
  video: boolean
}

export interface PlanOptions {
  userId: string
  analysis: Analysis
  type: z.infer<typeof AnalysisType>
  // The song's current part, which an analysis that requests no instrument (song-level) plans
  // around; a part-level plan doesn't read it.
  part?: InstrumentName
  // The audio to analyse: a raw object that exists, or a URL download that url_import makes first.
  source: { rawKey: string } | { download: DownloadRequest }
  // decode and beats of an earlier analysis of the song, reused instead of run again.
  reuse?: ReusableStages | undefined
  priority: number
  // Flag values: an instrument whose notes stage names a flag (drums: `v1.drums`) gets it only
  // while that flag is on.
  flags?: Partial<Record<FlagKey, boolean>>
}

const at = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')

// sha256 of the parts, newline-separated (03 "Keys": the analysis idempotency key).
export function analysisKey(parts: readonly string[]): string {
  return createHash('sha256').update(parts.join('\n')).digest('hex')
}

export function planAnalysis({
  userId,
  analysis,
  type,
  part,
  source,
  reuse,
  priority,
  flags = {},
}: PlanOptions): AnalysisPlan {
  const { id: analysisId, version } = analysis
  const songLevel = analysis.requestedInstrument === null && type === 'full'
  const instrument = analysis.requestedInstrument ?? part
  if (instrument === undefined) throw new Error('analysis plan: a song-level plan needs the part')
  // An instrument's notes stage in services/ml; without one it gets a chords-only summary.
  const notesStageOf = (i: InstrumentName): NotesStage | undefined => {
    const { notes } = instrumentProfile(i)
    return notes !== null && (notes.flag === undefined || flags[notes.flag]) ? notes : undefined
  }
  // What finalize summarizes: the one instrument, or the current part and then every other part
  // with a notes stage.
  const instruments: InstrumentName[] = songLevel
    ? [
        instrument,
        ...(Object.keys(INSTRUMENTS) as InstrumentName[]).filter(
          (i) => i !== instrument && notesStageOf(i) !== undefined,
        ),
      ]
    : [instrument]
  const key = (file: string) => artefactKey(userId, analysisId, version, file)
  const jobs: PlannedJob[] = []
  const add = (
    name: string,
    inputs: Record<string, string>,
    outputs: Record<string, string>,
    edges: { hard?: string[]; soft?: string[] } = {},
    params: Record<string, unknown> = {},
    maxAttempts?: number,
  ) => {
    jobs.push({
      name,
      kind: name,
      runner: name === 'finalize' ? 'node' : 'python',
      payload: { analysis_id: analysisId, user_id: userId, stage: name, inputs, outputs, params },
      dependsOn: (edges.hard ?? []).filter((dep) => jobs.some((j) => j.name === dep)),
      // Reused stages (decode, beats) have no job here: an edge to them is already met.
      softDependsOn: (edges.soft ?? []).filter((dep) => jobs.some((j) => j.name === dep)),
      priority,
      ...(maxAttempts === undefined ? {} : { maxAttempts }),
    })
  }

  let rawKey: string
  if ('download' in source) {
    const { importId, video } = source.download
    rawKey = rawUploadKey(userId, importId, 'download')
    add(
      'url_import',
      {},
      { source: rawKey, ...(video ? { video: rawVideoKey(userId, importId) } : {}) },
      {},
      { download_video: video },
    )
  } else {
    rawKey = source.rawKey
  }

  const events: Event[] = []
  let probe = key('probe.json')
  let beats = key('beats.json')
  if (reuse === undefined) {
    add('decode', { source: rawKey }, { probe }, { hard: ['url_import'] })
    add('beats', { source: rawKey, probe }, { beats }, { hard: ['decode'] })
  } else {
    probe = reuse.probe.objectKey
    beats = reuse.beats.objectKey
    for (const [stage, artefact] of [
      ['decode', reuse.probe],
      ['beats', reuse.beats],
    ] as const) {
      events.push({
        type: 'stage.completed',
        stage,
        artefact: { id: artefact.id, kind: artefact.kind, version: artefact.version },
        at: at(),
      })
    }
  }
  const audio = { source: rawKey, probe }

  const chords = key('chords.json')
  const sections = key('sections.json')
  const finalizeInputs = new Map([
    ['beats', beats],
    ['chords', chords],
  ])
  if (type === 'full') {
    const tags = key('tags.json')
    const separation = key('separation.json')
    const stems = key('stems.json')
    add('tag', audio, { tags }, { hard: ['decode'] })
    add(
      'separate',
      { ...audio, tags },
      { separation },
      { hard: ['decode'], soft: ['tag'] },
      // `part`: for rules that only run for the part the song is on (the piano keys fallback).
      songLevel ? { scope: 'song', part: instrument } : { instrument },
    )
    add(
      'stem_post',
      { ...audio, separation, tags },
      { stems, presence: key('presence.json') },
      { hard: ['decode', 'separate'], soft: ['tag'] },
    )
    add(
      'chords',
      { ...audio, beats, separation, stems },
      { chords },
      { hard: ['decode', 'beats'], soft: ['stem_post'] },
    )
    finalizeInputs.set('stems', stems)
    const reads = { separation, stems, beats }
    for (const i of instruments) {
      const notesStage = notesStageOf(i)
      if (notesStage === undefined) continue
      const notes = key(`notes.${i}.json`)
      const withBeats = notesStage.reads.includes('beats')
      add(
        `notes.${i}`,
        { ...audio, ...Object.fromEntries(notesStage.reads.map((r) => [r, reads[r]])) },
        { notes },
        { hard: ['decode'], soft: withBeats ? ['stem_post', 'beats'] : ['stem_post'] },
        songLevel ? { required: i === instrument } : {},
      )
      finalizeInputs.set(`notes.${i}`, notes)
    }
    add(
      'sections',
      { ...audio, beats },
      { sections },
      { hard: ['decode', 'beats'], soft: ['stem_post'] },
      {},
      1,
    )
    finalizeInputs.set('sections', sections)
  } else {
    add('chords', { ...audio, beats }, { chords }, { hard: ['decode', 'beats'] })
  }

  add(
    'finalize',
    Object.fromEntries(finalizeInputs),
    {
      summary: key('summary.json'),
      sections,
      ...Object.fromEntries(
        instruments
          .filter((i) => instrumentProfile(i).tab)
          .flatMap((i) => [
            [`tab.${i}`, key(`tab.${i}.json`)],
            [`render.${i}`, renderKey(userId, analysisId, version, i)],
          ]),
      ),
    },
    { soft: jobs.map((j) => j.name) },
    { instruments, profile: type, ...(songLevel ? { scope: 'song' } : {}) },
  )

  return {
    jobs,
    events,
    songStatus: 'download' in source ? 'importing' : 'analysing',
  }
}
