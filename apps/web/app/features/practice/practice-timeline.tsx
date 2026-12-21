import { lazy, Suspense, useMemo, useRef } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { TimelineLane } from '@/ui/waveform-timeline'
import { barAt } from './model/grid'
import { barRange, type LoopRange, nudge } from './model/loops'
import { useNotationMotion } from './notation-motion'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'

// The canvas loads with the first waveform (after the audio is decoded), at the same height.
const WaveformTimeline = lazy(() =>
  import('@/ui/waveform-timeline').then((module) => ({ default: module.WaveformTimeline })),
)

// The song map (12 §2, 27 §3.7.1, Main.dc.html). No section chips until sections exist (s41b),
// never fake ones. Top of the play deck (practice-page.tsx) in every layout; phones keep only the
// compact ruler.

export function PracticeTimeline({
  compact = false,
  className,
}: {
  compact?: boolean
  className?: string
}) {
  const practice = usePractice()
  const { lanes, grid, player, view, audio } = practice
  const shown = lanes.filter((lane) => lane.role === 'part')
  const timelineLanes: TimelineLane[] = (shown.length > 0 ? shown : lanes.slice(0, 1)).map(
    (lane) => ({
      id: lane.id,
      label:
        lane.role === 'part'
          ? m['mixer.your_part']()
          : lane.role === 'backing'
            ? m['mixer.backing']()
            : m['mixer.song'](),
      peaks: lane.peaks,
      rms: lane.rms,
    }),
  )
  const bars = useMemo(
    () =>
      grid?.bars.map((bar) => ({
        bar,
        start: grid.barStart(bar),
        label: bar < 0 ? m['practice.pickup']() : String(bar + 1),
      })),
    [grid],
  )
  const unsure = useMemo(
    () =>
      grid && view
        ? [...view.unsureBars].map((bar) => ({ start: grid.barStart(bar), end: grid.barEnd(bar) }))
        : [],
    [grid, view],
  )
  const loop = player.loop
  // Fix mode (27 §3.7.4): the band is the selected bars, and its edges move the selection.
  const fixing = usePracticeUi((s) => s.fixing)
  const moveLoop = (range: LoopRange) => {
    if (fixing) {
      usePracticeUi.setState({
        editor: { kind: 'bar', bar: range.startBar, endBar: range.endBar },
      })
    } else practice.setLoop(range)
  }
  const scrubbed = useRef<number | null>(null)
  // Reduced motion (26 §10): the now-line steps by beat, like the playhead and the piano chart.
  const { stepped } = useNotationMotion()
  const position = () => {
    const seconds = audio.position()
    if (!stepped || !grid) return seconds
    const beats = grid.beatsOf(barAt(grid, seconds))
    return beats.findLast((beat) => beat <= seconds) ?? seconds
  }
  const height = compact ? 'h-8' : 'h-17.5'
  return (
    <section
      aria-label={m['practice.song_map']()}
      data-slot="song-map"
      className={cn('min-w-0 flex-1', className)}
    >
      <Suspense fallback={<div className={height} />}>
        <WaveformTimeline
          lanes={timelineLanes}
          duration={audio.duration || practice.data.song.data?.duration_s || 1}
          bars={bars}
          loop={loop}
          unsure={unsure}
          position={position}
          compact={compact}
          onSeek={(seconds, scrubbing) => {
            const target = grid ? grid.barStart(barAt(grid, seconds)) : seconds
            // A drag re-seeks only when it reaches another bar, so the audio doesn't stutter.
            if (scrubbing && target === scrubbed.current) return
            scrubbed.current = target
            practice.send({ type: 'SEEK', seconds: target })
          }}
          onNudgeLoop={(edge, direction) => {
            if (grid && loop) moveLoop(nudge(grid, loop, edge, direction))
          }}
          onDragLoop={(edge, seconds) => {
            if (!grid || !loop) return
            const bar = barAt(grid, seconds)
            moveLoop(
              edge === 'start'
                ? barRange(grid, bar, loop.endBar)
                : barRange(grid, loop.startBar, bar),
            )
          }}
          labels={{
            loopStart: loop
              ? m['practice.loop_start']({ bar: String(loop.startBar + 1) })
              : m['practice.loop'](),
            loopEnd: loop
              ? m['practice.loop_end']({ bar: String(loop.endBar + 1) })
              : m['practice.loop'](),
          }}
        />
      </Suspense>
    </section>
  )
}
