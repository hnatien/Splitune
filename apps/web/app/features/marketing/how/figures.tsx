import { FileMusicIcon, LinkIcon, type LucideIcon, MicIcon } from 'lucide-react'
import type * as React from 'react'
import { useRef } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { loopShare, useClockValue, useFrame } from '../demo-clock'
import { Transport } from '../live-player'
import { TILE } from '../page-kit'
import { Still } from '../product-still'
import { BAR_S, barAt, barStart, LOOP_BARS } from '../riff'
import { Loop, Move } from './loop'
import { HEAD, ROW, Tab } from './tab'
import { type Beat, FALL, SETTLE, TRAVEL, type Track } from './track'
import { BINS_PER_BAR, LEVELS, MIX, STEMS, type Stem, songLevels, wavePath } from './waves'

// How it works' figures (27 §3.2): one song, four bars of it enlarged, in the state each step
// leaves it. Each figure is one image with a text alternative and plays by itself (loop.tsx). A
// loop is short (five to seven seconds) and quick where it moves, and it opens and closes on its
// finished picture, so a glance lands on what the step gives you and the restart is not seen.

const ALL_BARS = [5, 6, 7, 8] as const

/**
 * How far right of the beat a guitar's wave is drawn over tab, in bins: the tab writes a note in
 * the middle of its eighth, so this puts a pluck's attack where its fret number will stand.
 */
const ON_THE_NUMBER = 1.5

/** A waveform stretched to its box, moved right by `shift` bins; no bin is cut by its edge. */
function Wave({
  levels,
  shift = 0,
  className,
}: {
  levels: readonly number[]
  shift?: number
  className: string
}) {
  return (
    <svg
      aria-hidden
      viewBox={`${-shift} 0 ${levels.length} 100`}
      preserveAspectRatio="none"
      className={cn('block size-full', className)}
    >
      <path d={wavePath(levels.slice(0, levels.length - Math.ceil(shift)))} />
    </svg>
  )
}

/** The line under a picture: what it shows now. */
const FOOT = 'px-5 pt-5 pb-6 sm:px-10 sm:pb-8 lg:px-14 lg:pt-8 lg:pb-10'
const PICTURE = 'px-5 pt-8 sm:px-10 sm:pt-12 lg:px-14 lg:pt-16'

/** A step's picture on the tile's own grey, with a line under it that says what it shows. */
function Figure({
  label,
  seconds,
  opens,
  status,
  children,
}: {
  label: string
  seconds: number
  /** Where its story begins: the first instant its finished picture has gone. */
  opens: number
  status: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className={cn(TILE, 'bg-panel [--paper:var(--panel)]')}>
      <Loop seconds={seconds} opens={opens}>
        <Still label={label} className={PICTURE}>
          {children}
        </Still>
        <div className={FOOT}>
          <p
            aria-hidden
            className="grid text-label text-muted-foreground *:col-start-1 *:row-start-1"
          >
            {status}
          </p>
        </div>
      </Loop>
    </div>
  )
}

/** A picture goes, or comes, in this many seconds. */
const FADE = 0.3
/** A hidden part is put back in its place this long after it has gone. */
const RESET = 0.05

/** There at rest; gone between `out` and `back`. */
const absent = (out: number, back: number): Track => [
  [0, { opacity: 1 }],
  [out, { opacity: 1 }],
  [out + FADE, { opacity: 0 }],
  [back, { opacity: 0 }],
  [back + FADE, { opacity: 1 }],
]
/** Away at rest; there between `back` and `out`. */
const present = (back: number, out: number): Track => [
  [0, { opacity: 0 }],
  [back, { opacity: 0 }],
  [back + FADE, { opacity: 1 }],
  [out, { opacity: 1 }],
  [out + FADE, { opacity: 0 }],
]

// ------------------------------------------------------------------------------------------------
// The title's picture: the song runs in from the right as sound and goes on to the left as tab.

