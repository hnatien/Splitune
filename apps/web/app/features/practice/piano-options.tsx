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
import { usePractice } from './practice-context'
import { useWaitAvailability } from './wait-availability'

// Piano options at the strip's end, in place of guitar's level and capo: the level (piano's levels
// from its profile, recomputed in the Worker: "Simple" is the melody over block chords with the
// chart's chords as triads, V13), the voicing and the hands the keyboard shows (practice defaults,
// this device). Without chords the voicing has nothing to change, so the level and hands remain. One button names the voicing and the level, or the hands (icon only in
// a narrow strip); it sits on the paper with the score's ink, and Stage keeps it out.

const PIANO = instrumentProfile('piano')
const LEVEL_LABEL: Partial<Record<(typeof PIANO.levels)[number], () => string>> = {
  simplified: () => m['practice.level_triads'](),
  as_transcribed: () => m['practice.level_full'](),
}

export function PianoOptions({
  handsOnly = false,
  className,
}: {
  handsOnly?: boolean
  className?: string
}) {
  const { options, setOptions } = usePractice()
  const voicing = usePracticeDefaults((s) => s.pianoVoicing)
  const hands = usePracticeDefaults((s) => s.pianoHands)
  const update = usePracticeDefaults((s) => s.update)
  const anyOctave = usePracticeDefaults((s) => s.waitAnyOctave)
  const wait = useWaitAvailability()
  const level = PIANO.levels.includes(options.level) ? options.level : PIANO.defaultLevel
  const handsLabel =
    hands === 'right'
      ? m['practice.hands_right']()
      : hands === 'left'
        ? m['practice.hands_left']()
        : m['practice.hands_both']()
  const summary = handsOnly
    ? `${m['practice.hands']()}: ${handsLabel} · ${LEVEL_LABEL[level]?.() ?? ''}`
    : [
        voicing === 'smooth' ? m['practice.voicing_smooth']() : m['practice.voicing_root'](),
        LEVEL_LABEL[level]?.() ?? '',
      ].join(' · ')
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            className={cn('shrink-0 in-data-[appearance=stage]:hidden', className)}
            aria-label={`${m['practice.piano_options']()}: ${summary}`}
          />
        }
      >
        <PianoIcon aria-hidden />
        {/* Narrow strips keep the icon; the name stays in the label. */}
        <span className="hidden @5xl:inline">{summary}</span>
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
        {!handsOnly && (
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
        <OptionSegments
          label={m['practice.hands']()}
          value={hands}
          options={[
            { value: 'both', label: m['practice.hands_both']() },
            { value: 'left', label: m['practice.hands_left']() },
            { value: 'right', label: m['practice.hands_right']() },
          ]}
          onChange={(pianoHands) => update({ pianoHands })}
        />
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

// Piano's Hands (27 §3.7.5): Both · Left · Right, at the head of the falling notes they change;
// the other hand is drawn at 45 %, the audio is unchanged. One hand at a time is how a piano part
// is learned, so it stays one press away, beside the paper and out of the top bar.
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
