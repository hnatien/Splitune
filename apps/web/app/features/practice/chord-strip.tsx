import { ArrowRightIcon } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { ChordChip, type ChordTiming } from '@/ui/chord-chip'
import { useHandOff } from './hand-off'
import { type ChordModel, chordsAround } from './model/view-model'
import { useScreen } from './notation-pane'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'

// The diagram and the level/capo popover load on demand (12 §10 route budget).
const ChordShape = lazy(() =>
  import('./chord-shape').then((module) => ({ default: module.ChordShape })),
)
const SHAPE_BOX = 'aspect-[60/72] h-[calc(var(--read-chord-current)*1.3)] shrink-0 text-ink'
const PianoStrip = lazy(() =>
  import('./piano-strip').then((module) => ({ default: module.PianoStrip })),
)
const PianoLane = lazy(() =>
  import('./piano-lane').then((module) => ({ default: module.PianoLane })),
)
const PhraseStrip = lazy(() =>
  import('./phrase-strip').then((module) => ({ default: module.PhraseStrip })),
)
const PianoOptions = lazy(() =>
  import('./piano-options').then((module) => ({ default: module.PianoOptions })),
)
const PianoHands = lazy(() =>
  import('./piano-options').then((module) => ({ default: module.PianoHands })),
)

// ChordStrip (12 §2, §4): the head of the read deck over the papers that need one; the tab
// prints its chord names over the staff. It clips to its own width, so a wide piano
// keyboard never paints over the tools panel. Confidence by ink, dashed outline and "?"
// (never colour alone). At a change the new chord arrives from where Next stood (the
// hand-off, hand-off.ts). Names that don't fit fade out so a cut name doesn't read as a
// shorter chord; the list's padding keeps focus rings unclipped. The page renders the strip
// only when it has something in it (model/screen.ts).

const AFTER = 6

export function ChordStrip({
  compact = false,
  className,
}: {
  /** Phones: no diagram, no level/capo, no piano options. */
  compact?: boolean
  className?: string
}) {
  const { view, audio, layers, data } = usePractice()
  // Phones in portrait show the glance view instead, so the desktop default stands for the rest.
  const { shown, pianoOptions } = useScreen('desktop')
  const melody = layers.melody && shown === 'tab'
  const showUncertainty = usePracticeDefaults((s) => s.showUncertainty)
  const chords = view?.chords ?? []
  const [index, setIndex] = useState(-1)
  const last = useRef(-2)
  const strip = useRef<HTMLDivElement>(null)
  const names = useRef<HTMLOListElement>(null)
  const ghosts = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let frame = 0
    let drained = ''
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const seconds = audio.position()
      const at = chordsAround(chords, seconds)
      const current = at.current ? at.index : -1
      if (current !== last.current) {
        last.current = current
        setIndex(current)
      }
      // The time left on this chord, for the line under it (no render, no layout read).
      const now = chords[current]
      const next = chords[current + 1]
      const left =
        now && next && next.t0 > now.t0
          ? Math.min(1, Math.max(0, (next.t0 - seconds) / (next.t0 - now.t0)))
          : 1
      const text = left.toFixed(3)
      if (text !== drained) {
        drained = text
        strip.current?.style.setProperty('--chord-left', text)
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [chords, audio])

  const current = chords[index]
  const upcoming = chords.slice(index + 1, index + 1 + AFTER)
  useHandOff(names, ghosts, [current, ...upcoming].map((chord) => chord?.id ?? '-').join(' '))
  const chip = (chord: ChordModel, timing: ChordTiming) => (
    <ChordChip
      label={chord.name}
      confidence={chord.confidence}
      timing={timing}
      showUncertainty={showUncertainty}
      confidenceText={
        chord.confidence === 'low' ? m['practice.unsure']() : m['practice.probably']()
      }
      onClick={() =>
        usePracticeUi.setState({ editor: { kind: 'bar', bar: chord.bar, chordId: chord.id } })
      }
    />
  )

  // Piano's hands and options, where the top bar has no room for them: the hands under 1280 px, the
  // options under 1024.
  const pianoTools = (
    <>
      {layers.roll && <PianoHands />}
      <PianoOptions className="lg:hidden" />
    </>
  )

  return (
    <div
      ref={strip}
      data-slot="chord-strip"
      className={cn(
        'relative flex min-h-16 min-w-0 shrink-0 items-center gap-4 overflow-hidden bg-paper px-5 pt-1 pb-2 text-ink motion-safe:animate-in motion-safe:fade-in motion-safe:duration-(--duration-base) motion-safe:ease-enter max-sm:px-3 in-data-[distance=floor]:min-h-26',
        // Without chords piano's line holds only those tools, which the top bar has from 1280 px.
        pianoOptions === 'hands' && 'xl:hidden',
        className,
      )}
    >
      {melody ? (
        <Suspense fallback={null}>
          <PhraseStrip compact={compact} />
        </Suspense>
      ) : layers.chords && data.instrument === 'piano' && !compact ? (
        <Suspense fallback={null}>
          {shown === 'chords' ? (
            <PianoStrip chip={chip} />
          ) : (
            <PianoLane chip={chip} tools={pianoTools} />
          )}
        </Suspense>
      ) : layers.chords ? (
        <ol
          ref={names}
          aria-label={m['practice.chords']()}
          className="-m-1.5 flex min-w-0 flex-1 items-center gap-2 overflow-hidden p-1.5 mask-r-from-[calc(100%-var(--spacing)*8)] in-data-[distance=stand]:gap-4"
        >
          {current && (
            <li key={current.id} className="flex shrink-0 items-center gap-3 pr-2">
              <span
                // A new chord is a new mark: it arrives from where Next stood (hand-off.ts).
                data-chord={current.id}
                data-chord-now
                className="relative inline-flex"
              >
                {chip(current, 'current')}
                <span
                  aria-hidden
                  data-slot="chord-drain"
                  className="chord-drain pointer-events-none absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-score-loop-edge"
                />
              </span>
              {!compact && data.instrument === 'guitar' && (
                // The diagram's box is held while its code loads, so the row never grows under the
                // learner's eye when Notes opens.
                <Suspense fallback={<span aria-hidden className={SHAPE_BOX} />}>
                  <ChordShape className={SHAPE_BOX} label={current.label} name={current.name} />
                </Suspense>
              )}
              <ArrowRightIcon aria-hidden className="size-6 shrink-0 text-staff" />
            </li>
          )}
          {upcoming.map((chord) => (
            <li key={chord.id} className="shrink-0">
              <span data-chord={chord.id} className="inline-flex">
                {chip(chord, 'upcoming')}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      <span ref={ghosts} aria-hidden className="pointer-events-none absolute inset-0" />
      {pianoOptions === 'hands' && !compact && (
        <Suspense fallback={null}>
          <span data-recede className="ml-auto flex shrink-0 items-center gap-2">
            {pianoTools}
          </span>
        </Suspense>
      )}
    </div>
  )
}
