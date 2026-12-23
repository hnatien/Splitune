import { type BeatGrid, barOfBeat, PPQ, positionOfTick } from '../grid/beatgrid.ts'
import type { DrumHit } from '../types.ts'

// Drum levels (step 25, V13). Deterministic; the UI explains each rule.
// - as_transcribed: every hit.
// - core_groove: kick, snare and the time line (hi-hat, or ride when the time is kept on the
//   ride) on the song's main pattern. Toms, crashes and other cymbals are dropped. A fill bar (a
//   bar holding less than FILL_SHARE of the main pattern of bars of its length: the groove stops
//   for the fill) is replaced by the groove around it. A fill of a beat or less at the end of a bar
//   keeps most of the pattern, so it stays as played.
// - A pattern that differs from the main one but repeats in consecutive bars is a section's own
//   groove (a half-time bridge, a ride chorus), not a fill: it stays, and a fill inside or right
//   after it gets that groove back.
// - simplified: every hit, with the hi-hat thinned to eighths (on the beat and the "and"; in a
//   swing bar, the beat and the third triplet). Ghost notes would also go, but notes.drums has no
//   velocity yet, so none are dropped.
// The main pattern of a bar length is every (kit piece, position in bar) found in at least half
// of the non-pickup bars of that length that have hits. A song can mix swung and straight bars, so
// a pattern is moved to a bar's own grid before it is compared with the bar or written into it.

export type DrumLevel = 'as_transcribed' | 'core_groove' | 'simplified'

export const FILL_SHARE = 0.5

export interface LevelHit {
  id: string
  class5: DrumHit['class5']
  gmNote: number
  onTick: number
  confidence: number
}

const RIDES: ReadonlySet<number> = new Set([51, 53, 59])
const timeLine = (h: Pick<LevelHit, 'class5' | 'gmNote'>) =>
  h.class5 === 'hihat' || (h.class5 === 'cymbals' && RIDES.has(h.gmNote))
const core = (h: Pick<LevelHit, 'class5' | 'gmNote'>) =>
  h.class5 === 'kick' || h.class5 === 'snare' || timeLine(h)

interface Placed {
  bar: number
  startTick: number // the bar's first tick
  length: number // beats
  offset: number // ticks from the bar's start
}

function place(grid: BeatGrid, onTick: number): Placed {
  const position = positionOfTick(grid, onTick)
  const offset = (position.beat - 1) * PPQ + position.tick
  const { length } = barOfBeat(grid, Math.floor(onTick / PPQ))
  return { bar: position.bar, startTick: onTick - offset, length, offset }
}

const element = (h: Pick<LevelHit, 'gmNote'>, offset: number) => `${h.gmNote}@${offset}`

type Pattern = ReadonlyMap<string, number> // element → share of the bars that hold it

export interface MainPattern {
  byLength: Map<number, Pattern> // per bar length (beats)
  fillBars: number[]
  grooveOf: Map<number, Pattern> // fill bar → the groove it interrupts
}

// The same place in the beat on the other grid: an eighth is the swung third triplet, and the
// 1/16s around it go to their nearest triplets.
const TO_SWING: Readonly<Record<number, number>> = { 240: 320, 480: 640, 720: 640 }
const TO_STRAIGHT: Readonly<Record<number, number>> = { 320: 240, 640: 480 }

function onGrid(pattern: Pattern, swung: boolean): Pattern {
  const map = swung ? TO_SWING : TO_STRAIGHT
  const out = new Map<string, number>()
  for (const [e, share] of pattern) {
    const [gm, offset] = e.split('@').map(Number) as [number, number]
    const inBeat = offset % PPQ
    const moved = `${gm}@${offset - inBeat + (map[inBeat] ?? inBeat)}`
    out.set(moved, Math.max(out.get(moved) ?? 0, share))
  }
  return out
}

function commonPattern(bars: readonly ReadonlySet<string>[]): Pattern {
  const counts = new Map<string, number>()
  for (const bar of bars) for (const e of bar) counts.set(e, (counts.get(e) ?? 0) + 1)
  return new Map(
    [...counts]
      .filter(([, n]) => n * 2 >= bars.length)
      .map(([e, n]) => [e, n / bars.length] as const),
  )
}

const shared = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  [...a].filter((e) => b.has(e)).length

const sameGroove = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  shared(a, b) >= FILL_SHARE * Math.max(a.size, b.size)

