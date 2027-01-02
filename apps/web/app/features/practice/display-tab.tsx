import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react'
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
import { cn } from '@/lib/utils'
import { ConfidenceKey } from '@/ui/confidence-legend'
import { Label } from '@/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { Slider } from '@/ui/slider'
import { Switch } from '@/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { WithTooltip } from '@/ui/tooltip'
import { followLabel, playheadLabel } from './display-options'
import { usePanelDocked, usePracticeLayout } from './layout'
import { legendLabels, modelVersion } from './legend-copy'
import { LevelToggle, scoreToolsTitle } from './level-toggle'
import { useScreen } from './notation-pane'
import { usePractice } from './practice-context'

// The Display popover's settings (Aa, 27 §3.7.1): the same controls as Settings → Display &
// practice, per device and applied at once, one short row each so most are in view at once. A
// stored `stage` shows Dark and the distance it resolved to; the store turns it into `dark` on
// the next change to either (26 §2).

/** One setting: its name at the start, its control at the end (26 §12.2, as in Settings). */
const ROW = 'flex min-h-control items-center justify-between gap-3'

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
    <Label htmlFor={id} className={cn(ROW, 'cursor-pointer')}>
      {label}
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        {...(shortcut ? { 'aria-keyshortcuts': shortcut } : {})}
      />
    </Label>
  )
}

function SelectRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  const id = useId()
  return (
    <div className={ROW}>
      <Label id={id}>{label}</Label>
      <Select
        value={value}
        items={options}
        onValueChange={(picked: T | null) => picked && onChange(picked)}
      >
        <SelectTrigger aria-labelledby={id} className="w-35 shrink-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" aria-label={label}>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

const APPEARANCE_ICONS = { dark: MoonIcon, light: SunIcon, system: MonitorIcon }

/** The themes as a moon, a sun and a monitor, as in Settings and the account menu. */
function AppearanceRow() {
  const display = useDisplay()
  const id = useId()
  return (
    <div className={ROW}>
      <Label id={id}>{m['nav.appearance']()}</Label>
      <ToggleGroup
        aria-labelledby={id}
        value={[display.appearance === 'stage' ? 'dark' : display.appearance]}
        onValueChange={(next) => {
          const appearance = APPEARANCE_CHOICES.find((choice) => choice === next[0])
          if (appearance) display.update({ appearance })
        }}
      >
        {APPEARANCE_CHOICES.map((choice) => {
          const Icon = APPEARANCE_ICONS[choice]
          return (
            <WithTooltip key={choice} label={appearanceLabel(choice)}>
              <ToggleGroupItem value={choice} aria-label={appearanceLabel(choice)}>
                <Icon aria-hidden />
              </ToggleGroupItem>
            </WithTooltip>
          )
        })}
      </ToggleGroup>
    </div>
  )
}

function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col border-t border-border py-2 first:border-t-0 first:pt-0 last:pb-0">
      {title && <h3 className="pt-1 pb-0.5 text-caption text-muted-foreground">{title}</h3>}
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
  const stage = display.appearance === 'stage'
  const distance: DistanceChoice = stage
    ? (display.distance ?? resolvedDistance())
    : (display.distance ?? 'auto')
  // Under 1024 px the top bar has no room for the level, capo and tuning: they are set here.
  const docked = usePanelDocked()
  const { scoreTools, legend } = useScreen(usePracticeLayout())
  const { data } = usePractice()
  return (
    <div data-slot="display-tab" className="flex flex-col">
      {!docked && scoreTools && (
        <Group title={scoreToolsTitle(scoreTools)}>
          <LevelToggle {...scoreTools} />
        </Group>
      )}
      <Group>
        <AppearanceRow />
      </Group>
      <Group title={m['settings.reading']()}>
        <SelectRow
          label={m['settings.distance']()}
          value={distance}
          options={(Object.keys(DISTANCES) as DistanceChoice[]).map((value) => ({
            value,
            label: DISTANCES[value](),
          }))}
          onChange={(picked) =>
            display.update({ distance: picked === 'auto' ? undefined : picked })
          }
        />
        <div className={ROW}>
          <Label id={calibrationId} className="shrink-0">
            {m['settings.calibration']()}
          </Label>
          <div className="flex items-center">
            <Slider
              className="data-horizontal:w-44"
              aria-labelledby={calibrationId}
              thumbLabels={[m['settings.calibration']()]}
              min={0.8}
              max={1.4}
              step={0.1}
              largeStep={0.2}
              value={display.calibration}
              onValueChange={(value) => display.update({ calibration: Number(value) })}
            />
            <span className="w-11 shrink-0 text-right text-body-sm text-muted-foreground tabular-nums">
              {formatPercent(display.calibration * 100)}
            </span>
          </div>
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
          <div data-slot="display-legend" className="flex flex-col gap-2 pt-1 pb-2 text-body-sm">
            {practice.showUncertainty && (
              <ConfidenceKey labels={legendLabels()} className="grid grid-cols-2 *:gap-3.5" />
            )}
            <p className="text-caption text-muted-foreground">
              {m['practice.legend']({ model: modelVersion(data) })}
            </p>
          </div>
        )}
        <SelectRow
          label={m['practice.follow']()}
          value={practice.notationLayout}
          options={FOLLOW_MODES.map((value) => ({ value, label: followLabel(value) }))}
          onChange={(notationLayout) => practice.update({ notationLayout })}
        />
        <SelectRow
          label={m['practice.playhead']()}
          value={practice.playhead}
          options={PLAYHEAD_STYLES.map((value) => ({ value, label: playheadLabel(value) }))}
          onChange={(playhead) => practice.update({ playhead })}
        />
        <SelectRow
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
