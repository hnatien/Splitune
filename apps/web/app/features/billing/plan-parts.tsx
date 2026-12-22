import type { BillingPlansOutput } from '@splitune/contracts'
import { useId } from 'react'
import type { z } from 'zod'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { SEGMENT_BOX, SEGMENT_TRACK } from '@/ui/segment'
import { type Interval, type PaidTierName, plansOf } from './plans'
import { formatPrice } from './price'

// What Pricing (27 §3.2) and the plans page (27 §3.10) both say about a plan. Apart from the
// pricing page, so that page doesn't load the marketing pages.

export type Plans = z.infer<typeof BillingPlansOutput>

export type Tier = 'free' | PaidTierName

export const TIER_NAME: Record<Tier, () => string> = {
  free: () => m['pricing.free_name'](),
  plus: () => m['pricing.plus_name'](),
  ultra: () => m['pricing.ultra_name'](),
}

/**
 * Monthly or yearly, as one choice of two (radio buttons) on the segmented bar (26 §12.1).
 */
export function IntervalSwitch({
  value,
  onChange,
  className,
}: {
  value: Interval
  onChange: (interval: Interval) => void
  className?: string
}) {
  const name = useId()
  return (
    <fieldset className={cn('flex w-fit [--box:var(--control-size)]', SEGMENT_TRACK, className)}>
      <legend className="sr-only">{m['plan.interval']()}</legend>
      {(['month', 'year'] as const).map((interval) => (
        <label
          key={interval}
          className={cn(
            SEGMENT_BOX,
            'inline-flex cursor-pointer items-center px-4 text-label text-muted-foreground transition-colors duration-(--duration-fast) ease-standard hover:text-foreground has-checked:text-foreground has-checked:before:bg-segment has-checked:before:inset-ring-[1.5px] has-checked:before:inset-ring-segment-edge has-focus-visible:before:outline-(length:--focus-width) has-focus-visible:before:outline-ring has-focus-visible:before:outline-solid',
          )}
        >
          <input
            type="radio"
            name={name}
            value={interval}
            checked={interval === value}
            onChange={() => onChange(interval)}
            className="sr-only"
          />
          {interval === 'year' ? m['plan.yearly']() : m['plan.monthly']()}
        </label>
      ))}
    </fieldset>
  )
}

export const COUNT = new Intl.NumberFormat('en-US')

/** A paid plan's price for the period, as the provider sets it. */
export function priceOf(plans: Plans, tier: PaidTierName, interval: Interval): string {
  const plan = plansOf(plans.plans, tier).find((p) => p.interval === interval)
  return plan ? formatPrice(plan.price_minor, plan.currency) : ''
}

export const perOf = (interval: Interval) =>
  interval === 'year' ? m['pricing.per_year_suffix']() : m['pricing.per_month_suffix']()

export const fairUseOf = ({ allowances }: Plans) =>
  m['pricing.fair_use']({
    plus: COUNT.format(allowances.plus_lite_fair_use),
    ultra: COUNT.format(allowances.ultra_fair_use),
  })

/** What a plan gives, or adds to the one below it. */
export function planPoints({ allowances }: Plans, tier: Tier): string[] {
  switch (tier) {
    case 'free':
      return [
        m['pricing.free_point_welcome']({ count: String(allowances.welcome) }),
        m['pricing.free_point_lite']({ count: String(allowances.free_lite_per_month) }),
        m['pricing.free_point_tools'](),
      ]
    case 'plus':
      return [
        m['pricing.plus_point_full']({ count: String(allowances.plus_full_per_period) }),
        m['pricing.plus_point_lite'](),
        m['pricing.plus_point_extra'](),
        m['pricing.plus_point_priority'](),
      ]
    case 'ultra':
      return [
        m['pricing.ultra_point_unlimited'](),
        m['pricing.ultra_point_instruments'](),
        m['pricing.ultra_point_priority'](),
        m['pricing.ultra_point_stems'](),
      ]
  }
}
