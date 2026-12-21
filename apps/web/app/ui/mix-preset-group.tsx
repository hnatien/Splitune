import { Radio as RadioPrimitive } from '@base-ui/react/radio'
import { RadioGroup as RadioGroupPrimitive } from '@base-ui/react/radio-group'
import { cn } from '@/lib/utils'
import { ChoiceRow, ChoiceRowGroup } from '@/ui/choice-row'

// Doc 26 §12.2, 27 §3.7.4. None is chosen when the mix matches no preset. As rows (a narrow
// column: name over gloss) or as one segmented row with the chosen preset's gloss under it (the
// Mix drawer, where the stems need the height); a mix of the learner's own says so there.

export type MixPreset = 'part-loud' | 'minus-one' | 'original' | 'rhythm'

type MixPresetGroupProps = {
  value: MixPreset | null
  onValueChange: (value: MixPreset) => void
  options: { value: MixPreset; label: string; gloss: string }[]
  /** Group name, e.g. "Mix presets". */
  label: string
  /** Kept for the screens. */
  orientation?: 'horizontal' | 'vertical'
  /** One segmented row (the Mix drawer) rather than a row each. */
  layout?: 'rows' | 'segments'
  /** Under the segments when no preset is chosen ("Your own mix: set below."). */
  customGloss?: string
  className?: string
}

function MixPresetGroup({
  value,
  onValueChange,
  options,
  label,
  layout = 'rows',
  customGloss,
  className,
}: MixPresetGroupProps) {
  if (layout === 'segments') {
    const chosen = options.find((option) => option.value === value)
    // Still one radio group (one of several, arrows move between them), drawn as pills in a row.
    return (
      <div data-slot="mix-preset-group" className={cn('flex flex-col gap-2', className)}>
        <RadioGroupPrimitive
          aria-label={label}
          value={value ?? ''}
          onValueChange={(next) => {
            if (next) onValueChange(next as MixPreset)
          }}
          className="flex flex-wrap gap-2"
        >
          {options.map((option) => (
            <RadioPrimitive.Root
              key={option.value}
              value={option.value}
              data-slot="mix-preset"
              className="inline-flex min-h-target-practice cursor-pointer items-center rounded-full px-4 text-label text-muted-foreground inset-ring inset-ring-border-strong transition-[background-color,box-shadow,color] duration-(--duration-fast) ease-standard hover:bg-hover hover:text-foreground data-checked:text-foreground data-checked:inset-ring-[1.5px] data-checked:inset-ring-selected"
            >
              {option.label}
            </RadioPrimitive.Root>
          ))}
        </RadioGroupPrimitive>
        <p aria-live="polite" className="text-body-sm text-muted-foreground">
          {chosen ? chosen.gloss : customGloss}
        </p>
      </div>
    )
  }
  return (
    <ChoiceRowGroup
      aria-label={label}
      data-slot="mix-preset-group"
      value={value ?? ''}
      onValueChange={(next) => {
        if (next) onValueChange(next as MixPreset)
      }}
      className={cn('gap-0.5', className)}
    >
      {options.map((option) => (
        <ChoiceRow
          key={option.value}
          size="sm"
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
