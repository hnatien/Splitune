import { EyeIcon } from 'lucide-react'
import type * as React from 'react'
import { lazy, Suspense, useId } from 'react'
import { cn } from '@/lib/utils'
import { Popover, PopoverTrigger } from '@/ui/popover'
import { Switch } from '@/ui/switch'

// Doc 26 §5, §12.2, s47 direction §4: "Auto-transcribed — may contain errors (v{model})", the
// key to the marks, each drawn as the notation draws it with an ink digit (Sure: plain; Probably:
// a dotted box in --conf-medium-edge; Unsure: a dashed box and a "?" in --conf-low-edge; Edited by
// you: a 2 px underline in --edited), how often notes are marked unsure in words ("About 1 in 8
// notes in this song are marked unsure") and the "Show uncertainty" switch; with uncertainty
// hidden the key goes too. It reads as a menu does (§12.2): a quiet head, one mark a row, then
// the rows that act, all on one leading column. No card of its own: it sits in a popover. On the
// practice screen ConfidenceLegendPopover keeps it one tap away behind the chip "[?] 6 unsure"
// (a 48 px target; the "?" box alone below `md`); the popover's contents load on
// first open (12 §10 route budget).

const LegendPanel = lazy(() =>
  import('./confidence-legend-panel').then((module) => ({ default: module.ConfidenceLegendPanel })),
)

type ConfidenceLegendProps = {
  /** Catalogue `practice.legend`, already formatted with the model version. */
  text: string
  labels: {
    showUncertainty: string
    /** Names for the marks, e.g. "Probably" and "Unsure"; Sure and Edited by you are optional. */
    medium: string
    low: string
    high?: string
    edited?: string
  }
  /** "About 1 in 8 notes in this song are marked unsure" (frequency wording, 27 §5.3). */
  frequency?: string | undefined
  showUncertainty: boolean
  onShowUncertaintyChange: (show: boolean) => void
  /** What to do about the marks, the last row (practice: "Fix 6 unsure", 27 §3.7.1). */
  action?: React.ReactNode
}

/** A row that acts: the whole width answers the pointer, as in a menu. */
const actingRow =
  'flex min-h-control w-full cursor-pointer items-center gap-3.5 rounded-field px-3 py-1 text-left text-label text-foreground select-none transition-colors duration-(--duration-fast) ease-standard hover:bg-hover focus-visible:-outline-offset-2'

/** The leading column, as wide as a mark's sample, so icons and marks share one axis. */
function RowIcon({ children }: { children: React.ReactNode }) {
  return (
    <span
      aria-hidden
      className="grid w-6 shrink-0 place-items-center text-muted-foreground [&_.lucide]:size-4 [&_.lucide]:stroke-[1.8]"
    >
      {children}
    </span>
  )
}

const sample =
  'inline-grid h-6 min-w-6 place-items-center rounded-media border-[1.5px] border-transparent px-1 font-reading-mono text-label-sm text-ink tabular-nums'

/** The unsure mark as a sample: an ink digit in a dashed box, the "?" beside it. */
function UnsureSample({ digit }: { digit: string }) {
  return (
    <span
      aria-hidden
      data-slot="legend-unsure"
      className={cn(sample, 'relative border-dashed border-conf-low-edge')}
    >
      {digit}
      <span className="absolute -top-2 -right-2.5 font-sans text-caption font-medium text-conf-low-edge">
        ?
      </span>
    </span>
  )
}

/** The marks, each drawn as the notation draws it, beside its name. */
function ConfidenceKey({
  labels,
  className,
}: {
  labels: Omit<ConfidenceLegendProps['labels'], 'showUncertainty'>
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex flex-wrap items-center gap-x-4 gap-y-2 text-muted-foreground',
        className,
      )}
    >
      {labels.high && (
        <span className="inline-flex items-center gap-2">
          <span aria-hidden data-slot="legend-sure" className={sample}>
            5
          </span>
          {labels.high}
        </span>
      )}
      <span className="inline-flex items-center gap-2">
        <span
          aria-hidden
          data-slot="legend-probably"
          className={cn(sample, 'border-dotted border-conf-medium-edge')}
        >
          5
        </span>
        {labels.medium}
      </span>
      <span className="inline-flex items-center gap-2">
        <UnsureSample digit="3" />
        {labels.low}
      </span>
      {labels.edited && (
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden
            data-slot="legend-edited"
            className={cn(sample, 'underline decoration-edited decoration-2 underline-offset-3')}
          >
            2
          </span>
          {labels.edited}
        </span>
      )}
    </span>
  )
}