/** Seconds for four bars to pass: half the riff's own tempo, so the numbers can still be read. */
export const TAPE_S = 20
const tape: Track = [
  [0, { transform: 'translateX(0)' }],
  [TAPE_S, { transform: 'translateX(calc(var(--bar) * -4))' }],
]
const TAPE_BARS = [...ALL_BARS, ...ALL_BARS, ...ALL_BARS]
const TAPE_WAVE = [...MIX, ...MIX, ...MIX]

export function Tape() {
  return (
    <Loop seconds={TAPE_S}>
      <Still label={m['how.tape_alt']()}>
        {/* Where the sound is read: the line, and what is on either side of it. */}
        <div
          className={cn(
            ROW,
            'relative mx-auto max-w-[160rem] overflow-hidden [--bar:15rem] [--line:62%] [--paper:var(--background)] md:[--bar:19rem] lg:[--bar:27rem] lg:[--line:50%]',
          )}
        >
          <div className="flex pb-5 text-label text-muted-foreground lg:pb-7">
            <span className="w-(--line) pr-4 text-right text-foreground">
              {m['how.tape_out']()}
            </span>
            <span className="pl-4">{m['how.tape_in']()}</span>
          </div>
          <div className="relative">
            <div className="relative w-(--line) overflow-hidden">
              <Move
                track={tape}
                className="relative left-[calc(100%-var(--bar)*8)] block w-[calc(var(--bar)*12)]"
              >
                <Tab bars={TAPE_BARS} />
              </Move>
            </div>
            <div className="absolute inset-y-0 right-0 left-(--line) overflow-hidden">
              <Move
                track={tape}
                className="relative left-[calc(var(--bar)*-4)] block h-full w-[calc(var(--bar)*12)]"
              >
                <span className={cn('block', HEAD)} />
                <span className="block h-[calc(var(--row)*6)]">
                  <Wave levels={TAPE_WAVE} shift={ON_THE_NUMBER} className="fill-waveform-rms" />
                </span>
              </Move>
            </div>
            <span className="absolute inset-y-0 left-(--line) w-0.5 -translate-x-1/2 rounded-full bg-playhead" />
          </div>
          {/* The tape comes out of the dark and goes back into it. */}
          <span className="absolute inset-y-0 left-0 w-1/6 bg-linear-to-r from-background to-transparent" />
          <span className="absolute inset-y-0 right-0 w-1/6 bg-linear-to-l from-background to-transparent" />
        </div>
      </Still>
    </Loop>
  )
}

// ------------------------------------------------------------------------------------------------
// 1 · A file is dropped onto an empty line and opens out into the song.

export const BRING_S = 4.8
const BRING = { clear: 1.4, fall: 2.1, land: 2.5, open: 2.47, named: 2.9 } as const
/** The wave opens from where the file lands, in pieces. */
const PIECES = 30
const LANDS_AT = 1 / 6

const opens = (i: number): Track => {
  const away = Math.abs((i + 0.5) / PIECES - LANDS_AT)
  const at = BRING.open + away * 0.5
  return [
    [0, { opacity: 1, transform: 'scaleY(1)' }],
    [BRING.clear, { opacity: 1, transform: 'scaleY(1)' }],
    [BRING.clear + FADE, { opacity: 0, transform: 'scaleY(1)' }],
    [BRING.clear + FADE + RESET, { opacity: 0, transform: 'scaleY(0.04)' }],
    [at, { opacity: 0, transform: 'scaleY(0.04)' }, SETTLE],
    [at + 0.45, { opacity: 1, transform: 'scaleY(1)' }],
  ]
}
const HELD = 'translateY(0) scale(1)'
const LANDED = 'translateY(var(--drop)) scale(0.92)'
const falls: Track = [
  [0, { opacity: 0, transform: HELD }],
  [BRING.clear, { opacity: 0, transform: HELD }],
  [BRING.clear + FADE, { opacity: 1, transform: HELD }],
  [BRING.fall, { opacity: 1, transform: HELD }, FALL],
  [BRING.land, { opacity: 1, transform: LANDED }],
  [BRING.land + 0.15, { opacity: 0, transform: LANDED }],
  [BRING.land + 0.15 + RESET, { opacity: 0, transform: HELD }],
]

