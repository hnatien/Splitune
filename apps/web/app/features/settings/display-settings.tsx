import { RestBetween } from '@splitune/contracts'
import { useQuery } from '@tanstack/react-query'
import type * as React from 'react'
import { useId } from 'react'
import type { z } from 'zod'
import {
  FOLLOW_MODES,
  MAX_SOUND_DELAY_MS,
  PLAYHEAD_STYLES,
  useDisplay,
  usePracticeDefaults,
} from '@/lib/display-store'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { type MeData, meQuery } from '@/lib/session'
import { useHydrated } from '@/lib/use-hydrated'
import type { DisplayPreferences } from '@/ui/display'
import { NumberField } from '@/ui/number-field'
import { Slider } from '@/ui/slider'
import { followLabel, playheadLabel } from '../practice/display-options'
import { useUpdateMe } from './account-settings'
import { ReadingSample } from './reading-sample'
import {
  LabelColumn,
  SelectSetting,
  SettingRow,
  SettingRows,
  SettingSection,
  SettingsPage,
  SwitchSetting,
} from './setting-row'
import { type ThemeChoice, ThemePicker } from './theme-picker'
import { useSaveState } from './use-save-state'

// Settings → Display & practice (27 §3.9): what the learner sees first, as pictures. Appearance
// opens on the themes drawn as the practice screen; Reading opens on a sample of the music at its
// true size, over the settings that change it; then Notation, Practice defaults, Speed ladder and
// Sound. Every choice is a Select, so the controls share one edge. Stored on this device (10 §3,
// said once under the title) and applied at once through the data-* attributes (26 §2); each row
// says "Saved" beside its own label. Left-handed is stored on the account, and its hint says so.
//
// `stage` (26 §2, D2) is a valid stored appearance without a choice: it shows as Dark with
// its resolved distance, and the next change to either control stores `dark` and the distance shown.

type Distance = NonNullable<DisplayPreferences['distance']>
type DistanceChoice = Distance | 'auto'

const DISTANCES: Record<DistanceChoice, () => string> = {
  auto: () => m['settings.distance_auto'](),
  desk: () => m['settings.distance_desk'](),
  stand: () => m['settings.distance_stand'](),
  floor: () => m['settings.distance_floor'](),
}

const RESTS: Record<z.infer<typeof RestBetween>, () => string> = {
  none: () => m['settings.rest_none'](),
  beat: () => m['settings.rest_beat'](),
  bar: () => m['settings.rest_bar'](),
}

const COUNT_INS: Record<'0' | '1' | '2', () => string> = {
  0: () => m['settings.count_in_off'](),
  1: () => m['settings.count_in_one_bar'](),
  2: () => m['settings.count_in_bars']({ bars: '2' }),
}

const THEME_HINTS: Record<ThemeChoice, () => string> = {
  system: () => m['appearance.system_hint'](),
  light: () => m['appearance.light_hint'](),
  dark: () => m['appearance.dark_hint'](),
}

const choices = <T extends string>(labels: Record<T, () => string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value]() }))

/** The distance <html> resolved to (after `stage` raised it); Music stand before hydration. */
function useResolvedDistance(): Distance {
  const hydrated = useHydrated()
  const applied = hydrated ? document.documentElement.getAttribute('data-distance') : null
  return applied === 'desk' || applied === 'floor' ? applied : 'stand'
}

export function DisplaySettings({ me }: { me: MeData }): React.ReactElement {
  return (
    <SettingsPage title={m['settings.display']()} intro={m['settings.device_intro']()}>
      <Appearance />
      <Reading />
      <Notation me={me} />
      <PracticeDefaults />
      <SpeedLadder />
      <SettingSection id="sound" title={m['settings.sound']()}>
        <SettingRows>
          <SoundDelay />
        </SettingRows>
      </SettingSection>
    </SettingsPage>
  )
}

function Appearance() {
  const display = useDisplay()
  return (
    <SettingSection id="appearance" title={m['nav.appearance']()}>
      <SettingRows>
        <Theme />
        <SelectSetting
          label={m['settings.increase_contrast']()}
          value={display.contrast}
          options={[
            { value: 'system', label: m['settings.follow_system']() },
            { value: 'more', label: m['settings.on']() },
            { value: 'normal', label: m['settings.off']() },
          ]}
          onChange={(contrast) => display.update({ contrast })}
        />
        <SelectSetting
          label={m['settings.reduced_motion']()}
          hint={m['settings.reduced_motion_hint']()}
          value={display.motion}
          options={[
            { value: 'system', label: m['settings.follow_system']() },
            { value: 'reduce', label: m['settings.on']() },
            { value: 'full', label: m['settings.off']() },
          ]}
          onChange={(motion) => display.update({ motion })}
        />
      </SettingRows>
    </SettingSection>
  )
}

