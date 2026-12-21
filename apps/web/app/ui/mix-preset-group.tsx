import { cn } from '@/lib/utils'
import { ChoiceRow, ChoiceRowGroup } from '@/ui/choice-row'

// Doc 26 §12.2, 27 §3.7.4: one radio group, each preset a row with an edge at rest, its name over
// one line saying what it does, and a check on the chosen one (loop-mix-dialogs research §1: a
// choice is explained where it is made). None is chosen when the mix matches no preset.

export type MixPreset = 'part-loud' | 'minus-one' | 'original' | 'rhythm'

type MixPresetGroupProps = {
  value: MixPreset | null
  onValueChange: (value: MixPreset) => void
  options: { value: MixPreset; label: string; gloss: string }[]
  /** Group name, e.g. "Start from". */
  label: string
  className?: string
}

function MixPresetGroup({ value, onValueChange, options, label, className }: MixPresetGroupProps) {
  return (
    <ChoiceRowGroup
      aria-label={label}
      data-slot="mix-preset-group"
      value={value ?? ''}
      onValueChange={(next) => {
        if (next) onValueChange(next as MixPreset)
      }}
      className={cn('gap-2', className)}
    >
      {options.map((option) => (
        <ChoiceRow
          key={option.value}
          value={option.value}
          data-slot="mix-preset"
          label={option.label}
          description={option.gloss}
        />
      ))}
    </ChoiceRowGroup>
  )
}

export { MixPresetGroup }
