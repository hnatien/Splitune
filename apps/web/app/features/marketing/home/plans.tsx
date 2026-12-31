import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CheckIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { m } from '@/lib/i18n'
import { Button, buttonVariants } from '@/ui/button'
import {
  COUNT,
  type Plans as PlanData,
  priceOf,
  TIER_NAME,
  type Tier,
} from '../../billing/plan-parts'
import { plansQuery } from '../../billing/plans'
import { ExampleLink } from '../../onboarding/example-link'
import { Section } from '../site'

// The plans on Home (27 §3.1): prices and allowances from the provider (14 §3), never typed here.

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

function Plan({
  tier,
  lead,
  price,
  after,
  action,
  list,
}: {
  tier: Tier
  lead: string
  price: string
  after: string
  action: ReactNode
  list: string[]
}) {
  return (
    <li className="flex min-w-0 flex-col rounded-tile bg-background p-6 md:max-lg:p-5 lg:p-8">
      <h3 className="text-scene">{TIER_NAME[tier]()}</h3>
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

function Cards({ plans, signedIn }: { plans: PlanData; signedIn: boolean }) {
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
    <ul className="mt-12 grid gap-4 sm:mt-16 md:grid-cols-3 md:gap-3 lg:gap-5">
      <Plan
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
        tier="plus"
        lead={m['home.plan_plus_lead']()}
        price={priceOf(plans, 'plus', 'month')}
        after={after('plus')}
        list={list.plus}
        action={paid('plus', m['pricing.plus_cta']())}
      />
      <Plan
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

export function Plans({ signedIn }: { signedIn: boolean }) {
  const plans = useQuery(plansQuery)
  return (
    <Section labelledBy="home-plans" ground="panel">
      <h2 id="home-plans" className="text-chapter text-balance">
        {m['home.plans_title']()}
      </h2>
      <p className="mt-5 max-w-[44ch] text-deck text-pretty text-muted-foreground">
        {m['home.plans_body']()}
      </p>
      {plans.data ? (
        <>
          <Cards plans={plans.data} signedIn={signedIn} />
          <p className="mt-8 max-w-[90ch] text-body-sm text-pretty text-muted-foreground">
            {m['home.plans_fine']({
              plus: COUNT.format(plans.data.allowances.plus_lite_fair_use),
              ultra: COUNT.format(plans.data.allowances.ultra_fair_use),
            })}
          </p>
        </>
      ) : (
        <div className="mt-10 flex flex-col items-start gap-4" role="status">
          <p className="text-lead">{m['home.plans_missing']()}</p>
          <Button variant="outline" loading={plans.isFetching} onClick={() => plans.refetch()}>
            {m['common.try_again']()}
          </Button>
        </div>
      )}
    </Section>
  )
}
