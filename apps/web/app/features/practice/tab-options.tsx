import { TUNINGS } from '@splitune/music-core'
import { useId } from 'react'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { Label } from '@/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { OptionSegments } from '../common/option-segments'
import { openSuggestion, type TuningId, tuningId, tuningLetters, tuningPicks } from './model/tuning'
import { usePractice } from './practice-context'

// The tab's tuning and fingering (07 §6.1, 27 §3.7.1), under the level and the capo. Either one
// writes the tab again in the Worker; both are kept per part with the song.

const TUNING_NAME: Record<TuningId, () => string> = {
  guitar_standard: () => m['practice.tuning_standard'](),
  guitar_half_step_down: () => m['practice.tuning_half_step'](),
  guitar_full_step_down: () => m['practice.tuning_whole_step'](),
  guitar_drop_d: () => m['practice.tuning_drop_d'](),
  guitar_drop_c_sharp: () => m['practice.tuning_drop_c_sharp'](),
  guitar_drop_c: () => m['practice.tuning_drop_c'](),
  bass4_standard: () => m['practice.tuning_standard'](),
  bass4_half_step_down: () => m['practice.tuning_half_step'](),
  bass4_full_step_down: () => m['practice.tuning_whole_step'](),
  bass4_drop_d: () => m['practice.tuning_drop_d'](),
  bass5_standard: () => m['practice.tuning_five_strings'](),
}

/** "Drop D", or the open strings themselves for a tuning the picker doesn't list. */
export function tuningName(instrument: string, midi: readonly number[]): string {
  const id = tuningId(instrument, midi)
  return id ? TUNING_NAME[id]() : tuningLetters(midi)
}

/** What the view options' button says of the tuning: its name when it isn't standard, or the one
 * the recording sounds like while the learner hasn't decided. */
export function useTuningSummary(): string {
  const { data, options, music } = usePractice()
  const written = music?.tab?.tuningMidi
  if (!written) return ''
  const suggested = openSuggestion(data.notes.data, options, written)
  if (suggested) {
    return m['practice.tuning_maybe']({ tuning: tuningName(data.instrument, suggested) })
  }
  const id = tuningId(data.instrument, written)
  return id === 'guitar_standard' || id === 'bass4_standard'
    ? ''
    : tuningName(data.instrument, written)
}

export function TabOptions() {
  const { data, options, setOptions, music } = usePractice()
  const tuningLabel = useId()
  const written = music?.tab?.tuningMidi
  if (!written) return null
  const { instrument } = data
  const suggested = openSuggestion(data.notes.data, options, written)
  // The choice just made shows at once; the tab follows when the Worker has written it.
  const current = options.tuningMidi ?? written
  const named = suggested && tuningName(instrument, suggested)
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <Label id={tuningLabel} className="text-label-sm text-muted-foreground">
          {m['practice.tuning']()}
        </Label>
        <Select
          value={tuningId(instrument, current) ?? null}
          onValueChange={(id: TuningId | null) => id && setOptions({ tuningMidi: TUNINGS[id] })}
        >
          <SelectTrigger aria-labelledby={tuningLabel} className="w-full">
            <SelectValue>{() => tuningName(instrument, current)}</SelectValue>
          </SelectTrigger>
          <SelectContent aria-label={m['practice.tuning']()}>
            {tuningPicks(instrument).map((id) => (
              <SelectItem key={id} value={id}>
                <span className="flex-1">{TUNING_NAME[id]()}</span>
                <span className="text-muted-foreground">{tuningLetters(TUNINGS[id], id)}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {suggested && named && (
          <div data-slot="tuning-suggestion" className="flex flex-col gap-2 pt-1">
            <p className="text-body-sm">{m['practice.tuning_sounds_like']({ tuning: named })}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setOptions({ tuningMidi: suggested })}
              >
                {m['practice.tuning_use']({ tuning: named })}
              </Button>
              <Button variant="quiet" size="sm" onClick={() => setOptions({ tuningMidi: current })}>
                {m['practice.tuning_keep']({ tuning: tuningName(instrument, current) })}
              </Button>
            </div>
          </div>
        )}
      </div>
      <OptionSegments
        label={m['practice.fingering']()}
        value={options.fingeringMode}
        options={[
          { value: 'easiest', label: m['practice.fingering_easiest']() },
          { value: 'as_played', label: m['practice.fingering_recorded']() },
        ]}
        onChange={(fingeringMode) => setOptions({ fingeringMode })}
      />
    </>
  )
}
