import { PencilIcon } from 'lucide-react'
import { usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { track } from '@/lib/track'
import { Button } from '@/ui/button'
import { ConfidenceLegendPopover } from '@/ui/confidence-legend'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { keyLabel } from './input-mapper'
import { isPhone, type PracticeLayout } from './layout'
import { legendLabels, modelVersion } from './legend-copy'
import { oneInBand } from './model/getting-ready'
import type { Screen, ViewLabel } from './model/screen'
import { unsureSpots } from './model/view-model'
import { useScreen } from './notation-pane'
import { PartSwitcher } from './part-switcher'
import { PianoHands, PianoOptions } from './piano-options'
import { usePractice } from './practice-context'
import { chooseView, enterFix } from './practice-store'
import { ScoreTools } from './score-tools'

// The top bar's own controls, loaded on demand (12 §10 route budget): the part switcher
// (27 §3.7.7), the view switch (27 §3.7.5), the view's options after it (they change what the view
// shows, so they stand with the view and not under the music), and the unsure count with its
// legend (26 §5).

export function PartControl() {
  const { data, parts, setPart, findParts, findingParts } = usePractice()
  return (
    <PartSwitcher
      list={parts}
      current={data.instrument}
      shortcut={keyLabel('b')}
      finding={findingParts}
      onChoose={setPart}
      onFindParts={findParts}
    />
  )
}

export function ViewControl({ layout }: { layout: PracticeLayout }) {
  const { viewSwitch, notationEvent } = useScreen(layout)
  if (!viewSwitch) return null
  return <ViewSwitch viewSwitch={viewSwitch} notationEvent={notationEvent} layout={layout} />
}

/** Piano's hands, then the level, capo and tuning. Under 1024 px the bar has no room for them: they
 * are in the Display popover, and piano's in its chord line, where the hands stay until 1280. */
export function ViewTools({ layout }: { layout: PracticeLayout }) {
  const screen = useScreen(layout)
  const { data, layers } = usePractice()
  return (
    <div className="flex items-center gap-1 max-lg:hidden">
      {screen.scoreTools && <ScoreTools {...screen.scoreTools} />}
      {data.instrument === 'piano' && (
        <>
          {layers.roll && screen.shown === 'tab' && <PianoHands className="ml-2 max-xl:hidden" />}
          <PianoOptions inBar />
        </>
      )}
    </div>
  )
}

/** "? 6 unsure" and its popover (26 §5): what the marks mean and how often they are wrong. It is
 * there only while something is unsure: a "?" with nothing behind it reads as a warning. The title
 * line says "Auto-transcribed" either way, and the marks' key is in the Display popover too. */
export function StatusLegend() {
  const { data, view, music } = usePractice()
  const showUncertainty = usePracticeDefaults((s) => s.showUncertainty)
  const update = usePracticeDefaults((s) => s.update)
  const spots = unsureSpots(view)
  if (spots.count === 0) return null
  const band = oneInBand(spots.noteShare)
  return (
    <ConfidenceLegendPopover
      buttonLabel={m['practice.legend_short']({ count: String(spots.count) })}
      shortLabel={String(spots.count)}
      // Piano's hands need the room beside it until 1536 px.
      compact={data.instrument === 'piano'}
      text={m['practice.legend']({ model: modelVersion(data) })}
      labels={legendLabels()}
      frequency={band ? m['practice.legend_frequency']({ n: String(band) }) : undefined}
      showUncertainty={showUncertainty}
      onShowUncertaintyChange={(show) => update({ showUncertainty: show })}
      action={
        music ? (
          <Button
            variant="outline"
            size="sm"
            data-slot="legend-fix"
            aria-keyshortcuts="E"
            onClick={() => enterFix()}
          >
            <PencilIcon aria-hidden />
            {m['fix.fix_unsure']({ count: String(spots.count) })}
          </Button>
        ) : undefined
      }
    />
  )
}

// Choosing a notation over a chords-only recommendation is the banner's "Show tab anyway";
// choosing the chords takes it back, so the banner returns and the chords are what's saved.
export function ViewSwitch({
  viewSwitch,
  notationEvent,
  layout,
  onChosen,
}: {
  viewSwitch: NonNullable<Screen['viewSwitch']>
  notationEvent: Screen['notationEvent']
  layout: PracticeLayout
  /** A view was chosen (the phone's sheet closes). */
  onChosen?: () => void
}) {
  return (
    // Centred while there is room; from the start of the row once a phone's bar scrolls it.
    <div className="flex items-center gap-1.5 max-sm:mx-auto">
      <ToggleGroup
        aria-label={m['practice.view']()}
        size={isPhone(layout) ? 'sm' : 'md'}
        indicator
        value={[viewSwitch.selected]}
        onValueChange={(next) => {
          const view = next[0]
          if (view === 'tab' || view === 'staff' || view === 'notes') {
            chooseView(view)
            track('view_changed', { view: view === 'tab' ? notationEvent : view })
          } else if (view === 'chords') {
            chooseView('chords')
            track('view_changed', { view: layout === 'phone-portrait' ? 'glance' : 'chords' })
          }
          onChosen?.()
        }}
      >
        {viewSwitch.items.map(({ value, label }) => (
          <ToggleGroupItem key={value} value={value} className="max-sm:px-2.5">
            {VIEW_LABEL[label]()}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}

const VIEW_LABEL: Record<ViewLabel, () => string> = {
  tab: () => m['practice.view_tab'](),
  notes: () => m['practice.view_notes'](),
  staff: () => m['practice.view_staff'](),
  chords: () => m['practice.view_chords'](),
  chart: () => m['practice.view_chart'](),
  grid: () => m['practice.view_grid'](),
  melody: () => m['practice.view_melody'](),
}
