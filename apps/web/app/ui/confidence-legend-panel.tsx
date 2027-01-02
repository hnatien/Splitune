import { ConfidenceLegend, type ConfidenceLegendProps } from '@/ui/confidence-legend'
import { PopoverContent } from '@/ui/popover-content'

// ConfidenceLegendPopover's contents: the legend with a menu's inset (26 §12.1).

export function ConfidenceLegendPanel(props: ConfidenceLegendProps) {
  return (
    <PopoverContent align="end" aria-label={props.text} className="gap-0 p-1">
      <ConfidenceLegend {...props} />
    </PopoverContent>
  )
}
