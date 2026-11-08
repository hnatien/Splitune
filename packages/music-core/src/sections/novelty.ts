import { beatTime, createBeatGrid } from '../grid/beatgrid.ts'
import { parseChord } from '../harmony/chordtools.ts'
import type { Beats, ChordSegment, Chords, SectionSegment } from '../types.ts'
import { MUSIC_CORE_VERSION } from '../version.ts'

// Fallback sections (21 V3, 06 §2 `sections`): where new material starts in the chords, on the bar
// grid. finalize writes them when the allin1 `sections` stage failed or didn't run (Lite). Pure and
// deterministic: the same beats and chords always give the same parts.
//
// 1. Bars run from downbeat to downbeat of the beat grid (a pickup before the first downbeat
//    belongs to the first part). A bar is its chord on each beat slot, each chord simplified to its
//    root and major / minor / other family (so G and G7 are the same chord) or "no chord"; two bars
//    are as similar as the share of slots holding the same chord (cosine of one-hot slots).
// 2. The song is cut into parts, each at least `minBars` long, that each repeat a unit of 1 to
//    `maxUnitBars` bars (a held chord, a 4-bar progression played twice, an 8-bar phrase). A part
//    costs `partCost`, plus `unitCost` per bar of its unit, plus `mismatchCost` × (1 − similarity)
//    for every bar against the bar one unit earlier, plus `partialUnitCost` when it doesn't end on
//    a whole unit. Dynamic programming finds the cheapest cut, so a part ends where its progression
//    stops repeating: verse and chorus split even when they share chords, a progression played four
//    times stays one part, and a chord held across a seam stays with the part whose cycle it
//    completes. Boundaries are downbeats.
// 3. Parts are lettered in order of appearance: a part takes the letter of the most similar earlier
//    part when their bars match (mean bar similarity, aligned at the start within `alignShift` bars)
//    at least `repeatSimilarity`, otherwise the next letter. A part that is all "no chord" at the
//    very start or end (silence, a count-off) joins its neighbour.
// 4. `boundary_confidence` of a part's start is 1 − its similarity to the part before (the song's
//    start is 1).
//
// No chords, too few bars, or a single part: no parts (21 V3: no fake sections).
//
// Part ids (the convention s41b relies on): segments carry `label: "unknown"` (SectionLabel has no
// "part" value) and the id `part-<letters><n>`, matching PART_ID (/^part-([a-z]+)(\d+)$/).
// <letters> is the part's letter in bijective base 26 (a … z, aa, ab …) and <n> counts that
// letter's occurrences from 1, so ids are unique: part-a1, part-b1, part-a2. The web shows
// "Part A" for an `unknown` segment whose id matches; a `set_section` rename changes the label and
// keeps the id.

export interface NoveltyOptions {
  minBars?: number
  maxUnitBars?: number
  partCost?: number
  unitCost?: number
  mismatchCost?: number
  partialUnitCost?: number
  repeatSimilarity?: number
  alignShift?: number
}

// Reasoned, not tuned: no reference annotations were scored for this step. A mismatch costs more
// than describing a bar anew (mismatchCost > unitCost + partCost / unit), so a new progression
// starts a new part instead of being absorbed as "mismatches" of the old one.
export const NOVELTY_DEFAULTS: Required<NoveltyOptions> = {
  minBars: 2,
  maxUnitBars: 8,
  partCost: 1.5,
  unitCost: 1,
  mismatchCost: 2,
  partialUnitCost: 0.25,
  repeatSimilarity: 0.75,
  alignShift: 1,
}

export interface NoveltySections {
  segments: SectionSegment[]
  // The method and the options used: the artefact header's `params`.
  params: Record<string, unknown>
}

export const PART_ID = /^part-([a-z]+)(\d+)$/

// 12 roots × (major, minor, other) + "no chord".
const NO_CHORD = 36
const CLASSES = 37

interface Bar {
  t0: number
  vector: number[]
  silent: boolean
}

interface Part {
  start: number
  end: number
}

const round4 = (x: number) => Math.round(x * 10_000) / 10_000

