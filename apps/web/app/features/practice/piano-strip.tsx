import { KeyboardDiagram } from '@splitune/notation'
import { ArrowRightIcon } from 'lucide-react'
import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { ChordTiming } from '@/ui/chord-chip'
import { ChordSymbol } from '@/ui/chord-chip'
import { nextInBeats } from './bar-text'
import { useHandOff } from './hand-off'
import { type ChordModel, chordsAround, noteName } from './model/view-model'
import { useScreen } from './notation-pane'
import { PianoHands, PianoOptions } from './piano-options'
import { usePianoVoicings } from './piano-voicing'
import { usePractice } from './practice-context'

// The chord line for piano (V13): "now → next" as type, with the hands on a keyboard where the
// paper has none of its own. The current chord with the line under it that runs out as the next
// one comes, and the bar's beats; its voicing (left hand bass, right hand chord, L and R on the
// keys and below them); then the next chord with how many beats away it is and a small keyboard,
// so the change is seen coming (sight-readers look about a second ahead); then the two after it.
// At a change the new chord arrives from where Next stood (the hand-off, hand-off.ts). Narrow
// lines drop the extras from the end. Over the falling notes, which have their own keyboard and
// are what is read, the voicings stay off and the chords are set one size down. The hands and the
// options stand at the line's end, beside the paper they change. Loads with the strip, outside
// the route budget.

const EPS = 1e-3
// Beyond this many beats the next change is named by its bar.
const COUNT_BEATS = 8
const THEN = 2

interface Now {
  index: number
  next: number
  /** Beats until the next chord starts. */
  beats: number
  bar: number
  /** 0-based beat of the bar, and the bar's beat count. */
  beat: number
  beatsInBar: number
  /** 0-based beat of this bar where the next chord starts, or -1. */
  changeBeat: number
}

const START: Now = { index: -1, next: -1, beats: 0, bar: 0, beat: 0, beatsInBar: 4, changeBeat: -1 }

