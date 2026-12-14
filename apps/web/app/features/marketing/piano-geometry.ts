// The hero piano's shape (hero-piano.tsx): an 88-key keyboard measured like a grand's and seen
// from the player's seat. Lengths are in white-key widths (23.5 mm): x runs along the keyboard from
// the left edge of A0, y is up from the white keys' tops, and z runs from their front edge back to
// the fallboard. The camera sits in front of the keys and above them and looks straight ahead, so
// the picture is shifted down onto the keys the way a product photograph is: the fallboard, a
// vertical plane, is drawn without foreshortening (the notes that fall down it are plain
// rectangles) and the key tops run away to a vanishing point above the picture.

export const A0 = 21
export const C8 = 108

const WHITE_PITCHES = new Set([0, 2, 4, 5, 7, 9, 11])
/**
 * Where a black key starts, measured from the left edge of the white key before it: 13 mm after
 * C and F, 16 mm after G, 19 mm after D and A. Only G♯ sits on the join between its neighbours;
 * C♯ and F♯ lean left of theirs and D♯ and A♯ lean right.
 */
const BLACK_LEFT: Record<number, number> = { 1: 0.553, 3: 0.809, 6: 0.553, 8: 0.681, 10: 0.809 }

/** White keys: 150 mm in view, a front face that runs down behind the key slip, 10 mm of dip. */
export const WHITE = { length: 6.38, face: 1.2, dip: 0.42, gap: 0.028, round: 0.07 } as const
/** Black keys: 13.7 mm wide and 95 mm long, 12 mm proud, narrowing to their cap; 8.5 mm of dip. */
export const BLACK = {
  width: 0.583,
  front: 2.34,
  height: 0.5,
  taper: 0.07,
  slope: 0.22,
  dip: 0.36,
} as const
/** The pivot a key turns on, behind the fallboard: the front of a held key drops furthest. */
const PIVOT = 9.6
/** The fallboard's height above the keys, and the felt along its foot. */
export const FALLBOARD = 8
export const FELT = 0.3
/** The rail in front of the keys: its top, below the white keys' tops, and how far down it shows. */
export const SLIP = { top: -0.55, bottom: -1.9, z: -0.2 } as const
/** The blocks that close the keyboard at each end. */
export const CHEEK = { width: 2.4, height: 0.9 } as const

export interface PianoKey {
  midi: number
  black: boolean
  /** The key's left edge. */
  x: number
  width: number
}

/** All 88 keys, A0 to C8, in pitch order. */
export const KEYS: readonly PianoKey[] = (() => {
  const keys: PianoKey[] = []
  let whites = 0
  for (let midi = A0; midi <= C8; midi++) {
    const pitch = midi % 12
    if (WHITE_PITCHES.has(pitch)) {
      keys.push({ midi, black: false, x: whites, width: 1 })
      whites += 1
    } else {
      keys.push({
        midi,
        black: true,
        x: whites - 1 + (BLACK_LEFT[pitch] ?? 0),
        width: BLACK.width,
      })
    }
  }
  return keys
})()

export const WHITE_KEYS = KEYS.filter((key) => !key.black).length

export const keyOf = (midi: number): PianoKey | undefined => KEYS[midi - A0]

/**
 * The camera: over the middle of the example riff's two hands (F2 to F4), 13 key widths above the
 * keys and 22 in front of them. A white key is 50 units wide at its front edge.
 */
const EYE = { x: 19.5, height: 13, back: 22 } as const
const FOCAL = 1100
export const VIEW = { width: 2600, height: 559 } as const
/** The fallboard's top is the top of the picture. */
const HORIZON = (-FOCAL * (EYE.height - FALLBOARD)) / (WHITE.length + EYE.back)

export type Point = readonly [x: number, y: number, z: number]

/** A point on the picture. */
export function project([x, y, z]: Point): [number, number] {
  const scale = FOCAL / (z + EYE.back)
  return [VIEW.width / 2 + scale * (x - EYE.x), HORIZON + scale * (EYE.height - y)]
}

const at = (point: Point) => {
  const [x, y] = project(point)
  return `${x.toFixed(1)} ${y.toFixed(1)}`
}
/** A face as a closed path. */
export const face = (corners: readonly Point[]) => `M${corners.map(at).join('L')}Z`