function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as number
    const y = b[i] as number
    dot += x * y
    na += x * x
    nb += y * y
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb)
}

function chordClass(label: string | undefined): number {
  const parsed = label === undefined ? null : parseChord(label)
  if (parsed === null || parsed.kind !== 'chord') return NO_CHORD
  const intervals = new Set(parsed.pitchClasses.map((pc) => (pc - parsed.root + 12) % 12))
  const family = intervals.has(4) ? 0 : intervals.has(3) ? 1 : 2
  return parsed.root * 3 + family
}

// The chord sounding at time t: the last segment (sorted by t0) starting at or before t, if it is
// still running.
function chordAt(segments: readonly ChordSegment[], t: number): string | undefined {
  let lo = 0
  let hi = segments.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((segments[mid] as ChordSegment).t0 <= t) lo = mid + 1
    else hi = mid
  }
  const segment = segments[lo - 1]
  return segment !== undefined && t < segment.t1 ? segment.label : undefined
}

function barsOf(beats: Beats, chords: Chords): Bar[] {
  const grid = createBeatGrid(beats)
  const n = grid.times.length
  const slots = grid.beatsPerBar
  const segments = [...chords.segments].sort((a, b) => a.t0 - b.t0)
  const starts: number[] = []
  for (let i = 0; i < n; i++) {
    if ((grid.bars[i] as number) >= 0 && grid.beatInBar[i] === 1) starts.push(i)
  }
  const scale = 1 / Math.sqrt(slots)
  return starts
    .map((start, k) => {
      const length = (starts[k + 1] ?? Math.max(n, start + slots)) - start
      const vector = new Array<number>(slots * CLASSES).fill(0)
      let silent = true
      for (let slot = 0; slot < slots; slot++) {
        const beat = start + Math.floor(((slot + 0.5) * length) / slots)
        const mid = (beatTime(grid, beat) + beatTime(grid, beat + 1)) / 2
        const chord = chordClass(chordAt(segments, mid))
        if (chord !== NO_CHORD) silent = false
        vector[slot * CLASSES + chord] = scale
      }
      return { t0: beatTime(grid, start), vector, silent }
    })
    .filter((bar) => bar.t0 < beats.duration_s)
}

// Cheapest cut into repeating parts (step 2 above).
function cut(bars: readonly Bar[], o: Required<NoveltyOptions>): Part[] {
  const count = bars.length
  const units = Math.min(o.maxUnitBars, count)
  // mismatch[u][k] = Σ over bars i < k (i ≥ u) of 1 − similarity(i, i − u).
  const mismatch: number[][] = [[]]
  for (let u = 1; u <= units; u++) {
    const prefix = new Array<number>(count + 1).fill(0)
    for (let i = 0; i < count; i++) {
      const d = i < u ? 0 : 1 - cosine((bars[i] as Bar).vector, (bars[i - u] as Bar).vector)
      prefix[i + 1] = (prefix[i] as number) + Math.max(0, d)
    }
    mismatch.push(prefix)
  }
  const best = new Array<number>(count + 1).fill(Number.POSITIVE_INFINITY)
  const from = new Array<number>(count + 1).fill(-1)
  best[0] = 0
  for (let end = o.minBars; end <= count; end++) {
    for (let start = 0; start <= end - o.minBars; start++) {
      const before = best[start] as number
      if (before === Number.POSITIVE_INFINITY) continue
      for (let u = 1; u <= Math.min(units, end - start); u++) {
        const prefix = mismatch[u] as number[]
        const cost =
          before +
          o.partCost +
          o.unitCost * u +
          o.mismatchCost * ((prefix[end] as number) - (prefix[start + u] as number)) +
          ((end - start) % u === 0 ? 0 : o.partialUnitCost)
        if (cost < (best[end] as number) - 1e-9) {
          best[end] = cost
          from[end] = start
        }
      }
    }
  }
  const parts: Part[] = []
  for (let end = count; end > 0; end = from[end] as number) {
    parts.unshift({ start: from[end] as number, end })
  }
  return parts
}

