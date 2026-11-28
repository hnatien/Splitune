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
// 2. Every bar line gets a score for being the start of a part. Four cues, each standardised over
//    the song (so a song's own level of repetition doesn't matter), weigh the same:
//    - a repeat starts here: the next `runBars` bars match a stretch elsewhere in the song, and the
//      bar before doesn't match the bar before that stretch;
//    - a repeat ends here: the same, mirrored (the bars before match, this bar doesn't);
//    - the harmony changes: the `noveltyBars` bars before and after are each more alike than they
//      are like each other (Foote's checkerboard novelty);
//    - the chord is held over the bar line, as a phrase's last chord often is into the next.
//    A fifth adds `seamWeight` where a progression stops repeating: the song cut into stretches
//    that each repeat a unit of 1 to 8 bars (a held chord, a 4-bar progression played twice, an
//    8-bar phrase) as cheaply as possible, each stretch paying for itself, for every bar of its
//    unit, and for every bar that differs from the bar one unit earlier (`SEAM`). That finds a
//    verse and a chorus built on different loops exactly, and nothing inside a long phrase.
// 3. The song is cut where the scores are highest, by dynamic programming, against what parts
//    usually look like: each part costs `partCost`, `halfGridCost` more when its length is a
//    multiple of 4 bars but not of 8, `offGridCost` more when it is neither, and `longCost` per 8
//    bars beyond 16. So parts come out as 8 or 16 bars unless the chords say otherwise.
//    Boundaries are downbeats.
// 4. Parts are lettered in order of appearance: a part takes the letter of the most similar earlier
//    part when their bars match (mean bar similarity, aligned at the start within `alignShift` bars)
//    at least `repeatSimilarity`, otherwise the next letter. A part that is all "no chord" at the
//    very start or end (silence, a count-off) joins its neighbour.
// 5. `boundary_confidence` of a part's start is 1 − its similarity to the part before (the song's
//    start is 1).
//
// No chords, too few bars, a single part, or one letter throughout (the song is one progression):
// no parts (21 V3: no fake sections).
//
// Part ids (the convention s41b relies on): segments carry `label: "unknown"` (SectionLabel has no
// "part" value) and the id `part-<letters><n>`, matching PART_ID (/^part-([a-z]+)(\d+)$/).
// <letters> is the part's letter in bijective base 26 (a … z, aa, ab …) and <n> counts that
// letter's occurrences from 1, so ids are unique: part-a1, part-b1, part-a2. The web shows
// "Part A" for an `unknown` segment whose id matches; a `set_section` rename changes the label and
// keeps the id.

export interface NoveltyOptions {
  minBars?: number
  maxBars?: number
  runBars?: number
  noveltyBars?: number
  seamWeight?: number
  partCost?: number
  halfGridCost?: number
  offGridCost?: number
  longCost?: number
  repeatSimilarity?: number
  alignShift?: number
}

// Costs tuned on the odd-numbered songs of POP909's structure labels and checked on the even ones
// and on SALAMI live recordings (services/ml/eval/sections.py; results in eval/results/sections).
export const NOVELTY_DEFAULTS: Required<NoveltyOptions> = {
  minBars: 2,
  maxBars: 64,
  runBars: 4,
  noveltyBars: 8,
  seamWeight: 2,
  partCost: 1,
  halfGridCost: 1.5,
  offGridCost: 3,
  longCost: 2,
  repeatSimilarity: 0.75,
  alignShift: 1,
}

// The repetition cut of step 2. A mismatch costs more than describing a bar anew (mismatch > unit +
// part / unit bars), so a new progression starts a new stretch instead of being absorbed as
// "mismatches" of the old one.
const SEAM = { maxUnitBars: 8, partCost: 1.5, unitCost: 1, mismatchCost: 2, partialUnitCost: 0.25 }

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

// Where a progression stops repeating: the starts of the cheapest cut into repeating stretches
// (the fifth cue of step 2 above).
function repetitionSeams(bars: readonly Bar[], minBars: number): Set<number> {
  const count = bars.length
  const units = Math.min(SEAM.maxUnitBars, count)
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
  for (let end = minBars; end <= count; end++) {
    for (let start = 0; start <= end - minBars; start++) {
      const before = best[start] as number
      if (before === Number.POSITIVE_INFINITY) continue
      for (let u = 1; u <= Math.min(units, end - start); u++) {
        const prefix = mismatch[u] as number[]
        const cost =
          before +
          SEAM.partCost +
          SEAM.unitCost * u +
          SEAM.mismatchCost * ((prefix[end] as number) - (prefix[start + u] as number)) +
          ((end - start) % u === 0 ? 0 : SEAM.partialUnitCost)
        if (cost < (best[end] as number) - 1e-9) {
          best[end] = cost
          from[end] = start
        }
      }
    }
  }
  const seams = new Set<number>()
  for (let end = count; end > 0; end = from[end] as number) seams.add(from[end] as number)
  return seams
}

