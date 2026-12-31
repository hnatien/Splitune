import type * as React from 'react'
import { useId, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import {
  fairUseOf,
  IntervalSwitch,
  type Plans,
  perOf,
  planPoints,
  priceOf,
  TIER_NAME,
  type Tier,
} from '../billing/plan-parts'
import { DEFAULT_INTERVAL, type Interval } from '../billing/plans'
import { TierMark } from '../billing/tier-mark'
import { CARD } from './auth-kit'

function PlanCard({
  tier,
  price,
  per,
  note,
  lead,
  action,
  builds,
  points,
  order,
}: {
  tier: Tier
  price: string
  per?: string
  note?: string | undefined
  lead: string
  action: React.ReactNode
  builds?: Tier
  points: string[]
  order: number
}) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      style={{ '--i': order } as React.CSSProperties}
      className={cn(
        CARD,
        'arrive flex flex-col gap-7 p-6 md:row-span-4 md:grid md:grid-rows-subgrid md:gap-7 md:p-5 lg:p-8',
      )}
    >
      <div className="flex flex-col gap-5">
        <TierMark tier={tier} />
        <div className="flex flex-col gap-2">
          <h3 id={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-scene">
            {TIER_NAME[tier]()}
          </h3>
          <p className="max-w-[36ch] text-lead text-pretty text-muted-foreground">{lead}</p>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          {/* Keyed by the price, so it rises in again when the period changes. */}
          <span key={price} className="animate-rise-in text-scene tabular-nums">
            {price}
          </span>
          {per && <span className="text-body text-muted-foreground">{per}</span>}
        </p>
        {note && <p className="text-body-sm text-pretty text-muted-foreground">{note}</p>}
      </div>
      <div className="flex flex-col gap-3">{action}</div>
      <div className="flex flex-col gap-4 border-t border-border-strong pt-6">
        {builds && (
          <p className="text-label">{m['pricing.everything_in']({ plan: TIER_NAME[builds]() })}</p>
        )}
        <ul className="flex flex-col divide-y divide-border">
          {points.map((point) => (
            <li
              key={point}
              className="py-3 text-body text-pretty text-muted-foreground first:pt-0 last:pb-0"
            >
              {point}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/**
 * The three plans under the form, as cards of one anatomy (23 §5: monthly chosen, neither paid plan
 * emphasised). Every card's action is `onChoose`, back to the form.
 */
export function PlanChoice({ plans, onChoose }: { plans: Plans; onChoose: () => void }) {
  const [interval, chooseInterval] = useState<Interval>(DEFAULT_INTERVAL)
  const per = perOf(interval)
  // Three cards across at 768 px leave a pill about 190 px: it gives up some of its side padding.
  const action = (
    <Button variant="primary" size="lg" block className="md:max-lg:px-3" onClick={onChoose}>
      {m['auth.get_started']()}
    </Button>
  )
  return (
    <div className="flex flex-col items-center gap-10">
      <IntervalSwitch value={interval} onChange={chooseInterval} className="arrive" />
      <div className="grid w-full gap-4 md:grid-cols-3 md:gap-3 lg:gap-5">
        <PlanCard
          tier="free"
          order={1}
          price={m['pricing.free_price']()}
          note={m['pricing.free_price_note']()}
          lead={m['pricing.free_lead']()}
          points={planPoints(plans, 'free')}
          action={action}
        />
        <PlanCard
          tier="plus"
          order={2}
          price={priceOf(plans, 'plus', interval)}
          per={per}
          note={m['pricing.cancel_note']()}
          lead={m['pricing.plus_lead']()}
          builds="free"
          points={planPoints(plans, 'plus')}
          action={action}
        />
        <PlanCard
          tier="ultra"
          order={3}
          price={priceOf(plans, 'ultra', interval)}
          per={per}
          note={m['pricing.cancel_note']()}
          lead={m['pricing.ultra_lead']()}
          builds="plus"
          points={planPoints(plans, 'ultra')}
          action={action}
        />
      </div>
      <div
        style={{ '--i': 4 } as React.CSSProperties}
        className="arrive flex max-w-[64ch] flex-col gap-2 text-center text-body-sm text-pretty text-muted-foreground"
      >
        <p>{fairUseOf(plans)}</p>
        <p>{m['pricing.fine_print']()}</p>
      </div>
    </div>
  )
}
