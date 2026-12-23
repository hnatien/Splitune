import {
  type BeatGrid,
  beatLabel,
  createBeatGrid,
  minTick,
  PPQ,
  positionOfTick,
  tickToTime,
  timeToTick,
} from '../grid/beatgrid.ts'
import type { Beats, DrumHit, DrumNotes, Notes } from '../types.ts'

export const STRAIGHT_STEP = PPQ / 4 // 1/16
export const SWING_STEP = PPQ / 3 // triplet 1/8

export interface QuantizeOptions {
  swingBars?: readonly number[] // the whole song's (songSwingBars); default: this part's own vote
}

// The song's swing bars (counted on the beats as detected) on the grid after the learner's beat
// fixes: a moved bar line keeps the feel of most of the bar's beats. A doubled or halved tempo
// changes what a beat is, so there each part votes again on the new grid.
export function swingAfterFixes(
  detected: Beats,
  effective: Beats,
  swingBars: readonly number[] | undefined,
): QuantizeOptions {
  if (swingBars === undefined || effective.beats.length !== detected.beats.length) return {}
  if (effective === detected) return { swingBars }
  const before = createBeatGrid(detected)
  const after = createBeatGrid(effective)
  const swung = new Set(swingBars)
  const balance = new Map<number, number>()
  for (let beat = 0; beat < after.times.length; beat++) {
    const { bar } = beatLabel(after, beat)
    const swings = swung.has(beatLabel(before, beat).bar)
    balance.set(bar, (balance.get(bar) ?? 0) + (swings ? 1 : -1))
  }
  return { swingBars: [...balance].filter(([, votes]) => votes > 0).map(([bar]) => bar) }
}

// Onsets within this window of a group's first onset share one snap.
const CHORD_WINDOW_S = 0.03
// Drums: same-class hits within this window collapse to one flam.
const FLAM_WINDOW_S = 0.025

// Share of the grid step past which an onset is flagged: 60 ms in 1/16 at 120 BPM. A share, so a
// slow song's loose playing is judged like a fast one's (07 §2.4).
export const RESIDUAL_FLAG_SHARE = 0.48

export interface QuantizeInputNote {
  id: string
  onset_s: number
  offset_s: number
}

export interface QuantizedNote {
  noteId: string
  onTick: number // global tick (see grid/beatgrid.ts)
  offTick: number
  bar: number
  beat: number
  tick: number
  durationTicks: number
  residualMs: number // signed: positive = played after the grid point
  residualFlagged: boolean
}

export interface QuantizeResult {
  notes: QuantizedNote[] // same order as the input
  swingBars: number[]
}

// Position classes within a beat. 1/3 and 2/3 vote for triplets, 1/4 and 1/2 for the straight
// grid; 3/4 abstains, because a hard shuffle plays its "2/3" there (07 §2.3).
const CLASSES = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1]
const STRAIGHT_VOTES: readonly number[] = [1, 3]
const TRIPLET_VOTES: readonly number[] = [2, 4]

// A bar leans one way with this many votes, and swings with this share of them; the song swings
// when that share of its leaning bars does.
const MIN_LEAN_VOTES = 2
const SWING_SHARE = 0.6
// A bar differs from the song only on evidence this clear.
const MIN_CONTRARY_VOTES = 4
const CONTRARY_SHARE = 0.8

function classify(frac: number): number {
  let best = 0
  for (let i = 1; i < CLASSES.length; i++) {
    if (Math.abs(frac - (CLASSES[i] as number)) < Math.abs(frac - (CLASSES[best] as number)))
      best = i
  }
  return best
}

function beatOf(ft: number): { index: number; frac: number } {
  const index = Math.floor(ft / PPQ)
  return { index, frac: ft / PPQ - index }
}

interface SwingVotes {
  straight: number
  triplet: number
}

// Adds one part's votes: one per beat and position, so a strummed chord counts once.
function addVotes(grid: BeatGrid, anchors: readonly number[], votes: Map<number, SwingVotes>) {
  const seen = new Set<string>()
  for (const ft of anchors) {
    const { index, frac } = beatOf(ft)
    const cls = classify(frac)
    const triplet = TRIPLET_VOTES.includes(cls)
    if (!triplet && !STRAIGHT_VOTES.includes(cls)) continue
    const key = `${index}:${cls}`
    if (seen.has(key)) continue
    seen.add(key)
    const { bar } = beatLabel(grid, index)
    const vote = votes.get(bar) ?? { straight: 0, triplet: 0 }
    if (triplet) vote.triplet++
    else vote.straight++
    votes.set(bar, vote)
  }
}

