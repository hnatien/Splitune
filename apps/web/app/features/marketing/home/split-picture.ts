import { STEMS, type Stem } from './band'
import { PEAKS } from './peaks'
import { decodePeaks } from './peaks-code'

// The geometry of Home's first picture (27 §3.1): one waveform that comes apart into five. Behind
// the line that crosses it every slice of the mix is five pieces, one a stem, that start stacked
// where the slice stood and travel to their lanes; ahead of the line it is still one song. The
// shape of the parting is fixed in space, so it moves with the line like a zip.
// Everything is in a picture one unit wide a slice and 100 high.

/** A lane: where its middle is, how tall its waveform may be and how strongly it is drawn. */
export interface Lane {
  y: number
  h: number
  opacity: number
}
export type Lanes = Readonly<Record<Stem, Lane>>

/** What is listened to: the app's own presets (27 §3.7.4). */
export type Preset = 'original' | 'part-loud' | 'minus-one'

const GAP = 2
const TALL = 38
/** How strongly a part is drawn while it is turned down, and yours while it is muted. */
const DOWN = 0.36
const MUTED = 0.2
/** The mix's share of the picture's height. */
const MIX_H = 58
/** How far behind the line the pieces reach their lanes, as a share of the width. */
const PARTING = 0.2

export function lanesFor(part: Stem | null, preset: Preset): Lanes {
  const room = 100 - GAP * (STEMS.length - 1)
  const even = part === null || preset === 'original'
  let top = 0
  const lanes = STEMS.map((stem) => {
    const mine = stem === part
    const h = even ? room / STEMS.length : mine ? TALL : (room - TALL) / (STEMS.length - 1)
    const lane = {
      y: top + h / 2,
      h: h * 0.9,
      opacity: even ? 1 : preset === 'minus-one' ? (mine ? MUTED : 1) : mine ? 1 : DOWN,
    }
    top += h + GAP
    return [stem, lane] as const
  })
  return Object.fromEntries(lanes) as Record<Stem, Lane>
}

export function between(a: Lanes, b: Lanes, share: number): Lanes {
  const mix = (from: number, to: number) => from + (to - from) * share
  return Object.fromEntries(
    STEMS.map((stem) => [
      stem,
      {
        y: mix(a[stem].y, b[stem].y),
        h: mix(a[stem].h, b[stem].h),
        opacity: mix(a[stem].opacity, b[stem].opacity),
      },
    ]),
  ) as Record<Stem, Lane>
}

export interface Slices {
  count: number
  /** The share of the song it shows, from the start. */
  shown: number
  mix: number[]
  stems: Record<Stem, number[]>
  /** The pieces a slice of the mix is made of: where each starts and how tall it is there. */
  pieces: Record<Stem, { y: number; h: number }[]>
}

/** The waveforms from the start to `shown` of the song, every `group` of 50 ms slices as one. */
export function slicesOf(group: number, shown = 1): Slices {
  const read = (peaks: string) => decodePeaks(peaks.slice(0, peaks.length * shown), group)
  const mix = read(PEAKS.mix)
  const stems = Object.fromEntries(STEMS.map((stem) => [stem, read(PEAKS[stem])])) as Record<
    Stem,
    number[]
  >
  const pieces = Object.fromEntries(STEMS.map((stem) => [stem, [] as { y: number; h: number }[]]))
  for (const [i, level] of mix.entries()) {
    const whole = level * MIX_H
    const sum = STEMS.reduce((total, stem) => total + (stems[stem][i] ?? 0), 0) || 1
    let top = 50 - whole / 2
    for (const stem of STEMS) {
      const h = (whole * (stems[stem][i] ?? 0)) / sum
      pieces[stem]?.push({ y: top + h / 2, h })
      top += h
    }
  }
  return { count: mix.length, shown, mix, stems, pieces: pieces as Slices['pieces'] }
}

const round = (n: number) => Math.round(n * 100) / 100
/** One slice: a stroke whose round ends reach past it, so silence is still a dot. */
const stroke = (i: number, y: number, h: number) => {
  const half = Math.max(0, h / 2)
  return `M${i + 0.5} ${round(y - half)}V${round(y + half + 0.01)}`
}

/** Fast to leave, slow to settle, with no jolt at either end. */
const part = (share: number) => {
  const s = Math.min(1, Math.max(0, share))
  return 1 - (1 - s) ** 3 * (1 + 3 * s)
}

/** Where the line's head start ends: past here every slice has reached its lane. */
export const APART = 1 + PARTING

/** The song still whole, from the line on. `line` is its place as a share of the width. */
export function wholePath({ mix, count }: Slices, line: number): string {
  let d = ''
  for (let i = 0; i < count; i++)
    if ((i + 0.5) / count >= line) d += stroke(i, 50, (mix[i] ?? 0) * MIX_H)
  return d
}

/** One stem's pieces behind the line, each as far towards its lane as it has had time to go. */
export function stemPath(slices: Slices, stem: Stem, line: number, lane: Lane): string {
  const { count, stems, pieces } = slices
  let d = ''
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5) / count
    if (x >= line) break
    const gone = part((line - x) / PARTING)
    const piece = pieces[stem][i]
    if (!piece) continue
    const h = (stems[stem][i] ?? 0) * lane.h
    d += stroke(i, piece.y + (lane.y - piece.y) * gone, piece.h + (h - piece.h) * gone)
  }
  return d
}
