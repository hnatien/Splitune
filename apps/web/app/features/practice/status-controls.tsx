import { PIANO_HANDS, usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { track } from '@/lib/track'
import { ConfidenceLegendPopover } from '@/ui/confidence-legend'
import { Kbd } from '@/ui/kbd'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { handsLabel } from './display-options'
import { keyLabel } from './input-mapper'
import { isPhone, type PracticeLayout } from './layout'
import { oneInBand } from './model/getting-ready'
import type { Screen, ViewLabel } from './model/screen'
import { unsureSpots } from './model/view-model'
import { useScreen } from './notation-pane'
import { PartSwitcher } from './part-switcher'
import { usePractice } from './practice-context'
import { chooseView } from './practice-store'

// The top bar's own controls, loaded on demand (12 §10 route budget): in the centre the part
// switcher (27 §3.7.7; phones have it in the ⋯ panel) and the view switch (27 §3.7.5; piano adds
// Hands on desktop); and the legend chip (26 §5).

export function StatusControls({ layout }: { layout: PracticeLayout }) {
  const screen = useScreen(layout)
  const { data, layers, parts, setPart, findParts, findingParts } = usePractice()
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
      {screen.viewSwitch && (
        <ViewSwitch
          viewSwitch={screen.viewSwitch}
          notationEvent={screen.notationEvent}
          layout={layout}
        />
      )}
      {layout === 'desktop' && data.instrument === 'piano' && layers.roll && <PianoHands />}
    </>
  )
}

/** "? Auto-transcribed · 6 unsure" and its popover (26 §5), once there's something transcribed. */
export function StatusLegend() {
  const { data, view, layers } = usePractice()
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
    />
  )
}

// Tab / Notes / Chords (the tab, the lanes onto the neck, the chord sheet; the glance view on phone
// portrait); piano's Chart / Notes / Staff (the chord chart, the falling notes, the grand staff);
// drums' Grid / Staff / Chords; vocals' Melody / Chords.
// Choosing a notation over a chords-only recommendation is the banner's "Show tab anyway";
// choosing the chords takes it back, so the banner returns and the chords are what's saved.
function ViewSwitch({
  viewSwitch,
  notationEvent,
  layout,
}: {
  viewSwitch: NonNullable<Screen['viewSwitch']>
  notationEvent: Screen['notationEvent']
  layout: PracticeLayout
}) {
  return (
    // Centred while there is room; from the start of the row once a phone's bar scrolls it.
    <div className="flex items-center gap-1.5 max-sm:mx-auto">
      <ToggleGroup
        aria-label={m['practice.view']()}
        size={isPhone(layout) ? 'sm' : 'md'}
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
        }}
      >
        {viewSwitch.items.map(({ value, label }) => (
          <ToggleGroupItem key={value} value={value} className="max-sm:px-2.5">
            {VIEW_LABEL[label]()}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Kbd aria-hidden className="pointer-coarse:hidden max-lg:hidden">
        {keyLabel('v')}
      </Kbd>
    </div>
  )
}

// Piano's Hands (27 §3.7.5, Practice-Piano.dc.html): Both · Left · Right; the other hand is drawn
// at 45 %, the audio is unchanged.
function PianoHands() {
  const hands = usePracticeDefaults((s) => s.pianoHands)
  const update = usePracticeDefaults((s) => s.update)
  return (
    <ToggleGroup
      aria-label={m['practice.hands']()}
      size="md"
      value={[hands]}
      onValueChange={(next) => {
        const picked = PIANO_HANDS.find((h) => h === next[0])
        if (picked) update({ pianoHands: picked })
      }}
    >
      {PIANO_HANDS.map((value) => (
        <ToggleGroupItem key={value} value={value}>
          {handsLabel(value)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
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