// The song's feel comes from how its bars lean; a bar keeps it unless its own votes are many and
// one-sided. Voting by bars (not onsets) also keeps quantizeNotes idempotent: snapping only
// strengthens the side each bar was given.
function decideSwing(grid: BeatGrid, votes: ReadonlyMap<number, SwingVotes>): Set<number> {
  let swung = 0
  let straight = 0
  for (const v of votes.values()) {
    if (v.triplet >= MIN_LEAN_VOTES && v.triplet >= SWING_SHARE * (v.triplet + v.straight)) swung++
    else if (v.straight >= MIN_LEAN_VOTES) straight++
  }
  const songSwings = swung > 0 && swung >= SWING_SHARE * (swung + straight)
  const clear = (side: number, other: number) =>
    side >= MIN_CONTRARY_VOTES && side >= CONTRARY_SHARE * (side + other)
  const out = new Set<number>()
  if (songSwings) {
    const last = beatLabel(grid, grid.times.length - 1).bar
    for (let bar = -1; bar <= last; bar++) out.add(bar)
  }
  for (const [bar, v] of votes) {
    if (songSwings ? clear(v.straight, v.triplet) : clear(v.triplet, v.straight)) {
      if (songSwings) out.delete(bar)
      else out.add(bar)
    } else if (songSwings) out.add(bar)
  }
  return out
}

function snapTick(
  grid: BeatGrid,
  ft: number,
  swingBars: ReadonlySet<number>,
): { tick: number; step: number } {
  const { index, frac } = beatOf(ft)
  const stepOf = (beat: number) =>
    swingBars.has(beatLabel(grid, beat).bar) ? SWING_STEP : STRAIGHT_STEP
  const tick = index * PPQ + Math.round((frac * PPQ) / stepOf(index)) * stepOf(index)
  // Rounding up can land on the next beat, possibly in a bar with the other grid: the note's
  // minimum length (and so its end) follows the bar it lands in.
  return { tick, step: stepOf(Math.floor(tick / PPQ)) }
}

interface Grouped {
  order: number[] // input indices sorted by onset
  groupOf: number[] // input index → group index
  anchors: number[] // fractional global tick of each group's first onset
}

// Anchors before beat 1 of bar -1 are clamped there first, so swing votes and the grid step
// come from the bar the note ends up in.
function groupOnsets(onsets: readonly number[], grid: BeatGrid, windowS: number): Grouped {
  const floor = minTick(grid)
  const order = onsets
    .map((_, i) => i)
    .sort((a, b) => (onsets[a] as number) - (onsets[b] as number) || a - b)
  const groupOf = new Array<number>(onsets.length).fill(0)
  const anchors: number[] = []
  let anchorT = Number.NEGATIVE_INFINITY
  for (const i of order) {
    const t = onsets[i] as number
    if (t - anchorT > windowS + 1e-9) {
      anchorT = t
      anchors.push(Math.max(floor, timeToTick(grid, t)))
    }
    groupOf[i] = anchors.length - 1
  }
  return { order, groupOf, anchors }
}

const sortedBars = (bars: ReadonlySet<number>) => [...bars].sort((a, b) => a - b)

function swingBarsOf(
  grid: BeatGrid,
  anchors: readonly number[],
  given: readonly number[] | undefined,
): Set<number> {
  if (given !== undefined) return new Set(given)
  const votes = new Map<number, SwingVotes>()
  addVotes(grid, anchors, votes)
  return decideSwing(grid, votes)
}

// The swing bars every part of a song shares (07 §2.3): the votes of all its parts pooled, so a
// sparse bass line reads like the drums it plays with. Sung onsets are too loose to vote.
export function songSwingBars(beats: Beats, parts: readonly (Notes | DrumNotes)[]): number[] {
  const grid = createBeatGrid(beats)
  const votes = new Map<number, SwingVotes>()
  for (const part of parts) {
    if (part.instrument === 'vocals') continue
    const onsets = ('hits' in part ? part.hits : part.notes).map((n) => n.onset_s)
    addVotes(grid, groupOnsets(onsets, grid, CHORD_WINDOW_S).anchors, votes)
  }
  return sortedBars(decideSwing(grid, votes))
}

function isFarFromGrid(rawTick: number, tick: number, step: number): boolean {
  return Math.abs(rawTick - tick) > RESIDUAL_FLAG_SHARE * step
}