/** How far a key held by `held` (0 at rest, 1 on the key bed) has dropped at depth z. */
const drop = (z: number, dip: number, held: number) => (held * dip * (PIVOT - z)) / PIVOT

/** A white key's top, its front corners rounded, as it is when held by `held`. */
export function whiteTop(key: PianoKey, held = 0): string {
  const a = key.x + WHITE.gap
  const b = key.x + 1 - WHITE.gap
  const r = WHITE.round
  const p = (x: number, z: number): string => at([x, -drop(z, WHITE.dip, held), z])
  return `M${p(a, WHITE.length)}L${p(b, WHITE.length)}L${p(b, r)}Q${p(b, 0)} ${p(b - r, 0)}L${p(a + r, 0)}Q${p(a, 0)} ${p(a, r)}Z`
}

/** A white key's front face, which sinks behind the key slip as the key goes down. */
export function whiteFace(key: PianoKey, held = 0): string {
  const a = key.x + WHITE.gap
  const b = key.x + 1 - WHITE.gap
  const y = -drop(0, WHITE.dip, held)
  return face([
    [a, y, 0],
    [b, y, 0],
    [b, y - WHITE.face, 0],
    [a, y - WHITE.face, 0],
  ])
}

export interface BlackFaces {
  top: string
  front: string
  /** The side that faces the camera. */
  side: string
  /** The light along the cap's edge nearest the lamp. */
  sheen: string
}

/** A black key's faces as they are when held by `held`. */
export function blackFaces(key: PianoKey, held = 0): BlackFaces {
  const a = key.x
  const b = key.x + key.width
  const capA = a + BLACK.taper
  const capB = b - BLACK.taper
  const capFront = BLACK.front + BLACK.slope
  const low = (z: number) => -drop(z, BLACK.dip, held)
  const high = (z: number) => BLACK.height + low(z)
  const leftOfEye = (a + b) / 2 < EYE.x
  // Left of the camera a key shows its right side, right of it its left.
  const [foot, cap] = leftOfEye ? [b, capB] : [a, capA]
  return {
    top: face([
      [capA, high(capFront), capFront],
      [capB, high(capFront), capFront],
      [capB, high(WHITE.length), WHITE.length],
      [capA, high(WHITE.length), WHITE.length],
    ]),
    front: face([
      [a, low(BLACK.front), BLACK.front],
      [b, low(BLACK.front), BLACK.front],
      [capB, high(capFront), capFront],
      [capA, high(capFront), capFront],
    ]),
    side: face([
      [foot, low(BLACK.front), BLACK.front],
      [cap, high(capFront), capFront],
      [cap, high(WHITE.length), WHITE.length],
      [foot, low(WHITE.length), WHITE.length],
    ]),
    sheen: face([
      [capA + 0.05, high(capFront + 0.12), capFront + 0.12],
      [capA + 0.16, high(capFront + 0.12), capFront + 0.12],
      [capA + 0.16, high(WHITE.length), WHITE.length],
      [capA + 0.05, high(WHITE.length), WHITE.length],
    ]),
  }
}

/** Everything a black key shows at rest. A held key sinks inside this outline, between the whites. */
export function blackOutline(key: PianoKey): string {
  const { top, front, side } = blackFaces(key)
  return top + front + side
}

/** The shadow a black key lays on the white keys beside and in front of it, the lamp to its left. */
export function blackShadow(key: PianoKey, reach: number): string {
  const b = key.x + key.width
  return face([
    [key.x + 0.1, 0, BLACK.front - reach * 0.6],
    [b + reach, 0, BLACK.front - reach * 0.6],
    [b + reach, 0, WHITE.length],
    [key.x + 0.1, 0, WHITE.length],
  ])
}

/** A point mirrored in the fallboard: where its reflection in the lacquer is seen. */
const mirrored = ([x, y, z]: Point): Point => [x, y, 2 * WHITE.length - z]

/** A white key's top as the fallboard reflects it. */
export function whiteReflection(key: PianoKey): string {
  const a = key.x + WHITE.gap * 2
  const b = key.x + 1 - WHITE.gap * 2
  return face(
    (
      [
        [a, 0, WHITE.length],
        [b, 0, WHITE.length],
        [b, 0, 0],
        [a, 0, 0],
      ] as const
    ).map(mirrored),
  )
}

