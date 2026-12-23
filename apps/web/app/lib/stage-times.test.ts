import { describe, expect, it } from 'vitest'
import {
  currentStage,
  etaMinutes,
  orderedStages,
  overallProgress,
  remainingSeconds,
  typicalSeconds,
} from './stage-times'

const timings = [
  { stage: 'decode', median_s: 10 },
  { stage: 'beats', median_s: 20 },
  { stage: 'separate', median_s: 120 },
  { stage: 'stem_post', median_s: 15 },
  { stage: 'chords', median_s: 30 },
  { stage: 'notes.guitar', median_s: 60 },
  { stage: 'finalize', median_s: 10 },
]
const without = (stage: string) => timings.filter((t) => t.stage !== stage)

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

describe('time left (13 §4, 27 §3.7.3)', () => {
  it('counts every unfinished stage in full, and work that overlaps once', () => {
    // The stems are prepared (15) beside the chords and notes (30 + 60).
    expect(remainingSeconds(midway, timings)).toBe(120 + 30 + 60 + 10)
    // Long enough, the stems are what the end waits for.
    expect(
      remainingSeconds(midway, [...without('stem_post'), { stage: 'stem_post', median_s: 200 }]),
    ).toBe(120 + 200 + 10)
    expect(remainingSeconds(analysis({ decode: 'done', finalize: 'done' }), timings)).toBe(0)
  })

  it('runs the stages that need a model one after another', () => {
    const start = analysis({ decode: 'pending', beats: 'pending', separate: 'pending' })
    expect(remainingSeconds(start, timings)).toBe(10 + 20 + 120)
  })

  it('takes the length of the song into account where its pace is known', () => {
    const paced = [
      ...without('separate'),
      { stage: 'separate', median_s: 120, seconds_per_minute: 30 },
    ]
    expect(typicalSeconds('separate', paced, 600)).toBe(300)
    expect(remainingSeconds(midway, paced, 600)).toBe(300 + 30 + 60 + 10)
    // Before the length is known, the usual time.
    expect(typicalSeconds('separate', paced, null)).toBe(120)
    expect(typicalSeconds('separate', timings, 600)).toBe(120)
  })

  it('has no answer while a remaining stage has no timing', () => {
    expect(remainingSeconds(midway, without('chords'))).toBeUndefined()
    expect(remainingSeconds(midway, without('beats'))).toBe(220)
  })

  it('ignores the stages the pipeline no longer plans', () => {
    const older = analysis({ tag: 'running', separate: 'pending', sections: 'pending' })
    expect(orderedStages(older).map(([stage]) => stage)).toEqual(['separate'])
    expect(currentStage(older)).toBe('separate')
    expect(remainingSeconds(older, timings)).toBe(120)
    expect(overallProgress(analysis({ decode: 'done', sections: 'failed' }), timings)).toBe(100)
  })

  it('says one number for short waits and a padded range for longer ones', () => {
    expect(etaMinutes(undefined)).toBeUndefined()
    expect(etaMinutes(0)).toBeUndefined()
    expect(etaMinutes(40)).toBe('1')
    expect(etaMinutes(130)).toBe('3')
    expect(etaMinutes(235)).toBe('3–5')
  })
})

describe('progress', () => {
  it('weights stages by their typical times and never shows 100 before the end', () => {
    // 30 s of 265 s done.
    expect(overallProgress(midway, timings)).toBe(11)
    const almost = analysis({
      ...Object.fromEntries(timings.map((t) => [t.stage, 'done'])),
      finalize: 'running',
    })
    expect(overallProgress(almost, timings)).toBe(96)
    // A last stage of no weight still can't read 100 % until it finishes.
    expect(
      overallProgress(almost, [...without('finalize'), { stage: 'finalize', median_s: 0.001 }]),
    ).toBeLessThan(100)
    const done = analysis(Object.fromEntries(timings.map((t) => [t.stage, 'done'])))
    expect(overallProgress(done, timings)).toBe(100)
  })

  it('names the stage being worked on', () => {
    expect(currentStage(midway)).toBe('separate')
  })
})
