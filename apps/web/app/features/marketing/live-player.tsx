import { PauseIcon, PlayIcon, RepeatIcon } from 'lucide-react'
import { lazy, Suspense, useRef } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { BeatPulse } from '@/ui/beat-pulse'
import { ChordSymbol } from '@/ui/chord-chip'
import { SpeedControl } from '@/ui/speed-control'
import { TransportButton } from '@/ui/transport-button'
import type { Part } from './benchmarks-data'
import { useClockValue, useDemoClock, useOnScreen } from './demo-clock'
import { BAR_S, BPM, chordOf, chordUnsure, LOOP_BARS } from './riff'

// The riff playing on the public pages: practice's own Notes view of a part (live-part.tsx), loaded
// on its own and only while its box is on screen (Instruments), and the practice transport that
// stands under a picture of it (How it works). Nothing here sounds.

const LivePart = lazy(() => import('./live-part'))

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
        labels={{
          speed: m['practice.speed'](),
          decrease: m['shortcuts.slower'](),
          increase: m['shortcuts.faster'](),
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
