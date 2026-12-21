import { Navigate, useRouter } from '@tanstack/react-router'
import type * as React from 'react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { errorCode } from '@/lib/api'
import { m } from '@/lib/i18n'
import { type InstrumentName, instrumentLabel } from '@/lib/instruments'
import { apiErrorMessage } from '@/lib/reasons'
import { cn } from '@/lib/utils'

import { FocusShell } from '../shell/focus-shell'
import { type PaletteAction, parseLoopQuery, usePaletteActions } from '../shell/palette-store'
import { ChordStrip } from './chord-strip'
import { useInputMapper } from './input-mapper'
import {
  isPhone,
  PANEL_SHEET,
  type PracticeLayout,
  usePanelDocked,
  usePracticeLayout,
  useTransportStacked,
} from './layout'
import { awaitsPart, isWaiting, useSongAnalysis } from './model/data'
import { markReturning, readReturn, saveReturn } from './model/fix-return'
import { barRange } from './model/loops'
import { hasSwitcher } from './model/parts'
import type { ViewLabel } from './model/screen'
import { NotationPane, useScreen } from './notation-pane'
import {
  type FetchAudio,
  type PracticeSearch,
  PracticeSession,
  usePractice,
} from './practice-context'
import { PracticeError, PracticeLoading } from './practice-loading'
import { enterFix, openProgress, setDisplayOpen, usePracticeUi } from './practice-store'
import { PracticeTimeline } from './practice-timeline'
import { preloadable, whenIdle } from './preloadable'
import { PracticeStatus } from './status-bar'
import { DeckHud, PLAYING, Position, Transport } from './transport'
import { useVideoUrl } from './video-url'

// Overlays and regions that aren't needed at first paint load on demand, outside the route's JS
// budget (12 §10, D6).
const ArrivalRoute = lazy(() =>
  import('./arrival-route').then((module) => ({ default: module.ArrivalRoute })),
)
const HearChords = lazy(() =>
  import('./hear-chords').then((module) => ({ default: module.HearChords })),
)
const GlanceView = lazy(() =>
  import('./glance-view').then((module) => ({ default: module.GlanceView })),
)
const VideoPane = lazy(() =>
  import('./video-pane').then((module) => ({ default: module.VideoPane })),
)
const PracticeBanners = lazy(() =>
  import('./banners').then((module) => ({ default: module.PracticeBanners })),
)
const ShortcutsOverlay = lazy(() =>
  import('./shortcuts-overlay').then((module) => ({ default: module.ShortcutsOverlay })),
)
const Inspector = lazy(() =>
  import('./inspector').then((module) => ({ default: module.Inspector })),
)
const ProgressDialog = lazy(() =>
  import('./progress-dialog').then((module) => ({ default: module.ProgressDialog })),
)
// Loop and Mix (12 §1.1) are fetched once the page is idle, so a press opens the dialog whole.
const LoopDialog = preloadable(
  () => import('./loop-dialog'),
  (module) => module.LoopDialog,
)
const MixDialog = preloadable(
  () => import('./mix-dialog'),
  (module) => module.MixDialog,
)
// The Fix page's controller (27 §3.8), fetched as the page opens; Practice never loads it.
const FixMode = preloadable(
  () => import('./fix-mode'),
  (module) => module.FixMode,
)

/** True from the first time `open` is true, so an overlay keeps its closing animation. */
function useOpened(open: boolean): boolean {
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)
  return opened
}