// Onsets snap to the 1/16 grid (triplet 1/8 in swing bars) of the beat grid; chord tones within
// CHORD_WINDOW_S share their group's snap. Offsets snap the same way, minimum one grid step.
// Idempotent: re-quantizing tickToTime() of the output reproduces it.
export function quantizeNotes(
  notes: readonly QuantizeInputNote[],
  grid: BeatGrid,
  options: QuantizeOptions = {},
): QuantizeResult {
  const { groupOf, anchors } = groupOnsets(
    notes.map((n) => n.onset_s),
    grid,
    CHORD_WINDOW_S,
  )
  const swingBars = swingBarsOf(grid, anchors, options.swingBars)
  const snapped = anchors.map((ft) => snapTick(grid, ft, swingBars))
  const out = notes.map((note, i): QuantizedNote => {
    const { tick: onTick, step } = snapped[groupOf[i] as number] as { tick: number; step: number }
    const off = snapTick(grid, timeToTick(grid, Math.max(note.offset_s, note.onset_s)), swingBars)
    const offTick = Math.max(off.tick, onTick + step)
    const residualMs = (note.onset_s - tickToTime(grid, onTick)) * 1000
    const position = positionOfTick(grid, onTick)
    return {
      noteId: note.id,
      onTick,
      offTick,
      ...position,
      durationTicks: offTick - onTick,
      residualMs,
      residualFlagged: isFarFromGrid(timeToTick(grid, note.onset_s), onTick, step),
    }
  })
  return { notes: out, swingBars: sortedBars(swingBars) }
}

export interface QuantizedHit {
  hitId: string
  mergedIds: string[] // later hits of a flam folded into this one
  class5: DrumHit['class5']
  gmNote: number
  onTick: number
  bar: number
  beat: number
  tick: number
  residualMs: number
  residualFlagged: boolean
  flam: boolean
}

// Drums: same grid as pitched parts; two hits of one class within FLAM_WINDOW_S become one flam.
export function quantizeDrumHits(
  hits: readonly DrumHit[],
  grid: BeatGrid,
  options: QuantizeOptions = {},
): { hits: QuantizedHit[]; swingBars: number[] } {
  const sorted = [...hits].sort((a, b) => a.onset_s - b.onset_s || a.id.localeCompare(b.id))
  const kept: { hit: DrumHit; merged: string[] }[] = []
  const lastByClass = new Map<string, { hit: DrumHit; merged: string[] }>()
  for (const hit of sorted) {
    const previous = lastByClass.get(hit.class5)
    if (
      previous !== undefined &&
      previous.merged.length === 0 &&
      hit.onset_s - previous.hit.onset_s <= FLAM_WINDOW_S
    ) {
      previous.merged.push(hit.id)
      continue
    }
    const entry = { hit, merged: [] as string[] }
    kept.push(entry)
    lastByClass.set(hit.class5, entry)
  }
  const floor = minTick(grid)
  const anchors = kept.map((k) => Math.max(floor, timeToTick(grid, k.hit.onset_s)))
  const swingBars = swingBarsOf(grid, anchors, options.swingBars)
  const out = kept.map(({ hit, merged }, i): QuantizedHit => {
    const { tick: onTick, step } = snapTick(grid, anchors[i] as number, swingBars)
    const residualMs = (hit.onset_s - tickToTime(grid, onTick)) * 1000
    return {
      hitId: hit.id,
      mergedIds: merged,
      class5: hit.class5,
      gmNote: hit.gm_note,
      onTick,
      ...positionOfTick(grid, onTick),
      residualMs,
      residualFlagged: isFarFromGrid(timeToTick(grid, hit.onset_s), onTick, step),
      flam: merged.length > 0,
    }
  })
  return { hits: out, swingBars: sortedBars(swingBars) }
}

// Snaps a fractional tick to the grid of its bar; `step` is the grid step where it lands.
export function snapTickToGrid(
  grid: BeatGrid,
  ft: number,
  swingBars: readonly number[],
): { tick: number; step: number } {
  return snapTick(grid, Math.max(minTick(grid), ft), new Set(swingBars))
}

// Snaps one time (e.g. a chord change) to the grid used for notes, given their swing bars.
export function snapTimeToGrid(grid: BeatGrid, t: number, swingBars: readonly number[]): number {
  return snapTickToGrid(grid, timeToTick(grid, t), swingBars).tick
}
