import type * as React from 'react'
import { cn } from '@/lib/utils'

// The picture under Home's hero (27 §3.1): a piano keyboard seen from its bass end, the keys
// running away to the right. It is drawn, not photographed: 88 keys and the fallboard behind them
// projected through a pinhole camera into one SVG, in the theme's own greys (ivory and ebony in
// Dark, paper and ink in Light), and faded into the page towards the far end. In Light the lines
// are a step darker and the fallboard is paper: a fade into a white page greys whatever is dark.
//
// A key under the pointer goes down as a piano's does. A key is a lever on a pivot hidden behind
// the fallboard, so the part in view sinks almost level, the front a little further than the back:
// a white key by its dip behind the rail at the front, a black key down between the white keys
// until only its cap stands above them. Each key is its own group, painted furthest first, moved
// by a transform and clipped to what it could show at rest, which is what hides the part that has
// sunk. The pointer is tested against the key's outline at rest, an unpainted path that stays
// put: if the moving faces took the pointer, a key sinking away from it would hand it to the next
// key, rise, and take it back, over and over. Decorative, so it is hidden from assistive tech.

const W = 1600
const H = 640

/** The white keys of an 88-key piano, from A0. */
const WHITE_KEYS = 52
/**
 * Sizes in white-key widths (23.5 mm), after a grand's: 150 mm of white key in view and 10 mm of
 * dip; black keys 95 mm long, 12 mm proud, narrowing to their cap, and 9.5 mm of dip. The front
 * edge is at z = 0, the fallboard at z = WHITE_LENGTH and the pivot behind it at z = PIVOT.
 */
const WHITE_LENGTH = 6.4
const WHITE_DROP = 1
const WHITE_DIP = 0.42
const BLACK_WIDTH = 0.58
const BLACK_FRONT = 2.4
const BLACK_HEIGHT = 0.5
const BLACK_TAPER = 0.08
const BLACK_SLOPE = 0.25
const BLACK_DIP = 0.4
const PIVOT = 9.6
const FALLBOARD = 1.6
const GAP = 0.03

/** The camera: beside the bass end, a little above the keys, looking along them. */
const EYE = { x: -30, y: 3.4, z: -14 }
const YAW = (50 * Math.PI) / 180
const PITCH = (6 * Math.PI) / 180
const FOCAL = 1300
const NEAR = 0.4

type Point = [x: number, y: number, z: number]

/** A point on the picture, or null when it is behind the camera. */
function project([x, y, z]: Point): [number, number] | null {
  const dx = x - EYE.x
  const dy = y - EYE.y
  const dz = z - EYE.z
  const right = dx * Math.cos(YAW) - dz * Math.sin(YAW)
  const ahead = dx * Math.sin(YAW) + dz * Math.cos(YAW)
  const up = dy * Math.cos(PITCH) + ahead * Math.sin(PITCH)
  const depth = -dy * Math.sin(PITCH) + ahead * Math.cos(PITCH)
  if (depth < NEAR) return null
  return [W / 2 + (FOCAL * right) / depth, H * 0.6 - (FOCAL * up) / depth]
}

/** A face as a closed subpath; empty when any corner is behind the camera. */
function face(corners: Point[]): string {
  const points = corners.map(project)
  if (points.some((point) => point === null)) return ''
  return `M${(points as [number, number][]).map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`
}

/**
 * A held key as a transform of the drawn one. The key turns about its pivot by an angle small
 * enough that every point simply drops in proportion to its distance from the pivot, which on the
 * picture is the affine map that keeps two points of the pivot line and moves a front corner to
 * where it projects when held. Null when the key is behind the camera.
 */
function press(x: number, width: number, front: Point, dip: number): string | null {
  const a = project([x, front[1], PIVOT])
  const b = project([x + width, front[1], PIVOT])
  const rest = project(front)
  const held = project([front[0], front[1] - dip, front[2]])
  if (!a || !b || !rest || !held) return null
  // The normal to the pivot line, scaled so that the front corner is at 1.
  const nx = b[1] - a[1]
  const ny = a[0] - b[0]
  const k = 1 / (nx * (rest[0] - a[0]) + ny * (rest[1] - a[1]))
  const dx = (held[0] - rest[0]) * k
  const dy = (held[1] - rest[1]) * k
  const origin = nx * a[0] + ny * a[1]
  return `matrix(${[1 + dx * nx, dy * nx, dx * ny, 1 + dy * ny, -dx * origin, -dy * origin]
    .map((value) => value.toFixed(4))
    .join(',')})`
}

type Key = { i: number; press: string; top: string; body: string; side?: string }

const left = (i: number) => i - WHITE_KEYS / 2

/** Furthest first, so each key is painted over the ones behind it. */
const fromTheFar = Array.from({ length: WHITE_KEYS }, (_, i) => WHITE_KEYS - 1 - i)

