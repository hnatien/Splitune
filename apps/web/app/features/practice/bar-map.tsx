import { useEffect, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { barAt } from './model/grid'
import { chordsInBar } from './model/view-model'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'

// The bar map (Loop dialog; loop-mix-dialogs research §4.1): the song's bars as a grid, so a loop
// is chosen by tapping its first bar and its last without leaving the dialog, by the same rule as
// a tap on the music (`tapBar`: while paused the first tap also takes the playhead there). Each
// cell is a bar as the chord sheet draws it, its number over its chords, with an edge at rest; the
// loop's bars carry the loop's fill and ink edge, the first bar of a loop being chosen a dashed
// ink edge, the bar playing a line under it. Its name says all of that in words.

/** The chords of a bar in order, each named once ("Am F"). */
function barChords(names: string[]): string[] {
  return names.filter((name, i) => name !== names[i - 1])
}

/** The bar playing, read from the audio clock once a frame; a render only when it changes. */
function useBarPlaying(): number | null {
  const { grid, audio } = usePractice()
  const [bar, setBar] = useState<number | null>(null)
  useEffect(() => {
    if (!grid) return
    let frame = 0
    let last: number | null = null
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const now = Math.min(grid.lastBar, barAt(grid, audio.position()))
      if (now === last) return
      last = now
      setBar(now)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [grid, audio])
  return bar
}

export function BarMap({ className }: { className?: string }) {
  const practice = usePractice()
  const { grid, view, player } = practice
  const selection = usePracticeUi((s) => s.selection)
  const playing = useBarPlaying()
  const map = useRef<HTMLFieldSetElement>(null)
  // The loop (or else the bar playing) is in view when the dialog opens.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || playing === null) return
    opened.current = true
    map.current
      ?.querySelector<HTMLElement>('[data-loop=true], [data-playing=true]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [playing])
  if (!grid) return null
  const loop = player.loop
  const armed = selection.kind === 'armed' ? selection.bar : null
  return (
    <fieldset
      ref={map}
      aria-label={m['practice.bar_map']()}
      data-slot="bar-map"
      className={cn(
        'm-0 grid min-h-0 min-w-0 border-0 grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] content-start gap-1.5 overflow-y-auto overscroll-contain p-0.5',
        className,
      )}
    >
      {grid.bars.map((bar) => {
        const names = view ? barChords(chordsInBar(view.chords, grid, bar).map((c) => c.name)) : []
        const inLoop = loop !== null && bar >= loop.startBar && bar <= loop.endBar
        const first = armed === bar
        const now = playing === bar
        const number = bar < 0 ? m['practice.pickup']() : String(bar + 1)
        const state = [
          first ? m['practice.bar_map_first']() : inLoop ? m['practice.bar_map_in_loop']() : '',
          now ? m['practice.bar_map_playing']() : '',
        ].filter(Boolean)
        // Named by what it shows (WCAG 2.5.3): the number and the chords in view, "Bar" and the
        // state in words around them for assistive technology.
        const shown = names.slice(0, 2).join(' ')
        const hidden = names.length > 2 ? ` ${names.slice(2).join(' ')}` : ''
        return (
          <button
            key={bar}
            type="button"
            data-slot="bar-map-cell"
            data-loop={inLoop || undefined}
            data-first={first || undefined}
            data-playing={now || undefined}
            onClick={() => practice.tapBar(bar)}
            className={cn(
              'relative flex min-h-target-practice min-w-0 flex-col items-start justify-center rounded-field px-2 py-1 text-left inset-ring inset-ring-border transition-[background-color,box-shadow] duration-(--duration-fast) ease-standard hover:bg-hover hover:inset-ring-edge',
              inLoop && 'bg-loop-fill inset-ring-[1.5px] inset-ring-loop-edge hover:bg-loop-fill',
              first && 'outline-[1.5px] -outline-offset-[1.5px] outline-loop-edge outline-dashed',
            )}
          >
            <span className="text-caption text-muted-foreground tabular-nums">
              {bar >= 0 && <span className="sr-only">{`${m['practice.bar_prefix']()} `}</span>}
              {number}
            </span>
            <span className="w-full truncate text-label-sm text-foreground empty:hidden">
              {shown && <span className="sr-only">: </span>}
              {shown}
              {hidden && <span className="sr-only">{hidden}</span>}
              {hidden && <span aria-hidden> …</span>}
            </span>
            {state.length > 0 && <span className="sr-only">{`, ${state.join(', ')}`}</span>}
            {now && (
              <span
                aria-hidden
                data-slot="bar-map-now"
                className="absolute inset-x-2 bottom-1 h-0.5 rounded-full bg-beat-now"
              />
            )}
          </button>
        )
      })}
    </fieldset>
  )
}