// Each column standardised over the song (zero when it never varies).
function standardise(columns: number[][]): number[][] {
  return columns.map((values) => {
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length
    const sd = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length)
    return values.map((v) => (sd === 0 ? 0 : (v - mean) / sd))
  })
}

// How much each bar line looks like the start of a part (step 2 above).
function boundaryScores(bars: readonly Bar[], o: Required<NoveltyOptions>): number[] {
  const count = bars.length
  const matrix = bars.map((a) => bars.map((b) => cosine(a.vector, b.vector)))
  const sim = (i: number, j: number) =>
    i < 0 || j < 0 || i >= count || j >= count ? 0 : ((matrix[i] as number[])[j] as number)
  const starts: number[] = []
  const ends: number[] = []
  const novelty: number[] = []
  const held: number[] = []
  for (let b = 0; b < count; b++) {
    let start = 0
    let end = 0
    for (let lag = o.runBars; lag < count; lag++) {
      for (const shift of [lag, -lag]) {
        let ahead = 0
        let behind = 0
        for (let k = 0; k < o.runBars; k++) {
          ahead += sim(b + k, b + k + shift)
          behind += sim(b - 1 - k, b - 1 - k + shift)
        }
        start = Math.max(start, ahead / o.runBars - sim(b - 1, b - 1 + shift))
        end = Math.max(end, behind / o.runBars - sim(b, b + shift))
      }
    }
    let within = 0
    let across = 0
    for (let i = 1; i <= o.noveltyBars; i++) {
      for (let j = 1; j <= o.noveltyBars; j++) {
        within += sim(b - i, b - j) + sim(b + i - 1, b + j - 1)
        across += 2 * sim(b - i, b + j - 1)
      }
    }
    starts.push(start)
    ends.push(end)
    novelty.push((within - across) / (2 * o.noveltyBars * o.noveltyBars))
    held.push(sim(b, b - 1))
  }
  const cues = standardise([starts, ends, novelty, held])
  const seams = repetitionSeams(bars, o.minBars)
  return bars.map(
    (_, b) =>
      cues.reduce((sum, cue) => sum + (cue[b] as number), 0) + (seams.has(b) ? o.seamWeight : 0),
  )
}

// The cut with the highest boundary scores net of the parts' costs (step 3 above).
function cut(bars: readonly Bar[], o: Required<NoveltyOptions>): Part[] {
  const count = bars.length
  const scores = boundaryScores(bars, o)
  const cost = (length: number) =>
    o.partCost +
    (length % 8 === 0 ? 0 : length % 4 === 0 ? o.halfGridCost : o.offGridCost) +
    (length > 16 ? o.longCost * (length / 8 - 2) : 0)
  const best = new Array<number>(count + 1).fill(Number.NEGATIVE_INFINITY)
  const from = new Array<number>(count + 1).fill(-1)
  best[0] = 0
  for (let end = o.minBars; end <= count; end++) {
    for (let start = Math.max(0, end - o.maxBars); start <= end - o.minBars; start++) {
      const before = best[start] as number
      if (before === Number.NEGATIVE_INFINITY) continue
      const value = before + (start === 0 ? 0 : (scores[start] as number)) - cost(end - start)
      if (value > (best[end] as number) + 1e-9) {
        best[end] = value
        from[end] = start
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
    method: 'chord_boundaries',
    music_core: MUSIC_CORE_VERSION,
    min_bars: o.minBars,
    max_bars: o.maxBars,
    run_bars: o.runBars,
    novelty_bars: o.noveltyBars,
    seam_weight: o.seamWeight,
    part_cost: o.partCost,
    half_grid_cost: o.halfGridCost,
    off_grid_cost: o.offGridCost,
    long_cost: o.longCost,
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
  // One letter throughout: the song is one progression, not parts.
  if (nextLetter < 2) return { segments: [], params }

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