// PracticeRoute (12 §2, 27 §3.7, 29 §6): the song is read first. While its analysis is queued or
// running the route is the arrival screen and nothing of practice is mounted: no provider, so no
// audio engine and no stem, source audio or notes request. When the analysis has finished, a song
// with several parts that has never been practised asks, on the same screen, which part the
// learner plays (27 §3.7.8). Then (or at once, for a song practised before) it is the practice
// screen, mounted once and complete, with the part's name in the bar to switch.
//
// The practice screen is one structure for every layout around one provider, three regions and
// one panel. The page is exactly the viewport. The top bar says where you are and what you are
// looking at. The music runs from edge to edge under it, with the chords as type at its head. The
// transport is one flat bar at the bottom edge, set off by a hairline: the song map with the
// position's readouts, and the controls under it, which nothing arriving ever moves (27 §3.7.3).
// The tool drawer (Loop or Mix) is closed until asked for; at every width it rises between the
// music and the transport, full width and non-modal, and the music gives up its height (12 §1.1).
// Display is the Aa popover, Progress a dialog. The Fix page (27 §3.8) is this screen on its own
// route: the same regions, with the panel as the inspector for what is selected, and its way back
// restores Practice as it was left. Nothing floats on the notation except the count-in and a URL
// import's video: the pass question lives in the transport. While the song plays and nothing is
// touched, everything but the music and the controls used all session goes quiet (styles.css,
// [data-quiet]).

export function PracticePage({
  songId,
  search,
  guest = false,
  fetchAudio,
  children,
  fix,
}: {
  songId: string
  search: PracticeSearch
  /** A visitor's example song (onboarding): exits to Home, no editor. */
  guest?: boolean
  fetchAudio?: FetchAudio
  /** The caller's own line above the song map and its dialogs (onboarding's guide and save
   * sheet). */
  children?: React.ReactNode
  /** The Fix page (27 §3.8) on this part, rather than Practice. */
  fix?: { part?: InstrumentName | undefined } | undefined
}) {
  const source = useSongAnalysis(songId)
  const { song } = source
  // The learner's part is settled for this visit (chosen, or there was nothing to choose).
  const [arrived, setArrived] = useState(false)
  const arrive = useCallback(() => {
    // The practice screen takes the picker's place through the page's cross-fade.
    if (typeof document.startViewTransition !== 'function') return setArrived(true)
    document.startViewTransition(() => flushSync(() => setArrived(true)))
  }, [])
  if (song.isPending) return <PracticeLoading slowText={m['practice.loading']()} />
  if (song.isError) {
    // A song that is gone can't be fetched again; anything else is usually the connection.
    const gone = errorCode(song.error) === 'not_found'
    return (
      <PracticeError
        guest={guest}
        title={gone ? apiErrorMessage('not_found') : m['practice.load_failed']()}
        description={gone ? undefined : m['practice.load_failed_hint']()}
        onRetry={gone ? undefined : () => void song.refetch()}
        retrying={song.isFetching}
        retryLabel={m['common.try_again']()}
        backLabel={guest ? m['nav.exit']() : m['practice.back_to_library']()}
      />
    )
  }
  // A song still on its way, or never opened, has nothing to fix yet: Practice says why (27 §3.8).
  if (fix && (isWaiting(source) || awaitsPart(source))) {
    return <Navigate to="/songs/$songId/practice" params={{ songId }} replace />
  }
  // One element for both, so the lanes watched while waiting are the parts chosen from.
  if (isWaiting(source) || (!arrived && !guest && awaitsPart(source))) {
    return (
      <Suspense fallback={<PracticeLoading />}>
        <ArrivalRoute
          songId={songId}
          source={source}
          guest={guest}
          fetchAudio={fetchAudio}
          onArrived={arrive}
        />
      </Suspense>
    )
  }
  return (
    <PracticeSession
      songId={songId}
      search={search}
      guest={guest}
      source={source}
      fix={fix}
      {...(fetchAudio ? { fetchAudio } : {})}
    >
      <PracticeScreen>{children}</PracticeScreen>
    </PracticeSession>
  )
}

