import { describe, expect, it } from 'vitest'
import {
  A0,
  BLACK,
  blackFaces,
  blackOutline,
  C8,
  FALLBOARD,
  KEYS,
  keyOf,
  lane,
  paintOrder,
  project,
  ROWS,
  VIEW,
  WHITE,
  WHITE_KEYS,
  whiteFace,
  whiteTop,
} from './piano-geometry'

/** The numbers of a path, as [x, y] pairs. */
const points = (path: string) => {
  const numbers = (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
  return numbers.flatMap((x, i) => (i % 2 === 0 ? [[x, numbers[i + 1] as number] as const] : []))
}
const lowest = (path: string) => Math.max(...points(path).map(([, y]) => y))
const highest = (path: string) => Math.min(...points(path).map(([, y]) => y))

describe('the keyboard', () => {
  it('has 88 keys from A0 to C8: 52 white and 36 black', () => {
    expect(KEYS).toHaveLength(88)
    expect([KEYS[0]?.midi, KEYS.at(-1)?.midi]).toEqual([A0, C8])
    expect(WHITE_KEYS).toBe(52)
    expect(KEYS.filter((key) => key.black)).toHaveLength(36)
    expect([keyOf(21)?.black, keyOf(22)?.black, keyOf(60)?.black, keyOf(61)?.black]).toEqual([
      false,
      true,
      false,
      true,
    ])
  })

  it('lays the white keys side by side, middle C the twenty-fourth', () => {
    expect(KEYS.filter((key) => !key.black).map((key) => key.x)).toEqual(
      Array.from({ length: 52 }, (_, i) => i),
    )
    expect(keyOf(60)?.x).toBe(23)
  })

  it('sets the black keys where a piano has them, not on the joins', () => {
    const centre = (midi: number) => {
      const key = keyOf(midi)
      const join = keyOf(midi + 1)
      return (key?.x ?? 0) + BLACK.width / 2 - (join?.x ?? 0)
    }
    // C♯ and F♯ lean left of the join between their neighbours, D♯ and A♯ right; G♯ sits on it.
    expect(centre(61)).toBeLessThan(-0.1)
    expect(centre(66)).toBeLessThan(-0.1)
    expect(centre(63)).toBeGreaterThan(0.05)
    expect(centre(70)).toBeGreaterThan(0.05)
    expect(Math.abs(centre(68))).toBeLessThan(0.05)
  })
})

describe('the picture', () => {
  it('puts the fallboard at the top and the key slip at the foot', () => {
    expect(ROWS.land).toBeLessThan(ROWS.back)
    expect(ROWS.back).toBeLessThan(ROWS.front)
    expect(ROWS.front).toBeLessThan(ROWS.slip)
    expect(ROWS.slip).toBeLessThan(VIEW.height)
    expect(project([0, FALLBOARD, WHITE.length])[1]).toBeCloseTo(0, 5)
  })

  it('draws a white key 50 wide at its front and narrower at the fallboard', () => {
    const key = keyOf(60) as NonNullable<ReturnType<typeof keyOf>>
    const front = project([key.x + 1, 0, 0])[0] - project([key.x, 0, 0])[0]
    const back = project([key.x + 1, 0, WHITE.length])[0] - project([key.x, 0, WHITE.length])[0]
    expect(front).toBeCloseTo(50, 5)
    expect(back).toBeLessThan(front)
    expect(lane(key)[1]).toBeLessThan(back)
  })

  it('a held white key sinks: its top and its front face move down the picture', () => {
    const key = keyOf(57) as NonNullable<ReturnType<typeof keyOf>>
    expect(lowest(whiteTop(key, 1))).toBeGreaterThan(lowest(whiteTop(key, 0)) + 15)
    // The far end is nearer the pivot, so it drops less than the front.
    expect(highest(whiteTop(key, 1)) - highest(whiteTop(key, 0))).toBeLessThan(8)
    expect(highest(whiteFace(key, 1))).toBeGreaterThan(highest(whiteFace(key, 0)))
    // Halfway down is halfway between.
    expect(lowest(whiteTop(key, 0.5))).toBeCloseTo(
      (lowest(whiteTop(key, 0)) + lowest(whiteTop(key, 1))) / 2,
      0,
    )
  })

  it('a held black key sinks inside its own outline and keeps its cap above the whites', () => {
    const key = keyOf(58) as NonNullable<ReturnType<typeof keyOf>>
    const rest = blackFaces(key, 0)
    const held = blackFaces(key, 1)
    expect(highest(held.top)).toBeGreaterThan(highest(rest.top))
    expect(lowest(held.top)).toBeLessThan(lowest(blackOutline(key)))
  })

  it('paints the keys furthest from the camera first', () => {
    const order = paintOrder(KEYS.filter((key) => !key.black)).map((key) => key.midi)
    expect(order[0]).toBe(C8)
    // The last two painted are the keys either side of the camera's centre line: G3 and F3.
    expect(order.slice(-2).sort()).toEqual([53, 55])
  })
})