const whiteKeys: Key[] = fromTheFar.flatMap((i) => {
  const a = left(i) + GAP
  const b = left(i) + 1 - GAP
  const held = press(a, b - a, [a, 0, 0], WHITE_DIP)
  const top = face([
    [a, 0, 0],
    [b, 0, 0],
    [b, 0, WHITE_LENGTH],
    [a, 0, WHITE_LENGTH],
  ])
  const front = face([
    [a, 0, 0],
    [b, 0, 0],
    [b, -WHITE_DROP, 0],
    [a, -WHITE_DROP, 0],
  ])
  // The camera sits left of every key, so a key's left side is the one that can show: it does
  // when the key before it is held down.
  const side = face([
    [a, 0, 0],
    [a, -WHITE_DROP, 0],
    [a, -WHITE_DROP, WHITE_LENGTH],
    [a, 0, WHITE_LENGTH],
  ])
  return held && top && front && side ? [{ i, press: held, top, body: front, side }] : []
})

/** The white keys' outline at rest: a held key sinks inside it, behind the rail at the front. */
const keybed = face([
  [left(0), 0, WHITE_LENGTH],
  [left(WHITE_KEYS), 0, WHITE_LENGTH],
  [left(WHITE_KEYS), 0, 0],
  [left(WHITE_KEYS), -WHITE_DROP, 0],
  [left(0), -WHITE_DROP, 0],
  [left(0), -WHITE_DROP, WHITE_LENGTH],
])

/** The board the keys run under, standing behind them. */
const fallboard = face([
  [left(0), -WHITE_DROP, WHITE_LENGTH],
  [left(WHITE_KEYS), -WHITE_DROP, WHITE_LENGTH],
  [left(WHITE_KEYS), FALLBOARD, WHITE_LENGTH],
  [left(0), FALLBOARD, WHITE_LENGTH],
])

const blackKeys: Key[] = fromTheFar
  // From A0 the white keys run A B C D E F G; no black key follows B, E or the last key.
  .filter((i) => i < WHITE_KEYS - 1 && i % 7 !== 1 && i % 7 !== 4)
  .flatMap((i) => {
    // The foot, on the white keys, and the narrower cap, set back from the front.
    const a = left(i) + 1 - BLACK_WIDTH / 2
    const b = a + BLACK_WIDTH
    const capA = a + BLACK_TAPER
    const capB = b - BLACK_TAPER
    const capFront = BLACK_FRONT + BLACK_SLOPE
    const held = press(a, BLACK_WIDTH, [a, 0, BLACK_FRONT], BLACK_DIP)
    const top = face([
      [capA, BLACK_HEIGHT, capFront],
      [capB, BLACK_HEIGHT, capFront],
      [capB, BLACK_HEIGHT, WHITE_LENGTH],
      [capA, BLACK_HEIGHT, WHITE_LENGTH],
    ])
    const front = face([
      [a, 0, BLACK_FRONT],
      [b, 0, BLACK_FRONT],
      [capB, BLACK_HEIGHT, capFront],
      [capA, BLACK_HEIGHT, capFront],
    ])
    const side = face([
      [a, 0, BLACK_FRONT],
      [capA, BLACK_HEIGHT, capFront],
      [capA, BLACK_HEIGHT, WHITE_LENGTH],
      [a, 0, WHITE_LENGTH],
    ])
    return held && top && front && side ? [{ i, press: held, top, body: front + side }] : []
  })

const held = (key: Key) => ({ '--press': key.press }) as React.CSSProperties
const clip = (key: Key) => `hero-piano-black-${key.i}`

export function HeroPiano({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      data-slot="hero-piano"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMax slice"
      strokeLinejoin="round"
      className={cn('hero-piano pointer-events-none', className)}
    >
      <defs>
        <clipPath id="hero-piano-keybed">
          <path d={keybed} />
        </clipPath>
        {blackKeys.map((key) => (
          <clipPath key={key.i} id={clip(key)}>
            <path d={key.top + key.body} />
          </clipPath>
        ))}
      </defs>
      <path d={fallboard} className="fill-panel stroke-border-strong" />
      <g clipPath="url(#hero-piano-keybed)">
        {whiteKeys.map((key) => (
          <g key={key.i} data-key="white" style={held(key)}>
            <path d={key.top + key.body} fill="none" />
            <g>
              <path d={key.side} className="fill-muted-foreground dark:fill-faint-foreground" />
              <path
                d={key.body}
                className="fill-border-strong stroke-edge dark:fill-muted-foreground dark:stroke-border"
              />
              <path
                d={key.top}
                className="fill-background stroke-edge dark:fill-foreground dark:stroke-border-strong"
              />
            </g>
          </g>
        ))}
      </g>
      {blackKeys.map((key) => (
        <g key={key.i} data-key="black" style={held(key)} clipPath={`url(#${clip(key)})`}>
          <path d={key.top + key.body} fill="none" />
          <g className="stroke-muted-foreground dark:stroke-border-strong">
            <path d={key.body} className="fill-muted-foreground dark:fill-background" />
            <path d={key.top} className="fill-foreground dark:fill-raised" />
          </g>
        </g>
      ))}
    </svg>
  )
}