function Theme() {
  const display = useDisplay()
  const resolved = useResolvedDistance()
  const save = useSaveState()
  const labelId = useId()
  const hintId = useId()
  const stage = display.appearance === 'stage'
  const shown: ThemeChoice = display.appearance === 'stage' ? 'dark' : display.appearance
  return (
    <div className="flex flex-col gap-3">
      {/* A column here, so the label keeps its own height rather than the row's basis. */}
      <LabelColumn
        label={m['settings.theme']()}
        labelId={labelId}
        hint={THEME_HINTS[shown]()}
        hintId={hintId}
        state={save.state}
        className="grow-0 basis-auto"
      />
      <ThemePicker
        value={shown}
        labelledBy={labelId}
        describedBy={hintId}
        onChange={(appearance) =>
          void save.run(() =>
            display.update(
              stage ? { appearance, distance: display.distance ?? resolved } : { appearance },
            ),
          )
        }
      />
    </div>
  )
}

function Reading() {
  const display = useDisplay()
  const resolved = useResolvedDistance()
  const defaults = usePracticeDefaults()
  const stage = display.appearance === 'stage'
  // A stored `stage` shows the distance it resolved to; Automatic stays Automatic otherwise.
  const distance: DistanceChoice = stage
    ? (display.distance ?? resolved)
    : (display.distance ?? 'auto')
  return (
    <SettingSection
      id="reading"
      title={m['settings.reading']()}
      description={m['settings.reading_intro']()}
    >
      <ReadingSample
        label={m['settings.sample_label']({ size: formatPercent(display.calibration * 100) })}
      />
      <SettingRows>
        <SelectSetting
          label={m['settings.distance']()}
          hint={m['settings.distance_hint']()}
          value={distance}
          options={choices(DISTANCES)}
          onChange={(value) =>
            display.update({
              distance: value === 'auto' ? undefined : value,
              ...(stage ? { appearance: 'dark' as const } : {}),
            })
          }
        />
        <ReadingSize />
        <SwitchSetting
          label={m['settings.hyperlegible']()}
          hint={m['settings.hyperlegible_hint']()}
          checked={display.readingFont === 'hyperlegible'}
          onChange={(on) => display.update({ readingFont: on ? 'hyperlegible' : 'inter' })}
        />
        <SwitchSetting
          label={m['practice.show_uncertainty']()}
          hint={m['settings.show_uncertainty_hint']()}
          checked={defaults.showUncertainty}
          onChange={(on) => defaults.update({ showUncertainty: on })}
        />
        <SelectSetting
          label={m['practice.playhead']()}
          value={defaults.playhead}
          options={PLAYHEAD_STYLES.map((value) => ({ value, label: playheadLabel(value) }))}
          onChange={(playhead) => defaults.update({ playhead })}
        />
      </SettingRows>
    </SettingSection>
  )
}

/** Reading size (26 §6.3): 80–140 % in 10 % steps; the sample above shows it. */
function ReadingSize() {
  const calibration = useDisplay((s) => s.calibration)
  const update = useDisplay((s) => s.update)
  const save = useSaveState()
  const labelId = useId()
  const hintId = useId()
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <LabelColumn
        label={m['settings.calibration']()}
        labelId={labelId}
        hint={m['settings.calibration_hint']()}
        hintId={hintId}
        state={save.state}
      />
      <div className="flex items-center max-sm:w-full">
        <Slider
          className="sm:data-horizontal:w-60"
          aria-labelledby={labelId}
          aria-describedby={hintId}
          thumbLabels={[m['settings.calibration']()]}
          min={0.8}
          max={1.4}
          step={0.1}
          largeStep={0.2}
          value={calibration}
          onValueChange={(value) => save.run(() => update({ calibration: Number(value) }))}
        />
        <span className="w-11 shrink-0 text-right text-body-sm text-muted-foreground tabular-nums">
          {formatPercent(calibration * 100)}
        </span>
      </div>
    </div>
  )
}

