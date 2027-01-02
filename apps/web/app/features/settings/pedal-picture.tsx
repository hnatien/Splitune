import { PlayIcon, RotateCcwIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

// Settings → Keyboard & pedal (27 §3.9): a two-sided page-turner pedal seen from where the player
// stands. The side being pressed goes down and takes the ink edge (26 §4.5: shape, not a fill);
// the side waiting to be learned has that edge dashed, as the first bar tapped for a loop has. The
// words beside it say the same, so it is hidden from assistive tech.

export type PedalSide = 'left' | 'right'

type Point = readonly [x: number, y: number]

const WIDTH = 480
const mirror = ([x, y]: Point): Point => [WIDTH - x, y]

/** A closed shape with its corners rounded by `radius`. */
function rounded(points: readonly Point[], radius: number): string {
  const towards = ([x, y]: Point, [toX, toY]: Point): string => {
    const length = Math.hypot(toX - x, toY - y)
    const share = Math.min(radius / length, 0.5)
    return `${(x + (toX - x) * share).toFixed(1)} ${(y + (toY - y) * share).toFixed(1)}`
  }
  return `${points
    .map((point, index) => {
      const before = points.at(index - 1) as Point
      const after = points[(index + 1) % points.length] as Point
      return `${index === 0 ? 'M' : 'L'}${towards(point, before)}Q${point.join(' ')} ${towards(point, after)}`
    })
    .join('')}Z`
}

const symmetric = (half: readonly Point[], radius: number) =>
  rounded([...half, ...half.map(mirror).reverse()], radius)
const FRONT = symmetric(
  [
    [94, 14],
    [60, 150],
    [60, 168],
  ],
  10,
)
const DECK = symmetric(
  [
    [94, 14],
    [59, 156],
  ],
  12,
)
const LEFT: Record<'slot' | 'lip' | 'face', Point[]> = {
  slot: [
    [105, 26],
    [235, 26],
    [235, 146],
    [75, 146],
  ],
  lip: [
    [105, 26],
    [235, 26],
    [235, 140],
    [76, 140],
  ],
  face: [
    [105, 26],
    [235, 26],
    [235, 132],
    [78, 132],
  ],
}
/** The rubber grooves across the toe end: where each starts, and its height. */
const GROOVES: Point[] = [
  [107, 96],
  [104, 106],
  [101, 116],
]

const outline = (part: keyof typeof LEFT, side: PedalSide, radius: number) =>
  rounded(side === 'left' ? LEFT[part] : LEFT[part].map(mirror), radius)

function Treadle({
  side,
  pressed,
  waiting,
}: {
  side: PedalSide
  pressed: boolean
  waiting: boolean
}) {
  const Sign = side === 'left' ? RotateCcwIcon : PlayIcon
  return (
    <g data-side={side} data-pressed={pressed || undefined} data-waiting={waiting || undefined}>
      <path d={outline('slot', side, 8)} className="fill-border" />
      <g
        className={cn(
          'transition-transform duration-(--duration-fast) ease-standard',
          pressed && 'translate-y-1.5',
        )}
      >
        {!pressed && <path d={outline('lip', side, 8)} className="fill-border-strong" />}
        <path
          d={outline('face', side, 8)}
          strokeWidth={pressed || waiting ? 2 : 1}
          strokeDasharray={waiting && !pressed ? '5 4' : undefined}
          className={cn('fill-hover stroke-edge', (pressed || waiting) && 'stroke-selected')}
        />
        {GROOVES.map(([x, y]) => (
          <line
            key={y}
            x1={side === 'left' ? x : WIDTH - x}
            x2={side === 'left' ? 217 : WIDTH - 217}
            y1={y}
            y2={y}
            strokeWidth="2"
            strokeLinecap="round"
            className="stroke-border-strong"
          />
        ))}
        <Sign
          x={(side === 'left' ? 166 : WIDTH - 166) - 13}
          y={46}
          width={26}
          height={26}
          strokeWidth={1.8}
          className={pressed || waiting ? 'text-foreground' : 'text-muted-foreground'}
        />
      </g>
    </g>
  )
}

export function PedalPicture({
  pressed,
  waiting,
  className,
}: {
  pressed: PedalSide | null
  waiting: PedalSide | null
  className?: string
}) {
  return (
    <svg aria-hidden data-slot="pedal-picture" viewBox="50 10 380 162" className={className}>
      <path d={FRONT} className="fill-border-strong" />
      <path d={DECK} className="fill-panel stroke-border-strong" />
      {(['left', 'right'] as const).map((side) => (
        <Treadle key={side} side={side} pressed={pressed === side} waiting={waiting === side} />
      ))}
    </svg>
  )
}
