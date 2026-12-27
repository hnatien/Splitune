import { useNavigate, useRouter } from '@tanstack/react-router'
import type * as React from 'react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'

import { FocusShell } from '../shell/focus-shell'
import { type PaletteAction, parseLoopQuery, usePaletteActions } from '../shell/palette-store'
import { ChordStrip } from './chord-strip'
import { useInputMapper } from './input-mapper'
import { isPhone, type PracticeLayout, usePracticeLayout, useTransportStacked } from './layout'
import { awaitsPart, isWaiting, songFailed, useSongAnalysis } from './model/data'
import { saveReturn } from './model/fix-return'
import { barRange } from './model/loops'
import { hasSwitcher } from './model/parts'
import type { ViewLabel } from './model/screen'
import { NotationPane, useScreen } from './notation-pane'
import { PLAYING } from './play-mark'
import { type PracticeSearch, PracticeSession, usePractice } from './practice-context'
import { PracticeLoading } from './practice-loading'
import type { FetchAudio } from './practice-sound'
import { enterFix, openProgress, setDisplayOpen, usePracticeUi } from './practice-store'
import { PracticeTimeline } from './practice-timeline'
import { preloadable, whenIdle } from './preloadable'
import { SongError } from './song-error'
import { PracticeStatus } from './status-bar'
import { DeckHud, Position, Transport } from './transport'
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

/** True from the first time `open` is true, so an overlay keeps its closing animation. */
function useOpened(open: boolean): boolean {
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)
  return opened
}

// PracticeRoute (12 §2, 27 §3.7, 29 §6): the song is read first. While its analysis is queued or
// running the route is the arrival screen and nothing of practice is mounted: no provider, so no
// audio engine and no stem, source audio or notes request. When the analysis has finished, a song
// with several parts that was opened from the library, or has never been practised, asks on the
// same screen which part the learner plays (27 §3.7.8). Then (or at once, for a practised song's
// own address, a reload, or the way back from Fix) it is the practice screen, mounted once and complete, with the part's name in the bar to switch.
//
// The practice screen is one structure for every layout around one provider and three regions. The page is exactly the viewport. The top bar says where you are and what you are
// looking at. The music runs from edge to edge under it, with the chords as type at its head. The
// transport is one flat bar at the bottom edge, set off by a hairline: the song map with the
// position's readouts, and the controls under it, which nothing arriving ever moves (27 §3.7.1).
// Loop and Mix are large modal dialogs, closed until asked for (tool-dialog.tsx, 12 §1.1).
// Display is the Aa popover, Progress a dialog, Fix a page of its own (fix-page.tsx). Nothing floats on the notation except the count-in and a URL
// import's video: the pass question lives in the transport. While the song plays and nothing is
// touched, everything but the music and the controls used all session goes quiet (styles.css,
// [data-quiet]).

interface PracticePageProps {
  songId: string
  search: PracticeSearch
  /** A visitor's example song (onboarding): exits to Home, no editor. */
  guest?: boolean
  fetchAudio?: FetchAudio
  /** The caller's own line above the song map and its dialogs (onboarding's guide and save
   * sheet). */
  children?: React.ReactNode
}

/** Another song is a fresh practice screen: its player, its saves and its choice of part never
 * carry over from the song before (13 §5). */
export function PracticePage(props: PracticePageProps) {
  return <SongPractice key={props.songId} {...props} />
}

