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
const ScoreTools = lazy(() =>
  import('./score-tools').then((module) => ({ default: module.ScoreTools })),
)
const PianoStrip = lazy(() =>
  import('./piano-strip').then((module) => ({ default: module.PianoStrip })),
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

// ChordStrip (12 §2, §4): the head of the read deck over the papers that need one (the chord
// sheet, the lanes, piano's chart and notes; the tab prints its chord names over the staff):
// "now → next" as type on the paper, with no rule under it. It clips to its own width, so a wide
// piano keyboard never paints over the tools panel. The current chord follows the clock at the
// larger reading size with its guitar shape beside it and a line under it that runs out as the
// next chord comes; the next chords run after it as plain names, confidence by ink, dashed outline
// and "?" (never colour alone); tap any → editor sheet. At a change the new chord arrives from
// where Next stood and one more name joins the end of the line (the hand-off, hand-off.ts). Level
// and capo sit at the strip's end. The names that don't fit fade out at the end, so a cut name
// doesn't read as a shorter chord; the list's padding keeps focus rings unclipped. Piano gets its
// own line with the voicing on a keyboard (piano-strip.tsx), except on phones; over its falling
// notes without chords, only its hands and options. Over vocals' melody the strip follows the
// phrases instead (phrase-strip.tsx). The page renders the strip only when it has something in
// it (model/screen.ts).

const AFTER = 6

export function ChordStrip({
  compact = false,
  className,
}: {
  /** Phones: no diagram, no level/capo, no piano options. */
  compact?: boolean
  className?: string
}) {
  const { view, audio, layers, data, options } = usePractice()
  // Phones in portrait show the glance view instead, so the desktop default stands for the rest.
  const { shown, scoreTools, pianoOptions } = useScreen('desktop')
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

  return (
    <div
      ref={strip}
      data-slot="chord-strip"
      className={cn(
        'relative flex min-h-16 min-w-0 shrink-0 items-center gap-4 overflow-hidden bg-paper px-5 pt-1 pb-2 text-ink motion-safe:animate-in motion-safe:fade-in motion-safe:duration-(--duration-base) motion-safe:ease-enter max-sm:px-3 in-data-[distance=floor]:min-h-26',
        className,
      )}
    >
      {melody ? (
        <Suspense fallback={null}>
          <PhraseStrip compact={compact} />
        </Suspense>
      ) : layers.chords && data.instrument === 'piano' && !compact ? (
        <Suspense fallback={null}>
          <PianoStrip chip={chip} />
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
                <Suspense fallback={null}>
                  <ChordShape
                    className="aspect-[60/72] h-[calc(var(--read-chord-current)*1.3)] shrink-0 text-ink"
                    label={current.label}
                    name={current.name}
                    capo={options.capo}
                  />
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
      {scoreTools && !compact && (
        <Suspense fallback={null}>
          <ScoreTools capo={scoreTools.capo} />
        </Suspense>
      )}
      {pianoOptions === 'hands' && !compact && (
        <Suspense fallback={null}>
          <span data-recede className="ml-auto flex shrink-0 items-center gap-2">
            <PianoHands />
            <PianoOptions handsOnly />
          </span>
        </Suspense>
      )}
    </div>
  )
}
