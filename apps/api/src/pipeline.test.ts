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
  instrument: Analysis['requestedInstrument'],
  drums = false,
  type: 'full' | 'lite' = 'full',
) =>
  planAnalysis({
    userId: 'usr_test',
    analysis: analysis(instrument),
    type,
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
      stems: expect.stringMatching(/stems\.json$/),
    })
    expect(notes?.dependsOn).toEqual(['decode'])
    expect(notes?.softDependsOn).toEqual(['stem_post'])
    const finalize = jobs.at(-1)
    expect(io(finalize).inputs['notes.piano']).toBe(io(notes).outputs.notes)
    expect(Object.keys(io(finalize).outputs)).toEqual(['summary', 'sections'])
  })

  it('gives drums no notes stage while v1.drums is off', () => {
    expect(plan('drums').map((j) => j.name)).not.toContain('notes.drums')
    expect(plan('guitar', true).map((j) => j.name)).not.toContain('notes.drums')
  })

  it('transcribes drums with v1.drums, reading the beats for the crash/ride default', () => {
    const jobs = plan('drums', true)
    const notes = jobs.find((j) => j.name === 'notes.drums')
    expect(io(notes).inputs).toMatchObject({
      separation: expect.stringMatching(/separation\.json$/),
      beats: expect.stringMatching(/beats\.json$/),
    })
    expect(notes?.dependsOn).toEqual(['decode'])
    expect(notes?.softDependsOn).toEqual(['stem_post', 'beats'])
    const finalize = jobs.at(-1)
    expect(io(finalize).inputs['notes.drums']).toBe(io(notes).outputs.notes)
    expect(Object.keys(io(finalize).outputs)).toEqual(['summary', 'sections'])
  })

  it('schedules sections on the mixture and beats, ordered after separation, soft for finalize', () => {
    const jobs = plan('guitar')
    const sections = jobs.find((j) => j.name === 'sections')
    expect(sections).toMatchObject({ kind: 'sections', runner: 'python' })
    expect(io(sections).inputs).toEqual({
      source: 'u/usr_test/raw/up1/song.mp3',
      probe: expect.stringMatching(/probe\.json$/),
      beats: expect.stringMatching(/beats\.json$/),
    })
    expect(sections?.dependsOn).toEqual(['decode', 'beats'])
    expect(sections?.softDependsOn).toEqual(['stem_post'])
    // One attempt: finalize has a fallback, so a timeout isn't worth a retry's wait.
    expect(
      jobs.filter((j) => j.maxAttempts !== undefined).map((j) => [j.name, j.maxAttempts]),
    ).toEqual([['sections', 1]])
    const finalize = jobs.at(-1)
    expect(finalize?.softDependsOn).toContain('sections')
    expect(finalize?.dependsOn).toEqual([])
    // finalize reads the stage's artefact and writes the fallback to the same key if it is missing.
    const { sections: input } = io(finalize).inputs
    expect(input).toBe(io(sections).outputs.sections)
    expect(io(finalize).outputs.sections).toBe(io(sections).outputs.sections)
  })

  it('runs no allin1 job in Lite, where finalize writes the fallback sections', () => {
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
      analysis: analysis('drums'),
      type: 'full',
      source: { rawKey: 'u/usr_test/raw/up1/song.mp3' },
      reuse: { analysisId: 'x', probe, beats },
      priority: 0,
      flags: { 'v1.drums': true },
    }).jobs
    const notes = jobs.find((j) => j.name === 'notes.drums')
    expect(io(notes).inputs).toMatchObject({ beats: beats.objectKey })
    expect(notes?.softDependsOn).toEqual(['stem_post'])
  })
})
