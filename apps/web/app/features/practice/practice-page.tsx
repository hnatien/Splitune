import type * as React from 'react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import { errorCode } from '@/lib/api'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { apiErrorMessage } from '@/lib/reasons'
import { cn } from '@/lib/utils'

import { FocusShell } from '../shell/focus-shell'
import { type PaletteAction, parseLoopQuery, usePaletteActions } from '../shell/palette-store'
import { ChordStrip } from './chord-strip'
import { useInputMapper } from './input-mapper'
import {
  EDITOR_SHEET,
  isPhone,
  type PracticeLayout,
  usePanelDocked,
  usePracticeLayout,
  useTransportStacked,
} from './layout'
import { awaitsPart, isWaiting, useSongAnalysis } from './model/data'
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
import { openTab, showHud, usePracticeUi } from './practice-store'
import { PracticeTimeline } from './practice-timeline'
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
const EditorSheet = lazy(() =>
  import('./editor-sheet').then((module) => ({ default: module.EditorSheet })),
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
// Fix mode (27 §3.7.4): its controller, key line and dock load when Fix is entered.
const FixMode = lazy(() => import('./fix-mode').then((module) => ({ default: module.FixMode })))
const FixKey = lazy(() => import('./fix-mode').then((module) => ({ default: module.FixKey })))
const FixDock = lazy(() => import('./fix-mode').then((module) => ({ default: module.FixDock })))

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
// The practice screen is one structure for every layout around one provider: two decks. The page
// is exactly the viewport. The read deck is the music from edge to edge under the quiet top bar,
// with the chords as type at its head. The play deck is the one island at the bottom edge: the
// song map between the position's two readouts, and the transport under it, which nothing
// arriving ever moves (27 §3.7.3). The one panel (Loop · Mix · Progress · Fix) is closed until
// asked for; it stands beside the music from 1180 px and is a sheet above the deck on phones.
// Nothing floats on the notation except the count-in and a URL import's video: the pass prompt
// lives in the deck. While the song plays and nothing is touched, everything but the music and
// the controls used all session goes quiet (styles.css, [data-quiet]).

export function PracticePage({
  songId,
  search,
  guest = false,
  fetchAudio,
  children,
}: {
  songId: string
  search: PracticeSearch
  /** A visitor's example song (onboarding): exits to Home, no editor. */
  guest?: boolean
  fetchAudio?: FetchAudio
  /** The caller's own line above the song map and its dialogs (onboarding's guide and save
   * sheet). */
  children?: React.ReactNode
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
      {...(fetchAudio ? { fetchAudio } : {})}
    >
      <PracticeScreen>{children}</PracticeScreen>
    </PracticeSession>
  )
}

function PracticeScreen({ children }: { children?: React.ReactNode }) {
  const practice = usePractice()
  const layout = usePracticeLayout()
  const wide = usePanelDocked()
  const desktop = layout === 'desktop'
  const screen = useScreen(layout)
  const views = useMemo(
    () => (screen.viewSwitch?.items ?? []).map((item) => item.value),
    [screen.viewSwitch],
  )
  const editing = usePracticeUi((s) => s.editor)
  const fixing = usePracticeUi((s) => s.fixing) && desktop
  useInputMapper({ desktop, views })
  usePracticePalette(layout)
  useSheetFix(!desktop)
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
        <Stage layout={layout} fixing={fixing} />
        <Suspense fallback={null}>
          <Inspector docked={desktop && wide} layout={layout} />
        </Suspense>
      </div>
      <Deck ref={transport} layout={layout}>
        {fixing && editing ? (
          <Suspense fallback={<div className="h-18" />}>
            <FixDock />
          </Suspense>
        ) : (
          <Transport layout={layout} />
        )}
      </Deck>
      <Overlays layout={layout} />
    </FocusShell>
  )
}

// The play deck: the one island of the screen, inset from the edges on the paper. The song map
// is its top, between the bar and the clock where there is room for them, and the transport (or
// Fix mode's dock) its foot. It stands where the loading screen's deck rose into place, so the
// song arrives without the controls moving.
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
      className="shrink-0 px-3 pt-1 pb-[max(env(safe-area-inset-bottom),--spacing(3))] max-sm:px-2 max-sm:pb-[max(env(safe-area-inset-bottom),--spacing(2))]"
    >
      <div className="relative rounded-dialog bg-raised shadow-popover inset-ring inset-ring-border">
        {!stacked && <DeckHud />}
        <div
          className={cn('flex items-start', phone ? 'px-3 pt-2' : 'gap-4 px-5 pt-3 max-lg:px-4')}
        >
          {!stacked && <Position part="bars" className="w-22" />}
          <PracticeTimeline compact={phone} />
          {!stacked && <Position part="time" className="w-22" />}
        </div>
        {children}
      </div>
    </div>
  )
}

