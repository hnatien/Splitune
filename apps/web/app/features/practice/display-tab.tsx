import type * as React from 'react'
import { useId } from 'react'
import { appearanceLabel } from '@/lib/appearance'
import {
  APPEARANCE_CHOICES,
  FOLLOW_MODES,
  PLAYHEAD_STYLES,
  useDisplay,
  usePracticeDefaults,
} from '@/lib/display-store'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { ConfidenceKey } from '@/ui/confidence-legend'
import { Label } from '@/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { Slider } from '@/ui/slider'
import { Switch } from '@/ui/switch'
import { OptionSegments } from '../common/option-segments'
import { followLabel, playheadLabel } from './display-options'
import { usePanelDocked, usePracticeLayout } from './layout'
import { legendLabels, modelVersion } from './legend-copy'
import { LevelToggle, scoreToolsTitle } from './level-toggle'
import { useScreen } from './notation-pane'
import { usePractice } from './practice-context'

// The panel's Display tab (Aa, 27 §3.7.4): the same controls as Settings → Display & practice,
// per device and applied at once. It is a tab of the panel and not a popover so the music stays
// whole beside it: a reading size is judged on the notation while it is being set (26 §2). A
// stored `stage` shows Dark and the distance it resolved to; the store turns it into `dark` on
// the next change to either (26 §2).

function SwitchRow({
  label,
  checked,
  onChange,
  shortcut,
}: {
  label: string
  checked: boolean
  onChange: (on: boolean) => void
  shortcut?: string
}) {
  const id = useId()
  return (
    <div className="flex min-h-target-practice items-center gap-3">
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        {...(shortcut ? { 'aria-keyshortcuts': shortcut } : {})}
      />
      <Label htmlFor={id} className="flex-1">
        {label}
      </Label>
    </div>
  )
}

function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-border pt-4 first:border-t-0 first:pt-0">
      {title && <h3 className="text-label-sm text-muted-foreground">{title}</h3>}
      {children}
    </section>
  )
}

type DistanceChoice = 'auto' | 'desk' | 'stand' | 'floor'

const DISTANCES: Record<DistanceChoice, () => string> = {
  auto: () => m['settings.distance_auto'](),
  desk: () => m['settings.distance_desk'](),
  stand: () => m['settings.distance_stand'](),
  floor: () => m['settings.distance_floor'](),
}

/** The distance <html> resolved to, which a stored `stage` shows. */
function resolvedDistance(): 'desk' | 'stand' | 'floor' {
  const applied = document.documentElement.getAttribute('data-distance')
  return applied === 'desk' || applied === 'floor' ? applied : 'stand'
}

export function DisplayTab() {
  const display = useDisplay()
  const practice = usePracticeDefaults()
  const calibrationId = useId()
  const distanceId = useId()
  const stage = display.appearance === 'stage'
  const distance: DistanceChoice = stage
    ? (display.distance ?? resolvedDistance())
    : (display.distance ?? 'auto')
  // Under 1024 px the top bar has no room for the level, capo and tuning: they are set here.
  const docked = usePanelDocked()
  const { scoreTools, legend } = useScreen(usePracticeLayout())
  const { data } = usePractice()
  return (
    <div data-slot="display-tab" className="flex flex-col gap-4">
      {!docked && scoreTools && (
        <Group title={scoreToolsTitle(scoreTools)}>
          <LevelToggle {...scoreTools} />
        </Group>
      )}
      <Group>
        <OptionSegments
          label={m['nav.appearance']()}
          value={stage ? 'dark' : display.appearance}
          options={APPEARANCE_CHOICES.map((value) => ({ value, label: appearanceLabel(value) }))}
          onChange={(appearance) => display.update({ appearance })}
        />
      </Group>
      <Group title={m['settings.reading']()}>
        <div className="flex flex-col gap-1.5">
          <Label id={distanceId} className="text-label-sm text-muted-foreground">
            {m['settings.distance']()}
          </Label>
          <Select
            value={distance}
            onValueChange={(picked: DistanceChoice | null) =>
              picked && display.update({ distance: picked === 'auto' ? undefined : picked })
            }
          >
            <SelectTrigger aria-labelledby={distanceId}>
              <SelectValue>{(value: DistanceChoice) => DISTANCES[value]()}</SelectValue>
            </SelectTrigger>
            <SelectContent aria-label={m['settings.distance']()}>
              {(Object.keys(DISTANCES) as DistanceChoice[]).map((value) => (
                <SelectItem key={value} value={value}>
                  {DISTANCES[value]()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <Label id={calibrationId}>{m['settings.calibration']()}</Label>
            <span className="text-label-sm tabular-nums">
              {formatPercent(display.calibration * 100)}
            </span>
          </div>
          <Slider
            aria-labelledby={calibrationId}
            thumbLabels={[m['settings.calibration']()]}
            min={0.8}
            max={1.4}
            step={0.1}
            largeStep={0.2}
            value={display.calibration}
            onValueChange={(value) => display.update({ calibration: Number(value) })}
          />
        </div>
        <SwitchRow
          label={m['settings.hyperlegible']()}
          checked={display.readingFont === 'hyperlegible'}
          onChange={(on) => display.update({ readingFont: on ? 'hyperlegible' : 'inter' })}
        />
      </Group>
      <Group title={m['practice.display_notation']()}>
        <SwitchRow
          label={m['practice.show_uncertainty']()}
          checked={practice.showUncertainty}
          onChange={(on) => practice.update({ showUncertainty: on })}
          shortcut="U"
        />
        {/* The marks' key (26 §5): here at every width, since the unsure chip comes and goes. */}
        {legend && (
          <div data-slot="display-legend" className="flex flex-col gap-2 text-body-sm">
            {practice.showUncertainty && <ConfidenceKey labels={legendLabels()} />}
            <p className="text-muted-foreground">
              {m['practice.legend']({ model: modelVersion(data) })}
            </p>
          </div>
        )}
        <OptionSegments
          label={m['practice.follow']()}
          value={practice.notationLayout}
          options={FOLLOW_MODES.map((value) => ({ value, label: followLabel(value) }))}
          onChange={(notationLayout) => practice.update({ notationLayout })}
        />
        <OptionSegments
          label={m['practice.playhead']()}
          value={practice.playhead}
          options={PLAYHEAD_STYLES.map((value) => ({ value, label: playheadLabel(value) }))}
          onChange={(playhead) => practice.update({ playhead })}
        />
        <OptionSegments
          label={m['settings.reduced_motion']()}
          value={display.motion}
          options={[
            { value: 'system', label: m['settings.follow_system']() },
            { value: 'reduce', label: m['settings.on']() },
            { value: 'full', label: m['settings.off']() },
          ]}
          onChange={(motion) => display.update({ motion })}
        />
      </Group>
    </div>
  )
}
