import { instrumentProfile } from '@splitune/contracts'
import { ChevronDownIcon, PianoIcon } from 'lucide-react'
import { PIANO_HANDS, usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { track } from '@/lib/track'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { Popover, PopoverTrigger } from '@/ui/popover'
import { PopoverContent, PopoverTitle } from '@/ui/popover-content'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { OptionSegments } from '../common/option-segments'
import { handsLabel as handsName } from './display-options'
import { useScreen } from './notation-pane'
import { usePractice } from './practice-context'
import { useWaitAvailability } from './wait-availability'

// Piano options, the level first (practice defaults, this device). "Simple" is the melody over block
// chords with the chart's chords as triads (V13). Only what changes the view on screen is offered:
// the voicing and the hands are the chart's keyboards'; the notes and the staff have Hands beside
// the view switch. Stage keeps it out.

const PIANO = instrumentProfile('piano')
const LEVEL_LABEL: Partial<Record<(typeof PIANO.levels)[number], () => string>> = {
  simplified: () => m['practice.level_triads'](),
  as_transcribed: () => m['practice.level_full'](),
}

export function PianoOptions({
  inBar = false,
  className,
}: {
  /** In the top bar beside the view switch: a quiet text button stating its value, like the
   * level menu of the other parts (brief §5). */
  inBar?: boolean
  className?: string
}) {
  const { options, setOptions } = usePractice()
  const voicing = usePracticeDefaults((s) => s.pianoVoicing)
  const hands = usePracticeDefaults((s) => s.pianoHands)
  const update = usePracticeDefaults((s) => s.update)
  const anyOctave = usePracticeDefaults((s) => s.waitAnyOctave)
  const wait = useWaitAvailability()
  const level = PIANO.levels.includes(options.level) ? options.level : PIANO.defaultLevel
  // The keyboards beside the chords are the chart's alone.
  const chart = useScreen('desktop').shown === 'chords'
  const summary = [
    chart && (voicing === 'smooth' ? m['practice.voicing_smooth']() : m['practice.voicing_root']()),
    LEVEL_LABEL[level]?.(),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            data-recede={inBar || undefined}
            variant={inBar ? 'quiet' : 'outline'}
            size={inBar ? 'sm' : undefined}
            className={cn('shrink-0 in-data-[appearance=stage]:hidden', className)}
            aria-label={`${m['practice.piano_options']()}: ${summary}`}
          />
        }
      >
        {/* In the bar only the part switcher carries the instrument's mark. A narrow strip has the
            icon alone; the name stays in the label. */}
        {!inBar && <PianoIcon aria-hidden />}
        <span className={inBar ? undefined : 'hidden @5xl:inline'}>{summary}</span>
        <ChevronDownIcon aria-hidden className="size-4" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] gap-4">
        <PopoverTitle>{m['practice.piano_options']()}</PopoverTitle>
        <OptionSegments
          label={m['practice.level']()}
          value={level}
          options={PIANO.levels.map((value) => ({
            value,
            label: LEVEL_LABEL[value]?.() ?? '',
          }))}
          onChange={(next) => {
            setOptions({ level: next })
            track('level_changed', { level: next })
          }}
        />
        {chart && (
          <OptionSegments
            label={m['practice.voicing']()}
            value={voicing}
            options={[
              { value: 'smooth', label: m['practice.voicing_smooth']() },
              { value: 'root', label: m['practice.voicing_root']() },
            ]}
            onChange={(pianoVoicing) => update({ pianoVoicing })}
          />
        )}
        {chart && (
          <OptionSegments
            label={m['practice.hands']()}
            value={hands}
            options={PIANO_HANDS.map((value) => ({ value, label: handsName(value) }))}
            onChange={(pianoHands) => update({ pianoHands })}
          />
        )}
        {/* Wait for me's beginner option (21 V5): the right note in any octave counts. */}
        {wait === 'ready' && (
          <OptionSegments
            label={m['practice.wait_keys']()}
            value={anyOctave ? 'any' : 'exact'}
            options={[
              { value: 'exact', label: m['practice.wait_exact']() },
              { value: 'any', label: m['practice.wait_any_octave']() },
            ]}
            onChange={(next) => update({ waitAnyOctave: next === 'any' })}
          />
        )}
      </PopoverContent>
    </Popover>
  )
}

// Piano's Hands (27 §3.7.5). One hand at a time is how a piano part is learned, so it stays one
// press away: after the view switch from 1280 px, at the chord line's start or end below that.
export function PianoHands({ className }: { className?: string }) {
  const hands = usePracticeDefaults((s) => s.pianoHands)
  const update = usePracticeDefaults((s) => s.update)
  return (
    <ToggleGroup
      aria-label={m['practice.hands']()}
      size="md"
      indicator
      value={[hands]}
      onValueChange={(next) => {
        const picked = PIANO_HANDS.find((h) => h === next[0])
        if (picked) update({ pianoHands: picked })
      }}
      className={cn('shrink-0 in-data-[appearance=stage]:hidden', className)}
    >
      {PIANO_HANDS.map((value) => (
        <ToggleGroupItem key={value} value={value}>
          {handsName(value)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
