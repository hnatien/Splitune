import { noteHz, RENDER_RATE, renderPianoNote } from '../piano-tone'
import { BAND, DAMP_S, SONG_S, STEMS, type Stem, type Tone, toneKey } from './band'

// The band's sounds, made in the browser instead of downloaded: Home ships no audio file and
// fetches none (27 §3.1). Plucked strings are Karplus–Strong, the piano is piano-tone.ts, the
// voice is a sung "ah" built from its formants, and the drums are tuned noise. Pure arithmetic, so
// the same tone always gives the same samples and the waveforms can be measured from them.

type Samples = Float32Array<ArrayBuffer>

function seeded(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return (state / 2 ** 32) * 2 - 1
  }
}

const samplesFor = (seconds: number): Samples => new Float32Array(Math.floor(seconds * RENDER_RATE))
const at = (samples: Float32Array, i: number) => samples[i] ?? 0

/** To a peak of 0.9, with the last 40 ms run out to silence. */
function finish(out: Samples): Samples {
  const tail = Math.floor(0.04 * RENDER_RATE)
  let peak = 0
  for (let i = 0; i < out.length; i++) {
    if (i >= out.length - tail) out[i] = (at(out, i) * (out.length - i)) / tail
    peak = Math.max(peak, Math.abs(at(out, i)))
  }
  for (let i = 0; i < out.length; i++) out[i] = (at(out, i) * 0.9) / (peak || 1)
  return out
}

/** A one-pole low-pass over `samples`, in place. */
function soften(samples: Float32Array, hz: number) {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / RENDER_RATE)
  let y = 0
  for (let i = 0; i < samples.length; i++) {
    y += k * (at(samples, i) - y)
    samples[i] = y
  }
}

interface Pluck {
  seconds: number
  /** Where along the string it is plucked, 0–1. */
  where: number
  /** How bright the pluck is, in Hz. */
  pick: number
  /** Seconds for the note to fall by 60 dB. */
  ring: number
  /** How much of each pass is averaged with its neighbour: more is duller. */
  damp: number
}

/** A plucked string: a burst of noise going round a delay line one period long. */
function pluck(midi: number, { seconds, where, pick, ring, damp }: Pluck): Samples {
  const out = samplesFor(seconds)
  const period = RENDER_RATE / noteHz(midi)
  const whole = Math.floor(period - damp - 0.2)
  const part = period - damp - whole
  const tune = (1 - part) / (1 + part)
  const random = seeded(midi * 7919)
  const burst = new Float32Array(whole)
  for (let i = 0; i < whole; i++) burst[i] = random()
  soften(burst, pick)
  // Plucking at a point leaves out the partials that have a node there.
  const comb = Math.max(1, Math.round(whole * where))
  const line = Float32Array.from(burst, (value, i) => value - at(burst, (i - comb + whole) % whole))
  const loss = 10 ** ((-3 * period) / RENDER_RATE / ring)
  let head = 0
  let last = 0
  let before = 0
  let after = 0
  for (let i = 0; i < out.length; i++) {
    const value = at(line, head)
    out[i] = value
    const dulled = loss * ((1 - damp) * value + damp * last)
    last = value
    const tuned = tune * dulled + before - tune * after
    before = dulled
    after = tuned
    line[head] = tuned
    head = (head + 1) % whole
  }
  return out
}

/** The guitar's top and air: a few broad resonances under the strings. */
function body(samples: Samples): Samples {
  const out = Float32Array.from(samples)
  for (const [hz, width, gain] of [
    [105, 28, 0.5],
    [210, 40, 0.42],
    [430, 90, 0.2],
  ] as const) {
    const r = Math.exp((-Math.PI * width) / RENDER_RATE)
    const turn = 2 * r * Math.cos((2 * Math.PI * hz) / RENDER_RATE)
    let a = 0
    let b = 0
    for (let i = 0; i < samples.length; i++) {
      const y = (1 - r) * at(samples, i) + turn * a - r * r * b
      b = a
      a = y
      out[i] = at(out, i) + gain * y * 6
    }
  }
  return out
}

const guitar = (midi: number) =>
  finish(body(pluck(midi, { seconds: 1.6, where: 0.18, pick: 5200, ring: 2.4, damp: 0.42 })))

function bass(midi: number): Samples {
  const out = pluck(midi, { seconds: 1, where: 0.24, pick: 900, ring: 2, damp: 0.5 })
  soften(out, 1400)
  const step = (2 * Math.PI * noteHz(midi)) / RENDER_RATE
  let peak = 0
  for (const value of out) peak = Math.max(peak, Math.abs(value))
  for (let i = 0; i < out.length; i++) {
    const t = i / RENDER_RATE
    out[i] =
      at(out, i) + peak * 0.8 * Math.sin(step * i) * Math.exp(-t / 0.7) * (1 - Math.exp(-t / 0.004))
  }
  return finish(out)
}

