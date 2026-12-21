import { useId } from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'

// A labelled choice over two to four options shown at once. The chosen one carries the ink edge
// (26 §4.5), never a grey fill. Options share the spare width so a long label never spills out.
// `shortcut` names the key that steps through the options to assistive tech.
export function OptionSegments<T extends string>({
  label,
  value,
  options,
  onChange,
  shortcut,
  grid = false,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  shortcut?: string | undefined
  /** Four options in a narrow panel: two rows of two, so none is left alone on a row. */
  grid?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <span id={id} className="text-label-sm text-muted-foreground">
        {label}
      </span>
      <ToggleGroup
        aria-labelledby={id}
        aria-keyshortcuts={shortcut}
        className={grid ? 'grid w-full grid-cols-2' : 'w-full flex-wrap'}
        value={[value]}
        onValueChange={(next) => {
          const picked = next[0]
          if (picked) onChange(picked as T)
        }}
      >
        {options.map((option) => (
          <ToggleGroupItem key={option.value} value={option.value} className="flex-auto">
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