/** A black key's cap and front as the fallboard reflects them. */
export function blackReflection(key: PianoKey): string {
  const a = key.x + BLACK.taper
  const b = key.x + key.width - BLACK.taper
  return face(
    (
      [
        [a, BLACK.height, WHITE.length],
        [b, BLACK.height, WHITE.length],
        [b, BLACK.height, BLACK.front + BLACK.slope],
        [b, 0, BLACK.front],
        [a, 0, BLACK.front],
        [a, BLACK.height, BLACK.front + BLACK.slope],
      ] as const
    ).map(mirrored),
  )
}

/** The keys in painting order: the ones furthest from the camera's centre line first. */
export const paintOrder = (keys: readonly PianoKey[]): PianoKey[] =>
  [...keys].sort(
    (a, b) => Math.abs(b.x + b.width / 2 - EYE.x) - Math.abs(a.x + a.width / 2 - EYE.x),
  )

const left = -CHEEK.width
const right = WHITE_KEYS + CHEEK.width

/** The fixed parts of the instrument. */
export const CASE = {
  /** The fallboard, from the felt to the top of the picture. */
  fallboard: face([
    [left, FALLBOARD, WHITE.length],
    [right, FALLBOARD, WHITE.length],
    [right, 0, WHITE.length],
    [left, 0, WHITE.length],
  ]),
  felt: face([
    [0, FELT, WHITE.length],
    [WHITE_KEYS, FELT, WHITE.length],
    [WHITE_KEYS, -0.2, WHITE.length],
    [0, -0.2, WHITE.length],
  ]),
  /** The bed the keys sink towards: what shows in the gaps between them. */
  bed: face([
    [0, 0, WHITE.length],
    [WHITE_KEYS, 0, WHITE.length],
    [WHITE_KEYS, 0, 0],
    [WHITE_KEYS, SLIP.bottom, 0],
    [0, SLIP.bottom, 0],
    [0, 0, 0],
  ]),
  slip: face([
    [left, SLIP.top, SLIP.z],
    [right, SLIP.top, SLIP.z],
    [right, SLIP.bottom, SLIP.z],
    [left, SLIP.bottom, SLIP.z],
  ]),
  /** The ledge on top of the slip, which catches the light. */
  slipEdge: face([
    [left, SLIP.top, SLIP.z],
    [right, SLIP.top, SLIP.z],
    [right, SLIP.top, 0],
    [left, SLIP.top, 0],
  ]),
  cheeks: [
    [left, 0],
    [WHITE_KEYS, right],
  ].map(([a, b]) => {
    const [x0, x1] = [a as number, b as number]
    // The side of a cheek that faces the keys is the one the camera sees.
    const inner = x0 < 0 ? x1 : x0
    return {
      top: face([
        [x0, CHEEK.height, SLIP.z],
        [x1, CHEEK.height, SLIP.z],
        [x1, CHEEK.height, WHITE.length],
        [x0, CHEEK.height, WHITE.length],
      ]),
      front: face([
        [x0, CHEEK.height, SLIP.z],
        [x1, CHEEK.height, SLIP.z],
        [x1, SLIP.bottom, SLIP.z],
        [x0, SLIP.bottom, SLIP.z],
      ]),
      side: face([
        [inner, CHEEK.height, SLIP.z],
        [inner, CHEEK.height, WHITE.length],
        [inner, SLIP.top, WHITE.length],
        [inner, SLIP.top, SLIP.z],
      ]),
    }
  }),
}

/** Where the picture's rows are: the line the falling notes land on, and the keys' back and front. */
export const ROWS = {
  land: project([0, FELT, WHITE.length])[1],
  back: project([0, 0, WHITE.length])[1],
  front: project([0, 0, 0])[1],
  slip: project([0, SLIP.top, SLIP.z])[1],
} as const

/** A key's span across the fallboard, where its falling notes are drawn: [left, width]. */
export function lane(key: PianoKey): [number, number] {
  const inset = key.black ? 0.02 : 0.14
  const [a] = project([key.x + inset, 0, WHITE.length])
  const [b] = project([key.x + key.width - inset, 0, WHITE.length])
  return [a, b - a]
}
