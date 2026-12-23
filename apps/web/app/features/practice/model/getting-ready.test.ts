import { describe, expect, it } from 'vitest'
import { oneInBand, waitingRows } from './getting-ready'

const analysis = (statuses: Record<string, string>) => ({
  status: 'running',
  stages: Object.fromEntries(
    Object.entries(statuses).map(([stage, status]) => [stage, { status }]),
  ),
})

// Two stages done, separation running, four waiting.
const midway = analysis({
  finalize: 'pending',
  'notes.guitar': 'pending',
  chords: 'pending',
  stem_post: 'pending',
  separate: 'running',
  beats: 'done',
  decode: 'done',
})

describe('The waiting screen (27 §3.7.3)', () => {
  it('lists the steps in order, a part-level run stage by stage', () => {
    expect(waitingRows(midway).map((row) => [row.id, row.status])).toEqual([
      ['decode', 'done'],
      ['beats', 'done'],
      ['separate', 'running'],
      ['stem_post', 'queued'],
      ['chords', 'queued'],
      ['notes', 'queued'],
      ['finalize', 'queued'],
    ])
  })

  it('leaves out the stages the pipeline no longer plans', () => {
    const older = analysis({ decode: 'done', tag: 'done', sections: 'failed', finalize: 'done' })
    expect(waitingRows(older).map((row) => row.id)).toEqual(['decode', 'finalize'])
  })

  it("shows every part's transcription as one row, running until the last has finished", () => {
    const song = (notes: Record<string, string>) =>
      analysis({ decode: 'done', separate: 'done', chords: 'done', ...notes, finalize: 'pending' })
    const row = (notes: Record<string, string>) =>
      waitingRows(song(notes)).find((r) => r.id === 'notes')
    expect(waitingRows(song({ 'notes.guitar': 'pending', 'notes.bass': 'pending' }))).toHaveLength(
      5,
    )
    expect(row({ 'notes.guitar': 'pending', 'notes.bass': 'pending' })).toMatchObject({
      status: 'queued',
      done: 0,
      total: 2,
    })
    expect(row({ 'notes.guitar': 'running', 'notes.bass': 'pending' })?.status).toBe('running')
    // Between two parts nothing is running, but the row is not waiting any more.
    expect(row({ 'notes.guitar': 'done', 'notes.bass': 'pending' })).toMatchObject({
      status: 'running',
      done: 1,
    })
    // A part that isn't in the song is skipped: it counts as finished, never as a failure.
    expect(row({ 'notes.guitar': 'done', 'notes.piano': 'skipped' })).toMatchObject({
      status: 'done',
      done: 2,
      total: 2,
    })
    expect(row({ 'notes.guitar': 'done', 'notes.bass': 'failed' })?.status).toBe('failed')
  })

  it('rounds frequencies to 1 in 2 / 3 / 4 / 5 / 10 / 20 (27 §5.3)', () => {
    expect(oneInBand(0)).toBeUndefined()
    expect(oneInBand(0.5)).toBe(2)
    expect(oneInBand(0.3)).toBe(3)
    expect(oneInBand(1 / 8)).toBe(10)
    expect(oneInBand(0.12)).toBe(10)
    expect(oneInBand(0.01)).toBe(20)
  })
})
