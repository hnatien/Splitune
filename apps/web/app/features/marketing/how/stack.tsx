import type { CSSProperties, ReactNode } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { CHORDS, loudness, PARTS } from '../home/song'
import { HUE, Tab, together, wavePath } from './draw'

// The song taken apart (27 §3.2): five sheets seen from above, each what the analysis makes of the
// same two bars, with one line through all of them at one moment. The sheets part once as the page
// opens (styles.css, `.layer`) and then stand still.

/** A sheet: time runs along its long side. */
const LONG = 500
const DEEP = 300
/** Where a point on the sheet falls in the picture: seen from above, turned to its corner. */
const X = 0.93
const Y = 0.34
const WIDE = (LONG + DEEP) * X
const TALL = (LONG + DEEP) * Y
const THICK = 9
const PLANE = `matrix(${X} ${Y} ${-X} ${Y} ${DEEP * X} 0)`
const at = (u: number, v: number) => [(DEEP + u - v) * X, (u + v) * Y] as const
const PLAIN = 'fill-raised'
const STEPS = 32
const NOW = 20.4
const u = (step: number) => 26 + ((LONG - 52) * step) / STEPS

function Beat() {
  return [0, 1, 2, 3, 4, 5, 6, 7].map((beat) => {
    const down = beat % 4 === 0
    const x = u(beat * 4)
    const now = Math.floor(NOW / 4) === beat
    return (
      <g key={beat}>
        <path
          d={`M${x} 0V${DEEP}`}
          className={down ? 'stroke-foreground' : 'stroke-border-strong'}
          strokeWidth={down ? 3 : 1.5}
        />
        <rect
          x={x + 10}
          y={DEEP / 2 - 17}
          width="34"
          height="34"
          rx={down ? 7 : 17}
          strokeWidth="2.5"
          className={
            now || down
              ? 'fill-foreground stroke-foreground'
              : 'fill-background stroke-border-strong'
          }
        />
      </g>
    )
  })
}

const LAYERS: { name: () => string; face: string; art: ReactNode }[] = [
  {
    name: () => m['how.layer_song'](),
    face: 'fill-plate-sand',
    art: (
      <path
        d={wavePath(together, {
          x0: 26,
          x1: LONG - 26,
          y: DEEP / 2,
          tall: 128,
          gap: 8.6,
          steps: STEPS,
        })}
        className="stroke-foreground"
        strokeWidth="4.6"
        strokeLinecap="round"
      />
    ),
  },
  { name: () => m['how.layer_beat'](), face: PLAIN, art: <Beat /> },
  {
    name: () => m['how.layer_parts'](),
    face: PLAIN,
    art: PARTS.map((part, i) => (
      <path
        key={part}
        d={wavePath((step) => loudness(part, step), {
          x0: 26,
          x1: LONG - 26,
          y: 36 + i * 57,
          tall: 25,
          gap: 8.6,
          steps: STEPS,
        })}
        className={HUE[part].stroke}
        strokeWidth="5"
        strokeLinecap="round"
      />
    )),
  },
  {
    name: () => m['how.layer_chords'](),
    face: PLAIN,
    art: [0, 1].map((bar) => (
      <g key={bar}>
        <rect
          x={u(bar * 16)}
          y="26"
          width={(LONG - 52) / 2 - 10}
          height={DEEP - 52}
          rx="22"
          className={bar === 1 ? 'fill-foreground' : 'fill-hover'}
        />
        <text
          x={u(bar * 16) + (LONG - 52) / 4 - 5}
          y={DEEP / 2 + 38}
          textAnchor="middle"
          fontSize="108"
          fontWeight="500"
          className={bar === 1 ? 'fill-background' : 'fill-foreground'}
        >
          {CHORDS[bar]}
        </text>
      </g>
    )),
  },
  {
    name: () => m['how.layer_yours'](),
    face: 'fill-plate-teal',
    art: (
      <Tab
        x0={26}
        x1={LONG - 26}
        y0={78}
        y1={DEEP - 30}
        steps={STEPS}
        now={NOW}
        size={24}
        onPlate
        staff="stroke-foreground opacity-40"
      />
    ),
  },
]

export function Stack({ closed = false, className }: { closed?: boolean; className?: string }) {
  const [frontX, frontY] = at(u(NOW), DEEP)
  return (
    <div
      {...(closed ? { 'aria-hidden': true } : { role: 'img', 'aria-label': m['how.stack_alt']() })}
      data-slot="stack"
      className={cn(
        'relative w-full',
        closed ? '[--gap:0.875rem]' : '[--gap:5.5rem] sm:[--gap:8.75rem] lg:[--gap:8.25rem]',
        className,
      )}
      style={{ paddingBottom: 'calc(var(--gap) * 4)' }}
    >
      {/* Holds the first sheet's room; the others hang below it. */}
      <div style={{ aspectRatio: `${WIDE} / ${TALL + THICK}` }} />
      {LAYERS.map(({ name, face, art }, i) => (
        <div
          key={face + String(i)}
          className={cn('absolute inset-x-0', !closed && 'layer')}
          style={
            { top: `calc(var(--gap) * ${i})`, zIndex: LAYERS.length - i, '--i': i } as CSSProperties
          }
        >
          <svg
            aria-hidden
            viewBox={`0 0 ${WIDE} ${TALL + THICK}`}
            className="block w-full overflow-visible"
          >
            <Sheet face={face}>
              {/* The moment lies under what is drawn, so a lit note stays readable. */}
              {!closed && (
                <path
                  d={`M${u(NOW)} 0V${DEEP}`}
                  className="layer-line stroke-foreground"
                  strokeWidth="3.5"
                />
              )}
              {(!closed || i === 0) && art}
            </Sheet>
          </svg>
          {!closed && (
            <span
              className="absolute left-0 pt-8.5 text-label whitespace-nowrap sm:pt-13 sm:text-title lg:pt-11 lg:text-heading"
              style={{ top: `${(100 * (DEEP * Y + THICK)) / (TALL + THICK)}%` }}
            >
              {name()}
            </span>
          )}
        </div>
      ))}
      {!closed && (
        // The one moment, down the front of every sheet.
        <span
          aria-hidden
          className="layer-line absolute w-0.5 -translate-x-1/2 rounded-full bg-foreground"
          style={{
            zIndex: LAYERS.length + 1,
            left: `${(100 * frontX) / WIDE}%`,
            top: `calc((100% - var(--gap) * 4) * ${(frontY / (TALL + THICK)).toFixed(4)})`,
            height: 'calc(var(--gap) * 4)',
          }}
        />
      )}
    </div>
  )
}

/** One sheet with its edge, and what is drawn on it lying flat. */
function Sheet({ face, children }: { face: string; children: ReactNode }) {
  const [left, bottom, right] = [at(0, DEEP), at(LONG, DEEP), at(LONG, 0)]
  const top = at(0, 0)
  const point = ([x, y]: readonly [number, number], drop = 0) => `${x} ${y + drop}`
  const edge = `M${point(left)}L${point(bottom)}L${point(right)}V${right[1] + THICK}L${point(bottom, THICK)}L${point(left, THICK)}Z`
  return (
    <>
      {/* The edge: a coloured sheet's own colour in shade, a plain one's outline. */}
      <path d={edge} className={face === PLAIN ? 'fill-border-strong' : face} />
      {face !== PLAIN && <path d={edge} className="fill-stage opacity-35" />}
      <path
        d={`M${point(top)}L${point(right)}L${point(bottom)}L${point(left)}Z`}
        className={cn(face, 'stroke-border-strong')}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <g transform={PLANE}>{children}</g>
    </>
  )
}