function Notation({ me }: { me: MeData }) {
  const layout = usePracticeDefaults((s) => s.notationLayout)
  const updateDefaults = usePracticeDefaults((s) => s.update)
  const current = useQuery({ ...meQuery, initialData: me }).data ?? me
  const updateMe = useUpdateMe()
  return (
    <SettingSection id="notation" title={m['practice.display_notation']()}>
      <SettingRows>
        <SelectSetting
          label={m['settings.follow']()}
          value={layout}
          options={FOLLOW_MODES.map((value) => ({ value, label: followLabel(value) }))}
          onChange={(notationLayout) => updateDefaults({ notationLayout })}
        />
        <SwitchSetting
          label={m['settings.left_handed']()}
          hint={m['settings.left_handed_hint']()}
          checked={current.handedness === 'left'}
          onChange={(on) => updateMe({ handedness: on ? 'left' : 'right' })}
        />
      </SettingRows>
    </SettingSection>
  )
}

function PracticeDefaults() {
  const defaults = usePracticeDefaults()
  const speed = useSaveState()
  const speedId = useId()
  return (
    <SettingSection
      id="defaults"
      title={m['settings.practice_defaults']()}
      description={m['settings.practice_defaults_hint']()}
    >
      <SettingRows>
        <SettingRow label={m['settings.default_speed']()} htmlFor={speedId} state={speed.state}>
          <NumberField
            id={speedId}
            min={25}
            max={110}
            step={5}
            unit="%"
            value={defaults.speedPct}
            decrementLabel={m['settings.speed_decrease']()}
            incrementLabel={m['settings.speed_increase']()}
            onValueChange={(value) =>
              value !== null && speed.run(() => defaults.update({ speedPct: value }))
            }
          />
        </SettingRow>
        <SelectSetting
          label={m['settings.count_in']()}
          value={String(defaults.countInBars) as keyof typeof COUNT_INS}
          options={choices(COUNT_INS)}
          onChange={(value) => defaults.update({ countInBars: Number(value) })}
        />
        <SelectSetting
          label={m['settings.rest']()}
          value={defaults.restBetween}
          options={RestBetween.options.map((value) => ({ value, label: RESTS[value]() }))}
          onChange={(restBetween) => defaults.update({ restBetween })}
        />
      </SettingRows>
    </SettingSection>
  )
}

/** The speed ladder a new loop starts with (12 §5, D3). */
function SpeedLadder() {
  const passes = usePracticeDefaults((s) => s.ladderCleanPasses)
  const newLoops = usePracticeDefaults((s) => s.ladderNewLoops)
  const update = usePracticeDefaults((s) => s.update)
  const save = useSaveState()
  const id = useId()
  return (
    <SettingSection id="ladder" title={m['ladder.title']()} description={m['ladder.off_hint']()}>
      <SettingRows>
        <SwitchSetting
          label={m['ladder.setting_new_loops']()}
          hint={m['ladder.setting_goal']()}
          checked={newLoops}
          onChange={(on) => update({ ladderNewLoops: on })}
        />
        <SettingRow
          label={m['ladder.passes']()}
          hint={
            passes === 1
              ? m['ladder.setting_value_one']()
              : m['ladder.setting_value']({ passes: String(passes) })
          }
          htmlFor={id}
          state={save.state}
        >
          <NumberField
            id={id}
            min={1}
            max={20}
            step={1}
            value={passes}
            decrementLabel={m['ladder.fewer_passes']()}
            incrementLabel={m['ladder.more_passes']()}
            onValueChange={(value) =>
              value !== null && save.run(() => update({ ladderCleanPasses: Math.round(value) }))
            }
          />
        </SettingRow>
      </SettingRows>
    </SettingSection>
  )
}

// The display offset (11 §3, 24 §3): what the browser's reported output latency misses, mostly
// Bluetooth headphones. The cursor and beat counter follow the sound this much later. Tap-along
// measuring is s42's; until then the stepper is Sound's one row.
function SoundDelay() {
  const delay = usePracticeDefaults((s) => s.soundDelayMs)
  const update = usePracticeDefaults((s) => s.update)
  const save = useSaveState()
  const id = useId()
  return (
    <SettingRow
      label={m['settings.sound_delay']()}
      hint={m['settings.sound_delay_hint']()}
      htmlFor={id}
      state={save.state}
    >
      <NumberField
        id={id}
        min={-MAX_SOUND_DELAY_MS}
        max={MAX_SOUND_DELAY_MS}
        step={10}
        unit="ms"
        value={delay}
        decrementLabel={m['settings.sound_delay_decrease']()}
        incrementLabel={m['settings.sound_delay_increase']()}
        onValueChange={(value) => value !== null && save.run(() => update({ soundDelayMs: value }))}
      />
    </SettingRow>
  )
}