function PracticeScreen({ children }: { children?: React.ReactNode }) {
  const practice = usePractice()
  const layout = usePracticeLayout()
  const docked = usePanelDocked()
  const desktop = layout === 'desktop'
  const screen = useScreen(layout)
  const views = useMemo(
    () => (screen.viewSwitch?.items ?? []).map((item) => item.value),
    [screen.viewSwitch],
  )
  const fixing = usePracticeUi((s) => s.fixing)
  useInputMapper({ desktop, views })
  usePracticePalette(layout)
  const back = useFixRoutes()
  const transport = useTransportHeight()
  const quiet = useQuiet(PLAYING.has(practice.state))

  // The focus sink (12 §8): pedal keys reach the page, never a scroll container's defaults.
  useEffect(() => {
    document.getElementById('main')?.focus({ preventScroll: true })
  }, [])

  if (!practice.settled) return <PracticeLoading slowText={m['practice.loading']()} />
  return (
    <FocusShell
      fill
      quiet={quiet}
      exit={practice.guest}
      back={back && { label: m['fix.back_to_practice'](), onClick: back }}
      status={<PracticeStatus layout={layout} />}
    >
      {/* The caller's own line (onboarding's guide) comes first, in view and in Tab order. */}
      {children}
      {/* Notices sit in one slim stack above the music; it takes no room when there are none. */}
      <div className="flex shrink-0 flex-col gap-2 px-3 py-2 empty:hidden sm:px-4 [&>[data-slot=banner]]:py-1.5">
        <Suspense fallback={null}>
          <PracticeBanners />
        </Suspense>
      </div>
      <div className="flex min-h-0 flex-1">
        <Stage layout={layout} fixing={fixing} docked={docked} />
        <Suspense fallback={null}>{fixing && <Inspector docked={docked} />}</Suspense>
      </div>
      <Deck ref={transport} layout={layout}>
        <Transport layout={layout} />
      </Deck>
      <Overlays />
    </FocusShell>
  )
}

/**
 * The ways between Practice and the Fix page (12 §4, 27 §3.8). On Practice a way into Fix (⋯, the
 * legend, E, J / K, a "?") writes down where the learner is and opens the page on it. On the Fix
 * page, Done, Esc and "‹ Back to practice" go back the way they came, so the browser's Back does
 * the same and Practice reads back what was written down. Returns the page's way back.
 */
function useFixRoutes(): (() => void) | undefined {
  const practice = usePractice()
  const router = useRouter()
  const fixing = usePracticeUi((s) => s.fixing)
  const request = usePracticeUi((s) => s.fixRequest)
  const leave = usePracticeUi((s) => s.leaveRequest)
  const latest = useRef(practice)
  latest.current = practice
  // The requests live in the screen's store, which outlives a page: only one made after this page
  // came in is acted on, never the one that brought it here.
  const seen = useRef({ request, leave })
  const back = useCallback(() => {
    const { songId } = latest.current
    const left = readReturn(songId)
    markReturning(songId)
    if (left && router.history.canGoBack()) router.history.back()
    else void router.navigate({ to: '/songs/$songId/practice', params: { songId }, replace: true })
  }, [router])
  useEffect(() => {
    if (leave === seen.current.leave) return
    seen.current.leave = leave
    back()
  }, [leave, back])
  useEffect(() => {
    if (!request || request === seen.current.request) return
    seen.current.request = request
    const { songId, data, player, clip, mix, options, audio } = latest.current
    const ui = usePracticeUi.getState()
    saveReturn(songId, {
      part: data.instrument,
      positionS: audio.position(),
      loop: player.loop ? { startBar: player.loop.startBar, endBar: player.loop.endBar } : null,
      loopOn: player.loopOn,
      clipId: clip?.id ?? null,
      speedPct: player.speedPct,
      mix,
      view: ui.view,
      forceTab: ui.forceTab,
      level: options.level,
      capo: options.capo,
      tool: ui.tool ?? 'loop',
      toolOpen: ui.tool !== null,
    })
    // Bars travel 1-based, as in ?loop= (27 §5.3).
    const target = request.editor
    const command = request.command
    const at = target
      ? {
          bar: target.bar + 1,
          ...(target.endBar !== undefined && target.endBar !== target.bar
            ? { end: target.endBar + 1 }
            : {}),
          ...(target.noteId ? { note: target.noteId } : {}),
          ...(target.chordId ? { chord: target.chordId } : {}),
        }
      : command?.kind === 'bar'
        ? { bar: command.bar + 1 }
        : command
          ? { step: command.kind }
          : {}
    void router.navigate({
      to: '/songs/$songId/edit',
      params: { songId },
      search: { part: data.instrument, ...at },
    })
  }, [request, router])
  return fixing ? back : undefined
}

