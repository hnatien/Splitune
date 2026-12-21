import { RotateCcwIcon } from 'lucide-react'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { Button } from '@/ui/button'
import { MixPresetGroup } from '@/ui/mix-preset-group'
import { NumberField } from '@/ui/number-field'
import { PanelSection } from '@/ui/panel'
import { Status } from '@/ui/status'
import { GAIN_RANGE, StemRow } from '@/ui/stem-row'
import { SwitchRow } from '../common/switch-row'
import { presetName } from './mix-copy'
import { CLICK_RANGE, useMixerPrefs } from './mixer-prefs'
import { type MixPreset, presetOf, presetsFor } from './model/mixer'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'
import { stemKind, stemName } from './stem-names'
import { ToolDialog } from './tool-dialog'

// The Mix dialog (27 §3.7.4, 12 §7; design in docs/research/loop-mix-dialogs.md §2). Every mix
// control in one view: where to start from (the presets, each with the line that says what it
// does) and the helpers on the left; the stems across the wide column, each one line with its
// fader at full run, its readout right after it and Mute and Solo in words; Reset under them. The
// foot plays the song, so each change is heard as it is made. While a stem is soloed every other
// row says "Not heard". A limiter keeps the master at or below 0 dBFS whatever the mix. The master
// volume is the transport's (12 §1.1).

function gloss(preset: MixPreset, part: string): string {
  switch (preset) {
    case 'part-loud':
      return m['practice.preset_gloss_part_loud']({ part })
    case 'minus-one':
      return m['practice.preset_gloss_minus_one']()
    case 'rhythm':
      return m['practice.preset_gloss_rhythm']()
    default:
      return m['practice.preset_gloss_original']()
  }
}

const LABELS = () => ({
  mute: m['mixer.mute'](),
  solo: m['mixer.solo'](),
  volume: m['mixer.volume'](),
  muted: m['mixer.muted'](),
  soloed: m['mixer.soloed'](),
  notHeard: m['mixer.not_heard'](),
})

/** Before the stems, or after they were removed: what the mixer waits for, as a glyph and words. */
export function MixUnavailable() {
  const { data, channels, audioStatus } = usePractice()
  // The stems exist and their audio is on its way: say that, not that the part isn't isolated.
  if (!data.stemsExpired && channels.length > 0 && audioStatus === 'loading') {
    return (
      <Status kind="queued" className="[&>span:last-child]:whitespace-normal">
        {m['practice.mix_loading']()}
      </Status>
    )
  }
  return data.stemsExpired ? (
    <Status kind="expired" className="whitespace-normal [&>span:last-child]:whitespace-normal">
      {m['practice.stems_expired']()}
    </Status>
  ) : (
    <Status kind="queued" className="[&>span:last-child]:whitespace-normal">
      {m['practice.mix_wait']()}
    </Status>
  )
}

const HEADING = '[&>div:first-child_h3]:text-label [&>div:first-child_h3]:text-foreground'

export function MixDialog() {
  const { channels, mix, layers } = usePractice()
  const preset = layers.stems ? presetOf(channels, mix) : null
  const summary = !layers.stems
    ? m['practice.mix_summary_none']()
    : preset
      ? presetName(preset)
      : m['mixer.custom']()
  return (
    <ToolDialog tool="mix" title={m['practice.tab_mix']()} summary={summary}>
      <div
        data-slot="mix-body"
        className="grid gap-x-10 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] [&>*]:min-w-0 md:[&>*+*]:border-l md:[&>*+*]:border-border md:[&>*+*]:pl-10"
      >
        <div className="flex flex-col [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0">
          {layers.stems && <Presets />}
          <Helpers />
        </div>
        <div className="flex flex-col max-md:border-t max-md:border-border [&>section:first-child]:border-t-0 md:[&>section:first-child]:pt-0">
          <Stems />
        </div>
      </div>
    </ToolDialog>
  )
}

