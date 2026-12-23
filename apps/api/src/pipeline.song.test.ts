import type { Analysis } from '@splitune/db'
import { describe, expect, it } from 'vitest'
import { type PlanOptions, planAnalysis } from './pipeline.ts'

// Song-level plans (29 §3.1): every Full analysis.
const analysis: Analysis = {
  id: '0192f6c4-8b00-7a00-8000-0000000000aa',
  userId: 'usr_test',
  songId: '0192f6c4-8b00-7a00-8000-0000000000bb',
  version: 1,
  pipelineVersion: 'test',
  configProfile: 'personal',
  requestedInstrument: null,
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
}

type Payload = {
  inputs: Record<string, string>
  outputs: { notes?: string } & Record<string, string>
  params: { instruments?: string[] } & Record<string, unknown>
}
const io = (job: { payload: Record<string, unknown> } | undefined) => job?.payload as Payload

const RAW = { rawKey: 'u/usr_test/raw/up1/song.mp3' }
const songPlan = (part: NonNullable<PlanOptions['part']>, drums = true) =>
  planAnalysis({
    userId: 'usr_test',
    analysis,
    type: 'full',
    part,
    source: RAW,
    priority: 3,
    flags: { 'v1.drums': drums },
  }).jobs

describe('planAnalysis, song-level', () => {
  it('separates once without a target and transcribes every part', () => {
    const jobs = songPlan('bass')
    expect(jobs.map((j) => j.name)).toEqual([
      'decode',
      'beats',
      'separate',
      'stem_post',
      'chords',
      'notes.bass',
      'notes.guitar',
      'notes.piano',
      'notes.drums',
      'notes.vocals',
      'finalize',
    ])
    const separate = jobs.find((j) => j.name === 'separate')
    expect(io(separate).params).toEqual({ scope: 'song', part: 'bass' })
    expect(io(jobs.find((j) => j.name === 'stem_post')).params).toEqual({})
  })

  it('reads the raw stems for the notes, and gives only the current part the mixture fallback', () => {
    const jobs = songPlan('bass')
    const notes = jobs.filter((j) => j.name.startsWith('notes.'))
    for (const job of notes) {
      const drums = job.name === 'notes.drums'
      expect(job.dependsOn).toEqual(['decode'])
      expect(job.softDependsOn).toEqual(drums ? ['separate', 'beats'] : ['separate'])
      expect(Object.keys(io(job).inputs)).toEqual(
        drums ? ['source', 'probe', 'separation', 'beats'] : ['source', 'probe', 'separation'],
      )
      expect(io(job).outputs).toEqual({
        notes: expect.stringMatching(new RegExp(`/${job.name.replace('.', '\\.')}\\.json$`)),
      })
      expect(io(job).params).toEqual({ required: job.name === 'notes.bass' })
      // Nothing is shown before the whole analysis ends: no part runs ahead of the others.
      expect(job.priority).toBe(3)
    }
  })

  it('finalizes every planned part, the current one first', () => {
    const jobs = songPlan('piano')
    const finalize = jobs.at(-1)
    expect(io(finalize).params).toEqual({
      instruments: ['piano', 'guitar', 'bass', 'drums', 'vocals'],
      profile: 'full',
      scope: 'song',
    })
    expect(Object.keys(io(finalize).inputs)).toEqual([
      'beats',
      'chords',
      'stems',
      'notes.piano',
      'notes.guitar',
      'notes.bass',
      'notes.drums',
      'notes.vocals',
    ])
    for (const job of jobs.filter((j) => j.name.startsWith('notes.'))) {
      expect(io(finalize).inputs[job.name]).toBe(io(job).outputs.notes)
    }
    expect(Object.keys(io(finalize).outputs)).toEqual(['summary', 'sections'])
    expect(finalize?.softDependsOn).toEqual(jobs.slice(0, -1).map((j) => j.name))
    expect(finalize?.dependsOn).toEqual([])
  })

  it('leaves drums out while v1.drums is off, unless they are the current part', () => {
    expect(songPlan('guitar', false).map((j) => j.name)).not.toContain('notes.drums')
    expect(io(songPlan('guitar', false).at(-1)).params.instruments).toEqual([
      'guitar',
      'bass',
      'piano',
      'vocals',
    ])
    // The current part is always summarized.
    const drums = songPlan('drums', false)
    expect(drums.map((j) => j.name)).not.toContain('notes.drums')
    expect(io(drums.at(-1)).params.instruments).toEqual([
      'drums',
      'guitar',
      'bass',
      'piano',
      'vocals',
    ])
    expect(io(songPlan('other').at(-1)).params.instruments).toEqual([
      'other',
      'guitar',
      'bass',
      'piano',
      'drums',
      'vocals',
    ])
  })

  it('keeps Lite as it is and refuses a song-level plan without the current part', () => {
    const lite = planAnalysis({
      userId: 'usr_test',
      analysis,
      type: 'lite',
      part: 'vocals',
      source: RAW,
      priority: 3,
    }).jobs
    expect(lite.map((j) => j.name)).toEqual(['decode', 'beats', 'chords', 'finalize'])
    expect(io(lite.at(-1)).params).toEqual({ instruments: ['vocals'], profile: 'lite' })
    expect(() =>
      planAnalysis({
        userId: 'usr_test',
        analysis,
        type: 'full',
        source: RAW,
        priority: 3,
      }),
    ).toThrow(/no instrument/)
  })
})