// The transport's bar: the song map with the position's readouts over the controls. It is flat
// and opaque, set off from the music by one hairline (26 §7: hairlines, not cards), and it stands
// where the loading screen's deck rose into place, so the song arrives without the controls
// moving.
function Deck({
  ref,
  layout,
  children,
}: {
  ref: React.Ref<HTMLDivElement>
  layout: PracticeLayout
  children: React.ReactNode
}) {
  const phone = isPhone(layout)
  const stacked = useTransportStacked(layout)
  return (
    <div
      ref={ref}
      data-slot="deck"
      // Below 1024 px the panel's sheet rises from behind the deck while it opens and closes
      // (27 §3.7), never over Play; a modal dialog's scrim still covers it.
      className="relative shrink-0 border-t border-border bg-panel pb-[max(env(safe-area-inset-bottom),--spacing(2))] [body:has([data-slot=inspector][data-swipe-direction]):not(:has([aria-modal=true]))_&]:z-[calc(var(--z-overlay)+1)]"
    >
      <DeckHud stacked={stacked} />
      <div
        className={cn(
          'flex items-center',
          stacked ? 'mx-auto max-w-3xl gap-3 px-3 pt-1' : 'gap-4 px-4 pt-2',
        )}
      >
        <Position part="bars" compact={stacked} className={stacked ? '' : 'w-44'} />
        <PracticeTimeline compact={stacked} />
        {!phone && <Position part="time" className={stacked ? '' : 'w-24'} />}
      </div>
      {children}
    </div>
  )
}

/** The transport bar's height as `--transport-height` on the page, for the layer that stops above
 * it (the panel's sheet is portalled out of the practice tree). */
function useTransportHeight() {
  // One observer per deck element, not one per render: a new observer's first report in the
  // middle of the notation's own resizes left WebKit with undelivered notifications (an error).
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!element) return
    const root = document.documentElement
    const write = () => root.style.setProperty('--transport-height', `${element.offsetHeight}px`)
    write()
    const observer = new ResizeObserver(write)
    observer.observe(element)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--transport-height')
    }
  }, [element])
  return setElement
}

/** How long the song plays untouched before the screen goes quiet. */
const QUIET_AFTER_MS = 2500

/**
 * True once the song has played for a while with no input: the top bar and the helpers recede so
 * the music is the brightest thing on the screen (styles.css). Any pointer move, press, key or
 * pedal brings them back at once, and they stay while a panel, a popover or a question is up.
 */
function useQuiet(playing: boolean) {
  const held = usePracticeUi(
    (s) =>
      s.tool !== null ||
      s.inspectorOpen ||
      s.speedOpen ||
      s.shortcutsOpen ||
      s.fixing ||
      s.editor !== null ||
      s.promptPass > 0,
  )
  const [quiet, setQuiet] = useState(false)
  useEffect(() => {
    if (!playing || held) {
      setQuiet(false)
      return
    }
    let timer = window.setTimeout(() => setQuiet(true), QUIET_AFTER_MS)
    const wake = () => {
      window.clearTimeout(timer)
      setQuiet(false)
      timer = window.setTimeout(() => setQuiet(true), QUIET_AFTER_MS)
    }
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const
    for (const event of events) window.addEventListener(event, wake, { passive: true })
    return () => {
      window.clearTimeout(timer)
      for (const event of events) window.removeEventListener(event, wake)
    }
  }, [playing, held])
  return quiet
}

