import { beatLabel, PPQ, timeToTick } from '@splitune/music-core'
import type * as React from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { ChordTiming } from '@/ui/chord-chip'
import { nextChordLabel } from './bar-text'
import { type ChordModel, chordsAround } from './model/view-model'
import { usePractice } from './practice-context'

// Piano's chord line over the falling notes and the staff (27 §3.7.1): the chord playing stands at
// the now-line in the middle of the screen, where the learner is already looking, and the chords to
// come stand after it on a beat ruler, so the distance is the time left. The ruler moves one beat
// at a time and rests between beats: names stay readable and nothing slides beside notes that fall.
// Loads with the strip, outside the route budget.

/** A chord this close to a beat (in beats) is on it: detected chords start a few ms off. */
const SNAP = 0.12
/** Room, in beats, for the name of a chord too far off to stand on the ruler. */
const PINNED = 2.5

interface Now {
  /** The chord playing, or -1; and the one that follows, or -1. */
  index: number
  next: number
  /** The beat playing, counted over the whole song. */
  beat: number
}

/** About how many beats of the ruler a name covers, its box included (the ruler's beat is 2.5 of
 * its ems): enough to leave out a name that would run into the one before it. */
export function nameBeats(name: string) {
  const root = /^[A-G][b#]*/.exec(name)?.[0] ?? ''
  const em = 0.6 + 0.65 + (root.length - 1) * 0.35 + (name.length - root.length) * 0.42
  return Math.max(1.8, em) / 2.5
}

export function PianoLane({
  chip,
  tools,
}: {
  chip: (chord: ChordModel, timing: ChordTiming) => React.ReactNode
  /** The hands and options, where the top bar has no room for them. */
  tools: React.ReactNode
}) {
  const { view, audio, grid } = usePractice()
  const chords = view?.chords ?? []
  const [now, setNow] = useState<Now>({ index: -1, next: -1, beat: -1 })
  // A step of more than one beat is a seek: the ruler is simply there, it does not travel.
  const [jumped, setJumped] = useState(true)
  const lane = useRef<HTMLDivElement>(null)
  const oneBeat = useRef<HTMLSpanElement>(null)
  const [room, setRoom] = useState(12)

  useEffect(() => {
    const box = lane.current
    const beat = oneBeat.current
    if (!box || !beat) return
    const observer = new ResizeObserver(() => {
      if (beat.offsetWidth > 0) setRoom(box.clientWidth / beat.offsetWidth)
    })
    observer.observe(box)
    observer.observe(beat)
    return () => observer.disconnect()
  }, [])

  // Where each chord starts, in beats of the song.
  const starts = useMemo(
    () =>
      grid
        ? (view?.chords ?? []).map((chord) => {
            const at = timeToTick(grid.grid, chord.t0) / PPQ
            return Math.abs(at - Math.round(at)) < SNAP ? Math.round(at) : at
          })
        : [],
    [grid, view],
  )

  useEffect(() => {
    if (!grid) return
    let frame = 0
    let last: Now | undefined
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const seconds = audio.position()
      const around = chordsAround(chords, seconds)
      const next: Now = {
        index: around.current ? around.index : -1,
        next: around.next ? around.index + 1 : -1,
        beat: Math.floor(timeToTick(grid.grid, seconds) / PPQ + 1e-3),
      }
      if (last && last.index === next.index && last.next === next.next && last.beat === next.beat)
        return
      setJumped(!last || Math.abs(next.beat - last.beat) > 1)
      last = next
      setNow(next)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [chords, audio, grid])

  const current = chords[now.index]
  const beats = Array.from({ length: Math.ceil(room) + 1 }, (_, i) => now.beat + 1 + i)
  // The next chord always shows; a later one only where its name has room after the one before.
  const coming: { chord: ChordModel; ahead: number; named: boolean }[] = []
  let free = 0
  for (let i = now.next; i >= 0 && i < chords.length; i++) {
    const chord = chords[i] as ChordModel
    const ahead = Math.max(0, (starts[i] ?? 0) - now.beat)
    if (i > now.next && ahead > room) break
    const named = i === now.next || ahead >= free
    if (named) free = ahead + nameBeats(chord.name)
    coming.push({ chord, ahead, named })
  }
  const pinned = (coming[0]?.ahead ?? 0) > room - PINNED / 2
  const step = cn(
    'transition-[translate] duration-(--duration-base) ease-standard',
    jumped && 'transition-none',
  )
  const label = grid ? beatLabel(grid.grid, Math.max(0, now.beat)) : { bar: 0 }

  return (
    <div
      data-slot="piano-lane"
      className="relative flex min-w-0 flex-1 items-stretch [--beat:calc(var(--read-chord)*2.5)] **:data-[timing=current]:text-read-chord-next"
    >
      <div className="flex min-w-[calc(var(--read-chord-next)*3)] shrink-0 items-center justify-end lg:flex-1 lg:basis-0">
        <span className="sr-only">
          {m['practice.now_bar']({
            bar: label.bar < 0 ? m['practice.pickup']() : String(label.bar + 1),
          })}
        </span>
        <span
          // A new chord is a new mark: it arrives from the ruler's side.
          key={current?.id ?? 'none'}
          data-chord-now
          className="mr-3 inline-flex motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-8 motion-safe:duration-(--duration-base) motion-safe:ease-enter"
        >
          {current ? (
            chip(current, 'current')
          ) : (
            <span
              data-timing="current"
              className="inline-flex min-h-target-practice items-center px-1 font-reading leading-none font-medium text-faint-foreground"
            >
              {m['practice.no_chord_short']()}
            </span>
          )}
        </span>
      </div>
      <span
        aria-hidden
        data-slot="now-line"
        className="w-0.75 shrink-0 rounded-full bg-score-playhead"
      />
      <div
        ref={lane}
        className="relative min-w-0 flex-1 basis-0 overflow-clip mask-r-from-[calc(100%-var(--spacing)*8)]"
      >
        <span ref={oneBeat} aria-hidden className="absolute h-0 w-(--beat)" />
        {!pinned && (
          <div
            aria-hidden
            // Over the names: a chord's own ground would cut the bar number under it.
            className={cn('pointer-events-none absolute inset-0 z-1', step)}
            style={{ translate: `calc(var(--beat) * ${-now.beat})` }}
          >
            {grid &&
              beats
                .filter((beat) => beat < grid.grid.times.length)
                .map((beat) => {
                  const at = beatLabel(grid.grid, beat)
                  return (
                    <span
                      key={beat}
                      data-slot="beat-tick"
                      className="absolute bottom-0 flex h-3.5 items-end gap-1.5"
                      style={{ left: `calc(var(--beat) * ${beat})` }}
                    >
                      <span
                        className={cn(
                          'w-0.5 rounded-full bg-staff',
                          at.beat === 1 ? 'h-3.5' : 'h-1.5',
                        )}
                      />
                      {at.beat === 1 && at.bar >= 0 && (
                        <span className="text-caption leading-none text-faint-foreground tabular-nums">
                          {at.bar + 1}
                        </span>
                      )}
                    </span>
                  )
                })}
          </div>
        )}
        {coming.map(({ chord, ahead, named }, i) => {
          const first = i === 0
          return (
            <div
              key={chord.id}
              data-slot="chord-ahead"
              data-ahead={ahead}
              // Read ahead, not acted on: only the next chord is a control, as it always was.
              inert={!first}
              className={cn(
                'absolute inset-y-0',
                first && pinned ? 'right-8' : cn('left-0', step),
                !first && '**:data-[timing=upcoming]:text-muted-foreground',
              )}
              style={first && pinned ? undefined : { translate: `calc(var(--beat) * ${ahead})` }}
            >
              {named && (
                <span className={cn('inline-flex', !(first && pinned) && '-ml-2')}>
                  {chip(chord, 'upcoming')}
                </span>
              )}
              {first && (
                <span
                  className={
                    pinned
                      ? 'absolute right-0 bottom-0 text-caption leading-none whitespace-nowrap text-muted-foreground'
                      : 'sr-only'
                  }
                >
                  {nextChordLabel(Math.ceil(ahead), chord.bar)}
                </span>
              )}
              {!(first && pinned) && (
                <span
                  aria-hidden
                  className="absolute bottom-0 -left-px h-3.5 w-0.75 rounded-full bg-ink"
                />
              )}
            </div>
          )
        })}
      </div>
      <div
        data-recede
        className="flex shrink-0 items-center gap-2 pl-3 lg:absolute lg:inset-y-0 lg:left-0 lg:pl-0 xl:hidden"
      >
        {tools}
      </div>
    </div>
  )
}
