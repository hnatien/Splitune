import { Link } from '@tanstack/react-router'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { ExampleLink } from '../../onboarding/example-link'
import { type Part, range, SCALE, TOTAL_RECORDINGS } from '../benchmarks-data'
import { ARROW_LINK, LinkArrow, SITE } from '../page-kit'
import {
  BAR_S,
  BASS_NOTES,
  DRUM_HITS,
  GUITAR_NOTES,
  type Level,
  LOOP,
  PIANO_NOTES,
  VOCAL_NOTES,
} from '../riff'
import { ASIDE } from './layout'

// Every part Splitune writes out (27 §3.1), as one band score: the riff's four bars for five
// players, each in the notation the app gives them, with what each scores in our own tests at the
// end of its line. All ink, and still: it is a page to read. The bars line up from the singer to
// the drums, and a narrower page shows fewer of them at the same size.

const EIGHTH = 32
const BARS = 4
const WIDTH = EIGHTH * 8 * BARS
const T0 = LOOP.t0
/** Where a time falls: a little into its eighth, clear of the bar line. */
const x = (t: number) => ((t - T0) / BAR_S) * EIGHTH * 8 + EIGHTH * 0.42
const inBars = ({ t0 }: { t0: number }) => t0 >= LOOP.t0 - 1e-6 && t0 < LOOP.t1 - 1e-6
/** Where a held note's bar starts, so its head stands where a number's middle would. */
const from = (t: number) => x(t) - 8
const lengthOf = (t0: number, t1: number) => ((t1 - t0) / BAR_S) * EIGHTH * 8

const LINE = 15
/** Ink, or an empty dashed shape where the transcription is unsure (26 §5). */
const shape = (band: Level) =>
  band === 'low'
    ? 'fill-background stroke-conf-low-edge [stroke-dasharray:3_2.5]'
    : 'fill-foreground'

/** Strings from the thinnest down, and the fret on each. */
function Frets({ notes, strings }: { notes: typeof GUITAR_NOTES; strings: number }) {
  const y = (string: number) => 10 + (string - 1) * LINE
  return (
    <>
      <Lines count={strings} y={(i) => y(i + 1)} />
      {notes.filter(inBars).map(({ id, string, fret, t0, band }) => (
        <g key={id}>
          <rect
            x={x(t0) - 8}
            y={y(string) - 9}
            width={16}
            height={18}
            rx={4}
            strokeWidth={1.25}
            className={band === 'low' ? shape('low') : 'fill-background'}
          />
          <text
            x={x(t0)}
            y={y(string)}
            dy="0.36em"
            textAnchor="middle"
            className="fill-foreground font-reading text-label"
          >
            {fret}
          </text>
        </g>
      ))}
    </>
  )
}

function Lines({ count, y }: { count: number; y: (i: number) => number }) {
  return Array.from({ length: count }, (_, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a staff's lines are positional
    <line key={i} x1={0} x2={WIDTH} y1={y(i)} y2={y(i)} className="stroke-border-strong" />
  ))
}

function Melody() {
  const notes = VOCAL_NOTES.filter(inBars)
  const y = (pitch: number) => 10 + (72 - pitch) * 5
  // The sung line slides from note to note.
  const line = notes
    .map(({ pitch, t0, t1 }, i) => {
      const [start, to] = [from(t0), from(t0) + lengthOf(t0, t1)]
      const next = notes[i + 1]
      const joined = next && next.t0 - t1 < 0.1
      const slide = joined
        ? `C${to + 5} ${y(pitch)} ${from(next.t0) - 5} ${y(next.pitch)} ${from(next.t0)} ${y(next.pitch)}`
        : ''
      const before = notes[i - 1]
      const move = before && t0 - before.t1 < 0.1 ? 'L' : 'M'
      return `${move}${start} ${y(pitch)}H${joined ? to : to - 6}${slide}`
    })
    .join('')
  return (
    <>
      <path d={line} strokeWidth={1.5} className="fill-none stroke-foreground" />
      {notes.map(({ pitch, t0, t1, band }) => (
        <rect
          key={t0}
          x={from(t0)}
          y={y(pitch) - 4}
          width={lengthOf(t0, t1) - 2}
          height={8}
          rx={4}
          strokeWidth={1.25}
          className={shape(band)}
        />
      ))}
    </>
  )
}

function Keys() {
  const notes = PIANO_NOTES.filter(inBars)
  const y = (pitch: number) => 6 + (67 - pitch) * 3.4
  return notes.map(({ id, pitch, t0, t1, hand, band }) => (
    <rect
      key={id}
      x={from(t0)}
      y={y(pitch)}
      width={lengthOf(t0, t1) - 3}
      height={6}
      rx={2}
      strokeWidth={1.25}
      // The left hand is the quieter ink, below the right.
      className={cn(shape(band), hand === 'left' && band !== 'low' && 'fill-faint-foreground')}
    />
  ))
}

const KIT = ['cymbals', 'hihat', 'toms', 'snare', 'kick'] as const

