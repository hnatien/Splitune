import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CheckIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button, buttonVariants } from '@/ui/button'
import { COUNT, type Plans as PlanData, priceOf, TIER_NAME, type Tier } from '../billing/plan-parts'
import { plansQuery } from '../billing/plans'
import { ExampleLink } from '../onboarding/example-link'

// The three plans as Home and Pricing show them (27 §3.1, §3.2): prices and allowances from the
// provider (14 §3), never typed here.

/** A row of records on its plate (26 §4.8): one song each. The plan's own words say the number. */
export function Records({
  of,
  sizes,
  lazy = false,
  className,
}: {
  of: Tier
  sizes: string
  lazy?: boolean
  className?: string
}) {
  const file = (width: number) => `/art/records/${of}-${width}.webp`
  return (
    <img
      alt=""
      src={file(800)}
      srcSet={[480, 800, 1200].map((width) => `${file(width)} ${width}w`).join(', ')}
      sizes={sizes}
      width={1200}
      height={900}
      loading={lazy ? 'lazy' : 'eager'}
      decoding="async"
      className={cn('block aspect-4/3 w-full object-cover', className)}
    />
  )
}

// Three cards across at 768 px leave a narrow pill: it gives up some of its side padding.
const BLOCK = { size: 'lg', block: true, className: 'md:max-lg:px-3' } as const

function points({ allowances }: PlanData): Record<Tier, string[]> {
  return {
    free: [
      m['home.plan_free_tools'](),
      allowances.welcome === 1
        ? m['home.plan_free_full_one']()
        : m['home.plan_free_full']({ count: COUNT.format(allowances.welcome) }),
      m['home.plan_free_lite']({ count: COUNT.format(allowances.free_lite_per_month) }),
    ],
    plus: [
      m['home.plan_plus_full']({ count: COUNT.format(allowances.plus_full_per_period) }),
      m['home.plan_plus_lite'](),
      m['home.plan_plus_queue'](),
      m['home.plan_plus_midi'](),
    ],
    ultra: [
      m['home.plan_ultra_plus'](),
      m['home.plan_ultra_full'](),
      m['home.plan_ultra_queue'](),
      m['home.plan_ultra_stems'](),
    ],
  }
}

/** How many records each picture shows (scripts/art/records.py), to compare with what a plan gives. */
export const DRAWN = { free: 1, plus: 15 } as const

function Plan({
  tier,
  heading: Heading,
  picture,
  lead,
  price,
  after,
  action,
  list,
}: {
  tier: Tier
  heading: 'h2' | 'h3'
  picture: boolean
  lead: string
  price: string
  after: string
  action: ReactNode
  list: string[]
}) {
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-tile p-6 md:max-lg:p-5 lg:p-8">
      {picture && (
        <div className="-mx-6 -mt-6 mb-7 bg-plate-sand md:max-lg:-mx-5 md:max-lg:-mt-5 lg:-mx-8 lg:-mt-8">
          <Records of={tier} sizes="(min-width: 1440px) 430px, (min-width: 768px) 31vw, 100vw" />
        </div>
      )}
      <Heading className="text-scene">{TIER_NAME[tier]()}</Heading>
      <p className="mt-1 text-body text-muted-foreground">{lead}</p>
      <p className="mt-8 text-chapter tabular-nums">{price}</p>
      <p className="mt-2 text-body text-muted-foreground">{after}</p>
      <div className="mt-7">{action}</div>
      <ul className="mt-8 flex flex-col gap-3 border-t border-border pt-6">
        {list.map((point) => (
          <li key={point} className="flex gap-3 text-body">
            <CheckIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
            <span className="text-pretty">{point}</span>
          </li>
        ))}
      </ul>
    </li>
  )
}

export function PlanCards({
  plans,
  signedIn,
  heading = 'h3',
  pictures = false,
  className,
}: {
  plans: PlanData
  signedIn: boolean
  heading?: 'h2' | 'h3'
  /** Each plan as a row of records, one for each full analysis (26 §4.8). */
  pictures?: boolean
  className?: string
}) {
  const shared = { heading, picture: pictures }
  const list = points(plans)
  const paid = (tier: 'plus' | 'ultra', label: string) =>
    signedIn ? (
      <Link to="/plans" className={buttonVariants({ ...BLOCK, variant: 'outline' })}>
        {label}
      </Link>
    ) : (
      <Link
        to="/auth/sign-up"
        search={{ next: '/plans' }}
        className={buttonVariants({ ...BLOCK, variant: 'outline' })}
        key={tier}
      >
        {label}
      </Link>
    )
  const after = (tier: 'plus' | 'ultra') =>
    m['home.plan_after']({ year: priceOf(plans, tier, 'year') })
  return (
    <ul className={cn('grid gap-4 md:grid-cols-3 md:gap-3 lg:gap-5', className)}>
      <Plan
        {...shared}
        tier="free"
        lead={m['home.plan_free_lead']()}
        price={m['home.plan_free_price']()}
        after={m['home.plan_free_after']()}
        list={list.free}
        action={
          signedIn ? (
            <Link to="/library" className={buttonVariants({ ...BLOCK, variant: 'primary' })}>
              {m['home.cta_library']()}
            </Link>
          ) : (
            <ExampleLink className={buttonVariants({ ...BLOCK, variant: 'primary' })}>
              {m['home.cta_example']()}
            </ExampleLink>
          )
        }
      />
      <Plan
        {...shared}
        tier="plus"
        lead={m['home.plan_plus_lead']()}
        price={priceOf(plans, 'plus', 'month')}
        after={after('plus')}
        list={list.plus}
        action={paid('plus', m['pricing.plus_cta']())}
      />
      <Plan
        {...shared}
        tier="ultra"
        lead={m['home.plan_ultra_lead']()}
        price={priceOf(plans, 'ultra', 'month')}
        after={after('ultra')}
        list={list.ultra}
        action={paid('ultra', m['pricing.ultra_cta']())}
      />
    </ul>
  )
}

/** What "no monthly limit" means, and that nothing is charged: under the cards, every time. */
export function FairUse({ plans, className }: { plans: PlanData; className?: string }) {
  return (
    <p className={cn('max-w-[90ch] text-body-sm text-pretty text-muted-foreground', className)}>
      {m['home.plans_fine']({
        plus: COUNT.format(plans.allowances.plus_lite_fair_use),
        ultra: COUNT.format(plans.allowances.ultra_fair_use),
      })}
    </p>
  )
}

export function PricesMissing({ className }: { className?: string }) {
  const plans = useQuery(plansQuery)
  return (
    <div className={cn('flex flex-col items-start gap-4', className)} role="status">
      <p className="text-lead">{m['home.plans_missing']()}</p>
      <Button variant="outline" loading={plans.isFetching} onClick={() => plans.refetch()}>
        {m['common.try_again']()}
      </Button>
    </div>
  )
}
