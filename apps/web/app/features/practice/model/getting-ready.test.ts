import { describe, expect, it } from 'vitest'
import {
  currentStage,
  etaMinutes,
  oneInBand,
  overallProgress,
  remaining,
  waitingRows,
} from './getting-ready'

const timings = [
  { stage: 'decode', median_s: 10 },
  { stage: 'beats', median_s: 20 },
  { stage: 'tag', median_s: 10 },
  { stage: 'separate', median_s: 120 },
  { stage: 'stem_post', median_s: 15 },
  { stage: 'chords', median_s: 30 },
  { stage: 'notes.guitar', median_s: 60 },
  { stage: 'finalize', median_s: 10 },
]

const analysis = (statuses: Record<string, string>) => ({
  status: 'running',
  stages: Object.fromEntries(
    Object.entries(statuses).map(([stage, status]) => [stage, { status }]),
  ),
})

// Four stages done, separation running, three waiting.
const midway = analysis({
  finalize: 'pending',
  'notes.guitar': 'pending',
  chords: 'pending',
  stem_post: 'pending',
  separate: 'running',
  tag: 'done',
  beats: 'done',
  decode: 'done',
})

describe('The waiting screen (27 §3.7.3)', () => {
  it('counts every unfinished stage at its typical time, so the ETA moves only when one finishes', () => {
    expect(remaining(midway, timings)).toBe(120 + 15 + 30 + 60 + 10)
    // Up to a stage: what unlocks the mixer.
    expect(remaining(midway, timings, 'stem_post')).toBe(135)
    // Finished stages need nothing more.
    expect(remaining(midway, timings, 'beats')).toBe(0)
  })

  it('hides the ETA while a remaining stage has no timing yet', () => {
    expect(
      remaining(
        midway,
        timings.filter((t) => t.stage !== 'chords'),
      ),
    ).toBeUndefined()
    // Stages before it can still be estimated.
    expect(
      remaining(
        midway,
        timings.filter((t) => t.stage !== 'chords'),
        'stem_post',
      ),
    ).toBe(135)
  })

  it('says one number for short waits and a padded range for longer ones', () => {
    expect(etaMinutes(undefined)).toBeUndefined()
    expect(etaMinutes(0)).toBeUndefined()
    expect(etaMinutes(40)).toBe('1')
    expect(etaMinutes(130)).toBe('3')
    expect(etaMinutes(235)).toBe('3–5')
  })

  it('weights progress by typical times and never shows 100 before the end', () => {
    // 40 s of 275 s done.
    expect(overallProgress(midway, timings)).toBe(14)
    const almost = analysis({
      ...Object.fromEntries(timings.map((t) => [t.stage, 'done'])),
      finalize: 'running',
    })
    expect(overallProgress(almost, timings)).toBe(96)
    const done = analysis(Object.fromEntries(timings.map((t) => [t.stage, 'done'])))
    expect(overallProgress(done, timings)).toBe(100)
    // A huge last stage still can't read 100 % until it finishes.
    expect(
      overallProgress(almost, [...timings, { stage: 'finalize', median_s: 0.001 }]),
    ).toBeLessThan(100)
  })

  it('names the stage being worked on', () => {
    expect(currentStage(midway)).toBe('separate')
  })

  it('lists the steps in order, a part-level run stage by stage', () => {
    expect(waitingRows(midway).map((row) => [row.id, row.status])).toEqual([
      ['decode', 'done'],
      ['beats', 'done'],
      ['tag', 'done'],
      ['separate', 'running'],
      ['stem_post', 'queued'],
      ['chords', 'queued'],
      ['notes', 'queued'],
      ['finalize', 'queued'],
    ])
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