function Hits() {
  const y = (lane: string) => 10 + KIT.indexOf(lane as (typeof KIT)[number]) * LINE
  return (
    <>
      <Lines count={KIT.length} y={(i) => 10 + i * LINE} />
      {DRUM_HITS.filter(inBars).map(({ id, lane, t0, band }) =>
        // As drummers read them: crosses for the cymbals, heads for the drums.
        lane === 'hihat' || lane === 'cymbals' ? (
          <path
            key={id}
            d={`M${x(t0) - 4} ${y(lane) - 4}l8 8m0 -8l-8 8`}
            strokeWidth={1.75}
            className="stroke-foreground [stroke-linecap:round]"
          />
        ) : (
          <circle
            key={id}
            cx={x(t0)}
            cy={y(lane)}
            r={5.5}
            strokeWidth={1.25}
            className={shape(band)}
          />
        ),
      )}
    </>
  )
}

const ROWS: {
  part: Part
  name: () => string
  written: () => string
  height: number
  notation: () => React.ReactNode
}[] = [
  {
    part: 'vocals',
    name: () => m['instrument.vocals'](),
    written: () => m['home.parts_vocals'](),
    height: 80,
    notation: () => <Melody />,
  },
  {
    part: 'guitar',
    name: () => m['instrument.guitar'](),
    written: () => m['home.parts_tab'](),
    height: 95,
    notation: () => <Frets notes={GUITAR_NOTES} strings={6} />,
  },
  {
    part: 'bass',
    name: () => m['instrument.bass'](),
    written: () => m['home.parts_tab'](),
    height: 65,
    notation: () => <Frets notes={BASS_NOTES} strings={4} />,
  },
  {
    part: 'piano',
    name: () => m['instrument.piano'](),
    written: () => m['home.parts_piano'](),
    height: 104,
    notation: () => <Keys />,
  },
  {
    part: 'drums',
    name: () => m['instrument.drums'](),
    written: () => m['home.parts_drums'](),
    height: 80,
    notation: () => <Hits />,
  },
]

/** The width a page shows: a bar and a half, two, three or all four. */
const CROP = 'w-[266.667%] sm:w-[200%] lg:w-[133.333%] xl:w-full'

export function Parts() {
  return (
    <section aria-labelledby="parts" className={cn(SITE, 'py-20 sm:py-28 lg:py-32')}>
      <div className="flex flex-col gap-x-16 gap-y-5 lg:flex-row lg:items-end lg:justify-between">
        <h2 id="parts" className="text-chapter text-balance lg:max-w-[12ch]">
          {m['home.parts_title']()}
        </h2>
        <div className={ASIDE}>
          <p className="max-w-[44ch] text-lead text-pretty text-muted-foreground">
            {m['home.parts_body']()}
          </p>
        </div>
      </div>
      <div className="mt-10 sm:mt-14">
        <p className="mb-6 text-right text-body-sm text-muted-foreground">
          {m['home.parts_score']({ scale: String(SCALE) })}
        </p>
        <ul className="flex flex-col max-sm:gap-9">
          {ROWS.map(({ part, name, written, height, notation }, i) => {
            const { low, high } = range(part)
            return (
              <li
                key={part}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-3 sm:grid-cols-[8rem_minmax(0,1fr)_7rem] lg:grid-cols-[8rem_minmax(0,1fr)_9rem]"
              >
                <span className="flex flex-col self-center sm:pr-4">
                  <ExampleLink
                    instrument={part}
                    aria-label={m['home.parts_example']({ part: name() })}
                    className="group -my-1 inline-flex w-fit items-center gap-1.5 rounded-media py-1 text-title"
                  >
                    {name()}
                    <LinkArrow />
                  </ExampleLink>
                  <span className="text-body-sm text-muted-foreground">{written()}</span>
                </span>
                <span className="relative overflow-hidden max-sm:col-span-full max-sm:row-start-2 max-sm:-mr-5 sm:py-5">
                  <span aria-hidden className={cn('relative block', CROP)}>
                    <svg
                      aria-hidden
                      viewBox={`0 0 ${WIDTH} ${height}`}
                      className="block h-auto w-full overflow-visible"
                    >
                      {notation()}
                    </svg>
                    {/* The bar lines run down the whole score, as a conductor's do. */}
                    {[0, 1, 2, 3, 4].map((bar) => (
                      <span
                        key={bar}
                        style={{ left: `${bar * 25}%` }}
                        className={cn(
                          'absolute w-px bg-border-strong',
                          bar === BARS && '-translate-x-px',
                          i === 0 ? 'top-0' : 'top-0 sm:-top-5',
                          i === ROWS.length - 1 ? 'bottom-0' : 'bottom-0 sm:-bottom-5',
                        )}
                      />
                    ))}
                  </span>
                </span>
                <span className="self-center text-right text-scene whitespace-nowrap tabular-nums">
                  {low}–{high}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
      <div className="mt-12 flex flex-col items-start gap-x-16 gap-y-3 sm:mt-16 lg:flex-row lg:items-center lg:justify-between">
        <p className="max-w-[64ch] text-body text-pretty text-muted-foreground">
          {m['home.parts_range']({ count: String(TOTAL_RECORDINGS) })}
        </p>
        <Link to="/benchmarks" className={ARROW_LINK}>
          {m['home.accuracy_link']()}
          <LinkArrow />
        </Link>
      </div>
    </section>
  )
}
