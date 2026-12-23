import { instrumentProfile } from '@splitune/contracts'
import { m } from '@/lib/i18n'
import { track } from '@/lib/track'
import { CapoIcon } from '@/ui/icons'
import { NumberField } from '@/ui/number-field'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { usePractice } from './practice-context'
import { TabOptions } from './tab-options'

// LevelToggle (12 §2, 07 §6): the M11 levels of the learner's instrument, guitar's capo, and the
// tuning and fingering of a guitar's or bass's tab (tab-options.tsx). Each recomputes the tab in the Worker (≤ 300 ms with the render, 12 §10).

const LEVEL_LABEL: Record<string, () => string> = {
  chords_only: () => m['practice.level_chords'](),
  simplified: () => m['practice.level_simplified'](),
  as_transcribed: () => m['practice.level_full'](),
  roots: () => m['practice.level_roots'](),
  core_groove: () => m['practice.level_groove'](),
  full: () => m['practice.level_full'](),
}

/** The level's name as the toggle shows it ("As played"; a voice's is "As sung"). */
export const levelLabel = (level: string, instrument?: string) =>
  instrument === 'vocals' && level === 'as_transcribed'
    ? m['practice.level_sung']()
    : (LEVEL_LABEL[level]?.() ?? '')

/** What the controls together are called: only a tab has a tuning, only a guitar a capo. */
export const scoreToolsTitle = ({ capo, tuning }: { capo: boolean; tuning: boolean }) =>
  !tuning
    ? m['practice.level']()
    : capo
      ? m['practice.level_capo_tuning']()
      : m['practice.level_and_tuning']()

export function LevelToggle({ capo, tuning }: { capo: boolean; tuning: boolean }) {
  const { options, setOptions, data, layers } = usePractice()
  if (!layers.tab && !layers.drums && !layers.melody) return null
  const instrument = data.instrument
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <ToggleGroup
          aria-label={m['practice.level']()}
          size="practice"
          value={[options.level]}
          onValueChange={(next) => {
            const level = next[0]
            if (!level) return
            setOptions({ level: level as typeof options.level })
            track('level_changed', { level: level as typeof options.level })
          }}
        >
          {instrumentProfile(instrument).levels.map((level) => (
            <ToggleGroupItem key={level} value={level}>
              {levelLabel(level, instrument)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {capo && (
          <div className="flex items-center gap-2">
            <CapoIcon aria-hidden className="size-6" />
            <NumberField
              value={options.capo}
              min={0}
              max={12}
              step={1}
              inputLabel={m['practice.capo']()}
              decrementLabel={m['practice.capo_down']()}
              incrementLabel={m['practice.capo_up']()}
              onValueChange={(value) => value !== null && setOptions({ capo: value })}
            />
          </div>
        )}
      </div>
      {tuning && <TabOptions />}
    </div>
  )
}
