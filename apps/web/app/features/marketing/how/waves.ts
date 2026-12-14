import { barStart, guitarBar, LOOP_BARS, PIANO_NOTES } from '../riff'

// The example song's waveforms for How it works' figures (27 §3.2): an envelope for each stem over
// bars 5 to 8, and the mix as their energies added, so the song on the page is made of exactly the
// lanes it comes apart into. Each plucked eighth of the guitar's wave stands where its fret number
// stands in the tab of the same bars.

export const STEMS = ['vocals', 'guitar', 'bass', 'piano', 'drums'] as const
export type Stem = (typeof STEMS)[number]

const BARS = LOOP_BARS.to - LOOP_BARS.from + 1
/** Bins in a sixteenth, so a pluck has an attack and a decay to see. */
const PER_16TH = 2
const PER_8TH = PER_16TH * 2
const PER_BEAT = PER_8TH * 2
export const BINS_PER_BAR = PER_BEAT * 4
const BINS = BINS_PER_BAR * BARS
/** The quietest a bin is drawn. */
const FLOOR = 0.015

/** A steady unevenness, the same on every render. */
const grain = (i: number, seed: number) => {
  const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453
  return x - Math.floor(x)
}
const bins = (level: (i: number) => number) =>
  Array.from({ length: BINS }, (_, i) => Math.min(1, Math.max(FLOOR, level(i))))

// Each eighth is plucked, lower strings ring fuller.
const guitar = bins((i) => {
  const bar = Math.floor(i / BINS_PER_BAR)
  const eighth = Math.floor((i % BINS_PER_BAR) / PER_8TH)
  const string = guitarBar(LOOP_BARS.from + bar)[eighth]?.[1] ?? 3
  const ring = Math.exp(-(i % PER_8TH) * 0.36)
  return (0.4 + string * 0.065 + (eighth === 0 ? 0.12 : 0)) * ring * (0.86 + grain(i, 1) * 0.28)
})
// Held roots, let go just before the next.
const bass = bins((i) => {
  const at = i % PER_BEAT
  const held = at === PER_BEAT - 1 ? 0.3 : 1 - at * 0.055
  return (0.5 + (i % BINS_PER_BAR < PER_BEAT ? 0.1 : 0)) * held * (0.9 + grain(i, 2) * 0.2)
})
// Kick on one and three, snare on two and four, hats between, a fill into the next bar.
const drums = bins((i) => {
  const beat = Math.floor(i / PER_BEAT)
  const at = i % PER_BEAT
  if (i >= BINS - PER_BEAT) return [0.8, 0.4, 0.74, 0.36, 0.86, 0.42, 0.95, 0.6][at] ?? 0.4
  const hit = (beat % 2 === 0 ? 0.96 : 0.82) * Math.exp(-at * 0.85)
  const hat = at >= PER_8TH ? 0.3 * Math.exp(-(at - PER_8TH) * 0.9) : 0
  return Math.max(hit, hat) * (0.92 + grain(i, 3) * 0.12)
})
// Phrases with a breath between them.
const PHRASES = [
  [0.06, 0.4],
  [0.5, 0.7],
  [0.74, 0.93],
] as const
const vocals = bins((i) => {
  const at = i / BINS
  const phrase = PHRASES.find(([from, to]) => at >= from && at < to)
  if (!phrase) return FLOOR
  const through = (at - phrase[0]) / (phrase[1] - phrase[0])
  const syllable = 0.55 + 0.45 * Math.abs(Math.sin(i * 0.62 + 0.4))
  return 0.66 * Math.sin(Math.PI * through) ** 0.45 * syllable * (0.82 + grain(i, 4) * 0.3)
})
// Every struck note of the riff's two hands dies away until its key is let go.
const BIN_S = (barStart(2) - barStart(1)) / BINS_PER_BAR
const piano = bins((i) => {
  const t = barStart(LOOP_BARS.from) + i * BIN_S
  const energy = PIANO_NOTES.filter((n) => n.t0 <= t + 1e-6 && t < n.t1).reduce(
    (sum, n) => sum + ((n.hand === 'left' ? 0.5 : 0.36) * Math.exp(-(t - n.t0) * 1.9)) ** 2,
    0,
  )
  return Math.sqrt(energy) * (0.9 + grain(i, 6) * 0.2)
})

export const LEVELS: Record<Stem, readonly number[]> = { vocals, guitar, bass, piano, drums }

/** The song those stems make, at its own full scale. */
export const MIX: readonly number[] = (() => {
  const energy = Array.from({ length: BINS }, (_, i) =>
    Math.sqrt(STEMS.reduce((sum, stem) => sum + (LEVELS[stem][i] ?? 0) ** 2, 0)),
  )
  const peak = Math.max(...energy)
  return energy.map((level) => Math.max(FLOOR, level / peak))
})()

/** The whole song, 3:12 long, as the app draws it once it is added: verse by chorus. */
const SECTIONS = [0.3, 0.52, 0.55, 0.84, 0.56, 0.58, 0.88, 0.62, 0.4, 0.9, 0.94, 0.35] as const
export const songLevels = (count: number): number[] =>
  Array.from({ length: count }, (_, i) => {
    const here = SECTIONS[Math.floor((i / count) * SECTIONS.length)] ?? 0.4
    const edge = i < 2 || i > count - 4 ? 0.3 : 1
    const pulse = 0.7 + 0.3 * Math.abs(Math.sin(i * 1.31))
    return Math.max(0.03, here * pulse * edge * (0.78 + grain(i, 5) * 0.34))
  })

/** Bars as one path, in a box `levels.length` wide and 100 tall, mirrored about its middle. */
export function wavePath(levels: readonly number[], fill = 0.62): string {
  return levels
    .map((level, i) => {
      const h = Math.round(Math.max(3, level * 100) * 10) / 10
      const x = Math.round((i + (1 - fill) / 2) * 100) / 100
      const y = Math.round((100 - h) * 5) / 10
      return `M${x} ${y}h${fill}v${h}h-${fill}z`
    })
    .join('')
}