function SongPractice({ songId, search, guest = false, fetchAudio, children }: PracticePageProps) {
  const source = useSongAnalysis(songId)
  const { song } = source
  // The learner's part is settled for this visit (chosen, or there was nothing to choose).
  const [arrived, setArrived] = useState(false)
  const arrive = useCallback(() => {
    // The practice screen takes the picker's place through the page's cross-fade.
    if (typeof document.startViewTransition !== 'function') return setArrived(true)
    const transition = document.startViewTransition(() => flushSync(() => setArrived(true)))
    // Skipped (a hidden tab, or another transition): the screen still arrived, only without the fade.
    transition.ready.catch(() => undefined)
  }, [])
  const waiting = isWaiting(source)
  const choosing = !arrived && !guest && awaitsPart(source, search.ask === 'part')
  // The question is answered, or there is none: it leaves the address, so a reload, the way back
  // from Fix and an analysis that finishes later stay on the practice screen.
  const navigate = useNavigate({ from: '/songs/$songId/practice' })
  const answered = search.ask !== undefined && song.isSuccess && !waiting && !choosing
  useEffect(() => {
    if (!answered) return
    void navigate({
      to: '/songs/$songId/practice',
      params: { songId },
      search: (current) => ({ ...current, ask: undefined }),
      replace: true,
      viewTransition: false,
    })
  }, [answered, navigate, songId])
  if (song.isPending) return <PracticeLoading slowText={m['practice.loading']()} />
  if (songFailed(source)) return <SongError song={song} guest={guest} />
  // One element for both, so the lanes watched while waiting are the parts chosen from.
  if (waiting || choosing) {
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
      {...(fetchAudio ? { fetchAudio } : {})}
    >
      <PracticeScreen>{children}</PracticeScreen>
    </PracticeSession>
  )
}

function PracticeScreen({ children }: { children?: React.ReactNode }) {
  const practice = usePractice()
  const layout = usePracticeLayout()
  const desktop = layout === 'desktop'
  const screen = useScreen(layout)
  const views = useMemo(
    () => (screen.viewSwitch?.items ?? []).map((item) => item.value),
    [screen.viewSwitch],
  )
  useInputMapper({ desktop, views })
  usePracticePalette(layout)
  useOpenFix()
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
        <Stage layout={layout} />
      </div>
      <Deck ref={transport} layout={layout}>
        <Transport layout={layout} />
      </Deck>
      <Overlays />
    </FocusShell>
  )
}

/**
 * The way from Practice into the Fix page (12 §4, 27 §3.8): ⋯, the legend, E, J / K, a "?" or a
 * chord tapped writes down where the learner is and opens the page on it; the page's way back
 * (fix-page.tsx) has Practice read it again.
 */
function useOpenFix() {
  const practice = usePractice()
  const router = useRouter()
  const request = usePracticeUi((s) => s.fixRequest)
  const latest = useRef(practice)
  latest.current = practice
  // The request lives in the screen's store, which outlives a page: only one made after this page
  // came in is acted on, never the one that was answered before.
  const seen = useRef(request)
  useEffect(() => {
    if (!request || request === seen.current) return
    seen.current = request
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
      tuningMidi: options.tuningMidi,
      fingeringMode: options.fingeringMode,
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
      className="relative shrink-0 border-t border-border bg-panel pb-[max(env(safe-area-inset-bottom),--spacing(2))]"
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

/** The transport bar's height as `--transport-height` on the page, for what stops above it (toasts
 * are portalled out of the practice tree). */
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
    (s) => s.tool !== null || s.shortcutsOpen || s.editor !== null || s.promptPass > 0,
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

function Stage({ layout }: { layout: PracticeLayout }) {
  const screen = useScreen(layout)
  const editing = usePracticeUi((s) => s.editor)
  // The paper the screen opened on is simply there (it is what the page loads for); only a view
  // chosen afterwards arrives through the fade.
  const [opened] = useState(screen.paper)
  const [switched, setSwitched] = useState(false)
  if (!switched && screen.paper !== opened) setSwitched(true)
  // A chord or a "?" tapped in the music is something to fix: it opens the Fix page on that spot.
  useEffect(() => {
    if (editing) enterFix(editing)
  }, [editing])
  return (
    <div className="relative flex min-w-0 flex-1 flex-col">
      {screen.glance ? (
        <Suspense fallback={null}>
          <GlanceView />
        </Suspense>
      ) : (
        <>
          {screen.strip && <ChordStrip compact={isPhone(layout)} />}
          {/* Each paper is its own mount, so a view that is switched to arrives through a short fade. */}
          <NotationPane
            key={screen.paper}
            compact={screen.compactNotes}
            {...(switched ? { className: 'view-enter' } : {})}
          />
        </>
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
  const hearChords = usePracticeUi((s) => s.hearChords) && layers.chords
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