// Beat times in (from, to]: binary search over the grid's increasing times.
function beatsBetween(times: readonly number[], from: number, to: number) {
  const after = (t: number) => {
    let lo = 0
    let hi = times.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if ((times[mid] as number) <= t) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  return Math.max(0, after(to + EPS) - after(from))
}

const label = 'text-caption whitespace-nowrap text-muted-foreground'

export function PianoStrip({
  chip,
}: {
  chip: (chord: ChordModel, timing: ChordTiming) => React.ReactNode
}) {
  const { view, audio, grid, layers } = usePractice()
  const voicings = usePianoVoicings()
  const line = useRef<HTMLDivElement>(null)
  const ghosts = useRef<HTMLSpanElement>(null)
  // Phones have no piano strip, so the desktop default stands for every layout here.
  const keyboards = useScreen('desktop').shown === 'chords'
  const chords = view?.chords ?? []
  const [now, setNow] = useState<Now>(START)

  useEffect(() => {
    if (!grid) return
    let frame = 0
    let last = ''
    let drained = ''
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const seconds = audio.position()
      const around = chordsAround(chords, seconds)
      const nextChord = chords[around.index + 1]
      const position = grid.positionAt(seconds)
      // Before the first detected beat the song hasn't started: bar 1, no beat lit.
      const early = position.bar < grid.firstBar
      const bar = early ? grid.firstBar : position.bar
      const barEnd = grid.barEnd(bar)
      const times = grid.beatsOf(bar)
      let changeBeat = -1
      if (nextChord && nextChord.t0 < barEnd - EPS) {
        times.forEach((t, i) => {
          if (t <= nextChord.t0 + EPS) changeBeat = i
        })
      }
      const next: Now = {
        index: around.current ? around.index : -1,
        next: nextChord ? around.index + 1 : -1,
        beats: nextChord ? beatsBetween(grid.grid.times, seconds, nextChord.t0) : 0,
        bar,
        beat: early ? -1 : position.beat - 1,
        beatsInBar: times.length,
        changeBeat,
      }
      const key = JSON.stringify(next)
      if (key !== last) {
        last = key
        setNow(next)
      }
      // The time left on this chord, for the line under it (no render, no layout read).
      const from = around.current ? (chords[around.index]?.t0 ?? seconds) : seconds
      const left =
        around.current && nextChord && nextChord.t0 > from
          ? Math.min(1, Math.max(0, (nextChord.t0 - seconds) / (nextChord.t0 - from)))
          : 1
      const text = left.toFixed(3)
      if (text !== drained) {
        drained = text
        line.current?.style.setProperty('--chord-left', text)
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [chords, audio, grid])

  const current = chords[now.index]
  const next = chords[now.next]
  const voicing = voicings[now.index]
  const nextVoicing = voicings[now.next]
  const then = chords.slice(now.next + 1, now.next + 1 + THEN)
  useHandOff(line, ghosts, [current, next, ...then].map((chord) => chord?.id ?? '-').join(' '))
  const barNumber = now.bar < 0 ? m['practice.pickup']() : String(now.bar + 1)
  const nextLabel = !next
    ? ''
    : now.beats <= 1
      ? m['practice.next_on_beat']()
      : now.beats <= COUNT_BEATS
        ? nextInBeats(now.beats)
        : m['practice.next_at_bar']({ bar: String(next.bar + 1) })

  return (
    <div
      ref={line}
      data-slot="piano-strip"
      data-size={keyboards ? 'chart' : 'roll'}
      // Over the falling notes the chords are one size down: the notes are what is read there.
      className="group/line @container relative flex min-w-0 flex-1 items-start gap-5 @3xl:gap-8 data-[size=roll]:items-center data-[size=roll]:**:data-[timing=current]:text-read-chord-next"
    >
      <span ref={ghosts} aria-hidden className="pointer-events-none absolute inset-0" />
      <div className="flex shrink-0 flex-col items-start gap-1.5">
        <span className="sr-only">{m['practice.now_bar']({ bar: barNumber })}</span>
        <span
          // A new chord is a new mark: it arrives from where Next stood (hand-off.ts).
          key={current?.id ?? 'none'}
          data-chord={current?.id ?? 'none'}
          data-chord-now
          className="relative inline-flex"
        >
          {current ? (
            chip(current, 'current')
          ) : (
            <span
              data-timing="current"
              className="inline-flex min-h-target-practice items-center px-1 font-reading text-read-chord-current leading-none font-medium text-faint-foreground"
            >
              {m['practice.no_chord_short']()}
            </span>
          )}
          <span
            aria-hidden
            data-slot="chord-drain"
            className="chord-drain pointer-events-none absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-score-loop-edge"
          />
        </span>
        <span aria-hidden className="flex gap-1.5 px-1">
          {Array.from({ length: now.beatsInBar }, (_, beat) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: beats are positional
              key={beat}
              data-slot="beat-dot"
              className={cn(
                'h-1.5 w-5 rounded-full border transition-[background-color,border-color] duration-(--duration-fast) ease-standard',
                beat === now.beat
                  ? 'border-ink bg-ink'
                  : beat === now.changeBeat
                    ? 'border-dashed border-score-loop-edge'
                    : 'border-staff',
              )}
            />
          ))}
        </span>
      </div>

      {/* Always drawn, empty under N.C., so the strip never moves when a chord starts. */}
      {/* The one part of the line that gives way: a long chord name narrows the keyboard, never
          pushes the options off the edge. */}
      <figure
        className={cn(
          'flex w-[calc(var(--read-chord-current)*5.5)] min-w-48 shrink flex-col gap-1.5',
          !keyboards && 'hidden',
        )}
      >
        <KeyboardDiagram
          className="h-auto w-full"
          left={voicing?.left ?? []}
          right={voicing?.right ?? []}
          label={voicing?.label ?? m['practice.no_chord']()}
          middleC={noteName(60)}
        />
        <figcaption aria-hidden className="flex min-h-[1.4em] gap-4 font-reading text-read-label">
          {voicing && voicing.left.length > 0 && <Hand hand="left" notes={voicing.leftText} />}
          {voicing && <Hand hand="right" notes={voicing.rightText} />}
        </figcaption>
      </figure>

      {next && (
        <div className="flex shrink-0 items-start gap-3">
          <ArrowRightIcon
            aria-hidden
            className="mt-3 size-5 shrink-0 text-staff group-data-[size=roll]/line:mt-3.5"
          />
          <div className="flex flex-col items-start gap-0.5">
            <span key={next.id} data-chord={next.id} className="inline-flex">
              {chip(next, 'upcoming')}
            </span>
            <span className={cn(label, 'px-2')}>{nextLabel}</span>
            {nextVoicing && keyboards && (
              <KeyboardDiagram
                className="mt-1 hidden h-[calc(var(--read-chord)*2.2)] w-auto @5xl:block"
                left={nextVoicing.left}
                right={nextVoicing.right}
                label={nextVoicing.label}
                marks={false}
              />
            )}
          </div>
        </div>
      )}

      <div className="ml-auto flex shrink-0 flex-col items-end gap-2 group-data-[size=roll]/line:flex-row group-data-[size=roll]/line:items-center group-data-[size=roll]/line:gap-5">
        {then.length > 0 && (
          <div className="hidden flex-col items-end gap-1 @6xl:flex group-data-[size=roll]/line:flex-row group-data-[size=roll]/line:items-center group-data-[size=roll]/line:gap-3">
            <span className={label}>{m['practice.then']()}</span>
            <span className="flex gap-4 font-reading text-read-chord font-medium text-muted-foreground">
              {then.map((chord) => (
                <span key={chord.id} data-chord={chord.id} className="inline-block">
                  <ChordSymbol name={chord.name} />
                </span>
              ))}
            </span>
          </div>
        )}
        <div data-recede className="flex items-center gap-2">
          {layers.roll && !keyboards && <PianoHands />}
          <PianoOptions />
        </div>
      </div>
    </div>
  )
}

function Hand({ hand, notes }: { hand: 'left' | 'right'; notes: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className={cn(
          'grid size-[1.4em] place-items-center rounded-media text-[0.8em] font-medium',
          hand === 'left' ? 'bg-key-left text-key-left-fg' : 'bg-key-right text-key-right-fg',
        )}
      >
        {hand === 'left' ? 'L' : 'R'}
      </span>
      {notes}
    </span>
  )
}
