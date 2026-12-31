import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { SCALE, score } from '../accuracy-data'
import { RIFF } from '../home/song'

// What Accuracy draws (27 §3.2). Everything that carries a figure is counted from it: a hundred notes
// are a hundred, and what was missed differs by shape, never by colour alone.

/** The tuning fork (26 §4.8): what a note is checked against. */
export function Fork({
  of,
  sizes,
  lazy = false,
  className,
}: {
  of: 'standing' | 'lying'
  sizes: string
  lazy?: boolean
  className?: string
}) {
  const file = (width: number) => `/art/fork/${of}-${width}.webp`
  return (
    <img
      alt=""
      src={file(800)}
      srcSet={[480, 800, 1200].map((width) => `${file(width)} ${width}w`).join(', ')}
      sizes={sizes}
      width={1200}
      height={of === 'standing' ? 1200 : 900}
      loading={lazy ? 'lazy' : 'eager'}
      decoding="async"
      className={cn('block w-full object-cover', className)}
    />
  )
}

const OPEN = [64, 59, 55, 50, 45, 40]
/** Two bars of the song every page draws, and an invented attempt at them. */
const PLAYED = RIFF.filter((note) => note.t < 32).map(({ t, d, row, fret }) => ({
  t,
  d,
  pitch: (OPEN[Math.round(row * 5)] as number) + fret,
}))
const MISSED = [6, 22]
const ADDED = [{ t: 11.5, d: 2.5, pitch: 61 }]
const FOUND = PLAYED.length - MISSED.length
/** The attempt, scored the way the tests are: the F1 of the notes written against the notes played. */
export const EXAMPLE = {
  found: FOUND,
  missed: MISSED.length,
  added: ADDED.length,
  score: score((2 * FOUND) / (PLAYED.length + FOUND + ADDED.length)),
}

function Roll({
  from,
  to,
  step,
  className,
}: {
  from: number
  to: number
  /** How wide a sixteenth is drawn: less on a small screen, so that its words keep their size. */
  step: number
  className: string
}) {
  const x = (t: number) => (t - from) * step + 2
  const y = (pitch: number) => (62 - pitch) * 10 + 28
  const inside = (note: { t: number }) => note.t >= from && note.t < to
  return (
    <svg aria-hidden viewBox={`0 0 ${(to - from) * step} 282`} className={cn('w-full', className)}>
      {Array.from({ length: (to - from) / 4 + 1 }, (_, i) => i * 4 * step).map((at) => (
        <path
          key={at}
          d={`M${at} 0V282`}
          className="stroke-foreground opacity-15"
          strokeWidth="2"
        />
      ))}
      {PLAYED.filter(inside).map(({ t, d, pitch }) => {
        const missed = MISSED.includes(t)
        return (
          <g key={t}>
            <rect
              x={x(t) + (missed ? 1.5 : 0)}
              y={y(pitch) + (missed ? 1.5 : 0)}
              width={d * step - 8 - (missed ? 3 : 0)}
              height={missed ? 21 : 24}
              rx={8}
              className={missed ? 'fill-none stroke-foreground' : 'fill-foreground'}
              strokeWidth="3"
            />
            {missed && (
              <text
                x={x(t)}
                y={y(pitch) + 44}
                fontSize="18"
                className="fill-foreground font-medium"
              >
                {m['accuracy.missed']()}
              </text>
            )}
          </g>
        )
      })}
      {ADDED.filter(inside).map(({ t, d, pitch }) => (
        <g key={t}>
          <rect
            x={x(t) + 1.5}
            y={y(pitch) + 1.5}
            width={d * step - 11}
            height={21}
            rx={8}
            className="fill-none stroke-foreground"
            strokeWidth="3"
          />
          <path
            d={Array.from(
              { length: Math.floor((d * step - 40) / 12) + 1 },
              (_, i) => `M${x(t) + 11 + i * 12} ${y(pitch) + 22}l9 -20`,
            ).join('')}
            className="stroke-foreground"
            strokeWidth="3"
          />
          <text
            x={x(t) + (d * step - 8) / 2}
            y={y(pitch) - 10}
            textAnchor="middle"
            fontSize="18"
            className="fill-foreground font-medium"
          >
            {m['accuracy.added']()}
          </text>
        </g>
      ))}
    </svg>
  )
}

/** An attempt at two bars and what it scores. The notes are drawn, the counts are text. */
export function Worked() {
  const counts = [
    { name: m['accuracy.found'](), value: EXAMPLE.found },
    { name: m['accuracy.missed'](), value: EXAMPLE.missed },
    { name: m['accuracy.added'](), value: EXAMPLE.added },
    { name: m['accuracy.score'](), value: EXAMPLE.score },
  ]
  return (
    <figure className="rounded-tile bg-plate-sand p-5 pt-6 sm:p-12 lg:p-16">
      <figcaption className="text-title">{m['accuracy.example']()}</figcaption>
      <Roll from={0} to={32} step={34} className="mt-8 max-lg:hidden" />
      <Roll from={0} to={32} step={24} className="mt-8 max-sm:hidden lg:hidden" />
      <Roll from={0} to={16} step={22} className="mt-6 sm:hidden" />
      <Roll from={16} to={32} step={22} className="mt-4 sm:hidden" />
      <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 sm:mt-12 sm:grid-cols-4">
        {counts.map(({ name, value }) => (
          <div key={name} className="flex flex-col-reverse border-t-2 border-foreground pt-3">
            <dt className="text-lead">{name}</dt>
            <dd className="text-show tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </figure>
  )
}

/** A hundred notes, the first `value` of them full and the rest hollow. */
export function Hundred({ value, className }: { value: number; className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 400 100" className={cn('w-full', className)}>
      {Array.from({ length: SCALE }, (_, i) => i).map((i) => (
        <circle
          key={i}
          cx={10 + (i % 20) * 20}
          cy={10 + Math.floor(i / 20) * 20}
          r={i < value ? 7 : 6}
          strokeWidth="1.5"
          className={i < value ? 'fill-current' : 'fill-none stroke-muted-foreground'}
        />
      ))}
    </svg>
  )
}

/** One arrow for each bend in the test: solid if it was found, a thin outline if not. */
export function Bends({ found, of, className }: { found: number; of: number; className: string }) {
  const across = 13
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${across * 30} ${Math.ceil(of / across) * 34}`}
      className={cn('w-full fill-none', className)}
    >
      {Array.from({ length: of }, (_, i) => i).map((i) => (
        <path
          key={i}
          transform={`translate(${(i % across) * 30 + 4} ${Math.floor(i / across) * 34 + 3})`}
          d="M0 25H4C13 25 15 17 15 4M10 9L15 3L20 9"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={i < found ? 4 : 1.5}
          className={i < found ? 'stroke-current' : 'stroke-muted-foreground'}
        />
      ))}
    </svg>
  )
}

/** A drum seen from above, its rim filled as far round as its score. */
export function Drum({ value, className }: { value: number; className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 120 120" className={cn('w-full fill-none', className)}>
      <circle cx="60" cy="60" r="53" strokeWidth="10" className="stroke-hover" />
      <circle
        cx="60"
        cy="60"
        r="53"
        pathLength={SCALE}
        strokeDasharray={`${value} ${SCALE}`}
        strokeWidth="10"
        transform="rotate(-90 60 60)"
        className="stroke-current"
      />
    </svg>
  )
}
