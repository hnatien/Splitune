import { describe, expect, it } from 'vitest'
import {
  EXTRA,
  extremes,
  PARTS,
  range,
  score,
  setsOf,
  TOTAL_RECORDINGS,
  TOTAL_SETS,
  tenths,
} from './benchmarks-data'

describe('benchmarks data', () => {
  it('holds a share between 0 and 1 for every figure', () => {
    for (const part of PARTS) {
      for (const set of setsOf(part)) {
        for (const value of [set.f1, set.precision, set.recall, set.before ?? 0]) {
          expect(value, `${part}.${set.id}`).toBeGreaterThanOrEqual(0)
          expect(value, `${part}.${set.id}`).toBeLessThanOrEqual(1)
        }
        expect(set.recordings, `${part}.${set.id}`).toBeGreaterThan(0)
      }
    }
  })

  it('names each test set of a part once and lists them from best to worst', () => {
    for (const part of PARTS) {
      const sets = setsOf(part)
      expect(new Set(sets.map((set) => set.id)).size, part).toBe(sets.length)
      expect(
        sets.map((set) => set.f1),
        part,
      ).toEqual(sets.map((set) => set.f1).sort((a, b) => b - a))
    }
  })

  it('gives the ranges the reports give', () => {
    expect(PARTS.map((part) => range(part))).toEqual([
      { low: 60, high: 89 },
      { low: 80, high: 95 },
      { low: 86, high: 97 },
      { low: 77, high: 96 },
      { low: 61, high: 64 },
    ])
    expect([TOTAL_SETS, TOTAL_RECORDINGS]).toEqual([17, 217])
  })

  it('rounds no score from the very edge of two whole numbers', () => {
    // A figure copied at three decimals can sit on x.5 only by rounding: such a score would be
    // shown a point off, so it is stored with the fourth decimal instead.
    const figures = PARTS.flatMap((part) =>
      setsOf(part).flatMap((set) => [set.f1, set.precision, set.recall, set.before ?? 0]),
    )
    for (const value of [...figures, ...EXTRA.guitar.tab]) {
      expect(Math.abs((value * 100) % 1) - 0.5, String(value)).not.toBeCloseTo(0, 6)
      expect(score(value)).toBe(Math.round(value * 100))
    }
  })

  it('backs what the overview says in words', () => {
    // benchmarks.overview_caption: piano's weakest set is above every other part's weakest,
    // guitar's sets differ the most (from the amp set to the acoustic one), and both vocal sets are
    // under every piano, bass and drum set.
    expect(extremes()).toEqual({ widest: 'guitar', steadiest: 'piano' })
    expect([setsOf('guitar').at(-1)?.id, setsOf('guitar')[0]?.id]).toEqual(['techs', 'guitarset'])
    for (const part of ['piano', 'bass', 'drums'] as const) {
      expect(range('vocals').high, part).toBeLessThan(range(part).low)
    }
  })

  it('shows the piano figures on the edge of two whole numbers as the report gives them', () => {
    const { sure, probably, unsure, staff } = EXTRA.piano
    expect([sure, probably, unsure, staff].map(tenths)).toEqual(['96.5', '69.5', '40.5', '88.1'])
  })
})
