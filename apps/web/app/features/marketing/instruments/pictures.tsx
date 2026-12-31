import type { ReactNode } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { BASSLINE, CHORDS, HANDS, NOTES, PARTS, RIFF, STRINGS, TUNE } from '../home/song'
import { HUE, Tab } from '../how/draw'

// What each part looks like in practice (27 §3.2), drawn from the same bars of the one song
// (home/song.ts): one image each to a screen reader, and still. A picture whose words would fall
// under 11 px on a narrower screen is drawn again for it.

const WINDOW = 'bg-background shadow-(--elevation-popover)'

function Plate({
  alt,
  className,
  children,
}: {
  alt: string
  className: string
  children: ReactNode
}) {
  return (
    <div role="img" aria-label={alt} className={cn('overflow-hidden rounded-tile', className)}>
      {children}
    </div>
  )
}

/** A drawing for each range of screens. */
function Sizes<T extends { id: string; shown: string }>({
  of,
  children,
}: {
  of: readonly T[]
  children: (size: T) => ReactNode
}) {
  return of.map((size) => (
    <div key={size.id} className={size.shown}>
      {children(size)}
    </div>
  ))
}

const NOW = 7

interface NeckSize {
  id: string
  shown: string
  w: number
  nut: number
  /** The open string's length; a fret stands where it would on a real neck. */
  scale: number
  gap: number
  r: number
  size: number
}
const NECKS: NeckSize[] = [
  { id: 'phone', shown: 'sm:hidden', w: 335, nut: 52, scale: 1790, gap: 29, r: 14, size: 15 },
  {
    id: 'wide',
    shown: 'max-sm:hidden',
    w: 1312,
    nut: 190,
    scale: 4400,
    gap: 44,
    r: 25,
    size: 26,
  },
]
const TABS = [
  { id: 'phone', shown: 'sm:hidden', w: 287, steps: 16, fret: 14, h: 200 },
  { id: 'tablet', shown: 'max-sm:hidden xl:hidden', w: 600, steps: 32, fret: 16, h: 220 },
  { id: 'desktop', shown: 'max-xl:hidden', w: 960, steps: 32, fret: 20, h: 270 },
]

/** Guitar: the first bar's notes on the neck, over the tab they are read from. */
export function GuitarPicture() {
  return (
    <Plate alt={m['instruments.guitar_alt']()} className="bg-plate-teal">
      <Sizes of={NECKS}>{(size) => <Neck {...size} />}</Sizes>
      <div
        className={cn(
          WINDOW,
          'relative mx-3 -mt-2 mb-3 rounded-dialog p-3 sm:mx-12 sm:-mt-4 sm:mb-12 sm:p-6 lg:mx-24 lg:mb-20 lg:px-12 lg:py-10',
        )}
      >
        <Sizes of={TABS}>
          {({ w, h, steps, fret }) => (
            <svg aria-hidden viewBox={`0 0 ${w} ${h}`} className="block w-full">
              <Tab x0={24} x1={w - 6} y0={62} y1={h - 20} steps={steps} now={NOW} size={fret} />
            </svg>
          )}
        </Sizes>
      </div>
    </Plate>
  )
}

