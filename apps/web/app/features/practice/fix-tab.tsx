import { ChevronRightIcon } from 'lucide-react'
import type * as React from 'react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { m } from '@/lib/i18n'
import { PanelSection } from '@/ui/panel'
import { Status } from '@/ui/status'
import { EditorContent } from './editor-content'
import { BeatFixes, barsLabel, SpotHeader } from './fix-cards'
import { EditHistory } from './fix-history'
import { selectSpot, stepSelection, useFixQueue } from './fix-mode'
import { useFix } from './fix-store'
import type { Consequence, Spot } from './model/fix-queue'
import { oneIn } from './model/frequency'
import { usePracticeUi } from './practice-store'

// The Fix page's inspector (27 §3.8): what is unsure and why it matters, how sure the guess is,
// what to hear it against and the decision, for the selected spot; then every unsure spot of the
// part as a list to go to, the beat's fixes and the edits made. The arrows step through the spots
// while focus is in it (not in a field), as J / K and the pedal do everywhere.
export function FixTab() {
  const target = usePracticeUi((s) => s.editor)
  const showOriginal = usePracticeUi((s) => s.showOriginal)
  const { queue, spot, position } = useFixQueue()

  // A selection made by key (J / K / E) puts focus on its first action: Hear for a chord with
  // alternatives, It's right for a note or a shaky bar, in the section the spot is about. A
  // selection with nothing to confirm leaves focus where it is. The tab may still be on its way in
  // (its panel takes focus only once it is shown), so the hand-off is tried for a few frames.
  const root = useRef<HTMLDivElement>(null)
  const focus = useFix((s) => s.focus)
  useEffect(() => {
    if (!focus) return
    let frame = 0
    let tries = 0
    const hand = () => {
      const cards = root.current?.querySelector('[data-slot=editor]')
      const first = cards?.querySelector<HTMLElement>('[data-fix-focus]')
      if (first && document.activeElement !== first) {
        // The spot's words come first: from the body's top, scrolled only as far as the action
        // needs, never past what it is about (finish review, Fix).
        first.focus({ preventScroll: true })
        root.current?.closest('[data-slot=inspector-body]')?.scrollTo({ top: 0 })
        first.scrollIntoView({ block: 'nearest' })
        // A sheet still rising moves the action after it was scrolled to: once it is in place,
        // bring the action clear of the transport again (2.4.11).
        const sheet = first.closest<HTMLElement>('[data-slot=inspector]')
        const settle = () => {
          if (document.activeElement === first) first.scrollIntoView({ block: 'nearest' })
        }
        sheet?.addEventListener('transitionend', settle, { once: true })
        window.setTimeout(settle, 600)
      }
      if ((cards && !first) || (first && document.activeElement === first) || ++tries > 30) {
        useFix.setState({ focus: false })
      } else frame = requestAnimationFrame(hand)
    }
    hand()
    return () => cancelAnimationFrame(frame)
  }, [focus])

  // A new spot opens at its top, so its heading, words and decision are what shows first.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the spot's bar and note say it changed
  useLayoutEffect(() => {
    root.current?.closest('[data-slot=inspector-body]')?.scrollTo({ top: 0 })
  }, [target?.bar, target?.noteId])

  const onKeyDown = (event: React.KeyboardEvent) => {
    const direction =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0
    if (direction === 0 || event.altKey || event.ctrlKey || event.metaKey) return
    if ((event.target as HTMLElement).closest('input, [role="switch"], [role="group"]')) return
    // The tab's arrows are its own: the transport's ← / → stay out while focus is here.
    event.preventDefault()
    event.stopPropagation()
    stepSelection(queue, spot, direction)
  }

  const bars = target ? barsLabel(target.bar, target.endBar) : ''
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: arrow keys for the controls inside, which keep their own roles
    <div
      ref={root}
      data-slot="fix-tab"
      className="flex flex-col [&>section:first-child]:pt-0"
      onKeyDown={onKeyDown}
    >
      {queue.length === 0 && !target ? (
        <PanelSection>
          {/* Practice's one hue is unsure's blue (brief §3): the ready glyph is ink here. */}
          <Status
            kind="ready"
            className="text-body-sm text-foreground [&>span:first-child]:text-foreground [&>span:last-child]:whitespace-normal"
          >
            {m['practice.fix_empty']()}
          </Status>
        </PanelSection>
      ) : (
        // Sticky, so focus moved to an action further down never scrolls the bar out of sight.
        <PanelSection className="sticky -top-4 z-1 -mt-4 bg-raised pt-4! pb-4 lg:bg-panel">
          <SpotHeader
            title={
              spot
                ? m['fix.spot']({ n: String(position), total: String(queue.length), bars })
                : target && target.bar < 0 && !target.endBar
                  ? m['practice.pickup']()
                  : m['fix.bar_one']({ bar: bars })
            }
            position={position}
            total={queue.length}
            onStep={(direction) => stepSelection(queue, spot, direction)}
          />
          {spot && (
            <p data-slot="fix-why" className="text-body-sm text-pretty text-muted-foreground">
              {WHY[spot.consequence]()}
            </p>
          )}
        </PanelSection>
      )}
      {showOriginal ? (
        <PanelSection>
          <Status kind="paused" className="text-body-sm [&>span:last-child]:whitespace-normal">
            {m['fix.showing_original']()}
          </Status>
        </PanelSection>
      ) : (
        target && (
          <EditorContent
            bar={target.bar}
            endBar={target.endBar}
            chordId={target.chordId}
            noteId={target.noteId}
          />
        )
      )}
      {queue.length > 1 && !showOriginal && <SpotList queue={queue} current={spot} />}
      {!showOriginal && <BeatFixes />}
      <EditHistory />
    </div>
  )
}