/** The deck's height (its inset included) as `--transport-height` on the page, for the layers that
 * stop above it (the tools sheet and drawer are portalled out of the practice tree). */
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
      s.inspectorOpen ||
      s.displayOpen ||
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

// The music: a strip where the paper needs one (the lanes' chord, the chord sheet's Now and Next,
// piano's keyboard, the phrases), then the notation from edge to edge; on a phone's Chords view,
// the glance view. In Fix mode a tap selects the bar or the note instead of looping (27 §3.7.4).
function Stage({ layout, fixing }: { layout: PracticeLayout; fixing: boolean }) {
  const { view } = usePractice()
  const screen = useScreen(layout)
  const editing = usePracticeUi((s) => s.editor)
  const desktop = layout === 'desktop'
  // The paper the screen opened on is simply there (it is what the page loads for); only a view
  // chosen afterwards arrives through the fade.
  const [opened] = useState(screen.paper)
  const [switched, setSwitched] = useState(false)
  if (!switched && screen.paper !== opened) setSwitched(true)
  // A chord, a "?", E or J / K opens the bar in the Fix tab.
  useEffect(() => {
    if (editing && desktop) openTab('fix')
  }, [editing, desktop])
  // The touch editor sheet takes its room from the stage instead of lying over it, so the bar
  // being fixed is in view above (or beside) the sheet.
  const sheetRoom =
    editing && !desktop
      ? layout === 'tablet-landscape'
        ? EDITOR_SHEET.side.stage
        : EDITOR_SHEET.bottom.stage
      : undefined
  return (
    <div className={cn('relative flex min-w-0 flex-1 flex-col', sheetRoom)}>
      {screen.glance ? (
        <Suspense fallback={null}>
          <GlanceView />
        </Suspense>
      ) : (
        <>
          {screen.strip && <ChordStrip compact={isPhone(layout)} />}
          {fixing ? (
            <NotationPane
              interaction="notes"
              selectedNoteId={editing?.noteId ?? null}
              onBarActivate={(bar) => usePracticeUi.setState({ editor: { kind: 'bar', bar } })}
              onNoteActivate={(noteId) => {
                const note = view?.notes.find((n) => n.id === noteId)
                if (note) usePracticeUi.setState({ editor: { kind: 'bar', bar: note.bar, noteId } })
              }}
            />
          ) : (
            // Each paper is its own mount, so a view that is switched to arrives through a short fade.
            <NotationPane
              key={screen.paper}
              compact={screen.compactNotes}
              {...(switched ? { className: 'view-enter' } : {})}
            />
          )}
        </>
      )}
      {fixing && (
        <Suspense fallback={null}>
          <FixKey />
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

function Overlays({ layout }: { layout: PracticeLayout }) {
  const editor = useOpened(usePracticeUi((s) => s.editor !== null))
  const shortcuts = useOpened(usePracticeUi((s) => s.shortcutsOpen))
  const desktop = layout === 'desktop'
  const { layers } = usePractice()
  const hearChords = usePracticeUi((s) => s.hearChords && !s.fixing) && layers.chords
  return (
    <Suspense fallback={null}>
      {hearChords && <HearChords />}
      {editor && !desktop && <EditorSheet side={layout === 'tablet-landscape'} />}
      {shortcuts && <ShortcutsOverlay />}
    </Suspense>
  )
}

// Touch layouts fix a bar in the editor sheet: `?tab=fix` (the desktop editor's way back for a
// touch device, 27 §3.8) opens the first unsure bar there instead of entering Fix mode.
function useSheetFix(compact: boolean) {
  const { view } = usePractice()
  const wanted = usePracticeUi((s) => s.fixing)
  useEffect(() => {
    if (!compact || !wanted || !view) return
    const chord = view.chords.find((c) => c.confidence === 'low')
    const note = view.notes.find((n) => n.confidence === 'low')
    const first =
      chord && (!note || chord.t0 <= note.onset)
        ? { bar: chord.bar, chordId: chord.id }
        : note
          ? { bar: note.bar, noteId: note.id }
          : undefined
    usePracticeUi.setState({ fixing: false, editor: first ? { kind: 'bar', ...first } : null })
    if (!first) showHud(m['practice.hud_no_unsure']())
  }, [compact, wanted, view])
}

// The visual count-in (27 §3.7.4, 26 §10): the beat number at display size in --foreground in the
// middle of the notation with "Count-in · beat 3 of 4" under it — a number, not a flash, so it
// stays under 3 changes a second at any tempo that matters, and static under reduced motion.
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
        run: () => usePracticeUi.setState({ displayOpen: true }),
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
