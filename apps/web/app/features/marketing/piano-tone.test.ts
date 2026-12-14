import { describe, expect, it } from 'vitest'
import { noteHz, noteSeconds, RENDER_RATE, renderPianoNote } from './piano-tone'

/** The level of one frequency in a stretch of samples (Goertzel). */
function levelAt(samples: Float32Array, hz: number, from: number, to: number): number {
  const turn = 2 * Math.cos((2 * Math.PI * hz) / RENDER_RATE)
  let previous = 0
  let before = 0
  for (let i = from; i < to; i++) {
    const next = (samples[i] as number) + turn * previous - before
    before = previous
    previous = next
  }
  return Math.sqrt(previous * previous + before * before - turn * previous * before) / (to - from)
}

const rms = (samples: Float32Array, from: number, to: number) => {
  let sum = 0
  for (let i = from; i < to; i++) sum += (samples[i] as number) ** 2
  return Math.sqrt(sum / (to - from))
}

describe('renderPianoNote', () => {
  it.each([21, 45, 60, 69, 84, 108])('key %i is a finite note that peaks at 0.9', (midi) => {
    const note = renderPianoNote(midi)
    expect(note).toHaveLength(Math.floor(noteSeconds(midi) * RENDER_RATE))
    let peak = 0
    for (const sample of note) {
      expect(Number.isFinite(sample)).toBe(true)
      peak = Math.max(peak, Math.abs(sample))
    }
    expect(peak).toBeCloseTo(0.9, 5)
  })

  it.each([45, 57, 69, 81])('key %i sounds at its own pitch, not a neighbour', (midi) => {
    const note = renderPianoNote(midi)
    const to = Math.floor(RENDER_RATE * 0.5)
    const own = levelAt(note, noteHz(midi), 0, to)
    expect(own).toBeGreaterThan(8 * levelAt(note, noteHz(midi - 1), 0, to))
    expect(own).toBeGreaterThan(8 * levelAt(note, noteHz(midi + 1), 0, to))
  })

  it('has partials above the fundamental, stretched sharp of the harmonics', () => {
    const note = renderPianoNote(48)
    const to = Math.floor(RENDER_RATE * 0.4)
    const f0 = noteHz(48)
    expect(levelAt(note, 2 * f0, 0, to)).toBeGreaterThan(0.2 * levelAt(note, f0, 0, to))
    // The tenth partial of a stiff string is sharp of ten times the fundamental.
    const stretched = 10 * f0 * Math.sqrt(1 + 0.0001 * 100)
    expect(levelAt(note, stretched, 0, to)).toBeGreaterThan(levelAt(note, 10 * f0, 0, to))
  })

  it('dies away, and ends in silence', () => {
    const note = renderPianoNote(60)
    const quarter = Math.floor(note.length / 4)
    // Middle C sustains for seconds: by its last quarter it is under a quarter of where it began.
    expect(rms(note, note.length - quarter, note.length)).toBeLessThan(0.25 * rms(note, 0, quarter))
    expect(Math.abs(note.at(-1) as number)).toBeLessThan(0.001)
  })

  it('rings longer in the bass than in the treble', () => {
    expect(noteSeconds(21)).toBeGreaterThan(noteSeconds(60))
    expect(noteSeconds(60)).toBeGreaterThan(noteSeconds(108))
    const half = Math.floor(RENDER_RATE * 0.5)
    const left = (midi: number) => {
      const note = renderPianoNote(midi)
      return rms(note, half, 2 * half) / rms(note, 0, half)
    }
    expect(left(33)).toBeGreaterThan(left(96))
  })

  it('gives the same samples for the same key every time', () => {
    expect(renderPianoNote(64)).toEqual(renderPianoNote(64))
  })
})