export function drumMainPattern(
  hits: readonly LevelHit[],
  grid: BeatGrid,
  swingBars: readonly number[] = [],
): MainPattern {
  const swing = new Set(swingBars)
  const bars = new Map<number, { length: number; elements: Set<string> }>()
  for (const h of hits) {
    const p = place(grid, h.onTick)
    if (p.bar < 0) continue
    const bar = bars.get(p.bar) ?? { length: p.length, elements: new Set<string>() }
    bar.elements.add(element(h, p.offset))
    bars.set(p.bar, bar)
  }
  const byLength = new Map<number, Pattern>()
  for (const length of new Set([...bars.values()].map((b) => b.length))) {
    const same = [...bars.values()].filter((b) => b.length === length)
    byLength.set(length, commonPattern(same.map((b) => b.elements)))
  }
  const breaks = [...bars]
    .filter(([bar, b]) => {
      const main = onGrid(byLength.get(b.length) ?? new Map(), swing.has(bar))
      const held = [...main.keys()].filter((e) => b.elements.has(e)).length
      return main.size > 0 && held / main.size < FILL_SHARE
    })
    .map(([bar]) => bar)
    .sort((a, b) => a - b)

  const fillBars: number[] = []
  const grooveOf = new Map<number, Pattern>()
  let current: { pattern: Pattern; length: number; lastBar: number } | undefined
  for (let i = 0; i < breaks.length; ) {
    const first = breaks[i] as number
    const { length } = bars.get(first) as { length: number }
    const run = [(bars.get(first) as { elements: Set<string> }).elements]
    while (true) {
      const next = bars.get(first + run.length)
      if (
        breaks[i + run.length] !== first + run.length ||
        next?.length !== length ||
        !sameGroove(run.at(-1) as Set<string>, next.elements)
      )
        break
      run.push(next.elements)
    }
    // Only a bar that follows the section directly (or through its fills) belongs to it.
    if (current?.length !== length || current.lastBar !== first - 1) current = undefined
    const resumes =
      current !== undefined && sameGroove(run[0] as Set<string>, new Set(current.pattern.keys()))
    if (run.length > 1 && !resumes) {
      current = { pattern: commonPattern(run), length, lastBar: 0 }
    } else if (!resumes) {
      fillBars.push(first)
      grooveOf.set(first, current?.pattern ?? (byLength.get(length) as Pattern))
    }
    if (current !== undefined) current.lastBar = first + run.length - 1
    i += run.length
  }
  return { byLength, fillBars, grooveOf }
}

// A hit of the groove written into a fill bar: not in notes.drums, so its id is
// `groove:{bar}:{gm}@{offset}` and its confidence is the share of bars that hold it.
export interface GrooveHit extends LevelHit {
  generated: true
}

export function drumsAtLevel<T extends LevelHit>(
  hits: readonly T[],
  level: DrumLevel,
  grid: BeatGrid,
  swingBars: readonly number[],
): { hits: (T | GrooveHit)[]; fillBars: number[] } {
  const pattern = drumMainPattern(hits, grid, swingBars)
  const swing = new Set(swingBars)
  if (level === 'as_transcribed') return { hits: [...hits], fillBars: pattern.fillBars }
  if (level === 'simplified') {
    return {
      hits: hits.filter((h) => {
        if (h.class5 !== 'hihat') return true
        const p = place(grid, h.onTick)
        const inBeat = p.offset % PPQ
        return swing.has(p.bar)
          ? inBeat === 0 || inBeat === (2 * PPQ) / 3
          : inBeat % (PPQ / 2) === 0
      }),
      fillBars: pattern.fillBars,
    }
  }
  const fills = new Set(pattern.fillBars)
  const kept: (T | GrooveHit)[] = hits.filter(
    (h) => core(h) && !fills.has(place(grid, h.onTick).bar),
  )
  const firstHit = new Map<number, Placed>()
  for (const h of hits) {
    const p = place(grid, h.onTick)
    if (fills.has(p.bar) && !firstHit.has(p.bar)) firstHit.set(p.bar, p)
  }
  for (const [bar, p] of firstHit) {
    for (const [e, share] of onGrid(pattern.grooveOf.get(bar) ?? new Map(), swing.has(bar))) {
      const [gm, offset] = e.split('@').map(Number) as [number, number]
      const sample = hits.find((h) => h.gmNote === gm)
      if (sample === undefined || !core(sample)) continue
      kept.push({
        id: `groove:${bar}:${e}`,
        class5: sample.class5,
        gmNote: gm,
        onTick: p.startTick + offset,
        confidence: share,
        generated: true,
      })
    }
  }
  kept.sort((a, b) => a.onTick - b.onTick || a.gmNote - b.gmNote)
  return { hits: kept, fillBars: pattern.fillBars }
}
