import type { Analysis, ReusableStages } from '@splitune/db'
import { describe, expect, it } from 'vitest'
import { planAnalysis } from './pipeline.ts'

// The stage graph per instrument (POST /v1/analyses itself is covered in test/analyses.test.ts).
const analysis = (requestedInstrument: Analysis['requestedInstrument']): Analysis => ({
  id: '0192f6c4-8b00-7a00-8000-0000000000aa',
  userId: 'usr_test',
  songId: '0192f6c4-8b00-7a00-8000-0000000000bb',
  version: 1,
  pipelineVersion: 'test',
  configProfile: 'personal',
  requestedInstrument,
  analysisType: 'full',
  status: 'queued',
  progress: 0,
  idempotencyKey: 'k',
  workflowRunId: null,
  baseAnalysisId: null,
  costUsdEstimate: null,
  recommendedView: null,
  partViews: null,
  createdAt: new Date('2026-10-23T00:00:00Z'),
  finishedAt: null,
})

// The StageRequest fields these tests read.
type Payload = {
  inputs: Record<string, string>
  outputs: { notes?: string; summary?: string; sections?: string }
}
const io = (job: { payload: Record<string, unknown> } | undefined) => job?.payload as Payload

const plan = (
  instrument: NonNullable<Analysis['requestedInstrument']>,
  drums = false,
  type: 'full' | 'lite' = 'full',
) =>
  planAnalysis({
    userId: 'usr_test',
    analysis: analysis(type === 'lite' ? instrument : null),
    type,
    part: instrument,
    source: { rawKey: 'u/usr_test/raw/up1/song.mp3' },
    priority: 0,
    flags: { 'v1.drums': drums },
  }).jobs

describe('planAnalysis', () => {
  it('transcribes piano notes from its stem and finalizes them without a tab', () => {
    const jobs = plan('piano')
    const notes = jobs.find((j) => j.name === 'notes.piano')
    expect(io(notes).inputs).toMatchObject({
      separation: expect.stringMatching(/separation\.json$/),
    })
    expect(notes?.dependsOn).toEqual(['decode'])
    expect(notes?.softDependsOn).toEqual(['separate'])
    const finalize = jobs.at(-1)
    expect(io(finalize).inputs['notes.piano']).toBe(io(notes).outputs.notes)
    expect(Object.keys(io(finalize).outputs)).toEqual(['summary', 'sections'])
  })

  it('plans no sections job: finalize writes the fallback until the app shows sections', () => {
    const jobs = plan('guitar')
    expect(jobs.map((j) => j.name)).not.toContain('sections')
    expect(Object.keys(io(jobs.at(-1)).inputs)).not.toContain('sections')
    expect(io(jobs.at(-1)).outputs.sections).toMatch(/sections\.json$/)
  })

  it('gives drums no notes stage while v1.drums is off', () => {
    expect(plan('drums').map((j) => j.name)).not.toContain('notes.drums')
    expect(plan('guitar').map((j) => j.name)).not.toContain('notes.drums')
  })

  it('transcribes drums with v1.drums, reading the beats for the crash/ride default', () => {
    const jobs = plan('drums', true)
    const notes = jobs.find((j) => j.name === 'notes.drums')
    expect(io(notes).inputs).toMatchObject({
      separation: expect.stringMatching(/separation\.json$/),
      beats: expect.stringMatching(/beats\.json$/),
    })
    expect(notes?.dependsOn).toEqual(['decode'])
    expect(notes?.softDependsOn).toEqual(['separate', 'beats'])
    const finalize = jobs.at(-1)
    expect(io(finalize).inputs['notes.drums']).toBe(io(notes).outputs.notes)
    expect(Object.keys(io(finalize).outputs)).toEqual(['summary', 'sections'])
  })

  it('plans Lite as beats and chords on the mixture', () => {
    const jobs = plan('bass', false, 'lite')
    expect(jobs.map((j) => j.name)).toEqual(['decode', 'beats', 'chords', 'finalize'])
    const finalize = jobs.at(-1)
    expect(Object.keys(io(finalize).inputs)).not.toContain('sections')
    expect(io(finalize).outputs.sections).toMatch(/sections\.json$/)
  })

  it('drops edges to reused stages, which have no job', () => {
    // planAnalysis reads id, kind, version and objectKey of a reused artefact.
    const artefact = (kind: string) =>
      ({
        id: `${kind}1`,
        kind,
        version: 1,
        objectKey: `u/usr_test/a/x/v1/${kind}.json`,
      }) as ReusableStages['beats']
    const beats = artefact('beats')
    const probe = artefact('probe')
    const jobs = planAnalysis({
      userId: 'usr_test',
      analysis: analysis(null),
      type: 'full',
      part: 'drums',
      source: { rawKey: 'u/usr_test/raw/up1/song.mp3' },
      reuse: { analysisId: 'x', probe, beats },
      priority: 0,
      flags: { 'v1.drums': true },
    }).jobs
    const notes = jobs.find((j) => j.name === 'notes.drums')
    expect(io(notes).inputs).toMatchObject({ beats: beats.objectKey })
    expect(notes?.softDependsOn).toEqual(['separate'])
  })
})