// In Fix mode a tap selects the bar or the note instead of looping (27 §3.7.4).
function Stage({
  layout,
  fixing,
  docked,
}: {
  layout: PracticeLayout
  fixing: boolean
  docked: boolean
}) {
  const { view } = usePractice()
  const screen = useScreen(layout)
  const editing = usePracticeUi((s) => s.editor)
  const panelOpen = usePracticeUi((s) => s.inspectorOpen)
  // The paper the screen opened on is simply there (it is what the page loads for); only a view
  // chosen afterwards arrives through the fade.
  const [opened] = useState(screen.paper)
  const [switched, setSwitched] = useState(false)
  if (!switched && screen.paper !== opened) setSwitched(true)
  useEffect(() => {
    if (fixing) whenIdle(() => void FixMode.fetch())
  }, [fixing])
  // A chord or a "?" tapped in the music is something to fix: it opens the Fix page on that spot.
  useEffect(() => {
    if (editing && !fixing) enterFix(editing)
  }, [editing, fixing])
  // The Fix page's sheet takes its room from the stage instead of lying over it, so the bar being
  // fixed is in view above it.
  const sheetRoom = panelOpen && fixing && !docked ? PANEL_SHEET.stage : undefined
  return (
    <div className={cn('relative flex min-w-0 flex-1 flex-col', sheetRoom)}>
      {screen.glance && !fixing ? (
        <Suspense fallback={null}>
          <GlanceView />
        </Suspense>
      ) : (
        <>
          {screen.strip && <ChordStrip compact={isPhone(layout)} />}
          {/* One mount across Fix and practice: entering Fix by E keeps the drawn page instead of
              waiting on a new render (brief §7). Each paper is still its own mount, so a view that
              is switched to arrives through a short fade. */}
          <NotationPane
            key={screen.paper}
            {...(fixing
              ? {
                  interaction: 'notes' as const,
                  selectedNoteId: editing?.noteId ?? null,
                  onBarActivate: (bar: number) =>
                    usePracticeUi.setState({ editor: { kind: 'bar', bar } }),
                  onNoteActivate: (noteId: string) => {
                    const note = view?.notes.find((n) => n.id === noteId)
                    if (note)
                      usePracticeUi.setState({ editor: { kind: 'bar', bar: note.bar, noteId } })
                  },
                }
              : { compact: screen.compactNotes })}
            {...(switched ? { className: 'view-enter' } : {})}
          />
        </>
      )}
      {fixing && (
        <Suspense fallback={null}>
          <FixMode />
        </Suspense>
      )}
      <Floating />
    </div>
  )
}

// What floats over the music: the count-in in the middle and a URL import's video at the bottom
// right. Never a prompt or a tool; the key and pedal line is in the transport.
function Floating() {
  const videoOpen = usePracticeUi((s) => s.videoOpen)
  const video = useVideoUrl()
  return (
    <>
      <CountInCounter />
      {video.data && videoOpen && (
        <Suspense fallback={null}>
          <VideoPane />
        </Suspense>
      )}
    </>
  )
}

function Overlays() {
  const shortcuts = useOpened(usePracticeUi((s) => s.shortcutsOpen))
  const progress = useOpened(usePracticeUi((s) => s.progressOpen))
  const { layers } = usePractice()
  const hearChords = usePracticeUi((s) => s.hearChords && !s.fixing) && layers.chords
  const tool = usePracticeUi((s) => s.tool)
  const loop = useOpened(tool === 'loop')
  const mix = useOpened(tool === 'mix')
  useEffect(() => {
    whenIdle(() => {
      void LoopDialog.fetch()
      void MixDialog.fetch()
    })
  }, [])
  // Each on its own boundary: a lazy one loading (Hear the chords, switched on in Mix) must not
  // hide a dialog that is open.
  return (
    <>
      {hearChords && (
        <Suspense fallback={null}>
          <HearChords />
        </Suspense>
      )}
      {loop && (
        <Suspense fallback={null}>
          <LoopDialog />
        </Suspense>
      )}
      {mix && (
        <Suspense fallback={null}>
          <MixDialog />
        </Suspense>
      )}
      {shortcuts && (
        <Suspense fallback={null}>
          <ShortcutsOverlay />
        </Suspense>
      )}
      {progress && (
        <Suspense fallback={null}>
          <ProgressDialog />
        </Suspense>
      )}
    </>
  )
}

