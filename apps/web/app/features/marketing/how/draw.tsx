import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import {
  BASS_STRINGS,
  CHORDS,
  grain,
  loudness,
  type Note,
  type Part,
  RIFF,
  STRINGS,
} from '../home/song'

// What the drawings on How it works share (27 §3.2): a waveform and a staff of guitar tab, both read
// from the same bars (home/song.ts), so one moment stands at the same place in every picture.

/** Vertical strokes for a waveform between x0 and x1, centred on y. */
export function wavePath(
  level: (step: number) => number,
  { x0, x1, y, tall, gap, steps }: Record<'x0' | 'x1' | 'y' | 'tall' | 'gap' | 'steps', number>,
) {
  const count = Math.floor((x1 - x0) / gap)
  let d = ''
  for (let i = 0; i < count; i++) {
    const half = Math.max(
      1,
      Math.min(1, level((i / count) * steps)) * (0.55 + 0.45 * grain(i)) * tall,
    )
    d += `M${(x0 + gap * (i + 0.5)).toFixed(1)} ${(y - half).toFixed(1)}v${(half * 2).toFixed(1)}`
  }
  return d
}

/** Everything that sounds at a step, as one level. */
export const together = (step: number) =>
  (['vocals', 'guitar', 'piano', 'bass', 'drums'] as const).reduce(
    (sum, part) => sum + loudness(part, step),
    0,
  ) / 2.7

export const HUE: Record<Part, { fill: string; stroke: string; bg: string }> = {
  vocals: { fill: 'fill-stem-vocals', stroke: 'stroke-stem-vocals', bg: 'bg-stem-vocals' },
  guitar: { fill: 'fill-stem-guitar', stroke: 'stroke-stem-guitar', bg: 'bg-stem-guitar' },
  piano: { fill: 'fill-stem-keys', stroke: 'stroke-stem-keys', bg: 'bg-stem-keys' },
  bass: { fill: 'fill-stem-bass', stroke: 'stroke-stem-bass', bg: 'bg-stem-bass' },
  drums: { fill: 'fill-stem-drums', stroke: 'stroke-stem-drums', bg: 'bg-stem-drums' },
}

/** A part's strings with its frets on them, the chords above. */
export function Tab({
  x0,
  x1,
  y0,
  y1,
  steps,
  now,
  unsure,
  size,
  onPlate = false,
  part = 'guitar',
  notes = RIFF,
  staff = 'stroke-edge',
}: {
  x0: number
  x1: number
  /** The top and the bottom string. */
  y0: number
  y1: number
  steps: number
  /** The note sounding at this step is lit. */
  now?: number
  /** The note that starts at this step is one the app doubts (26 §5). */
  unsure?: number
  /** The frets' type size. */
  size: number
  /** Drawn on a teal sheet: the frets are cut out of it, and the strings need no letters. */
  onPlate?: boolean
  part?: 'guitar' | 'bass'
  notes?: readonly (Note & { fret: number })[]
  staff?: string
}): ReactNode {
  const x = (step: number) => x0 + ((x1 - x0) * step) / steps
  const strings = part === 'bass' ? BASS_STRINGS : STRINGS
  const w = size * 1.5
  const h = size * 1.55
  return (
    <>
      {strings.map((letter, i) => {
        const y = y0 + ((y1 - y0) * i) / (strings.length - 1)
        return (
          <g key={letter}>
            <path d={`M${x0} ${y}H${x1}`} className={staff} strokeWidth="1.2" />
            {!onPlate && (
              <text
                x={x0 - 12}
                y={y + 5}
                textAnchor="end"
                fontSize="14"
                className="fill-muted-foreground"
              >
                {letter}
              </text>
            )}
          </g>
        )
      })}
      {CHORDS.slice(0, Math.ceil(steps / 16)).map((chord, i) => (
        <text
          key={chord}
          x={x(i * 16)}
          y={y0 - h * 0.5 - size * 0.7}
          fontSize={size * 1.4}
          fontWeight="500"
          className="fill-foreground"
        >
          {chord}
        </text>
      ))}
      {notes
        .filter((note) => note.t < steps)
        .map((note) => {
          const y = y0 + (y1 - y0) * note.row
          const lit = now !== undefined && now >= note.t && now < note.t + note.d
          const doubt = note.t === unsure
          return (
            <g key={note.t} transform={`translate(${x(note.t).toFixed(1)} ${y.toFixed(1)})`}>
              <rect
                y={-h / 2}
                width={w}
                height={h}
                rx={w * 0.32}
                strokeWidth="2"
                strokeDasharray="5 4"
                className={cn(
                  lit ? 'fill-foreground' : onPlate ? 'fill-background' : HUE[part].fill,
                  doubt && 'fill-background stroke-unsure',
                )}
              />
              <text
                x={w / 2}
                y={size * 0.36}
                textAnchor="middle"
                fontSize={size}
                fontWeight="500"
                className={cn(
                  lit ? 'fill-background' : onPlate ? 'fill-foreground' : 'fill-tile-foreground',
                  doubt && 'fill-foreground',
                )}
              >
                {note.fret}
              </text>
              {doubt && (
                <text
                  x={w + 2}
                  y={-h / 2 + 1}
                  fontSize={size}
                  fontWeight="500"
                  className="fill-unsure"
                >
                  ?
                </text>
              )}
            </g>
          )
        })}
    </>
  )
}

/** The invented song's sleeve, as the motion card draws it. */
export function Sleeve({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 52 52" className={cn('shrink-0', className)}>
      <rect width="52" height="52" rx="9" className="fill-art-sky-deep" />
      <circle cx="37" cy="16" r="7" className="fill-art-brass" />
      <path d="M11 31H41L34 41H18ZM25 28V13L14 28Z" className="fill-art-light" />
      <path
        d="M4 45q5.5 -4 11 0t11 0 11 0 11 0"
        className="fill-none stroke-art-teal-mid"
        strokeWidth="2.2"
      />
    </svg>
  )
}
