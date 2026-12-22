import * as alphaTab from '@coderline/alphatab'
import {
  type CSSProperties,
  type KeyboardEvent,
  type Ref,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import { bravuraWoff2 } from './assets.ts'
import { printedBarNumber, renumberBars } from './bar-numbers.ts'
import { externalMediaHandler, externalOutput, type MediaTarget } from './external-media.ts'
import {
  type BarBox,
  barBoxes,
  type CursorPosition,
  cursorAt,
  loopSpans,
  type MarkerBox,
  markerBoxes,
  type NoteBox,
  noteBoxes,
} from './geometry.ts'
import { applyTheme, inkColors, type ScoreTheme } from './resources.ts'
import { applyInk, applySyncPoints, loadScore, resolveTimeline } from './score.ts'
import type { BarTimes, BeatMarker, NotationTimeline, NoteMark, NoteRef } from './types.ts'

// <AlphaTabView> (12 §3, 26 §5, §10): one AlphaTabApi for its lifetime, never re-created on
// re-render. The display never owns the clock: every frame pushes the engine's heard position
// into alphaTab's external-media output. Overlays are positioned from boundsLookup, as alphaTab's
// SVG is never styled with CSS. Bars are buttons (tap = loop selection, WCAG 2.5.7 single pointer).
//
// Steady playback reads no layout (28 §3.1): the scroller's size and offsets are cached from a
// ResizeObserver and its scroll events, page turns are decided once per bar, and the sounding fill
// changes once per beat.

export interface Clock {
  /** Heard position in seconds. */
  position(): number
  playing(): boolean
}

export interface AlphaTabViewHandle {
  /** The API, for diagnostics and tests. */
  readonly api: alphaTab.AlphaTabApi | null
  /** Moves keyboard focus to a bar's button (grid bar). */
  focusBar(bar: number): void
}

export type FollowMode = 'page' | 'scroll' | 'off'
export type PlayheadStyle = 'line' | 'block' | 'bar'

export interface AlphaTabViewProps {
  tex: string
  noteMap: readonly NoteRef[]
  marks: ReadonlyMap<string, NoteMark>
  markers?: readonly BeatMarker[]
  /** The beat grid (memoise it: a new object re-renders the score). */
  times: BarTimes
  theme: ScoreTheme
  /**
   * Notation follows the music (12 §3): page = systems turn as the playhead reaches the next one;
   * scroll = one line under a fixed now-line; off = it doesn't move (reading and fixing).
   */
  layout: FollowMode
  /** Bars in a system on Page and Off (27 §3.7.1): four where there is the width, two on a
   * phone, so the digits never run into each other. */
  barsPerRow?: number
  /**
   * One line whatever the follow mode (26 §6.3): a bar too busy for any row of the pane, even at
   * the smallest digits allowed, is drawn at its own width and the line scrolls sideways. Page
   * then turns the line a screen at a time; Scrolling and Off behave as usual.
   */
  line?: boolean
  /** A 2 px line, a small block on the beat, or only the current bar's wash (12 §3). */
  playhead?: PlayheadStyle
  /** Reduced motion (26 §10): the playhead steps by beat. */
  stepped?: boolean
  clock: Clock
  media: MediaTarget
  showUncertainty: boolean
  /** Mostly-unsure bars (grid bars): one outline and one "?" instead of a mark per note (26 §5). */
  shakyBars?: ReadonlySet<number>
  /** Loop range in grid bars (inclusive). */
  loop?: { startBar: number; endBar: number } | null
  /** The loop bracket's badge ("Loop · bars 25–28 · pass 2 of 2 at 75 %"). */
  loopLabel?: string | undefined
  /** First bar tapped, waiting for the second (dashed shading). */
  armedBar?: number | null
  /** bars = practising; notes = fixing: the page places the bar it asks about (12 §4), so the view
   * itself moves only to a playing bar that is out of sight. */
  interaction: 'bars' | 'notes'
  selectedNoteId?: string | null
  barLabel: (bar: number) => string
  noteLabel?: (noteId: string) => string
  labels: { octaveUp: string; octaveDown: string; region: string }
  onBarActivate: (bar: number) => void
  onNoteActivate?: (noteId: string) => void
  onCurrentBarChange?: (bar: number) => void
  /** Milliseconds from handing the score to alphaTab until the render finished. */
  onRendered?: (ms: number) => void
  /** The bar buttons are in the page over the score as it is drawn now. */
  onBarsPlaced?: () => void
  /** Smooth page turns (off under reduced motion: jumps). */
  smoothScroll?: boolean
  ref?: Ref<AlphaTabViewHandle>
  className?: string
}

interface Overlay {
  bars: BarBox[]
  notes: NoteBox[]
  markers: MarkerBox[]
}

const EMPTY: Overlay = { bars: [], notes: [], markers: [] }
// One empty list or set for every render: the overlay effect depends on them.
const NO_MARKERS: readonly BeatMarker[] = []
const NO_BARS: ReadonlySet<number> = new Set()
// Room above each system for the loop bracket and its badge (Main.dc.html), kept whether or not a
// loop exists so a new loop never re-lays out the score under the playhead. alphaTab's system
// bounds start below the top padding and their height counts both paddings.
const SYSTEM_TOP_PX = 44
const SYSTEM_BOTTOM_PX = 10
const PADDING_PX = SYSTEM_TOP_PX + SYSTEM_BOTTOM_PX
/** The "!" of a note with no place on the neck sits in the band between chord names and staff. */
const MARKER_TOP_PX = 20
// The page's padding (alphaTab's default is 35 all round): the sides and the end keep it.
const PAGE_SIDE_PX = 35
const PAGE_TOP_PX = 4
const PAGE_BOTTOM_PX = 35
/** The one-line layout's overlay, lifted onto what alphaTab painted (createApi). */
const OVERLAY_LIFT = { transform: `translateY(-${SYSTEM_TOP_PX}px)` }
/** Page on one line: a turn leaves this much of the bar before the playhead in view. */
const LINE_LEAD_PX = 32

function createApi(host: HTMLElement, scroll: boolean, barsPerRow: number): alphaTab.AlphaTabApi {
  const settings = new alphaTab.Settings()
  settings.core.engine = 'svg'
  settings.core.useWorkers = true
  settings.core.includeNoteBounds = true
  settings.core.smuflFontSources = new Map([[alphaTab.FontFileFormat.Woff2, bravuraWoff2]])
  settings.core.logLevel = alphaTab.LogLevel.Warning
  settings.display.layoutMode = scroll ? alphaTab.LayoutMode.Horizontal : alphaTab.LayoutMode.Page
  // Systems of a fixed number of bars (Page) with room above each for the loop bracket
  // (27 §3.7.1).
  if (!scroll) settings.display.barsPerRow = barsPerRow
  // The page's own top padding would add a blank band above the first system's bracket room.
  // alphaTab 1.8.4's horizontal layout paints its one system without the system's top padding
  // but reports bounds with it; the room goes into the page instead, and the overlay is lifted by
  // as much (OVERLAY_LIFT).
  const top = scroll ? PAGE_TOP_PX + SYSTEM_TOP_PX : PAGE_TOP_PX
  settings.display.padding = [PAGE_SIDE_PX, top, PAGE_SIDE_PX, PAGE_BOTTOM_PX]
  settings.display.firstSystemPaddingTop = SYSTEM_TOP_PX
  settings.display.systemPaddingTop = SYSTEM_TOP_PX
  settings.display.systemPaddingBottom = SYSTEM_BOTTOM_PX
  // Rhythm stems and beams under the tab, always (12 §3).
  settings.notation.rhythmMode = alphaTab.TabRhythmMode.ShowWithBars
  settings.player.playerMode = alphaTab.PlayerMode.EnabledExternalMedia
  settings.player.enableCursor = false
  settings.player.enableUserInteraction = false
  settings.player.scrollMode = alphaTab.ScrollMode.Off
  for (const element of [
    alphaTab.NotationElement.ScoreTitle,
    alphaTab.NotationElement.ScoreSubTitle,
    alphaTab.NotationElement.ScoreArtist,
    alphaTab.NotationElement.ScoreAlbum,
    alphaTab.NotationElement.ScoreWords,
    alphaTab.NotationElement.ScoreMusic,
    alphaTab.NotationElement.ScoreWordsAndMusic,
    alphaTab.NotationElement.ScoreCopyright,
    alphaTab.NotationElement.GuitarTuning,
    alphaTab.NotationElement.TrackNames,
    // The transport shows the tempo, and transcribed dynamics are noise on a practice tab.
    alphaTab.NotationElement.EffectTempo,
    alphaTab.NotationElement.EffectDynamics,
  ]) {
    settings.notation.elements.set(element, false)
  }
  return new alphaTab.AlphaTabApi(host, settings)
}

export function AlphaTabView({
  tex,
  noteMap,
  marks,
  markers = NO_MARKERS,
  times,
  theme,
  layout,
  barsPerRow = 4,
  line = false,
  playhead = 'line',
  stepped = false,
  clock,
  media,
  showUncertainty,
  shakyBars = NO_BARS,
  loop = null,
  loopLabel,
  armedBar = null,
  interaction,
  selectedNoteId = null,
  barLabel,
  noteLabel,
  labels,
  onBarActivate,
  onNoteActivate,
  onCurrentBarChange,
  onRendered,
  onBarsPlaced,
  smoothScroll = true,
  ref,
  className,
}: AlphaTabViewProps) {
  const scroller = useRef<HTMLElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const cursor = useRef<HTMLDivElement>(null)
  const wash = useRef<HTMLDivElement>(null)
  const nextRow = useRef<HTMLDivElement>(null)
  const sounding = useRef<HTMLDivElement>(null)
  const buttons = useRef(new Map<number, HTMLButtonElement>())
  const apiRef = useRef<alphaTab.AlphaTabApi | null>(null)
  const scoreRef = useRef<alphaTab.model.Score | null>(null)
  const [timeline, setTimeline] = useState<NotationTimeline>({
    firstBar: times.firstBar,
    bars: [],
    end: 0,
  })
  const latest = useRef({
    clock,
    media,
    timeline,
    onCurrentBarChange,
    onRendered,
    onBarsPlaced,
    smoothScroll,
    stepped,
    playhead,
    interaction,
    numberPx: theme.chordPx ?? theme.tabPx * 0.75,
    loopEnd: -1,
  })
  latest.current = {
    clock,
    media,
    timeline,
    onCurrentBarChange,
    onRendered,
    onBarsPlaced,
    smoothScroll,
    stepped,
    playhead,
    interaction,
    numberPx: theme.chordPx ?? theme.tabPx * 0.75,
    loopEnd: loop ? loop.endBar - timeline.firstBar : -1,
  }
  const [overlay, setOverlay] = useState<Overlay>(EMPTY)
  const [currentBar, setCurrentBar] = useState(times.firstBar)
  /** alphaTab's 1-based number of the bar marked as current, 0 before one is. */
  const markedBar = useRef(0)
  const [lookupVersion, setLookupVersion] = useState(0)
  const renderStarted = useRef(0)
  // alphaTab is drawing a score, and the draw that waits for it (the latest asked for).
  const drawing = useRef(false)
  const waiting = useRef<(() => void) | null>(null)
  // Page and Off share alphaTab's page layout; Scrolling and a line too busy for a row need the
  // horizontal one.
  const scroll = layout === 'scroll' || line

  // One API per mounted view, layout mode and system width (alphaTab lays its systems out at
  // creation).
  useEffect(() => {
    const element = host.current
    if (!element) return
    const api = createApi(element, scroll, barsPerRow)
    apiRef.current = api
    const handler = externalMediaHandler({ duration: () => latest.current.media.duration() })
    const attach = () => {
      const output = externalOutput(api)
      if (output) output.handler = handler
    }
    attach()
    const offReady = api.playerReady.on(attach)
    drawing.current = false
    waiting.current = null
    // A render that a newer score waits for is out of date: the newer one is drawn instead, and
    // only the score on screen is reported.
    const next = () => {
      drawing.current = false
      const draw = waiting.current
      waiting.current = null
      draw?.()
      return draw !== null
    }
    const offRendered = api.postRenderFinished.on(() => {
      if (next()) return
      latest.current.onRendered?.(performance.now() - renderStarted.current)
      setLookupVersion((v) => v + 1)
    })
    const offError = api.error.on(() => next())
    return () => {
      offReady()
      offRendered()
      offError()
      api.destroy()
      apiRef.current = null
    }
  }, [scroll, barsPerRow])

  // A changed score, ink, timeline or theme re-renders; overlay-only props don't. So does a new
  // API (layout mode, bars per system): it starts empty, and without its score the pane is blank
  // and the playhead has no bounds to follow. A score is never handed over while alphaTab draws
  // one: it reads a finished draw's bounds against the score it was given last, which throws (or
  // misplaces the overlay) when that score has other bars or beats. Only the latest score asked
  // for meanwhile waits, so an edit is not drawn behind the ones it replaced (12 §10).
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll and barsPerRow stand for the API they re-create
  useEffect(() => {
    const api = apiRef.current
    if (!api) return
    const draw = () => {
      drawing.current = true
      applyTheme(api.settings, theme)
      api.updateSettings()
      const score = loadScore(tex, api.settings)
      const resolved = resolveTimeline(score, times)
      applySyncPoints(score, resolved)
      applyInk(score, noteMap, marks, inkColors(theme))
      scoreRef.current = score
      latest.current.timeline = resolved
      setTimeline(resolved)
      renderStarted.current = performance.now()
      api.renderScore(score, [0])
    }
    if (drawing.current) waiting.current = draw
    else draw()
  }, [tex, noteMap, marks, times, theme, scroll, barsPerRow])

  // Bar numbers count from the first full bar (bar-numbers.ts). alphaTab adds its SVG a chunk at
  // a time as systems come into view, so each chunk is renumbered as it lands; a score that
  // starts on grid bar 0 prints the right numbers already and is left alone.
  useEffect(() => {
    const element = host.current
    if (!element || timeline.firstBar === 0) return
    renumberBars(element, timeline.firstBar)
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element) renumberBars(node, timeline.firstBar)
        }
      }
    })
    observer.observe(element, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [timeline.firstBar])

  // The current bar's number is marked when the bar changes, but its system may not be drawn yet
  // (chunks land as they come into view): mark it again as each chunk lands (brief §5).
  useEffect(() => {
    const element = host.current
    if (!element) return
    const observer = new MutationObserver(() => {
      const printed = markedBar.current
      if (printed > 0 && !element.querySelector('text[data-current-bar]'))
        markBarNumber(element, printed, latest.current.numberPx)
    })
    observer.observe(element, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])

  // Marks and markers follow the latest render's bounds.
  useEffect(() => {
    const api = apiRef.current
    const lookup = api?.boundsLookup
    const score = scoreRef.current
    if (!lookup || !score || lookupVersion === 0) return
    setOverlay({
      bars: barBoxes(lookup),
      notes: noteBoxes(lookup, score, noteMap, marks),
      markers: markerBoxes(lookup, score, timeline, markers),
    })
  }, [lookupVersion, noteMap, marks, markers, timeline])

  // Said after the commit that put them there: a render is finished one update before its bars
  // can be measured.
  useEffect(() => {
    if (overlay !== EMPTY) latest.current.onBarsPlaced?.()
  }, [overlay])

  // The frame loop: push the clock, move the playhead, turn pages while playing.
  useEffect(() => {
    const element = scroller.current
    if (!element) return
    // Cached scroller geometry: read on resize and scroll, never inside a frame.
    const view = { top: 0, left: 0, width: 0, height: 0 }
    // Where the playhead last stood, for the resize below.
    let lastAt: { y: number; h: number } | null = null
    const resize = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect
      if (!box) return
      const shrank = view.height > 0 && box.height < view.height
      view.width = box.width
      view.height = box.height
      // A panel that takes room from below (the practice sheet) must not hide the bar that is
      // playing: one scroll, on the learner's own action, brings its row back into view.
      if (shrank && lastAt && !scroll && latest.current.interaction === 'bars') {
        const hidden = lastAt.y < view.top || lastAt.y + lastAt.h > view.top + view.height
        if (hidden) element.scrollTo({ top: Math.max(0, lastAt.y - SYSTEM_TOP_PX) })
      }
    })
    resize.observe(element)
    const onScroll = () => {
      view.top = element.scrollTop
      view.left = element.scrollLeft
    }
    element.addEventListener('scroll', onScroll, { passive: true })
    // Scrolling waits for the end of the frame: after rendering the layout is clean, so the
    // scroll never forces one (the frame has already written the playhead and the fill).
    let scrollTask = 0
    const scrollAfterFrame = (to: ScrollToOptions) => {
      window.clearTimeout(scrollTask)
      scrollTask = window.setTimeout(() => element.scrollTo(to), 0)
    }
    let frame = 0
    let lastTime = Number.NaN
    let lastBar = -1
    let lastBeat: CursorPosition['beat'] | null = null
    let wasPlaying = false
    // The bar last brought into view; kept across redraws, unlike `lastBar`.
    let shownBar = -1
    let lastStyle = ''
    let lastLookup: unknown = null
    let lastDrawn = false
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const api = apiRef.current
      const lookup = api?.boundsLookup
      const score = scoreRef.current
      const { clock: c, timeline: t, stepped: s, playhead: style } = latest.current
      const seconds = c.position()
      const playing = c.playing()
      if (!api || !lookup || !score) return
      // A score drawn anew (another width, other bars a row) moves everything under a clock that
      // may be standing still: the playhead and the current bar are placed again.
      if (lookup !== lastLookup || lookup.isFinished !== lastDrawn) {
        lastLookup = lookup
        lastDrawn = lookup.isFinished
        lastTime = Number.NaN
        lastBar = -1
      }
      if (seconds === lastTime && playing === wasPlaying && style === lastStyle) return
      lastTime = seconds
      lastStyle = style
      externalOutput(api)?.updatePosition(seconds * 1000)
      const at = cursorAt(lookup, score, t, seconds, s)
      const el = cursor.current
      if (!at || !el) return
      const block = style === 'block'
      el.style.transform = block
        ? `translate(${at.x - 6}px, ${at.y - 14}px)`
        : `translate(${at.x}px, ${at.y}px)`
      if (!block) el.style.height = `${Math.max(0, at.h - PADDING_PX)}px`
      el.setAttribute('data-time', seconds.toFixed(4))
      lastAt = at
      const turned = at.index !== lastBar || (playing && !wasPlaying)
      if (at.index !== lastBar) {
        lastBar = at.index
        const bar = t.firstBar + at.index
        setCurrentBar(bar)
        latest.current.onCurrentBarChange?.(bar)
        const boxes = barBoxes(lookup)
        const found = boxes.find((b) => b.index === at.index)
        const box = found && barBody(found)
        const w = wash.current
        if (box && w) {
          w.style.transform = `translate(${box.x}px, ${box.y}px)`
          w.style.width = `${box.w}px`
          w.style.height = `${box.h}px`
        }
        markedBar.current = at.index + 1
        if (host.current) markBarNumber(host.current, at.index + 1, latest.current.numberPx)
        // Where the eye goes next (12 §3): the row below, marked while its last bar plays. A loop
        // that ends here sends the eye to its own first bar instead, so no mark then.
        const cue = nextRow.current
        if (cue) {
          const loopEnd = latest.current.loopEnd
          const after = boxes.find((b) => b.index === at.index + 1)
          const below = found && after && after.system !== found.system && at.index !== loopEnd
          if (below) {
            const to = barBody(after)
            cue.style.transform = `translate(${to.x}px, ${to.y}px)`
            cue.style.height = `${to.h}px`
          }
          cue.style.opacity = below ? '1' : '0'
        }
      }
      if (at.beat !== lastBeat || playing !== wasPlaying) {
        lastBeat = at.beat
        showSounding(sounding.current, playing ? at.beat : undefined)
      }
      wasPlaying = playing
      if (layout === 'off') return
      // Paused, the place moves only on the learner's own step (a bar key, a tap, a section, the
      // place resumed): one jump brings that bar into view. Nothing moves on its own (WCAG 2.2.2),
      // and a redraw (an edit, a resize) does not pull the view back to a bar already shown.
      if (!playing) {
        if (latest.current.interaction === 'notes') return
        if (at.index === shownBar || !lookup.isFinished || view.height === 0) return
        shownBar = at.index
        if (scroll) {
          // On one line a bar can be wider than the view: any part of it in view is enough.
          const found = barBoxes(lookup).find((b) => b.index === at.index)
          const start = found?.x ?? at.x
          const end = found ? found.x + found.w : at.x
          if (end < view.left || start > view.left + view.width)
            scrollAfterFrame({ left: Math.max(0, at.x - view.width / 3) })
        } else if (at.y < view.top || at.y + at.h > view.top + view.height) {
          scrollAfterFrame({ top: Math.max(0, at.y - SYSTEM_TOP_PX) })
        }
        return
      }
      shownBar = at.index
      if (layout === 'scroll') {
        const left = Math.max(0, at.x - view.width / 3)
        if (Math.abs(view.left - left) > 1) {
          scrollAfterFrame({ left, behavior: 'auto' })
          view.left = left
        }
      } else if (scroll) {
        // Page on one line: the line turns a screen at a time as the playhead nears its edge.
        if (turned && (at.x < view.left || at.x > view.left + view.width * 0.85)) {
          const left = Math.max(0, at.x - LINE_LEAD_PX)
          scrollAfterFrame({ left, behavior: latest.current.smoothScroll ? 'smooth' : 'auto' })
          view.left = left
        }
      } else if (turned) {
        // A spot's last bar goes back to its first, so the row after it isn't needed.
        const { interaction: mode, loopEnd } = latest.current
        const top = pageTop(view, lookup, at, mode === 'notes' && at.index === loopEnd)
        if (top !== null) {
          scrollAfterFrame({ top, behavior: latest.current.smoothScroll ? 'smooth' : 'auto' })
        }
      }
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(scrollTask)
      resize.disconnect()
      element.removeEventListener('scroll', onScroll)
    }
  }, [layout, scroll])

  useImperativeHandle(
    ref,
    () => ({
      get api() {
        return apiRef.current
      },
      focusBar: (bar) => buttons.current.get(bar - latest.current.timeline.firstBar)?.focus(),
    }),
    [],
  )

  const loopIndexes =
    loop === null
      ? null
      : { start: loop.startBar - timeline.firstBar, end: loop.endBar - timeline.firstBar }
  const focusIndex = (armedBar ?? currentBar) - timeline.firstBar
  const shaky = new Set([...shakyBars].map((bar) => bar - timeline.firstBar))
  const barOf = new Map(noteMap.map((ref) => [ref.noteId, ref.bar]))
  const shakyNote = (note: NoteBox) => shaky.has(barOf.get(note.noteId) ?? Number.NaN)

  const onBarKey = (index: number) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (step === 0 || event.altKey || event.metaKey || event.ctrlKey) return
    const next = buttons.current.get(index + step)
    if (!next) return
    // Arrow keys move between bars here instead of seeking (the practice key map).
    event.preventDefault()
    event.stopPropagation()
    next.focus()
  }

  return (
    <section
      ref={scroller}
      aria-label={labels.region}
      // The bar that takes Tab is inside; while none does (the score is still being laid out, or
      // the playhead is before the first bar) the region takes it, so it can always be reached.
      tabIndex={overlay.bars.some((bar) => bar.index === focusIndex) ? undefined : 0}
      data-slot="alphatab-view"
      data-layout={layout}
      data-line={line || undefined}
      data-playhead={playhead}
      className={[
        // Isolated: the overlay's layers stay below anything floating over the score (the video).
        'relative isolate min-h-0 overscroll-contain bg-paper text-ink',
        scroll ? 'overflow-x-auto overflow-y-hidden' : 'overflow-y-auto',
        className ?? '',
      ].join(' ')}
    >
      <div className="relative w-full">
        {/* Washes beneath the score (26 §4.5, V17): the loop's bars, then the current bar. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-0"
          style={scroll ? OVERLAY_LIFT : undefined}
        >
          {overlay.bars.map((bar) => {
            const inLoop =
              loopIndexes !== null && bar.index >= loopIndexes.start && bar.index <= loopIndexes.end
            const armed = armedBar !== null && bar.index === armedBar - timeline.firstBar
            if (!inLoop && !armed) return null
            return (
              <div
                key={`shade-${bar.index}-${bar.system}`}
                data-slot="loop-shade"
                className={
                  armed && !inLoop
                    ? 'absolute rounded-media border-2 border-dashed border-score-loop-edge'
                    : 'absolute bg-score-loop-fill'
                }
                style={boxStyle(barBody(bar))}
              />
            )
          })}
          <div
            ref={wash}
            data-slot="current-bar"
            className="absolute top-0 left-0 border-b-2 border-score-playhead bg-bar-current will-change-transform"
          />
          <div
            ref={nextRow}
            data-slot="next-row"
            className="absolute top-0 left-0 w-0.75 rounded-full bg-edge opacity-0"
          />
        </div>
        <div ref={host} className="relative z-10" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-20"
          style={scroll ? OVERLAY_LIFT : undefined}
        >
          {loopIndexes !== null &&
            loopSpans(overlay.bars, loopIndexes.start, loopIndexes.end).map((span) => (
              <LoopBracket
                key={`loop-${span.system}`}
                span={span}
                label={span.first ? loopLabel : undefined}
              />
            ))}
          {showUncertainty &&
            overlay.bars.map((bar) =>
              shaky.has(bar.index) ? (
                <span
                  key={`shaky-${bar.index}-${bar.system}`}
                  data-slot="shaky-bar"
                  className="absolute rounded-media border-[1.5px] border-dashed border-unsure"
                  style={boxStyle(barBody(bar))}
                >
                  <Unsure />
                </span>
              ) : null,
            )}
          {overlay.notes.map((note) =>
            showUncertainty && !shakyNote(note) ? (
              <NoteMarks key={note.noteId} note={note} />
            ) : null,
          )}
          {overlay.notes.map((note) =>
            note.edited ? (
              <span
                key={`edited-${note.noteId}`}
                data-slot="edited-mark"
                className="absolute h-0.5 rounded-full bg-edited"
                style={{ left: note.x, top: note.y + note.h + 3, width: note.w }}
              />
            ) : null,
          )}
          {overlay.notes.map((note) =>
            note.octave ? (
              <span
                key={`8-${note.noteId}`}
                title={note.octave === '8va' ? labels.octaveUp : labels.octaveDown}
                className="absolute text-caption leading-none font-medium"
                style={{ left: note.x + note.w, top: note.y - 10 }}
              >
                {note.octave}
              </span>
            ) : null,
          )}
          {overlay.markers.map((marker) => (
            <span
              key={`m-${marker.noteId}`}
              className="absolute -translate-x-1/2 text-body-sm leading-none font-medium"
              // Under the chord names and over the top line, so it covers neither.
              style={{ left: marker.x, top: marker.y + MARKER_TOP_PX }}
            >
              {marker.label}
            </span>
          ))}
          <div ref={sounding} data-slot="sounding" className="contents" />
          <div
            ref={cursor}
            data-slot="notation-cursor"
            data-style={playhead}
            className={
              playhead === 'block'
                ? 'absolute top-0 left-0 size-3 rounded-media bg-score-playhead will-change-transform'
                : playhead === 'bar'
                  ? 'hidden'
                  : 'absolute top-0 left-0 -ml-px w-0.75 rounded-full bg-score-playhead will-change-transform'
            }
          />
        </div>
        <div className="absolute inset-0 z-30" style={scroll ? OVERLAY_LIFT : undefined}>
          {overlay.bars.map((bar) => (
            <button
              key={`bar-${bar.index}-${bar.system}`}
              ref={(element) => {
                if (element) buttons.current.set(bar.index, element)
                else buttons.current.delete(bar.index)
              }}
              type="button"
              data-slot="bar-target"
              data-bar={timeline.firstBar + bar.index}
              tabIndex={bar.index === focusIndex ? 0 : -1}
              aria-label={barLabel(timeline.firstBar + bar.index)}
              aria-pressed={
                loopIndexes !== null &&
                bar.index >= loopIndexes.start &&
                bar.index <= loopIndexes.end
              }
              onClick={() => onBarActivate(timeline.firstBar + bar.index)}
              onKeyDown={onBarKey(bar.index)}
              className="absolute cursor-pointer rounded-media bg-transparent focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
              style={boxStyle(barBody(bar))}
            />
          ))}
          {interaction === 'notes' &&
            overlay.notes.map((note) => (
              <button
                key={`note-${note.noteId}`}
                type="button"
                data-slot="note-target"
                data-note={note.noteId}
                tabIndex={-1}
                aria-label={noteLabel?.(note.noteId) ?? note.noteId}
                aria-pressed={selectedNoteId === note.noteId}
                onClick={() => onNoteActivate?.(note.noteId)}
                className="absolute min-h-6 min-w-6 cursor-pointer rounded-media bg-transparent aria-pressed:outline-2 aria-pressed:outline-ring focus-visible:outline-2 focus-visible:outline-ring"
                style={{
                  ...boxStyle(note),
                  left: note.x + note.w / 2,
                  top: note.y + note.h / 2,
                  transform: 'translate(-50%, -50%)',
                }}
              />
            ))}
        </div>
      </div>
    </section>
  )
}

/** A bar's box without the system's paddings: its staff and what's drawn on it. */
function barBody(bar: BarBox): BarBox {
  return { ...bar, h: Math.max(0, bar.h - PADDING_PX) }
}

// The loop bracket (26 §12.2, Main.dc.html). Decorative: the loop pill and the bars' pressed state
// carry it for assistive tech.
function LoopBracket({
  span,
  label,
}: {
  span: { x: number; y: number; w: number }
  label: string | undefined
}) {
  return (
    <>
      <span
        data-slot="loop-bracket"
        className="absolute h-3 rounded-t-media border-2 border-b-0 border-score-loop-edge"
        style={{ left: span.x, top: span.y - 16, width: span.w }}
      />
      {label && (
        <span
          data-slot="loop-badge"
          className="absolute inline-flex h-5.5 items-center rounded-full bg-paper px-2 text-caption font-medium whitespace-nowrap text-foreground tabular-nums inset-ring inset-ring-selected"
          style={{ left: span.x + 14, top: span.y - 38 }}
        >
          {label}
        </span>
      )}
    </>
  )
}

function boxStyle(box: { x: number; y: number; w: number; h: number }): CSSProperties {
  return { left: box.x, top: box.y, width: box.w, height: box.h }
}

/** The superscript "?" of an unsure mark (26 §5): 12 px at 500, in the unsure hue. */
function Unsure() {
  return (
    <sup className="absolute -top-3 -right-2.5 text-caption leading-none font-medium text-conf-low-edge">
      ?
    </sup>
  )
}

// Confidence marks (26 §5), told apart by shape. The unsure hue (`--conf-low-edge`) appears only
// here; the digit itself is always ink.
function NoteMarks({ note }: { note: NoteBox }) {
  if (note.level === 'high' && !note.timingFlagged) return null
  const pad = 2.5
  const style: CSSProperties = {
    left: note.x - pad,
    top: note.y - pad,
    width: note.w + pad * 2,
    height: note.h + pad * 2,
  }
  return (
    <span
      data-slot="note-mark"
      data-confidence={note.level}
      className={[
        'absolute rounded-media',
        note.level === 'medium' ? 'border-[1.5px] border-dotted border-conf-medium-edge' : '',
        note.level === 'low' ? 'border-[1.5px] border-dashed border-conf-low-edge' : '',
        note.timingFlagged && note.level === 'high'
          ? 'border-b-[1.5px] border-dotted border-ink'
          : '',
      ].join(' ')}
      style={style}
    >
      {note.level === 'low' && <Unsure />}
    </span>
  )
}

// The sounding fill (26 §5 "Sounding now"): the beat's fret digits as ink boxes with the digit in
// `--primary-foreground` (paper on ink), redrawn once per beat while playing (tab only; noteheads keep their ink).
function showSounding(container: HTMLElement | null, beat: CursorPosition['beat']) {
  if (!container) return
  container.replaceChildren()
  for (const bounds of beat?.notes ?? []) {
    const note = bounds.note
    if (!note.isStringed) continue
    const box = bounds.noteHeadBounds
    const fill = document.createElement('span')
    fill.setAttribute('data-slot', 'sounding-note')
    fill.className =
      'absolute grid place-items-center rounded-media bg-primary font-reading-mono text-read-tab leading-none font-medium text-primary-foreground'
    fill.style.left = `${box.x - 3}px`
    fill.style.top = `${box.y - 1}px`
    fill.style.width = `${box.w + 6}px`
    fill.style.height = `${box.h + 2}px`
    fill.textContent = String(note.fret)
    container.append(fill)
  }
}

// Page turns by staff system with at least the next bar in view (once per bar), from the cached
// scroller geometry: the top to scroll to, or null when the page stays.
function pageTop(
  view: { top: number; height: number },
  lookup: alphaTab.rendering.BoundsLookup,
  at: { index: number; x: number; y: number; h: number },
  last: boolean,
): number | null {
  const system = lookup.staffSystems.find((s) => s.bars.some((b) => b.index === at.index))
  if (!system) return null
  const bottom = view.top + view.height
  const lastOfSystem = system.bars.at(-1)?.index === at.index
  const next = lookup.staffSystems[system.index + 1]
  const needed = lastOfSystem && next && !last ? next.realBounds.y + next.realBounds.h : at.y + at.h
  if (at.y >= view.top && needed <= bottom) return null
  // The system's own top room (its loop bracket and badge) stays in view.
  return Math.max(0, at.y - SYSTEM_TOP_PX)
}

/**
 * The playing bar's number at the reading size (brief §5, 12 §3): alphaTab prints every number
 * small, so the current one is enlarged in place and set a little after the bar line, clear of
 * the playhead standing on it. `printed` is alphaTab's own 1-based number for the bar.
 */
function markBarNumber(root: HTMLElement, printed: number, px: number): void {
  for (const old of root.querySelectorAll<SVGTextElement>('text[data-current-bar]')) {
    old.removeAttribute('data-current-bar')
    old.removeAttribute('dx')
    old.style.fontSize = ''
    old.style.fontWeight = ''
  }
  for (const text of root.querySelectorAll<SVGTextElement>('text')) {
    const kept = text.getAttribute('data-printed-bar')
    const number = kept === null ? printedBarNumber(text.textContent ?? '') : Number(kept)
    if (number !== printed) continue
    text.setAttribute('data-current-bar', '')
    text.setAttribute('dx', '6')
    text.style.fontSize = `${px}px`
    text.style.fontWeight = '500'
    return
  }
}
