import type * as React from 'react'
import { ConfidenceLegend, type ConfidenceLegendProps } from '@/ui/confidence-legend'
import { PopoverContent } from '@/ui/popover-content'

// ConfidenceLegendPopover's contents: the legend, stacked.

export function ConfidenceLegendPanel({
  action,
  ...props
}: Omit<ConfidenceLegendProps, 'className'> & { action?: React.ReactNode }) {
  return (
    <PopoverContent align="end" aria-label={props.text}>
      <ConfidenceLegend {...props} className="flex-col items-start" />
      {action && <div className="flex border-t border-border pt-3">{action}</div>}
    </PopoverContent>
  )
}