const SOURCES: { id: string; icon: LucideIcon; name: () => string; detail: () => string }[] = [
  {
    id: 'file',
    icon: FileMusicIcon,
    name: () => m['instruments.source_file'](),
    detail: () => m['how.scene_file'](),
  },
  {
    id: 'link',
    icon: LinkIcon,
    name: () => m['instruments.source_link'](),
    detail: () => m['instruments.source_link_value'](),
  },
  {
    id: 'record',
    icon: MicIcon,
    name: () => m['instruments.source_record'](),
    detail: () => m['instruments.source_record_value'](),
  },
]
const CARD =
  'flex h-(--slot) min-w-0 flex-col items-center justify-center gap-1.5 rounded-panel px-2 text-center lg:flex-row lg:justify-start lg:gap-4 lg:px-6 lg:text-left'

function Source({ icon: Icon, name, detail }: (typeof SOURCES)[number]) {
  return (
    <>
      <Icon className="size-6 shrink-0 stroke-[1.6]" />
      <span className="flex min-w-0 max-w-full flex-col">
        <span className="text-label lg:text-title">{name()}</span>
        <span className="truncate text-body-sm text-muted-foreground max-lg:hidden">
          {detail()}
        </span>
      </span>
    </>
  )
}

/** The whole song, in pieces of so many `bins`. */
function Opening({ bins, className }: { bins: number; className: string }) {
  const song = songLevels(PIECES * bins)
  return (
    <div className={cn('absolute inset-0 flex', className)}>
      {Array.from({ length: PIECES }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: pieces are positional and never reorder
        <Move key={i} track={opens(i)} className="h-full min-w-0 flex-1">
          <Wave levels={song.slice(i * bins, (i + 1) * bins)} className="fill-waveform-rms" />
        </Move>
      ))}
    </div>
  )
}

export function BringFigure() {
  const [file, ...others] = SOURCES
  return (
    <Figure
      label={m['how.bring_alt']()}
      seconds={BRING_S}
      opens={BRING.clear + FADE}
      status={
        <Move track={absent(BRING.clear, BRING.named)} className="flex gap-3">
          <span className="text-foreground">{m['home.still_title']()}</span>
          <span className="tabular-nums">{m['how.scene_file_length']()}</span>
        </Move>
      }
    >
      <div className="[--slot:5rem] [--drop:calc(var(--slot)/2+var(--gap)+var(--wave)/2)] [--gap:1.5rem] [--wave:9rem] lg:[--slot:5.5rem] lg:[--gap:2.5rem] lg:[--wave:13rem]">
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {file && (
            <div className="relative">
              {/* Its place, once the file has gone into the song. */}
              <div
                className={cn(CARD, 'text-muted-foreground inset-ring inset-ring-border-strong')}
              >
                <Source {...file} />
              </div>
              <Move track={falls} className={cn(CARD, 'absolute inset-0 z-1 bg-pressed opacity-0')}>
                <Source {...file} />
              </Move>
            </div>
          )}
          {others.map((source) => (
            <div key={source.id} className={cn(CARD, 'bg-raised')}>
              <Source {...source} />
            </div>
          ))}
        </div>
        <div className="relative mt-(--gap) h-(--wave)">
          <span className="absolute inset-x-0 top-1/2 h-px bg-edge" />
          {/* Half as many bars where there is half the room, so they stay bars. */}
          <Opening bins={4} className="lg:hidden" />
          <Opening bins={8} className="max-lg:hidden" />
        </div>
      </div>
    </Figure>
  )
}