function ConfidenceLegend({
  text,
  labels,
  frequency,
  showUncertainty,
  onShowUncertaintyChange,
  action,
}: ConfidenceLegendProps) {
  const switchId = useId()
  return (
    <div
      data-slot="confidence-legend"
      className="flex w-full max-w-80 flex-col text-body-sm text-foreground"
    >
      <p className="px-3 pt-2 pb-1 text-caption text-muted-foreground">{text}</p>
      {showUncertainty && (
        <ConfidenceKey
          labels={labels}
          className="flex flex-col items-start gap-0 px-3 *:min-h-8 *:gap-3.5"
        />
      )}
      {frequency && (
        <p className="px-3 pt-1 pb-2 text-caption text-muted-foreground">{frequency}</p>
      )}
      <div className="mt-1 flex flex-col border-t border-border pt-1">
        <label htmlFor={switchId} className={actingRow}>
          <RowIcon>
            <EyeIcon />
          </RowIcon>
          <span className="flex-1">{labels.showUncertainty}</span>
          <Switch
            id={switchId}
            checked={showUncertainty}
            onCheckedChange={onShowUncertaintyChange}
          />
        </label>
        {action}
      </div>
    </div>
  )
}

/** The legend's last row, e.g. "Fix 6 unsure". */
function ConfidenceLegendAction({
  icon,
  children,
  ...props
}: Omit<React.ComponentProps<'button'>, 'className' | 'type'> & { icon: React.ReactNode }) {
  return (
    <button type="button" className={actingRow} {...props}>
      <RowIcon>{icon}</RowIcon>
      {children}
    </button>
  )
}

function ConfidenceLegendPopover({
  buttonLabel,
  shortLabel,
  compact = false,
  shortcut,
  className,
  ...legend
}: ConfidenceLegendProps & {
  /** Catalogue `practice.legend_short`, e.g. "6 unsure". */
  buttonLabel: string
  /** What stays beside the mark under 1024 px, e.g. the count alone (brief: "? 62"). */
  shortLabel?: string | undefined
  /** The short label holds until 1536 px instead of 1024. */
  compact?: boolean
  /** The key that shows or hides the marks ("U"), named to assistive tech. */
  shortcut?: string | undefined
  className?: string
}) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            data-slot="confidence-legend-chip"
            aria-keyshortcuts={shortcut}
            className={cn(
              'group/legend inline-flex min-h-target-practice min-w-target-practice shrink-0 items-center justify-center rounded-full focus-visible:outline-offset-[-6px]',
              className,
            )}
          />
        }
      >
        <span className="inline-flex h-8 items-center gap-2 rounded-full px-2.5 text-label-sm whitespace-nowrap text-muted-foreground inset-ring inset-ring-transparent transition-[color,background-color,box-shadow] duration-(--duration-fast) ease-standard group-hover/legend:bg-hover group-hover/legend:text-foreground group-aria-expanded/legend:text-foreground group-aria-expanded/legend:inset-ring-[1.5px] group-aria-expanded/legend:inset-ring-selected">
          <span
            aria-hidden
            data-slot="legend-chip-mark"
            className="inline-grid size-4.5 place-items-center rounded-media border-[1.5px] border-dashed border-conf-low-edge text-caption font-medium text-conf-low-edge"
          >
            ?
          </span>
          <span className={compact ? 'max-2xl:sr-only' : 'max-lg:sr-only'}>{buttonLabel}</span>
          {shortLabel && (
            <span aria-hidden className={cn('tabular-nums', compact ? '2xl:hidden' : 'lg:hidden')}>
              {shortLabel}
            </span>
          )}
        </span>
      </PopoverTrigger>
      <Suspense fallback={null}>
        <LegendPanel {...legend} />
      </Suspense>
    </Popover>
  )
}

export type { ConfidenceLegendProps }
export { ConfidenceKey, ConfidenceLegend, ConfidenceLegendAction, ConfidenceLegendPopover }
