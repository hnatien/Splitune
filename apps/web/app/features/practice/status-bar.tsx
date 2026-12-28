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
import { useScreen } from './notation-pane'
import { usePractice } from './practice-context'
import { setDisplayOpen, usePracticeUi } from './practice-store'

// Popover contents and the lazy controls load on demand (12 §10 route budget).
const PartControl = lazy(() =>
  import('./status-controls').then((module) => ({ default: module.PartControl })),
)
const ViewControl = lazy(() =>
  import('./status-controls').then((module) => ({ default: module.ViewControl })),
)
const ViewTools = lazy(() =>
  import('./status-controls').then((module) => ({ default: module.ViewTools })),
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

// The practice top bar's content (27 §3.7.1; the focus shell draws the 52 px bar, "‹ Library" and,
// on touch screens, Search), in the shell's three parts. Leading, the title over one meta line
// "{artist} · {part} · {key} · Auto-transcribed" (the key spelled in the song's own key; the tempo
// is with the speed, in the transport), and the part switcher (27 §3.7.7) against the views it
// leads to. In the middle, the view switch alone, on Play's centre line. After it, what changes how
// the view is drawn, then the unsure count with its legend while something is unsure, Display (Aa,
// a popover) and More (⋯: Keyboard shortcuts, Progress, Video, Fix). Everything here is quiet: no
// fill at rest, so the music below takes the ink. A phone's bar has one control for the part and
// the view ("Guitar · Tab ▾", a sheet), Aa and ⋯, so nothing overlaps at 320 px; the title is read
// out there, as in Stage.

export function PracticeSong({ layout }: { layout: PracticeLayout }) {
  const { data, music, parts } = usePractice()
  const { legend } = useScreen(layout)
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
  // With a switcher in the bar the part is named there, not in the meta line.
  const partLine = song
    ? [
        song.artist,
        hasSwitcher(parts) ? '' : instrumentLabel(data.instrument),
        keyName,
        legend ? m['practice.legend_short_none']() : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  return (
    <>
      {/* Phones keep the controls whole: the title is for screen readers there, as in Stage. */}
      {/* Under 1024 px the title keeps a readable start and its meta line gives way (brief §3). */}
      <div className="flex min-w-0 shrink flex-col max-sm:sr-only sm:max-lg:min-w-20 in-data-[appearance=stage]:sr-only">
        <span className="truncate text-label" title={song?.title}>
          {song?.title}
        </span>
        {partLine && (
          <span className="truncate text-caption text-muted-foreground max-lg:hidden">
            {partLine}
          </span>
        )}
      </div>
      {!isPhone(layout) && (
        <div className="ml-auto flex shrink-0 items-center">
          <Suspense fallback={null}>
            <PartControl />
          </Suspense>
        </div>
      )}
    </>
  )
}

export function PracticeViews({ layout }: { layout: PracticeLayout }) {
  return (
    <Suspense fallback={null}>
      {isPhone(layout) ? <PartViewButton layout={layout} /> : <ViewControl layout={layout} />}
    </Suspense>
  )
}

export function PracticeEnd({ layout }: { layout: PracticeLayout }) {
  const { music } = usePractice()
  const phone = isPhone(layout)
  const displayOpen = usePracticeUi((s) => s.displayOpen)
  const [moreOpen, setMoreOpen] = useState(false)
  return (
    <>
      {!phone && (
        <Suspense fallback={null}>
          <ViewTools layout={layout} />
        </Suspense>
      )}
      <div className="ml-auto flex shrink-0 items-center">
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
      {phone && (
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