// ------------------------------------------------------------------------------------------------
// 2 · The song comes apart into its instruments; yours plays alone, then the band without it.

export const SPLIT_S = 6.6
const SPLIT = { without: 1.4, whole: 2.8, part: 3.7, apart: 4.5, named: 4.2, alone: 4.8 } as const
const QUIET = 0.25

const LANES: Record<Stem, { name: () => string; fill: string }> = {
  vocals: { name: () => m['instrument.vocals'](), fill: 'fill-stem-vocals' },
  guitar: { name: () => m['instrument.guitar'](), fill: 'fill-stem-guitar' },
  bass: { name: () => m['instrument.bass'](), fill: 'fill-stem-bass' },
  piano: { name: () => m['instrument.piano'](), fill: 'fill-stem-keys' },
  drums: { name: () => m['instrument.drums'](), fill: 'fill-stem-drums' },
}

const parts = (row: number): Track => {
  const apart = 'translateY(0) scaleY(1)'
  const together = `translateY(calc(var(--lane) * ${(STEMS.length - 1) / 2 - row})) scaleY(2)`
  return [
    [0, { opacity: 1, transform: apart }],
    [SPLIT.whole, { opacity: 1, transform: apart }],
    [SPLIT.whole + FADE, { opacity: 0, transform: apart }],
    [SPLIT.whole + FADE + RESET, { opacity: 0, transform: together }],
    [SPLIT.part - 0.25, { opacity: 0, transform: together }],
    [SPLIT.part, { opacity: 1, transform: together }, TRAVEL],
    [SPLIT.apart, { opacity: 1, transform: apart }],
  ]
}
const yourLane: Track = [
  [0, { opacity: 1 }],
  [SPLIT.without, { opacity: 1 }],
  [SPLIT.without + FADE, { opacity: QUIET }],
  [SPLIT.whole + FADE, { opacity: QUIET }],
  [SPLIT.whole + FADE + RESET, { opacity: 1 }],
]
const otherLane: Track = [
  [0, { opacity: QUIET }],
  [SPLIT.without, { opacity: QUIET }],
  [SPLIT.without + FADE, { opacity: 1 }],
  [SPLIT.alone, { opacity: 1 }],
  [SPLIT.alone + FADE, { opacity: QUIET }],
]

export function SplitFigure() {
  return (
    <Figure
      label={m['how.split_alt']()}
      seconds={SPLIT_S}
      opens={SPLIT.whole + FADE}
      status={
        <>
          <Move track={absent(SPLIT.without, SPLIT.alone)} className="text-foreground">
            {m['how.split_alone']()}
          </Move>
          <Move track={present(SPLIT.without, SPLIT.whole)} className="text-foreground opacity-0">
            {m['how.split_without']()}
          </Move>
          <Move track={present(SPLIT.whole, SPLIT.part)} className="text-foreground opacity-0">
            {m['how.tape_in']()}
          </Move>
        </>
      }
    >
      <div className="relative [--lane:3.5rem] [--name:5.25rem] sm:[--name:8rem] lg:[--lane:5rem] lg:[--name:11rem]">
        {STEMS.map((stem, row) => {
          const { name, fill } = LANES[stem]
          const yours = stem === 'guitar'
          return (
            <div key={stem} className="flex h-(--lane) items-center">
              <Move
                track={absent(SPLIT.whole, SPLIT.named)}
                className="flex w-(--name) shrink-0 flex-col"
              >
                <span className={cn('text-label lg:text-title', !yours && 'text-muted-foreground')}>
                  {name()}
                </span>
                {yours && (
                  <span className="text-caption text-muted-foreground lg:text-body-sm">
                    {m['mixer.your_part']()}
                  </span>
                )}
              </Move>
              <Move track={parts(row)} className="block h-[calc(var(--lane)*0.82)] min-w-0 flex-1">
                <Move
                  track={yours ? yourLane : otherLane}
                  className={cn('block size-full', !yours && 'opacity-25')}
                >
                  <Wave levels={LEVELS[stem]} className={fill} />
                </Move>
              </Move>
            </div>
          )
        })}
        <Move
          track={present(SPLIT.whole, SPLIT.part - 0.1)}
          className="absolute top-1/2 right-0 left-(--name) h-[calc(var(--lane)*2)] -translate-y-1/2 opacity-0"
        >
          <Wave levels={MIX} className="fill-waveform-rms" />
        </Move>
      </div>
    </Figure>
  )
}