function joinSilentEdges(bars: readonly Bar[], parts: Part[]): Part[] {
  const silent = (p: Part) => bars.slice(p.start, p.end).every((b) => b.silent)
  const out = [...parts]
  if (out.length > 1 && silent(out[0] as Part)) {
    const [first, second] = out as [Part, Part]
    out.splice(0, 2, { start: first.start, end: second.end })
  }
  if (out.length > 1 && silent(out.at(-1) as Part)) {
    const last = out.pop() as Part
    const previous = out.pop() as Part
    out.push({ start: previous.start, end: last.end })
  }
  return out
}

// Mean bar similarity of two parts aligned at their starts, the best within ±alignShift bars over
// at least half the shorter part (and 2 bars).
function partSimilarity(bars: readonly Bar[], a: Part, b: Part, alignShift: number): number {
  const shortest = Math.min(a.end - a.start, b.end - b.start)
  const needed = Math.min(shortest, Math.max(2, Math.ceil(shortest / 2)))
  let best = 0
  for (let shift = -alignShift; shift <= alignShift; shift++) {
    let total = 0
    let overlap = 0
    for (let i = a.start; i < a.end; i++) {
      const j = b.start + (i - a.start) + shift
      if (j < b.start || j >= b.end) continue
      total += cosine((bars[i] as Bar).vector, (bars[j] as Bar).vector)
      overlap++
    }
    if (overlap >= needed) best = Math.max(best, total / overlap)
  }
  return best
}

// Bijective base 26: 0 → a, 25 → z, 26 → aa.
export function partLetters(index: number): string {
  let n = index + 1
  let letters = ''
  while (n > 0) {
    letters = String.fromCharCode(97 + ((n - 1) % 26)) + letters
    n = Math.floor((n - 1) / 26)
  }
  return letters
}

export function noveltySections(
  beats: Beats,
  chords: Chords | undefined,
  options: NoveltyOptions = {},
): NoveltySections {
  const o: Required<NoveltyOptions> = { ...NOVELTY_DEFAULTS, ...options }
  const params = {
    method: 'chord_repetition',
    music_core: MUSIC_CORE_VERSION,
    min_bars: o.minBars,
    max_unit_bars: o.maxUnitBars,
    part_cost: o.partCost,
    unit_cost: o.unitCost,
    mismatch_cost: o.mismatchCost,
    partial_unit_cost: o.partialUnitCost,
    repeat_similarity: o.repeatSimilarity,
    align_shift: o.alignShift,
  }
  if (chords === undefined || chords.segments.length === 0) return { segments: [], params }
  const bars = barsOf(beats, chords)
  if (bars.length < 2 * o.minBars) return { segments: [], params }
  const parts = joinSilentEdges(bars, cut(bars, o))
  if (parts.length < 2) return { segments: [], params }

  const letters: number[] = []
  let nextLetter = 0
  parts.forEach((part, k) => {
    let match = -1
    let matchSimilarity = o.repeatSimilarity
    for (let j = 0; j < k; j++) {
      const similarity = partSimilarity(bars, parts[j] as Part, part, o.alignShift)
      // The most similar earlier part at or above the threshold; ties go to the earliest.
      if (similarity >= matchSimilarity && (match === -1 || similarity > matchSimilarity)) {
        match = j
        matchSimilarity = similarity
      }
    }
    letters.push(match === -1 ? nextLetter++ : (letters[match] as number))
  })

  const seen = new Map<number, number>()
  const segments = parts.map((part, k) => {
    const letter = letters[k] as number
    const occurrence = (seen.get(letter) ?? 0) + 1
    seen.set(letter, occurrence)
    const previous = parts[k - 1]
    const confidence =
      previous === undefined ? 1 : 1 - partSimilarity(bars, previous, part, o.alignShift)
    return {
      id: `part-${partLetters(letter)}${occurrence}`,
      t0: k === 0 ? 0 : round4((bars[part.start] as Bar).t0),
      t1: part.end === bars.length ? beats.duration_s : round4((bars[part.end] as Bar).t0),
      label: 'unknown' as const,
      boundary_confidence: round4(Math.min(1, Math.max(0, confidence))),
    }
  })
  return { segments, params }
}
