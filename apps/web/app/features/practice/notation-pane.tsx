import type { AlphaTabViewHandle, NoteMark } from '@splitune/notation'
import { lazy, Suspense, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { barText } from './bar-text'
import type { PracticeLayout } from './layout'
import { scoreTimes } from './model/grid'
import {
  barsPerSystem,
  busiestColumns,
  denseColumns,
  fitDigitPx,
  fitsRow,
  resolveScreen,
  type Screen,
} from './model/screen'
import { chordsInBar, noteName } from './model/view-model'
import { useLoopLabel, useNotationMotion } from './notation-motion'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'
import { useScoreTheme } from './score-theme'

// alphaTab loads with the tab layer, outside the route's JS budget (12 §10).
const ChordSheet = lazy(() =>
  import('./chord-sheet').then((module) => ({ default: module.ChordSheet })),
)
const AlphaTabView = lazy(() =>
  import('@splitune/notation/view').then((view) => ({ default: view.AlphaTabView })),
)
// What the empty paper says (a failed run, a song without its file) loads only then.
const AnalysisNotice = lazy(() =>
  import('./analysis-notice').then((module) => ({ default: module.AnalysisNotice })),
)

// NotationView (12 §2–3, 27 §3.7): each layer fades in without moving the transport.

/** summary.recommended_view for the learner's part (05): the global chords-only fallback. */
export function useRecommendedView() {
  const { data } = usePractice()
  const entry = data.summary.data?.per_instrument.find((p) => p.instrument === data.instrument)
  return { reasons: entry?.reasons ?? [], chordsOnly: entry?.recommended_view === 'chords_only' }
}

/** What the practice screen shows in this layout (model/screen.ts); the paper is the same in
 * every layout. */
export function useScreen(layout: PracticeLayout): Screen {
  const { layers, data } = usePractice()
  const view = usePracticeUi((s) => s.view)
  const forceTab = usePracticeUi((s) => s.forceTab)
  const { chordsOnly } = useRecommendedView()
  return resolveScreen({ instrument: data.instrument, layers, view, forceTab, chordsOnly, layout })
}

export function NotationPane({
  interaction = 'bars',
  selectedNoteId = null,
  onNoteActivate,
  onBarActivate,
  compact = false,
  className,
}: {
  interaction?: 'bars' | 'notes'
  selectedNoteId?: string | null
  onNoteActivate?: (noteId: string) => void
  /** Instead of the loop's A/B taps (the editor selects bars). */
  onBarActivate?: (bar: number) => void
  /** Phone landscape: guitar's Notes carry the chord the strip would. */
  compact?: boolean
  className?: string
}) {
  const practice = usePractice()
  const activate = onBarActivate ?? practice.tapBar
  const { data } = practice
  const { paper } = useScreen('desktop')
  const placeholderId = useId()
  if (paper === 'tab') {
    return (
      <TabView
        interaction={interaction}
        selectedNoteId={selectedNoteId}
        onBarActivate={activate}
        {...(onNoteActivate ? { onNoteActivate } : {})}
        className={className}
      />
    )
  }
  if (paper !== 'placeholder') {
    return (
      <Suspense fallback={<div className={cn('min-h-0 flex-1 bg-paper', className)} />}>
        <ChordSheet
          className={className}
          onBarActivate={activate}
          paper={paper}
          compact={compact}
        />
      </Suspense>
    )
  }
  // The placeholder may scroll with nothing focusable in it, so the region itself takes focus
  // (WCAG 2.1.1); practice keys still reach the input mapper from here.
  return (
    <section
      aria-labelledby={placeholderId}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be keyboard reachable
      tabIndex={0}
      data-slot="notation-placeholder"
      className={cn(
        'relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto bg-paper pb-6 text-ink',
        className,
      )}
    >
      <p id={placeholderId} className="sr-only">
        {data.instrument === 'piano'
          ? m['practice.placeholder_piano']()
          : data.instrument === 'vocals'
            ? m['practice.placeholder_vocals']()
            : data.instrument === 'drums'
              ? m['practice.placeholder_drums']()
              : m['practice.placeholder']()}
      </p>
      <Suspense fallback={null}>
        <AnalysisNotice />
      </Suspense>
    </section>
  )
}

function TabView({
  interaction,
  selectedNoteId,
  onNoteActivate,
  onBarActivate,
  className,
}: {
  interaction: 'bars' | 'notes'
  selectedNoteId: string | null
  onNoteActivate?: (noteId: string) => void
  onBarActivate: (bar: number) => void
  className?: string | undefined
}) {
  const practice = usePractice()
  const { audio, player, musicState, data, nextPaper, paperDrawn, tabViews } = practice
  // The part's tab, or, during a switch of part, the next part's: the score draws it before the
  // rest of the screen moves, so no part's tab stands under another part's name (29 §6). The
  // score is handed the next part's tab only once it has finished what it was drawing (a resize,
  // an edit): alphaTab would read the answer for the score before into the new one.
  const [idle, setIdle] = useState(false)
  const [taken, setTaken] = useState<typeof nextPaper>()
  const ahead = nextPaper && (idle || taken === nextPaper) ? nextPaper : undefined
  const paper = ahead ?? {
    tab: practice.music?.tab,
    grid: practice.grid,
    view: practice.view,
    noteOps: data.ops.notes.ops,
  }
  const { tab, grid, view, noteOps } = paper
  useEffect(() => setTaken(ahead), [ahead])
  useEffect(() => {
    tabViews.current += 1
    return () => {
      tabViews.current -= 1
    }
  }, [tabViews])
  const showUncertainty = usePracticeDefaults((s) => s.showUncertainty)
  const motion = useNotationMotion()
  const loopLabel = useLoopLabel()
  const selection = usePracticeUi((s) => s.selection)
  // Fix mode washes the selected bars without the loop's badge.
  const fixing = usePracticeUi((s) => s.fixing)
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const read = useScoreTheme(host)
  const pane = useSize(host)
  const paneWidth = pane.width
  const ref = useRef<AlphaTabViewHandle>(null)
  // Notes the learner edited carry the edited mark (26 §5); "Show original" shows none.
  const showOriginal = usePracticeUi((s) => s.showOriginal)
  const marks = useMemo(() => {
    const edited = new Set(
      showOriginal ? [] : noteOps.flatMap((op) => (op.op === 'set_note' ? [op.note_id] : [])),
    )
    if (!view || edited.size === 0) return view?.marks
    return new Map<string, NoteMark>(
      [...view.marks].map(([id, mark]) => [id, edited.has(id) ? { ...mark, edited: true } : mark]),
    )
  }, [view, noteOps, showOriginal])

  const labels = useMemo(() => {
    if (!grid || !view) return new Map<number, string>()
    const notesByBar = new Map<number, string[]>()
    for (const note of view.notes) {
      notesByBar.set(note.bar, [...(notesByBar.get(note.bar) ?? []), noteName(note.pitch)])
    }
    return new Map(
      grid.bars.map((bar) => [
        bar,
        barText(
          bar,
          chordsInBar(view.chords, grid, bar).map((c) => c.name),
          notesByBar.get(bar) ?? [],
        ),
      ]),
    )
  }, [grid, view])

  // The bar being fixed stays in view: when it is chosen, and again when the score is drawn anew
  // or its pane changes size (the touch editor sheet takes its room from the stage). "Drawn anew"
  // is when the bar buttons are over the new score, not when alphaTab finishes: the buttons are
  // what is measured, and a reveal that came before them found none and was never asked again.
  const editingBar = usePracticeUi((s) => s.editor?.bar)
  const [placed, setPlaced] = useState(0)
  // Entering Fix narrows the stage, so alphaTab lays the score out anew and the old scroll offset
  // points at other bars until it has. The score is held back meanwhile and fades in once the bar
  // is revealed, rather than showing the wrong bars and cutting (motion review, Fix entry).
  // Derived in render, so the commit that enters Fix already holds the score back.
  const [settledFor, setSettledFor] = useState(interaction)
  const [shownFor, setShownFor] = useState(interaction)
  if (shownFor !== interaction) {
    setShownFor(interaction)
    if (interaction !== 'notes') setSettledFor(interaction)
  }
  const settling = settledFor !== interaction
  // Never held back for long: a score that does not redraw is shown within a second.
  useEffect(() => {
    if (!settling) return
    const done = window.setTimeout(() => setSettledFor(interaction), 1000)
    return () => window.clearTimeout(done)
  }, [settling, interaction])
  // Before paint, and only once the score is drawn for the pane it is in.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `placed`, the pane's size and the selected note say when what to show may have moved
  useLayoutEffect(() => {
    if (!host || !idle || editingBar === undefined) return
    if (!settling) {
      revealBar(host, editingBar, motion.smoothScroll)
      return
    }
    // A redraw the new pane starts is only known an effect later: wait two frames, and show the
    // score only if none began (one that did re-runs this when it is drawn).
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        revealBar(host, editingBar, false)
        setSettledFor(interaction)
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [
    host,
    idle,
    editingBar,
    selectedNoteId,
    placed,
    pane.width,
    pane.height,
    motion.smoothScroll,
    settling,
  ])

  // Re-render timing after an edit or a capo/level change (12 §10: ≤150 / ≤300 ms).
  const onRendered = (renderMs: number) => {
    setIdle(true)
    if (ahead) paperDrawn()
    const started = musicState.requestedAt
    if (started === undefined) return
    const total = performance.now() - started
    host?.setAttribute('data-render-ms', renderMs.toFixed(0))
    host?.setAttribute('data-update-ms', total.toFixed(0))
  }

  // What makes the score draw again (the view's own list): it is busy from then until it says it
  // has drawn.
  const tex = tab?.alphaTex
  const firstBar = tab?.firstBar
  const times = useMemo(
    () => (grid && firstBar !== undefined ? scoreTimes(grid, firstBar) : undefined),
    [grid, firstBar],
  )
  const noteMap = tab?.noteMap
  const columns = useMemo(() => (noteMap ? denseColumns(noteMap) : 0), [noteMap])
  // A busy bar too wide for the pane gets smaller digits rather than digits that run together,
  // down to the distance's floor (26 §6.3). `read` changes with the distance, so this follows it.
  const distance = host?.closest('[data-distance]')?.getAttribute('data-distance')
  // In Fix the music is the picker (brief §7): a busy bar fits down to the desk's floor, so every
  // note can be told apart and tapped, at any reading distance.
  const floorPx = interaction === 'bars' && (distance === 'stand' || distance === 'floor') ? 36 : 18
  // A bar too busy for any row even at the floor puts the tab on one line, at the reading size.
  const busiest = useMemo(() => (noteMap ? busiestColumns(noteMap) : 0), [noteMap])
  const line = paneWidth > 0 && !fitsRow(paneWidth, busiest, floorPx)
  const digitPx = read && (line ? read.tabPx : fitDigitPx(paneWidth, read.tabPx, columns, floorPx))
  const theme = useMemo(
    () => (read && digitPx && digitPx !== read.tabPx ? { ...read, tabPx: digitPx } : read),
    [read, digitPx],
  )
  const bars = theme ? barsPerSystem(paneWidth, theme.tabPx, columns) : 0
  // biome-ignore lint/correctness/useExhaustiveDependencies: each of these starts a drawing
  useEffect(() => setIdle(false), [tex, marks, times, theme, motion.layout, bars, line])

  if (!tab || !grid || !view || !theme || !marks || paneWidth === 0) {
    return (
      <div ref={setHost} className={cn('min-h-0 flex-1 bg-paper', className)} aria-busy="true" />
    )
  }
  return (
    <div
      ref={setHost}
      data-slot="notation"
      data-columns={columns}
      data-bars-per-row={bars}
      data-settling={settling || undefined}
      className={cn(
        // Hidden at once, faded in only: the old layout never shows on the way out.
        'relative flex min-h-0 flex-1 flex-col not-data-settling:*:motion-safe:transition-opacity not-data-settling:*:motion-safe:duration-(--duration-fast) data-settling:*:opacity-0 data-settling:*:transition-none',
        className,
      )}
    >
      <Suspense fallback={<div className="min-h-0 flex-1 bg-paper" aria-busy="true" />}>
        <AlphaTabView
          ref={ref}
          className="min-h-0 flex-1 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-(--duration-base) motion-safe:ease-enter"
          tex={tab.alphaTex}
          noteMap={tab.noteMap}
          marks={marks}
          markers={view.markers}
          times={times ?? grid.times}
          theme={theme}
          layout={motion.layout}
          barsPerRow={bars}
          line={line}
          playhead={motion.playhead}
          stepped={motion.stepped}
          shakyBars={view.unsureBars}
          loopLabel={fixing ? undefined : loopLabel}
          clock={{ position: () => audio.position(), playing: () => audio.playing() }}
          media={{ duration: () => audio.duration }}
          showUncertainty={showUncertainty}
          loop={player.loop ? { startBar: player.loop.startBar, endBar: player.loop.endBar } : null}
          armedBar={selection.kind === 'armed' ? selection.bar : null}
          interaction={interaction}
          selectedNoteId={selectedNoteId}
          barLabel={(bar) => labels.get(bar) ?? m['practice.bar']({ bar: String(bar + 1) })}
          noteLabel={(id) => {
            const note = view.notes.find((n) => n.id === id)
            return note
              ? m['editor.note_label']({
                  note: noteName(note.pitch),
                  string: String(note.string ?? '–'),
                  fret: String(note.fret ?? '–'),
                })
              : id
          }}
          labels={{
            octaveUp: m['practice.octave_up'](),
            octaveDown: m['practice.octave_down'](),
            region: m['practice.notation'](),
          }}
          onBarActivate={onBarActivate}
          {...(onNoteActivate ? { onNoteActivate } : {})}
          onRendered={onRendered}
          onBarsPlaced={() => setPlaced((count) => count + 1)}
          smoothScroll={motion.smoothScroll}
        />
      </Suspense>
    </div>
  )
}

/** The element's size as it changes (0 × 0 until it is measured). */
function useSize(element: HTMLElement | null): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    if (!element) return
    const read = () =>
      setSize((before) =>
        before.width === element.clientWidth && before.height === element.clientHeight
          ? before
          : { width: element.clientWidth, height: element.clientHeight },
      )
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return size
}

/** Scrolls the score, and only the score, by the least that brings `bar` whole into its view (or,
 * when the bar is wider than the view, its selected note). */
function revealBar(host: HTMLElement, bar: number, smooth: boolean) {
  const scroller = host.querySelector<HTMLElement>('[data-slot=alphatab-view]')
  const target = scroller?.querySelector<HTMLElement>(`[data-slot=bar-target][data-bar="${bar}"]`)
  if (!scroller || !target) return
  const view = scroller.getBoundingClientRect()
  // A bar wider than the view (a busy bar on one line, 26 §6.3) shows its selected note instead.
  const span = target.getBoundingClientRect()
  const note =
    span.width > view.width
      ? scroller.querySelector<HTMLElement>('[data-slot=note-target][aria-pressed=true]')
      : null
  const box = note?.getBoundingClientRect() ?? span
  const least = (start: number, end: number, from: number, to: number) =>
    start < from ? start - from : end > to ? Math.min(end - to, start - from) : 0
  const top = least(box.top, box.bottom, view.top, view.bottom)
  // A note out of sight is set a third of the way in, as the playhead is, so the notes that lead
  // to it show too; one already in sight stays where it is.
  const inSight = note && box.left >= view.left && box.right <= view.right
  const left = note
    ? inSight
      ? 0
      : box.left - view.left - view.width / 3
    : least(box.left, box.right, view.left, view.right)
  if (top !== 0 || left !== 0)
    // A note is brought into view at once: a slide would still be under way when the view checks
    // that the playing bar is in sight, and it would turn back to the bar's start.
    scroller.scrollBy({ top, left, behavior: smooth && !note ? 'smooth' : 'auto' })
}
