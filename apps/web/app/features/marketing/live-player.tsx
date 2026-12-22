import { PauseIcon, PlayIcon, RepeatIcon } from 'lucide-react'
import { lazy, Suspense, useId, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { BeatPulse } from '@/ui/beat-pulse'
import { ChordSymbol } from '@/ui/chord-chip'
import { SpeedControl } from '@/ui/speed-control'
import { TransportButton } from '@/ui/transport-button'
import type { Part } from './benchmarks-data'
import { MotionToggle, Sweep, useClockValue, useDemoClock, useOnScreen } from './demo-clock'
import type { LivePartName } from './live-part'
import { FRAME, Peaks, SHAPES, type Shape } from './page-kit'
import { BAR_S, BPM, chordOf, chordUnsure, LOOP_BARS } from './riff'

// Home's signature (27 §3.1): the example riff's three written-out parts, one chosen and playing.
// The parts are one radio group (click, or the arrow keys): choosing Guitar, Bass or Piano swaps
// the instrument on the right while the clock keeps running. The instrument is practice's own Notes
// view (live-part.tsx), loaded on its own and only while the player is on screen. The pause sits in
// the header beside the title (never the filled control: the page's one primary is the example
// song). Nothing sounds: the frame says it is the example song, and the page's primary plays it.
// How it works shows the practice transport under its own picture (`Transport`, how/figures.tsx).

const LivePart = lazy(() => import('./live-part'))

const LANES: {
  id: LivePartName
  name: () => string
  shape: Shape
  rule: string
  fill: string
}[] = [
  {
    id: 'guitar',
    name: () => m['instrument.guitar'](),
    shape: SHAPES.guitar,
    rule: 'bg-stem-guitar',
    fill: 'fill-stem-guitar',
  },
  {
    id: 'bass',
    name: () => m['instrument.bass'](),
    shape: SHAPES.bass,
    rule: 'bg-stem-bass',
    fill: 'fill-stem-bass',
  },
  {
    id: 'piano',
    name: () => m['instrument.piano'](),
    shape: SHAPES.piano,
    rule: 'bg-stem-keys',
    fill: 'fill-stem-keys',
  },
]

// Four bars of sixteenths: the loop, so the sweep crosses each lane once a pass.
const BINS = 64
const LANE =
  'grid min-h-13 items-center gap-3 rounded-field py-1.5 pr-3 pl-2.5 lg:min-h-22 lg:grid-cols-[8.5rem_minmax(0,1fr)]'

/** A lane's name with its stem's rule, and under it what the lane is (your part). */
function LaneName({
  rule,
  name,
  note,
  muted,
}: {
  rule: string
  name: string
  note?: string | undefined
  muted: boolean
}) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span aria-hidden className={cn('h-12 w-1 shrink-0 rounded-full max-lg:hidden', rule)} />
      <span className="flex min-w-0 flex-col max-lg:items-center">
        <span className={cn('truncate text-label', muted && 'text-muted-foreground')}>{name}</span>
        {note && <span className="truncate text-caption text-muted-foreground">{note}</span>}
      </span>
    </span>
  )
}

