import { type BeatGrid, beatLabel, minTick, PPQ, timeToTick } from '../grid/beatgrid.ts'

// Notes that snap to one tick although they were clearly played one after the other (07 §2.5).
// A strum's notes follow each other closely, so only a gap this long splits a tick into onsets.
export const SPREAD_GAP_S = 0.045
const THIRTY_SECOND = PPQ / 8
// Nominal distance of a grace note before its main note: a position to sort and clip by, not a
// written value.
const GRACE_TICKS = 40
const MAX_GRACES = 2

export interface SpreadPlace {
  onTick: number
  graceOf?: number // the main note's tick, when this one is written as a grace note
}

interface Onset {
  members: number[] // input indices
  raw: number // fractional tick of its first note
}

function onsetsOf(members: readonly number[], times: readonly number[], grid: BeatGrid): Onset[] {
  const sorted = [...members].sort((a, b) => (times[a] as number) - (times[b] as number) || a - b)
  const out: Onset[] = []
  let last = Number.NEGATIVE_INFINITY
  for (const i of sorted) {
    const t = times[i] as number
    if (t - last > SPREAD_GAP_S) out.push({ members: [], raw: timeToTick(grid, t) })
    ;(out.at(-1) as Onset).members.push(i)
    last = t
  }
  return out
}

// New places for the notes that must leave their tick, by input index; every other note stays.
// The largest onset (the latest of equals) keeps the tick. Earlier ones become grace notes. A
// later one takes the 32nd after it, or the main one the 32nd before, when it was played nearer to
// that and the bar is straight: a finer grid in that beat only.
export function spreadOnsets(
  times: readonly number[],
  onTicks: readonly number[],
  grid: BeatGrid,
  swingBars: readonly number[],
): Map<number, SpreadPlace> {
  const swing = new Set(swingBars)
  const straight = (tick: number) => !swing.has(beatLabel(grid, Math.floor(tick / PPQ)).bar)
  const byTick = new Map<number, number[]>()
  onTicks.forEach((tick, i) => {
    byTick.set(tick, [...(byTick.get(tick) ?? []), i])
  })
  const out = new Map<number, SpreadPlace>()
  const taken = new Set<number>()
  for (const tick of [...byTick.keys()].sort((a, b) => a - b)) {
    const onsets = onsetsOf(byTick.get(tick) as number[], times, grid)
    if (onsets.length < 2) continue
    let main = 0
    onsets.forEach((o, k) => {
      if (o.members.length >= (onsets[main] as Onset).members.length) main = k
    })
    const mainOnset = onsets[main] as Onset
    const later = onsets.slice(main + 1)
    let mainTick = tick
    if (later.length > 0) {
      const before = tick - THIRTY_SECOND
      if ((later[0] as Onset).raw > tick + THIRTY_SECOND / 2 && straight(tick)) {
        taken.add(tick + THIRTY_SECOND)
        for (const i of later.flatMap((o) => o.members)) {
          out.set(i, { onTick: tick + THIRTY_SECOND })
        }
      } else if (
        mainOnset.raw < tick - THIRTY_SECOND / 2 &&
        before >= minTick(grid) &&
        straight(before) &&
        !taken.has(before)
      ) {
        mainTick = before
        for (const i of mainOnset.members) out.set(i, { onTick: before })
      }
    }
    const earlier = onsets.slice(0, main)
    if (mainTick - MAX_GRACES * GRACE_TICKS < minTick(grid)) continue
    earlier.forEach((o, k) => {
      const place = Math.min(MAX_GRACES, earlier.length - k)
      for (const i of o.members) {
        out.set(i, { onTick: mainTick - place * GRACE_TICKS, graceOf: mainTick })
      }
    })
  }
  return out
}
