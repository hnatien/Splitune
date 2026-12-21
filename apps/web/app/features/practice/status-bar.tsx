import { pcOfName } from '@splitune/music-core'
import { ALargeSmallIcon, ChevronDownIcon, EllipsisIcon } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { Button } from '@/ui/button'
import { chordText } from '@/ui/chord-chip'
import { Popover, PopoverTrigger } from '@/ui/popover'
import { WithTooltip } from '@/ui/tooltip'
import { isPhone, type PracticeLayout } from './layout'
import { hasSwitcher } from './model/parts'
import { unsureSpots } from './model/view-model'
import { useScreen } from './notation-pane'
import { usePractice } from './practice-context'
import { setDisplayOpen, usePracticeUi } from './practice-store'
import { preloadable } from './preloadable'

// Popover contents and the centre controls load on demand (12 §10 route budget).
const StatusControls = lazy(() =>
  import('./status-controls').then((module) => ({ default: module.StatusControls })),
)
const StatusLegend = lazy(() =>
  import('./status-controls').then((module) => ({ default: module.StatusLegend })),
)
const MorePanel = lazy(() =>
  import('./more-panel').then((module) => ({ default: module.MorePanel })),
)
const DisplayPanel = lazy(() =>
  import('./display-panel').then((module) => ({ default: module.DisplayPanel })),
)
const PartViewSheet = lazy(() =>
  import('./part-view-sheet').then((module) => ({ default: module.PartViewSheet })),
)
// The Fix page's own bar; Practice never draws it.
const FixPill = preloadable(
  () => import('./fix-mode'),
  (module) => module.FixPill,
)

// The practice top bar's content (27 §3.7.1; the focus shell draws the 52 px bar, "‹ Library" and,
// on touch screens, Search): where you are and what you are looking at. Leading, the title over one
// meta line "{artist} · {part} · {key} · {bpm} BPM · Auto-transcribed" (the key spelled in the
// song's own key). In the middle, the part switcher (27 §3.7.7), the view switch and the view's
// options. Trailing, the unsure count with its legend (whose foot is the way to Fix), Display (Aa,
// a popover) and More (⋯: Keyboard shortcuts, Video, Fix; nothing else). Everything here is quiet:
// no fill at rest, so the music below takes the ink. A phone's bar has one control for the part and
// the view ("Guitar · Tab ▾", a sheet), Aa and ⋯, so nothing overlaps at 320 px; the title is read
// out there, as in Stage. On the Fix page the bar is the page's: its name, Undo, Redo and Done.

export function PracticeStatus({ layout }: { layout: PracticeLayout }) {
  const { data, grid, music, view, parts } = usePractice()
  const song = data.song.data
  const key = music?.chords?.key
  const tonicPc = key ? pcOfName(key.tonic) : null
  // Static message calls only: a computed m[...] would bundle every message into the route.
  const tonic = tonicPc !== null ? chordText(music?.noteNames[tonicPc] ?? '') : ''
  const keyName =
    key && tonic
      ? key.mode === 'major'
        ? m['practice.key_major']({ tonic })
        : m['practice.key_minor']({ tonic })
      : ''
  // With a switcher in the bar the part is named there, not in the meta line. A phone's bar has
  // no room for it: there the parts are the first rows of the ⋯ panel.
  const switcher = hasSwitcher(parts)
  const partLine = song
    ? [
        song.artist,
        switcher ? '' : instrumentLabel(data.instrument),
        keyName,
        grid ? `${Math.round(grid.bpm)} BPM` : '',
        // With nothing flagged the legend chip says this itself.
        music && view && unsureSpots(view).count > 0 ? m['practice.legend_short_none']() : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  const phone = isPhone(layout)
  const displayOpen = usePracticeUi((s) => s.displayOpen)
  const [moreOpen, setMoreOpen] = useState(false)
  const fixing = usePracticeUi((s) => s.fixing)
  return (
    <>
      {/* Phones keep the controls whole: the title is for screen readers there, as in Stage. */}
      {/* Under 1024 px the title keeps a readable start and its meta line gives way (brief §3). */}
      <div className="flex min-w-0 shrink flex-col max-sm:sr-only sm:max-lg:min-w-20 in-data-[appearance=stage]:sr-only">
        <span className="truncate text-label" title={song?.title}>
          {song?.title}
        </span>
        {partLine && (
          <span className="truncate text-caption text-muted-foreground tabular-nums max-lg:hidden">
            {partLine}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-2 max-sm:justify-start">
        <Suspense fallback={null}>
          {fixing ? (
            <FixPill />
          ) : phone ? (
            <PartViewButton layout={layout} />
          ) : (
            <StatusControls layout={layout} />
          )}
        </Suspense>
      </div>
      {!fixing && (
        <div className="flex shrink-0 items-center">
          {!phone && (
            <Suspense fallback={null}>
              <StatusLegend />
            </Suspense>
          )}
          <Popover open={displayOpen} onOpenChange={setDisplayOpen}>
            <WithTooltip label={m['nav.display_reading']()}>
              <PopoverTrigger
                render={
                  <Button
                    variant="quiet"
                    size="icon"
                    data-slot="display-trigger"
                    aria-label={m['nav.display_reading']()}
                  />
                }
              >
                <ALargeSmallIcon aria-hidden />
              </PopoverTrigger>
            </WithTooltip>
            {displayOpen && (
              <Suspense fallback={null}>
                <DisplayPanel />
              </Suspense>
            )}
          </Popover>
          <Popover open={moreOpen} onOpenChange={setMoreOpen}>
            <PopoverTrigger
              render={<Button variant="quiet" size="icon" aria-label={m['practice.more']()} />}
            >
              <EllipsisIcon aria-hidden />
            </PopoverTrigger>
            <Suspense fallback={null}>
              <MorePanel fix={Boolean(music)} onChosen={() => setMoreOpen(false)} />
            </Suspense>
          </Popover>
        </div>
      )}
      {phone && !fixing && (
        <Suspense fallback={null}>
          <PartViewSheet />
        </Suspense>
      )}
    </>
  )
}

/** A phone's one control for the part and the view (27 §3.7.7): it says what is on screen and
 * opens the sheet that changes either. */
function PartViewButton({ layout }: { layout: PracticeLayout }) {
  const { data, parts } = usePractice()
  const screen = useScreen(layout)
  const open = usePracticeUi((s) => s.partSheetOpen)
  const view = screen.viewSwitch?.items.find((item) => item.value === screen.viewSwitch?.selected)
  const part = instrumentLabel(data.instrument)
  const shown = [hasSwitcher(parts) ? part : '', view ? VIEW_WORD[view.label]() : '']
    .filter(Boolean)
    .join(' · ')
  if (!shown) return null
  return (
    <Button
      variant="quiet"
      size="sm"
      data-slot="part-view-trigger"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={m['practice.part_and_view_named']({ shown })}
      className="min-w-0 max-w-full"
      onClick={() => usePracticeUi.setState({ partSheetOpen: true })}
    >
      <span className="truncate">{shown}</span>
      <ChevronDownIcon aria-hidden />
    </Button>
  )
}

const VIEW_WORD = {
  tab: () => m['practice.view_tab'](),
  notes: () => m['practice.view_notes'](),
  staff: () => m['practice.view_staff'](),
  chords: () => m['practice.view_chords'](),
  chart: () => m['practice.view_chart'](),
  grid: () => m['practice.view_grid'](),
  melody: () => m['practice.view_melody'](),
} as const
