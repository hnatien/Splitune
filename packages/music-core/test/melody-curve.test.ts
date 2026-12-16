import { describe, expect, it } from 'vitest'
import { melodyCurve } from '../src/index.ts'
import { makeNotes } from './helpers.ts'

const withTrack = (hz: number[], voicing: number[], params: Record<string, unknown> = {}) => ({
  ...makeNotes([], 'vocals'),
  params,
  f0: { hop_s: 0.01, hz, voicing_prob: voicing },
})

describe('melodyCurve', () => {
  it('has no curve for notes without a pitch track', () => {
    expect(melodyCurve(makeNotes([], 'vocals'))).toBeNull()
    expect(melodyCurve(withTrack([], []))).toBeNull()
  })

  it('gives the pitch in fractional semitones where the voice is there', () => {
    const hz = Array.from({ length: 10 }, () => 440)
    hz[4] = 440 * 2 ** (0.5 / 12)
    const curve = melodyCurve(
      withTrack(
        hz,
        hz.map(() => 0.9),
      ),
    )
    expect(curve?.hop).toBe(0.01)
    expect(curve?.pitch[0]).toBeCloseTo(69, 5)
    expect(curve?.pitch[4]).toBeCloseTo(69.5, 5)
    expect(Array.from(curve?.sure ?? [])).toEqual(hz.map(() => 1))
  })

  it('draws frames from the lower threshold and marks them sure from the upper', () => {
    const voicing = [0.1, 0.35, 0.35, 0.35, 0.35, 0.35, 0.6, 0.6, 0.6, 0.6, 0.6, 0.2]
    const curve = melodyCurve(
      withTrack(
        voicing.map(() => 220),
        voicing,
      ),
    )
    expect(Array.from(curve?.pitch ?? []).map((p) => p > 0)).toEqual(voicing.map((v) => v >= 0.3))
    expect(Array.from(curve?.sure ?? [])).toEqual(voicing.map((v) => (v >= 0.5 ? 1 : 0)))
  })

  it("reads the thresholds the analysis used from the notes' params", () => {
    const voicing = Array.from({ length: 8 }, () => 0.45)
    const track = withTrack(
      voicing.map(() => 220),
      voicing,
      { voicing_off: 0.2, voicing_on: 0.4 },
    )
    expect(Array.from(melodyCurve(track)?.sure ?? [])).toEqual(voicing.map(() => 1))
    const strict = withTrack(
      voicing.map(() => 220),
      voicing,
      { voicing_off: 0.5, voicing_on: 0.6 },
    )
    expect(Array.from(melodyCurve(strict)?.pitch ?? [])).toEqual(voicing.map(() => 0))
  })

  it('drops flicker shorter than 50 ms and pitches no voice can sing', () => {
    const voicing = [0, 0.9, 0.9, 0, 0, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0]
    const hz = voicing.map((_, i) => (i === 8 ? 30 : 220))
    const curve = melodyCurve(withTrack(hz, voicing))
    // Frames 1-2 are a 20 ms blip; frame 8 is below any voice, which leaves 5-7 (30 ms) and
    // 9-10 (20 ms) too short to keep.
    expect(Array.from(curve?.pitch ?? []).some((p) => p > 0)).toBe(false)
    const long = melodyCurve(
      withTrack(
        voicing.map(() => 220),
        [0, ...voicing.slice(5), 0.9, 0.9],
      ),
    )
    expect(Array.from(long?.pitch ?? []).filter((p) => p > 0).length).toBe(6)
  })
})
