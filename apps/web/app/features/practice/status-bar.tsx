import { pcOfName } from '@splitune/music-core'
import { Link } from '@tanstack/react-router'
import { ALargeSmallIcon, EllipsisIcon, KeyboardIcon } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { Button, buttonVariants } from '@/ui/button'
import { chordText } from '@/ui/chord-chip'
import { Popover, PopoverTrigger } from '@/ui/popover'
import { isPhone, type PracticeLayout } from './layout'
import { hasSwitcher } from './model/parts'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'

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
  import('./display-popover').then((module) => ({ default: module.DisplayPanel })),
)
const PartRows = lazy(() =>
  import('./part-switcher').then((module) => ({ default: module.PartRows })),
)
const FixPill = lazy(() => import('./fix-mode').then((module) => ({ default: module.FixPill })))

// The practice top bar's content (27 §3.7.1; the focus shell draws the 52 px bar and "‹ Library"):
// the title over one meta line "{artist} · {part} · {key} · {bpm} BPM" (the key spelled in the
// song's own key), the part switcher (27 §3.7.7) and the view tabs in the middle, then the
// unsure chip, Display and reading
// (Aa), Keyboard & pedal and More (⋯). Everything here is quiet: no fill at rest, so the music
// below takes the ink. Phones keep back, the view tabs, Aa and ⋯ and nothing else, so nothing
// overlaps at 375 px; the title is read out there, as in Stage. In Fix mode (§3.7.4) the middle
// is the "Fixing" pill with Undo and Done, and the bar keeps only Display and More beside it.

export function PracticeStatus({ layout }: { layout: PracticeLayout }) {
  const { data, songId, guest, grid, music, parts, setPart, findParts, findingParts } =
    usePractice()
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
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  const phone = isPhone(layout)
  const displayOpen = usePracticeUi((s) => s.displayOpen)
  const [moreOpen, setMoreOpen] = useState(false)
  const fixing = usePracticeUi((s) => s.fixing) && layout === 'desktop'
  return (
    <>
      {/* Phones keep the controls whole: the title is for screen readers there, as in Stage. */}
      <div className="flex min-w-0 shrink flex-col max-sm:sr-only in-data-[appearance=stage]:sr-only">
        <span className="truncate text-label" title={song?.title}>
          {song?.title}
        </span>
        {partLine && (
          <span className="truncate text-caption text-muted-foreground tabular-nums">
            {partLine}
          </span>
        )}
      </div>
      {/* A phone narrower than the bar's controls (three view tabs need 363 px) scrolls the tabs
          in their own place: the bar never grows past the screen, which would cut ⋯ off and let a
          tap on it shift the whole page sideways. */}
      <div className="flex flex-1 shrink-0 items-center justify-center gap-2 max-sm:-mx-1 max-sm:min-w-0 max-sm:shrink max-sm:justify-start max-sm:overflow-x-auto max-sm:px-1 max-sm:py-1">
        <Suspense fallback={null}>
          {fixing ? <FixPill /> : <StatusControls layout={layout} />}
        </Suspense>
      </div>
      <div className="flex shrink-0 items-center">
        {!fixing && !phone && (
          <Suspense fallback={null}>
            <StatusLegend />
          </Suspense>
        )}
        <Popover
          open={displayOpen}
          onOpenChange={(open) => usePracticeUi.setState({ displayOpen: open })}
        >
          <PopoverTrigger
            render={<Button variant="quiet" size="icon" aria-label={m['nav.display_reading']()} />}
          >
            <ALargeSmallIcon aria-hidden />
          </PopoverTrigger>
          <Suspense fallback={null}>
            <DisplayPanel />
          </Suspense>
        </Popover>
        {!phone && !fixing && (
          <Link
            to="/settings/keyboard"
            aria-label={m['nav.keyboard']()}
            className={buttonVariants({ variant: 'quiet', size: 'icon' })}
          >
            <KeyboardIcon aria-hidden />
          </Link>
        )}
        <Popover open={moreOpen} onOpenChange={setMoreOpen}>
          <PopoverTrigger
            render={<Button variant="quiet" size="icon" aria-label={m['practice.more']()} />}
          >
            <EllipsisIcon aria-hidden />
          </PopoverTrigger>
          <Suspense fallback={null}>
            <MorePanel
              desktop={layout === 'desktop'}
              editor={!guest}
              songId={songId}
              onChosen={() => setMoreOpen(false)}
            >
              {phone && switcher && (
                <PartRows
                  list={parts}
                  current={data.instrument}
                  finding={findingParts}
                  onChoose={(instrument) => {
                    setMoreOpen(false)
                    setPart(instrument)
                  }}
                  onFindParts={findParts}
                />
              )}
            </MorePanel>
          </Suspense>
        </Popover>
      </div>
    </>
  )
}