// ------------------------------------------------------------------------------------------------
// 3 · The guitar's sound is read from left to right and becomes tab; the doubts are marked last.

export const WRITE_S = 6
const WRITE = { clear: 1.4, from: 2.2, to: 4, doubts: 4.05 } as const

const at = (x: string, opacity: number) => ({ opacity, transform: `translateX(${x})` })
/** A window that opens from the left, and what is behind it held still. */
const uncover = (from: string): Track => [
  [0, at('0%', 1)],
  [WRITE.clear, at('0%', 1)],
  [WRITE.clear + FADE, at('0%', 0)],
  [WRITE.clear + FADE + RESET, at(from, 0)],
  [WRITE.from - RESET, at(from, 0)],
  [WRITE.from, at(from, 1)],
  [WRITE.to, at('0%', 1)],
]
/** A window that closes from the left, and what is behind it held still. */
const cover = (to: string): Track => [
  [0, at('0%', 0)],
  [WRITE.clear + 0.1, at('0%', 0)],
  [WRITE.clear + 0.1 + FADE, at('0%', 1)],
  [WRITE.from, at('0%', 1)],
  [WRITE.to, at(to, 1)],
  [WRITE.to + RESET, at(to, 0)],
  [WRITE.to + 2 * RESET, at('0%', 0)],
]
const reads: Track = [
  [0, at('0%', 0)],
  [WRITE.from - FADE, at('0%', 0)],
  [WRITE.from, at('0%', 1)],
  [WRITE.to, at('100%', 1)],
  [WRITE.to + 0.2, at('100%', 0)],
  [WRITE.to + 0.2 + RESET, at('0%', 0)],
]
/** A mark fades with the tab it is on, and lands after the tab has been written. */
const doubt = (order: number): Track => {
  const lands = WRITE.doubts + order * 0.15
  const gone: Beat[] = [
    [WRITE.clear + FADE, { opacity: 1, transform: 'scale(1)' }],
    [WRITE.clear + FADE + RESET, { opacity: 0, transform: 'scale(1.5)' }],
  ]
  return [
    [0, { opacity: 1, transform: 'scale(1)' }],
    ...gone,
    [lands, { opacity: 0, transform: 'scale(1.5)' }, SETTLE],
    [lands + 0.25, { opacity: 1, transform: 'scale(1)' }],
  ]
}

function Writing({ bars, className }: { bars: readonly number[]; className: string }) {
  const [first = LOOP_BARS.from] = bars
  const from = (first - LOOP_BARS.from) * BINS_PER_BAR
  const heard = LEVELS.guitar.slice(from, from + bars.length * BINS_PER_BAR)
  return (
    <div className={cn(ROW, 'relative', className)}>
      <Move track={uncover('-100%')} className="block overflow-hidden">
        <Move track={uncover('100%')} className="block">
          <Tab bars={bars} doubts={doubt} />
        </Move>
      </Move>
      <Move track={cover('100%')} className="absolute inset-0 overflow-hidden opacity-0">
        <Move track={cover('-100%')} className="block size-full">
          <span className={cn('block', HEAD)} />
          <span className="block h-[calc(var(--row)*6)]">
            <Wave levels={heard} shift={ON_THE_NUMBER} className="fill-stem-guitar" />
          </span>
        </Move>
      </Move>
      <Move track={reads} className="absolute inset-0 opacity-0">
        <span className="absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 rounded-full bg-playhead" />
      </Move>
    </div>
  )
}

