import { PencilIcon } from 'lucide-react'
import { usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { track } from '@/lib/track'
import { Button } from '@/ui/button'
import { ConfidenceLegendPopover } from '@/ui/confidence-legend'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { keyLabel } from './input-mapper'
import { isPhone, type PracticeLayout } from './layout'
import { oneInBand } from './model/getting-ready'
import type { Screen, ViewLabel } from './model/screen'
import { unsureSpots } from './model/view-model'
import { useScreen } from './notation-pane'
import { PartSwitcher } from './part-switcher'
import { PianoOptions } from './piano-options'
import { usePractice } from './practice-context'
import { chooseView, enterFix } from './practice-store'
import { ScoreTools } from './score-tools'

// The top bar's own controls, loaded on demand (12 §10 route budget): the part switcher
// (27 §3.7.7), the view switch (27 §3.7.5) with the view's options beside it (the level and the
// capo: they change what the view shows, so they stand with the view and not under the music),
// and the unsure count with its legend (26 §5).

export function StatusControls({ layout }: { layout: PracticeLayout }) {
  const screen = useScreen(layout)
  const { data, parts, setPart, findParts, findingParts } = usePractice()
  return (
    <>
      {!isPhone(layout) && (
        <PartSwitcher
          list={parts}
          current={data.instrument}
          shortcut={keyLabel('b')}
          finding={findingParts}
          onChoose={setPart}
          onFindParts={findParts}
        />
      )}
      {screen.viewSwitch && !isPhone(layout) && (
        <ViewSwitch
          viewSwitch={screen.viewSwitch}
          notationEvent={screen.notationEvent}
          layout={layout}
        />
      )}
      {/* Under 1024 px the bar has no room for them: they are in the Display tab (level,
          capo and tuning) and in the piano strip there. */}
      {screen.scoreTools && (
        <div className="flex max-lg:hidden">
          <ScoreTools {...screen.scoreTools} />
        </div>
      )}
      {data.instrument === 'piano' && (
        <div className="flex max-lg:hidden">
          <PianoOptions inBar />
        </div>
      )}
    </>
  )
}

/** "? 6 unsure" and its popover (26 §5): what the marks mean and how often they are wrong. With
 * nothing flagged the chip says "Auto-transcribed" itself; otherwise the title line does. */
export function StatusLegend() {
  const { data, view, layers, music } = usePractice()
  const showUncertainty = usePracticeDefaults((s) => s.showUncertainty)
  const update = usePracticeDefaults((s) => s.update)
  if (!layers.chords && !layers.tab && !layers.roll && !layers.melody && !layers.drums) return null
  // The legend names the transcription's model version.
  const model =
    data.notes.data?.models[0]?.version ??
    data.chords.data?.models[0]?.version ??
    data.analysis.data?.pipeline_version ??
    ''
  const spots = unsureSpots(view)
  const band = oneInBand(spots.noteShare)
  return (
    <ConfidenceLegendPopover
      buttonLabel={
        spots.count > 0
          ? m['practice.legend_short']({ count: String(spots.count) })
          : m['practice.legend_short_none']()
      }
      shortLabel={spots.count > 0 ? String(spots.count) : undefined}
      text={m['practice.legend']({ model })}
      labels={{
        showUncertainty: m['practice.show_uncertainty'](),
        high: m['practice.sure'](),
        medium: m['practice.probably'](),
        low: m['practice.unsure'](),
        edited: m['practice.edited'](),
      }}
      frequency={band ? m['practice.legend_frequency']({ n: String(band) }) : undefined}
      showUncertainty={showUncertainty}
      onShowUncertaintyChange={(show) => update({ showUncertainty: show })}
      action={
        music && spots.count > 0 ? (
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