function Band({ part, onChange }: { part: LivePartName; onChange: (part: LivePartName) => void }) {
  const group = useId()
  return (
    <fieldset className="flex min-w-0 flex-col justify-center border-border p-2 max-lg:border-b lg:border-r lg:p-3">
      <legend className="sr-only">{m['home.parts_choose']()}</legend>
      <div className="flex max-lg:rounded-field max-lg:bg-segment-track max-lg:p-0.5 lg:flex-col lg:gap-2">
        {LANES.map(({ id, name, shape, rule, fill }) => {
          const chosen = id === part
          const note = chosen ? m['mixer.your_part']() : undefined
          const wave = (
            <span className="relative max-lg:hidden">
              <Peaks
                bins={BINS}
                shape={shape}
                className={cn(
                  'h-14 transition-opacity duration-(--duration-slow) ease-standard',
                  chosen ? fill : 'fill-waveform-peak opacity-60',
                )}
              />
              <Sweep />
            </span>
          )
          return (
            <label
              key={id}
              className={cn(
                LANE,
                'cursor-pointer inset-ring inset-ring-transparent transition-[background-color,box-shadow] duration-(--duration-fast) ease-standard has-checked:inset-ring-[1.5px] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring max-lg:min-h-target-min max-lg:flex-1 max-lg:justify-items-center max-lg:rounded-media max-lg:px-3 max-lg:has-checked:bg-segment max-lg:has-checked:inset-ring-segment-edge lg:hover:bg-hover lg:has-checked:inset-ring-selected',
              )}
            >
              <input
                type="radio"
                name={group}
                value={id}
                checked={chosen}
                onChange={() => onChange(id)}
                className="sr-only"
              />
              <LaneName rule={rule} name={name()} note={note} muted={!chosen} />
              {wave}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/** The bar, its chord and the beat now, as the practice transport reads them out. */
function Position({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null)
  // One number a frame: the beat since the riff began; the bar and beat in it follow.
  const beats = useClockValue(host, (t) => Math.floor((t / BAR_S) * 4 + 1e-6))
  const bar = Math.floor(beats / 4) + 1
  const beat = beats % 4
  return (
    <div
      ref={host}
      data-slot="demo-position"
      className={cn('flex min-w-0 items-center gap-4 px-2', className)}
    >
      <span className="flex flex-col">
        <span className="text-label tabular-nums">{m['practice.bar']({ bar: String(bar) })}</span>
        <span className="flex items-baseline text-caption text-muted-foreground">
          <ChordSymbol name={chordOf(bar)} />
          {chordUnsure(bar) && <span aria-hidden>?</span>}
        </span>
      </span>
      <BeatPulse
        beats={4}
        current={beat}
        label={m['home.demo_beat']({ beat: String(beat + 1) })}
        className="max-sm:hidden"
      />
    </div>
  )
}

export function Transport({ className }: { className?: string }) {
  const clock = useDemoClock()
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-border px-2 py-2 sm:px-3',
        className,
      )}
    >
      <TransportButton
        tone="box"
        icon={clock.playing ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
        label={clock.playing ? m['home.demo_pause']() : m['home.demo_play']()}
        showLabel={false}
        onClick={clock.toggle}
      />
      {/* On a phone there are two rows: play and the loop, then the position and the speed. */}
      <Position className="max-sm:order-2" />
      <span aria-hidden className="order-1 basis-full sm:hidden" />
      <div className="flex min-w-0 sm:max-md:hidden">
        <p className="flex min-h-target-min min-w-0 items-center gap-2 rounded-full px-3.5 text-label inset-ring-[1.5px] inset-ring-selected">
          <RepeatIcon aria-hidden strokeWidth={1.8} className="size-4.5 shrink-0" />
          <span className="truncate tabular-nums">
            {m['practice.loop_badge']({ bars: `${LOOP_BARS.from}–${LOOP_BARS.to}` })}
          </span>
        </p>
      </div>
      <SpeedControl
        compact
        className="ml-auto max-sm:order-2"
        value={clock.speed}
        bpm={BPM}
        onValueChange={clock.setSpeed}
        inlinePresets={false}
        labels={{
          speed: m['practice.speed'](),
          decrease: m['shortcuts.slower'](),
          increase: m['shortcuts.faster'](),
          presets: m['practice.speed_presets'](),
        }}
      />
    </div>
  )
}

/**
 * A part of the riff playing in practice's Notes view, in the box `className` sizes. The view
 * loads on its own, and is only mounted while its box is on screen, so a picture nobody is
 * looking at draws nothing.
 */
export function LiveView({ part, className }: { part: Part; className?: string }) {
  const view = useRef<HTMLDivElement>(null)
  const onScreen = useOnScreen(view)
  return (
    <div ref={view} className={cn('flex min-w-0 bg-paper', className)}>
      {onScreen && (
        <Suspense fallback={null}>
          <LivePart
            part={part}
            className="flex-1 px-3 py-2 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-(--duration-slow) motion-safe:ease-enter sm:px-5"
          />
        </Suspense>
      )}
    </div>
  )
}

/**
 * The player: the band and the chosen part playing. `initial` picks the part, and `onPartChange`
 * hears of each choice (Home's stage takes the part's hue).
 */
export function LivePlayer({
  initial = 'guitar',
  onPartChange,
  className,
}: {
  initial?: LivePartName
  onPartChange?: (part: LivePartName) => void
  className?: string
}) {
  const [part, setPart] = useState<LivePartName>(initial)
  const choose = (next: LivePartName) => {
    setPart(next)
    onPartChange?.(next)
  }
  return (
    <section aria-label={m['home.player_label']()} className={cn(FRAME, className)}>
      <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-border px-4 py-2">
        <span className="text-label">{m['home.still_title']()}</span>
        <span className="text-body-sm text-muted-foreground max-sm:hidden">
          {m['home.still_meta']()}
        </span>
        <span className="ml-auto text-body-sm text-muted-foreground">{m['home.demo_label']()}</span>
        <MotionToggle className="-my-1 -mr-2" />
      </div>
      <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Band part={part} onChange={choose} />
        <LiveView part={part} className="h-72 sm:h-80 lg:h-96" />
      </div>
    </section>
  )
}