function Neck({ w, nut, scale, gap, r, size }: NeckSize) {
  const top = gap * 1.1
  const y = (string: number) => top + gap * (string + 0.5)
  const foot = top + gap * 6
  const fret = (n: number) => nut + scale * (1 - 2 ** (-n / 12))
  const frets = [1, 2, 3, 4, 5, 6].filter((n) => fret(n - 1) < w)
  // One dot for each place the bar uses; the next bar's are outlined.
  const places = new Map(
    RIFF.filter((note) => note.t < 32)
      .reverse()
      .map((note) => [`${note.row}-${note.fret}`, note]),
  )
  const sounding = RIFF.find((note) => NOW >= note.t && NOW < note.t + note.d)
  return (
    <svg aria-hidden viewBox={`0 0 ${w} ${foot + gap * 1.75}`} className="block w-full">
      <path
        d={`M${nut} ${top}L${nut * 0.55} ${top - gap * 0.55}H-10V${foot + gap * 0.55}H${nut * 0.55}L${nut} ${foot}Z`}
        className="fill-art-teal-mid"
      />
      <rect x={nut} y={top} width={w} height={foot - top} className="fill-art-teal-deep" />
      {frets.map((n) => (
        <g key={n}>
          <path
            d={`M${fret(n)} ${top}V${foot}`}
            className="stroke-art-light opacity-60"
            strokeWidth={r / 6}
          />
          {(n === 3 || n === 5) && (
            <circle
              cx={(fret(n - 1) + Math.min(fret(n), w + 40)) / 2}
              cy={y(2.5)}
              r={r * 0.42}
              className="fill-art-brass"
            />
          )}
          {(fret(n - 1) + fret(n)) / 2 < w - 10 && (
            <text
              x={(fret(n - 1) + fret(n)) / 2}
              y={foot + size * 1.25}
              textAnchor="middle"
              fontSize={size * 0.84}
              className="fill-foreground"
            >
              {n}
            </text>
          )}
        </g>
      ))}
      <rect
        x={nut - r * 0.2}
        y={top - 2}
        width={r * 0.4}
        height={foot - top + 4}
        className="fill-art-light"
      />
      {STRINGS.map((letter, i) => (
        <path
          key={letter}
          d={`M-10 ${y(i)}H${w + 10}`}
          className="stroke-art-light"
          strokeWidth={(0.05 + i * 0.022) * r}
        />
      ))}
      {[...places.values()].map((note) => {
        const lit = note.row === sounding?.row && note.fret === sounding.fret
        const next = note.t >= 16
        const x = note.fret ? (fret(note.fret - 1) + fret(note.fret)) / 2 : nut - r * 1.5
        return (
          <g key={`${note.row}-${note.fret}`} transform={`translate(${x} ${y(note.row * 5)})`}>
            {lit && <circle r={r * 1.3} className="fill-art-light opacity-30" />}
            <circle
              r={note.fret ? r : r * 0.8}
              className={cn(
                lit ? 'fill-foreground' : note.fret ? 'fill-stem-guitar' : 'fill-background',
                next && 'fill-art-teal-deep stroke-art-light',
              )}
              strokeWidth={next ? r / 9 : 0}
            />
            <text
              y={size * 0.35}
              textAnchor="middle"
              fontSize={note.fret ? size : size * 0.84}
              fontWeight="500"
              className={
                lit
                  ? 'fill-background'
                  : next
                    ? 'fill-art-light'
                    : note.fret
                      ? 'fill-tile-foreground'
                      : 'fill-foreground'
              }
            >
              {note.fret}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

const LINES = [
  { id: 'phone', shown: 'sm:hidden', w: 287, steps: 16, fret: 14, h: 138 },
  // Beside its text from 1024 px, the window is narrower than on a tablet until 1280.
  { id: 'beside', shown: 'max-lg:hidden xl:hidden', w: 368, steps: 32, fret: 13, h: 146 },
  { id: 'wide', shown: 'max-sm:hidden lg:max-xl:hidden', w: 560, steps: 32, fret: 16, h: 158 },
]

/** Bass: the same two bars on their root notes and as they were played. */
export function BassPicture() {
  const roots = BASSLINE.filter((note) => note.t % 16 === 0)
  return (
    <Plate
      alt={m['instruments.bass_alt']()}
      className="flex flex-col gap-3 bg-plate-violet p-3 sm:gap-5 sm:p-10 lg:p-12"
    >
      {[
        { name: m['practice.level_roots'](), notes: roots, held: true },
        { name: m['practice.level_full'](), notes: BASSLINE, held: false },
      ].map(({ name, notes, held }) => (
        <div key={name} className={cn(WINDOW, 'rounded-dialog p-4 sm:p-6')}>
          <p className="text-title">{name}</p>
          <Sizes of={LINES}>
            {({ w, h, steps, fret }) => {
              const y0 = 58
              const y1 = h - 16
              const x = (step: number) => 24 + ((w - 30) * step) / steps
              return (
                <svg aria-hidden viewBox={`0 0 ${w} ${h}`} className="mt-1 block w-full">
                  {/* A root is held for its whole bar. */}
                  {held &&
                    roots
                      .filter((note) => note.t < steps)
                      .map((note) => (
                        <path
                          key={note.t}
                          d={`M${x(note.t) + 12} ${y0 + (y1 - y0) * note.row}H${x(note.t + 16) - 16}`}
                          className="stroke-stem-bass opacity-60"
                          strokeWidth="7"
                          strokeLinecap="round"
                        />
                      ))}
                  <Tab
                    part="bass"
                    notes={notes}
                    x0={24}
                    x1={w - 6}
                    y0={y0}
                    y1={y1}
                    steps={steps}
                    size={fret}
                  />
                </svg>
              )
            }}
          </Sizes>
        </div>
      ))}
    </Plate>
  )
}

/** White keys left of a pitch, counted from C4; a black key stands on the line after its white. */
const WHITE = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]
const BLACK = [1, 3, 6, 8, 10]
const key = (pitch: number) => {
  const degree = ((pitch % 12) + 12) % 12
  return {
    black: BLACK.includes(degree),
    white: Math.floor(pitch / 12) * 7 + (WHITE[degree] as number),
  }
}
const KEYBOARDS = [
  { id: 'phone', shown: 'sm:hidden', w: 311, low: -12, keys: 15, fall: 300, deep: 96, step: 7.4 },
  {
    id: 'tablet',
    shown: 'max-sm:hidden lg:hidden',
    w: 640,
    low: -24,
    keys: 22,
    fall: 380,
    deep: 130,
    step: 9.4,
  },
  {
    id: 'desktop',
    shown: 'max-lg:hidden',
    w: 1184,
    low: -24,
    keys: 24,
    fall: 440,
    deep: 190,
    step: 10.6,
  },
]
const HELD = 4

/** Piano: the chords falling onto the keys that play them, a colour and a letter for each hand. */
export function PianoPicture() {
  return (
    <Plate
      alt={m['instruments.piano_alt']()}
      className="bg-plate-lime px-3 pt-3 sm:px-8 sm:pt-8 lg:px-16 lg:pt-16"
    >
      <div className={cn(WINDOW, 'overflow-hidden rounded-t-dialog')}>
        <Sizes of={KEYBOARDS}>{(size) => <Falling {...size} />}</Sizes>
      </div>
    </Plate>
  )
}

function Falling({ id, w, low, keys, fall, deep, step }: (typeof KEYBOARDS)[number]) {
  const white = w / keys
  const first = key(low).white
  const place = (pitch: number) => {
    const at = key(pitch)
    return at.black
      ? { x: (at.white - first + 1) * white - white * 0.3, w: white * 0.6, black: true }
      : { x: (at.white - first) * white + 1.5, w: white - 3, black: false }
  }
  // Every chord is struck twice in its bar.
  const notes = HANDS.flatMap(({ left, right }, bar) =>
    [
      { t: bar * 16, d: 8 },
      { t: bar * 16 + 10, d: 5 },
    ].flatMap((hit) => [
      ...left.filter((pitch) => pitch >= low).map((pitch) => ({ ...hit, pitch, hand: 'L' })),
      ...right.map((pitch) => ({ ...hit, pitch, hand: 'R' })),
    ]),
  )
  const y = (t: number) => fall - (t - HELD) * step
  const down = new Map(
    notes.filter((note) => note.t <= HELD && note.t + note.d > HELD).map((n) => [n.pitch, n.hand]),
  )
  const colour = (hand: string | undefined, rest: string) =>
    hand === 'L' ? 'fill-key-left' : hand === 'R' ? 'fill-key-right' : rest
  const pitches = Array.from({ length: Math.ceil((keys * 12) / 7) }, (_, i) => low + i)
  const size = Math.min(17, white * 0.6)
  return (
    <svg aria-hidden viewBox={`0 0 ${w} ${fall + deep}`} className="block w-full">
      <clipPath id={`falling-${id}`}>
        <rect width={w} height={fall} />
      </clipPath>
      <g clipPath={`url(#falling-${id})`}>
        {pitches
          .filter((pitch) => pitch % 12 === 0)
          .map((pitch) => (
            <path
              key={pitch}
              d={`M${place(pitch).x} 0V${fall}`}
              className="stroke-border"
              strokeWidth="1.5"
            />
          ))}
        {CHORDS.map((chord, bar) => (
          <g key={chord}>
            <path d={`M0 ${y(bar * 16)}H${w}`} className="stroke-border-strong" strokeWidth="1.5" />
            <text
              x={place(-1).x}
              y={Math.min(y(bar * 16), fall) - 12}
              fontSize={w > 400 ? 26 : 18}
              fontWeight="500"
              className="fill-foreground"
            >
              {chord}
            </text>
          </g>
        ))}
        {notes.map(({ t, d, pitch, hand }) => {
          const at = place(pitch)
          const tall = d * step - 5
          return (
            <g key={`${t}-${pitch}`} transform={`translate(${at.x} ${y(t) - tall})`}>
              <rect
                width={at.w}
                height={tall}
                rx={Math.min(9, at.w * 0.3)}
                className={colour(hand, '')}
              />
              {size >= 11 && !at.black && t > HELD && (
                <text
                  x={at.w / 2}
                  y={tall - 9}
                  textAnchor="middle"
                  fontSize={size}
                  fontWeight="500"
                  className={hand === 'L' ? 'fill-key-left-fg' : 'fill-key-right-fg'}
                >
                  {hand}
                </text>
              )}
            </g>
          )
        })}
      </g>
      <rect y={fall} width={w} height={deep} className="fill-key-black" />
      {pitches
        .filter((pitch) => !key(pitch).black)
        .map((pitch) => (
          <rect
            key={pitch}
            x={place(pitch).x}
            y={fall + 3}
            width={white - 3}
            height={deep + 20}
            className={colour(down.get(pitch), 'fill-key-white')}
          />
        ))}
      {pitches
        .filter((pitch) => key(pitch).black)
        .map((pitch) => (
          <rect
            key={pitch}
            x={place(pitch).x}
            y={fall}
            width={white * 0.6}
            height={deep * 0.6}
            rx={white * 0.08}
            className={colour(down.get(pitch), 'fill-key-black')}
          />
        ))}
      <path d={`M0 ${fall}H${w}`} className="stroke-foreground" strokeWidth="3" />
    </svg>
  )
}

/** The kit's lanes, top to bottom, and what is hit in each. The fill ends the second bar. */
const LANES = [
  { name: () => m['practice.drum_cymbals'](), hits: [0, 16], groove: false },
  {
    name: () => m['practice.drum_hihat'](),
    hits: NOTES.drums.filter((hit) => hit.row === 0 && hit.t % 16 > 0).map((hit) => hit.t),
    groove: true,
  },
  { name: () => m['practice.drum_toms'](), hits: [26, 27, 29, 30, 31], groove: false },
  {
    name: () => m['instruments.lane_snare'](),
    hits: NOTES.drums.filter((hit) => hit.row === 0.5).map((hit) => hit.t),
    groove: true,
  },
  {
    name: () => m['instruments.lane_kick'](),
    hits: NOTES.drums.filter((hit) => hit.row === 1).map((hit) => hit.t),
    groove: true,
  },
]
const GRIDS = [
  {
    id: 'phone',
    shown: 'sm:hidden',
    w: 335,
    x0: 84,
    steps: 16,
    from: 16,
    lane: 62,
    hit: 15,
    size: 14,
  },
  {
    id: 'tablet',
    shown: 'max-sm:hidden lg:hidden',
    w: 704,
    x0: 128,
    steps: 32,
    from: 0,
    lane: 76,
    hit: 18,
    size: 17,
  },
  {
    id: 'desktop',
    shown: 'max-lg:hidden',
    w: 1312,
    x0: 190,
    steps: 32,
    from: 0,
    lane: 100,
    hit: 34,
    size: 22,
  },
]

/** Drums: every hit in its drum's lane, the main groove in full colour and the rest beside it. */
export function DrumsPicture() {
  return (
    <div role="img" aria-label={m['instruments.drums_alt']()}>
      <Sizes of={GRIDS}>
        {({ w, x0, steps, from, lane, hit, size }) => {
          const x = (step: number) => x0 + ((w - x0) * (step - from + 0.5)) / steps
          const h = lane * LANES.length
          return (
            <svg aria-hidden viewBox={`0 0 ${w} ${h + 8}`} className="block w-full">
              {Array.from({ length: steps / 4 }, (_, beat) => from + beat * 4).map((step) => (
                <path
                  key={step}
                  d={`M${x(step)} 0V${h}`}
                  className={step % 16 ? 'stroke-border' : 'stroke-edge'}
                  strokeWidth={step % 16 ? 1.5 : 2.5}
                />
              ))}
              {LANES.map(({ name, hits, groove }, i) => (
                <g key={name()} transform={`translate(0 ${lane * (i + 0.5)})`}>
                  {i > 0 && (
                    <path d={`M0 ${-lane / 2}H${w}`} className="stroke-border" strokeWidth="1.5" />
                  )}
                  <text
                    y={size * 0.35}
                    fontSize={size}
                    fontWeight="500"
                    className="fill-foreground"
                  >
                    {name()}
                  </text>
                  {hits
                    .filter((step) => step >= from && step < from + steps)
                    .map((step) => {
                      const side = groove ? hit : hit * 0.86
                      return (
                        <rect
                          key={step}
                          x={x(step) - side / 2}
                          y={-side / 2}
                          width={side}
                          height={side}
                          rx={side * 0.26}
                          className={groove ? 'fill-stem-drums' : 'fill-art-brass'}
                        />
                      )
                    })}
                </g>
              ))}
            </svg>
          )
        }}
      </Sizes>
      <div className="mt-8 flex gap-8 text-label sm:mt-10 sm:text-title">
        {[
          { name: m['practice.level_groove'](), hue: 'bg-stem-drums' },
          { name: m['instruments.drums_rest'](), hue: 'bg-art-brass' },
        ].map(({ name, hue }) => (
          <span key={name} className="flex items-center gap-2.5">
            <span className={cn('size-4 rounded-media', hue)} />
            {name}
          </span>
        ))}
      </div>
    </div>
  )
}

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const ROLLS = [
  { id: 'phone', shown: 'sm:hidden', w: 287, h: 300, steps: 18, size: 14 },
  { id: 'beside', shown: 'max-lg:hidden xl:hidden', w: 368, h: 340, steps: 32, size: 13 },
  { id: 'wide', shown: 'max-sm:hidden lg:max-xl:hidden', w: 640, h: 440, steps: 32, size: 18 },
]

/** Vocals: the tune as notes on their pitches, joined by the line the voice takes between them. */
export function VocalsPicture() {
  return (
    <Plate alt={m['instruments.vocals_alt']()} className="bg-plate-pink p-3 sm:p-10 lg:p-12">
      <div className={cn(WINDOW, 'overflow-hidden rounded-dialog p-3 sm:p-6')}>
        <Sizes of={ROLLS}>
          {({ w, h, steps, size }) => {
            const x0 = size * 2.2
            const x = (step: number) => x0 + ((w - x0) * step) / steps
            const row = (h - 34) / 12
            const y = (pitch: number) => 34 + row * (13.5 - pitch)
            const tune = TUNE.filter((note) => note.t < steps)
            return (
              <svg aria-hidden viewBox={`0 0 ${w} ${h}`} className="block w-full">
                {Array.from({ length: 12 }, (_, i) => i + 2).map((pitch) => (
                  <g key={pitch}>
                    {!BLACK.includes(pitch % 12) && (
                      <rect
                        x={x0}
                        y={y(pitch) - row / 2 + 1}
                        width={w}
                        height={row - 2}
                        className="fill-raised"
                      />
                    )}
                    {tune.some((note) => note.pitch === pitch) && (
                      <text
                        y={y(pitch) + size * 0.35}
                        fontSize={size * 0.9}
                        className="fill-muted-foreground"
                      >
                        {`${NAMES[pitch % 12]}${pitch >= 12 ? 5 : 4}`}
                      </text>
                    )}
                  </g>
                ))}
                {[0, 16]
                  .filter((step) => step < steps)
                  .map((step) => (
                    <path
                      key={step}
                      d={`M${x(step)} 34V${h}`}
                      className="stroke-border-strong"
                      strokeWidth="1.5"
                    />
                  ))}
                {/* The first phrase, looped. */}
                <path
                  d={`M${x(0) + 2} 30V18a10 10 0 0 1 10 -10H${x(15) - 12}a10 10 0 0 1 10 10V30`}
                  className="fill-none stroke-foreground"
                  strokeWidth="2.5"
                />
                <path
                  d={tune
                    .slice(1)
                    .map((note, i) => {
                      const from = tune[i] as (typeof tune)[number]
                      const a = x(from.t + from.d) - 8
                      const b = x(note.t) + 8
                      const bend = Math.max(10, (b - a) / 2)
                      return `M${a} ${y(from.pitch)}C${a + bend} ${y(from.pitch)} ${b - bend} ${y(note.pitch)} ${b} ${y(note.pitch)}`
                    })
                    .join('')}
                  className="fill-none stroke-stem-vocals opacity-60"
                  strokeWidth="3.5"
                />
                {tune.map((note) => {
                  const long = x(Math.min(steps, note.t + note.d)) - x(note.t) - 4
                  return (
                    <g key={note.t} transform={`translate(${x(note.t) + 2} ${y(note.pitch)})`}>
                      <rect
                        y={-row * 0.62}
                        width={long}
                        height={row * 1.24}
                        rx={row * 0.4}
                        className="fill-stem-vocals"
                      />
                      <text
                        x={Math.min(size * 0.55, (long - size * 0.68) / 2)}
                        y={size * 0.35}
                        fontSize={size}
                        fontWeight="500"
                        className="fill-tile-foreground"
                      >
                        {NAMES[note.pitch % 12]}
                      </text>
                    </g>
                  )
                })}
              </svg>
            )
          }}
        </Sizes>
      </div>
    </Plate>
  )
}

const LEVELS = { vocals: 82, guitar: 64, piano: 74, bass: 90, drums: 58 }
const PART = {
  vocals: () => m['instrument.vocals'](),
  guitar: () => m['instrument.guitar'](),
  piano: () => m['instrument.piano'](),
  bass: () => m['instrument.bass'](),
  drums: () => m['instrument.drums'](),
}

/** Another instrument: the chords as they come, and the five tracks to turn up or down. */
export function AlongPicture() {
  return (
    <div
      role="img"
      aria-label={m['instruments.along_alt']()}
      className={cn(WINDOW, 'rounded-dialog p-5 sm:p-8')}
    >
      <div className="flex items-baseline gap-5 sm:gap-8">
        {CHORDS.map((chord, i) => (
          <span
            key={chord}
            className={cn(
              i === 0 ? 'text-show' : 'text-scene text-muted-foreground',
              i === 0 && 'border-b-3 border-foreground pb-1',
            )}
          >
            {chord}
          </span>
        ))}
      </div>
      <div className="mt-8 flex flex-col gap-4">
        {PARTS.map((part) => (
          <div key={part} className="grid grid-cols-[4.5rem_1fr] items-center gap-4">
            <span className="text-label">{PART[part]()}</span>
            <span className="relative h-1.5 rounded-full bg-hover">
              <span
                className={cn('absolute inset-y-0 left-0 rounded-full', HUE[part].bg)}
                style={{ width: `${LEVELS[part]}%` }}
              />
              <span
                className="absolute top-1/2 size-4 -translate-1/2 rounded-full bg-foreground"
                style={{ left: `${LEVELS[part]}%` }}
              />
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