// The visual count-in (27 §3.7.4, 26 §10): a number, not a flash, so it stays under 3 changes a
// second at any tempo that matters, and static under reduced motion.
function CountInCounter() {
  const { state, grid, audio } = usePractice()
  const beat = usePracticeUi((s) => s.beat)
  if (state !== 'countIn' || !beat) return null
  const beats = grid ? grid.beatsOf(grid.positionAt(audio.position()).bar).length || 4 : 4
  const number = (beat.index % beats) + 1
  return (
    <div
      aria-hidden
      data-slot="count-in"
      className="pointer-events-none absolute top-1/2 left-1/2 z-(--z-hud) flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 rounded-dialog bg-raised px-10 py-5 shadow-popover inset-ring inset-ring-border"
    >
      <span
        key={number}
        className="count-beat text-read-chord-next leading-none font-medium text-foreground tabular-nums"
      >
        {number}
      </span>
      <span className="text-read-label text-muted-foreground">
        {m['practice.count_in_beat']({ beat: String(number), count: String(beats) })}
      </span>
    </div>
  )
}

// ⌘K (27 §3.12, s34's hook): "Loop bars a–b" from typed text, the saved clips, the view switch's
// views and Display and reading for this screen.
function usePracticePalette(layout: PracticeLayout) {
  const practice = usePractice()
  const screen = useScreen(layout)
  const { grid, clips, setLoop, selectClip, parts, setPart } = practice
  const part = practice.data.instrument
  const actions = useMemo<PaletteAction[]>(
    () => [
      {
        id: 'loop-bars',
        label: m['practice.loop'](),
        // Shown only as the row its typed text makes ("loop 17-20").
        run: () => undefined,
        parse: (query) => {
          const bars = parseLoopQuery(query)
          if (!bars || !grid) return undefined
          return {
            label: m['nav.loop_bars']({ start: String(bars.start), end: String(bars.end) }),
            run: () => setLoop(barRange(grid, bars.start - 1, bars.end - 1), 'numeric'),
          }
        },
      },
      ...(screen.viewSwitch?.items ?? []).map((item) => ({
        id: `view-${item.value}`,
        label: m['practice.view_named']({ view: VIEW_NAMES[item.label]() }),
        run: () =>
          usePracticeUi.setState(
            item.value === 'chords'
              ? { view: 'chords', forceTab: false }
              : { view: item.value, forceTab: true },
          ),
      })),
      // The song's other parts (29 §6), each by name.
      ...(hasSwitcher(parts)
        ? parts.parts
            .filter((entry) => entry.instrument !== part)
            .map((entry) => ({
              id: `part-${entry.instrument}`,
              label: m['practice.part_named']({ part: instrumentLabel(entry.instrument) }),
              run: () => setPart(entry.instrument),
            }))
        : []),
      {
        id: 'display',
        label: m['nav.display_reading'](),
        run: () => setDisplayOpen(true),
      },
      {
        id: 'progress',
        label: m['practice.progress_open'](),
        run: openProgress,
      },
    ],
    [grid, setLoop, screen.viewSwitch, parts, part, setPart],
  )
  usePaletteActions('actions', actions)
  const clipActions = useMemo<PaletteAction[]>(
    () =>
      clips
        .filter((clip) => clip.name !== null)
        .map((clip) => ({
          id: `clip-${clip.id}`,
          label: clip.name ?? '',
          context: m['practice.clip_bars']({ bars: `${clip.start_bar + 1}–${clip.end_bar + 1}` }),
          // The clip as it was left: its bars, rest, count-in and speed ladder (12 §5).
          run: () => selectClip(clip, 'clip'),
        })),
    [clips, selectClip],
  )
  usePaletteActions('clips', clipActions)
}

const VIEW_NAMES: Record<ViewLabel, () => string> = {
  tab: () => m['practice.view_tab'](),
  notes: () => m['practice.view_notes'](),
  staff: () => m['practice.view_staff'](),
  chords: () => m['practice.view_chords'](),
  chart: () => m['practice.view_chart'](),
  grid: () => m['practice.view_grid'](),
  melody: () => m['practice.view_melody'](),
}