export function WriteFigure() {
  return (
    <Figure
      label={m['how.write_alt']()}
      seconds={WRITE_S}
      opens={WRITE.clear + 0.1 + FADE}
      status={
        <>
          <Move track={absent(WRITE.clear, WRITE.to)} className="text-foreground">
            {m['how.write_tab']()}
          </Move>
          <Move track={present(WRITE.clear, WRITE.to)} className="text-foreground opacity-0">
            {m['how.write_sound']()}
          </Move>
        </>
      }
    >
      <Writing bars={[7, 8]} className="md:hidden" />
      <Writing bars={ALL_BARS} className="max-md:hidden" />
    </Figure>
  )
}

// ------------------------------------------------------------------------------------------------
// 4 · The same bars looped and slowed, on the page's clock, over the app's own transport.

/** The loop over the bars shown. A page of a longer loop has only the end that falls on it. */
function LoopBand({ start = true, end = true }: { start?: boolean; end?: boolean }) {
  return (
    <span className="absolute inset-0 bg-score-loop-fill">
      <span
        className={cn(
          'absolute inset-x-0 top-0 h-3 border-t-2 border-score-loop-edge',
          start && 'rounded-tl-media border-l-2',
          end && 'rounded-tr-media border-r-2',
        )}
      />
    </span>
  )
}

/** How much of the loop the playhead takes to appear at its start and leave at its end. */
const TURN = 0.02

/** The playhead: gone for the instant it goes back to the first bar, so it never jumps. */
function Head({ share }: { share: (t: number) => number }) {
  const line = useRef<HTMLSpanElement>(null)
  useFrame(line, (t) => {
    const element = line.current
    if (!element) return
    const here = Math.min(1, Math.max(0, share(t)))
    element.style.transform = `translateX(${here * 100}%)`
    element.style.opacity = String(Math.min(1, here / TURN, (1 - here) / TURN))
  })
  return (
    <span ref={line} aria-hidden data-slot="head" className="absolute inset-0">
      <span className="absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 rounded-full bg-score-playhead" />
    </span>
  )
}

const LOOPED = '[--paper:var(--score-loop-fill)] [--score-loop-fill:var(--raised)]'

function Looped({
  bars,
  share,
  className,
}: {
  bars: readonly number[]
  share: (t: number) => number
  className: string
}) {
  return (
    <div className={cn(ROW, LOOPED, 'relative overflow-hidden px-2 pt-3 pb-3 lg:px-4', className)}>
      <LoopBand start={bars[0] === LOOP_BARS.from} end={bars.at(-1) === LOOP_BARS.to} />
      <div className="relative">
        <Tab bars={bars} />
        <Head share={share} />
      </div>
    </div>
  )
}

export function PractiseFigure() {
  const host = useRef<HTMLDivElement>(null)
  // A phone shows two bars and turns the page with the clock.
  const page = useClockValue(host, (t) => (barAt(t) <= 6 ? 5 : 7))
  return (
    <section
      aria-label={m['home.player_label']()}
      className={cn(TILE, 'bg-panel [--paper:var(--panel)]')}
    >
      <Still label={m['how.practise_alt']()} className={cn(PICTURE, 'pb-6 sm:pb-8 lg:pb-12')}>
        <div ref={host}>
          <Looped
            bars={[page, page + 1]}
            share={(t) => (t - barStart(page)) / (2 * BAR_S)}
            className="md:hidden"
          />
          <Looped bars={ALL_BARS} share={loopShare} className="max-md:hidden" />
        </div>
      </Still>
      <Transport className="border-t-0 px-3 pb-4 sm:px-8 lg:px-12 lg:pb-8" />
    </section>
  )
}