function Presets() {
  const { channels, mix, applyPreset, data } = usePractice()
  const part = instrumentLabel(data.instrument).toLowerCase()
  const preset = presetOf(channels, mix)
  return (
    <PanelSection title={m['mixer.start_from']()} className={HEADING}>
      <MixPresetGroup
        label={m['mixer.start_from']()}
        value={preset}
        onValueChange={applyPreset}
        options={presetsFor(channels).map((value) => ({
          value,
          label: presetName(value),
          gloss: gloss(value, part),
        }))}
      />
    </PanelSection>
  )
}

function Stems() {
  const { channels, mix, setMix, resetMix, saveDefaultMix, data, layers } = usePractice()
  if (!layers.stems) {
    return (
      <PanelSection title={m['mixer.stems']()} className={HEADING}>
        <MixUnavailable />
      </PanelSection>
    )
  }
  const part = instrumentLabel(data.instrument).toLowerCase()
  const labels = LABELS()
  const soloing = channels.some((channel) => mix[channel.stemId]?.solo)
  return (
    <PanelSection title={m['mixer.stems']()} className={HEADING}>
      <div className="flex flex-col gap-1">
        {channels.map((channel) => {
          const state = mix[channel.stemId] ?? { gain_db: 0, muted: false, solo: false }
          const set = (patch: Partial<typeof state>) =>
            setMix({ ...mix, [channel.stemId]: { ...state, ...patch } })
          return (
            <StemRow
              key={channel.stemId}
              stem={stemKind(channel)}
              name={stemName(channel)}
              plain
              yourPart={channel.role === 'part' ? m['mixer.your_part']() : undefined}
              muteShortcut={channel.role === 'part' ? 'M' : undefined}
              rough={
                channel.rough
                  ? { label: m['mixer.rough'](), reason: m['practice.rough_stem']() }
                  : undefined
              }
              muted={state.muted}
              soloed={state.solo}
              notHeard={soloing && !state.solo}
              gainDb={state.gain_db}
              onMutedChange={(muted) => set({ muted })}
              onSoloedChange={(solo) => set({ solo })}
              onGainChange={(gain_db) =>
                set({ gain_db: Math.min(GAIN_RANGE.max, Math.max(GAIN_RANGE.min, gain_db)) })
              }
              labels={labels}
            />
          )
        })}
      </div>
      <div className="flex flex-wrap gap-2 pt-2">
        <Button variant="outline" size="practice" onClick={resetMix}>
          <RotateCcwIcon aria-hidden />
          {m['mixer.reset']()}
        </Button>
        <Button variant="quiet" size="practice" onClick={saveDefaultMix}>
          {m['mixer.use_default']({ part })}
        </Button>
      </div>
    </PanelSection>
  )
}

/** How loud the click is (it is turned on in the transport, T), and Hear the chords. */
function Helpers() {
  const { layers } = usePractice()
  const clickDb = useMixerPrefs((s) => s.clickDb)
  const hearChords = usePracticeUi((s) => s.hearChords)
  const level = m['mixer.click_volume']()
  return (
    <PanelSection title={m['mixer.helpers']()} className={HEADING}>
      {/* One row like the switch under it, so the whole column fits a 1280 × 800 screen without
          scrolling (owner's review of the first build). */}
      <div className="flex min-h-target-practice items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            aria-hidden
            className={layers.beats ? 'text-label' : 'text-label text-faint-foreground'}
          >
            {level}
          </span>
          <span className="text-body-sm text-muted-foreground">
            {layers.beats ? m['mixer.click_volume_hint']() : m['practice.needs_beat']()}
          </span>
        </span>
        <NumberField
          className="shrink-0"
          inputLabel={level}
          value={clickDb}
          min={CLICK_RANGE.min}
          max={CLICK_RANGE.max}
          step={1}
          disabled={!layers.beats}
          onValueChange={(next) => next !== null && useMixerPrefs.getState().setClickDb(next)}
          unit="dB"
          decrementLabel={m['mixer.click_quieter']()}
          incrementLabel={m['mixer.click_louder']()}
        />
      </div>
      <SwitchRow
        label={m['mixer.hear_chords']()}
        hint={m['mixer.hear_chords_hint']()}
        checked={hearChords && layers.chords}
        disabled={!layers.chords}
        onCheckedChange={(on) => usePracticeUi.setState({ hearChords: on })}
      />
    </PanelSection>
  )
}