/** Why a spot matters, from what a wrong guess would change (12 §4, `fix-queue.ts`). */
const WHY: Record<Consequence, () => string> = {
  'chord-root': () => m['fix.why_chord_root'](),
  'chord-quality': () => m['fix.why_chord_quality'](),
  pitch: () => m['fix.why_pitch'](),
  octave: () => m['fix.why_octave'](),
}

const KIND: Record<Spot['kind'], () => string> = {
  chord: () => m['fix.kind_chord'](),
  note: () => m['fix.kind_note'](),
  bar: () => m['fix.kind_bar'](),
}

// Every unsure spot of the part (27 §3.8), most consequential first as the queue is, each going
// to it: where it is, what it is and how often a guess like it is wrong, in words.
function SpotList({ queue, current }: { queue: readonly Spot[]; current: Spot | undefined }) {
  return (
    <PanelSection>
      <details data-slot="fix-spot-list" className="group/spots flex flex-col gap-2">
        <summary className="flex min-h-target-practice cursor-pointer list-none items-center gap-2 rounded-field text-label-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
          <ChevronRightIcon
            aria-hidden
            className="size-4 transition-transform duration-(--duration-fast) group-open/spots:rotate-90"
          />
          {m['fix.all_spots']({ count: String(queue.length) })}
        </summary>
        <ol className="m-0 flex list-none flex-col gap-0.5 p-0">
          {queue.map((spot) => {
            const here = spot.id === current?.id
            return (
              <li key={spot.id}>
                <button
                  type="button"
                  aria-current={here ? 'true' : undefined}
                  onClick={() => selectSpot(spot)}
                  className="flex min-h-target-practice w-full items-center gap-3 rounded-field px-3 text-left text-body-sm tabular-nums inset-ring inset-ring-transparent hover:bg-hover aria-current:inset-ring-[1.5px] aria-current:inset-ring-selected"
                >
                  <span className="w-24 shrink-0 text-label-sm text-foreground">
                    {spot.startBar === spot.endBar
                      ? m['fix.bar_one']({ bar: barsLabel(spot.startBar) })
                      : m['fix.bars']({ bars: barsLabel(spot.startBar, spot.endBar) })}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-foreground">
                    {KIND[spot.kind]()}
                  </span>
                  <span className="shrink-0 text-muted-foreground">
                    {m['fix.wrong_one_in']({ n: String(oneIn(spot.wrong)) })}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </details>
    </PanelSection>
  )
}