/** The formants of a sung "ah": centre and width in Hz, and level. */
const AH = [
  [700, 130, 1],
  [1150, 160, 0.5],
  [2700, 260, 0.16],
  [3500, 320, 0.08],
] as const

function voice(midi: number): Samples {
  const out = samplesFor(1.5)
  const f0 = noteHz(midi)
  const random = seeded(midi * 104_729)
  const partials = Array.from({ length: Math.floor(5200 / f0) }, (_, i) => {
    const hz = (i + 1) * f0
    const shaped = AH.reduce((sum, [c, w, l]) => sum + l / (1 + ((hz - c) / w) ** 2), 0.02)
    return shaped / (i + 1) ** 0.6
  })
  let phase = 0
  let breath = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / RENDER_RATE
    // It scoops into the note, and the vibrato comes in once it is held.
    const bend = -0.35 * Math.exp(-t / 0.035)
    const vibrato = 0.22 * Math.min(1, Math.max(0, (t - 0.22) / 0.25))
    const semitones = bend + vibrato * Math.sin(2 * Math.PI * 5.3 * t)
    phase += (2 * Math.PI * f0 * 2 ** (semitones / 12)) / RENDER_RATE
    let sample = 0
    for (let n = 0; n < partials.length; n++)
      sample += (partials[n] ?? 0) * Math.sin((n + 1) * phase)
    breath += 0.3 * (random() - breath)
    // It opens, leans back and swells a little with the vibrato, as a held vowel does.
    const swell =
      (1 - Math.exp(-t / 0.06)) *
      (0.5 + 0.5 * Math.exp(-(((t - 0.14) / 0.2) ** 2))) *
      (1 + 0.12 * Math.sin(2 * Math.PI * 5.3 * t - 1) * Math.min(1, t / 0.4))
    out[i] = (sample + breath * 0.05) * swell
  }
  return finish(out)
}

const KICK = 36
const SNARE = 38
const HIHAT = 42
const CRASH = 49
const TOM_HZ: Record<number, number> = { 50: 190, 47: 150, 45: 122, 43: 98 }

/** A skin: a sine that falls to its pitch as it dies away. */
const skin = (t: number, hz: number, from: number, fall: number, decay: number) =>
  Math.sin(2 * Math.PI * (hz * t + (from - hz) * fall * (1 - Math.exp(-t / fall)))) *
  Math.exp(-t / decay)

function drum(gm: number): Samples {
  const seconds = gm === CRASH ? 1.8 : gm === HIHAT ? 0.14 : 0.6
  const out = samplesFor(seconds)
  const random = seeded(gm * 15_485_863)
  let low = 0
  let lower = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / RENDER_RATE
    const noise = random()
    low += 0.62 * (noise - low)
    lower += 0.2 * (noise - lower)
    const bright = noise - low
    if (gm === KICK) out[i] = skin(t, 48, 150, 0.03, 0.2) + bright * 0.35 * Math.exp(-t / 0.004)
    else if (gm === SNARE)
      out[i] =
        0.55 * skin(t, 185, 260, 0.02, 0.09) +
        0.7 * (noise - lower) * Math.exp(-t / 0.085) * (1 - Math.exp(-t / 0.0006))
    else if (gm === HIHAT) out[i] = bright * Math.exp(-t / 0.026)
    else if (gm === CRASH)
      out[i] =
        bright * (0.6 * Math.exp(-t / 0.5) + 0.4 * Math.exp(-t / 0.05)) * (1 - Math.exp(-t / 0.002))
    else
      out[i] =
        skin(t, TOM_HZ[gm] ?? 120, (TOM_HZ[gm] ?? 120) * 1.5, 0.04, 0.2) +
        bright * 0.2 * Math.exp(-t / 0.008)
  }
  return finish(out)
}

const RENDER: Record<Stem, (midi: number) => Samples> = {
  vocals: voice,
  guitar,
  bass,
  keys: renderPianoNote,
  drums: drum,
}

export const renderTone = ({ stem, midi }: Tone): Samples => RENDER[stem](midi)

/** The four bars of each part at the riff's tempo, played by the same sounds. */
export function renderStems(): Record<Stem, Float32Array> {
  const tones = new Map<string, Samples>()
  const stems = Object.fromEntries(STEMS.map((stem) => [stem, samplesFor(SONG_S)])) as Record<
    Stem,
    Float32Array
  >
  for (const note of BAND) {
    const key = toneKey(note)
    const tone = tones.get(key) ?? renderTone(note)
    tones.set(key, tone)
    const out = stems[note.stem]
    const start = Math.round(note.at * RENDER_RATE)
    for (let i = 0; i < tone.length; i++) {
      const over = i / RENDER_RATE - note.hold
      const damped = over > 0 ? Math.exp(-over / DAMP_S) : 1
      // The bars go round, so what still rings at their end sounds under their start.
      const j = (start + i) % out.length
      out[j] = at(out, j) + at(tone, i) * note.level * damped
    }
  }
  return stems
}
