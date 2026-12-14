import { type BillingPlansOutput, planFor } from '@splitune/contracts'
import { Link, useNavigate } from '@tanstack/react-router'
import { CheckIcon, MinusIcon } from 'lucide-react'
import type * as React from 'react'
import { useEffect, useId, useState } from 'react'
import type { z } from 'zod'
import { analytics } from '@/lib/analytics'
import { m } from '@/lib/i18n'
import type { MeData } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Button, buttonVariants } from '@/ui/button'
import { Status } from '@/ui/status'
import { InlineError } from '@/ui/status-message'
import { GRID, Questions, Statement, TILE } from '../marketing/page-kit'
import { Reveal } from '../marketing/reveal'
import {
  checkoutUrl,
  DEFAULT_INTERVAL,
  type Interval,
  type PaidTierName,
  type Plan,
  plansOf,
  tierOfMe,
} from './plans'
import { formatPrice } from './price'

// Pricing (27 §3.2; 23 §3 and §5), on the product-page pattern of Home: "Every practice tool is
// free" and its lead, centred; then the billing interval as one two-way switch for both paid plans
// (monthly chosen, neither emphasised: no pre-selected annual, no discount badge); then Free, Plus
// and Ultra as three tiles side by side, the same grey, so the next plan up from the visitor's own
// is marked only by the page's one filled control (Get Plus; Get Ultra once on Plus). Prices come
// from the provider at statement size. The tiles end on their action, on one line. Then, on the
// panel ground, the comparison as a table whose head (the three plan names) stays
// under the bar: a check for what's included (the word is there for a screen reader), a dash and
// "Coming soon" once across both plans for what isn't yet; a row lights at once under the pointer
// and fades off. Then plain answers to the questions people ask
// before paying, as one centred list. The table and the list keep their hairlines: they are rows
// of data, not chapters. No countdowns, no "most popular" badge, never a card field (25 §2).
// Honesty gates (27 §3.1, flipped in s45): the mixer phrase of the lead (s40b), the speed ladder
// (s37), beat lights (s42) and Stand view (s43) stay out until they ship.

/** A cell of the comparison's head: held under the bar while the rows scroll, with its line. */
const HEAD = 'sticky top-13 border-b border-border-strong bg-panel py-4 font-medium'

/** The page's opening: its title, centred at the headline size. */
const OPENING = 'flex flex-col items-center gap-6 pt-16 text-center sm:pt-20'

type Plans = z.infer<typeof BillingPlansOutput>

/** A feature and what Free, Plus and Ultra give of it. */
function compareRows(plans: Plans): [string, string, string, string][] {
  const { allowances } = plans
  const included = m['pricing.included']()
  const soon = m['pricing.coming_soon']()
  const noLimit = m['pricing.no_limit']()
  return [
    [m['pricing.row_loops'](), included, included, included],
    [m['pricing.row_slow'](), included, included, included],
    [m['pricing.row_count_in'](), included, included, included],
    [m['pricing.row_tools'](), included, included, included],
    [m['pricing.row_keys'](), included, included, included],
    [
      m['pricing.row_full'](),
      m['pricing.welcome_one'](),
      m['pricing.per_month']({ count: String(allowances.plus_full_per_period) }),
      noLimit,
    ],
    [
      m['pricing.row_lite'](),
      m['pricing.per_month']({ count: String(allowances.free_lite_per_month) }),
      noLimit,
      noLimit,
    ],
    [
      m['pricing.row_queue'](),
      m['pricing.queue_standard'](),
      m['pricing.queue_priority'](),
      m['pricing.queue_first'](),
    ],
    [
      m['pricing.row_stems'](),
      m['pricing.stems_180'](),
      m['pricing.stems_180'](),
      m['pricing.stems_kept'](),
    ],
    [m['pricing.row_export'](), soon, soon, soon],
  ]
}

const RANK = { free: 0, plus: 1, ultra: 2 } as const

/**
 * A paid tile's action: buy it (the filled control when it is the next plan up from the
 * visitor's), manage it when it is theirs, or say it is part of the plan they have.
 */
function PaidAction({
  me,
  tier,
  interval,
}: {
  me: MeData | null
  tier: PaidTierName
  interval: Interval
}) {
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const mine = RANK[tierOfMe(me)]
  const variant = RANK[tier] === mine + 1 ? 'primary' : 'outline'
  const cta = tier === 'ultra' ? m['pricing.ultra_cta']() : m['pricing.plus_cta']()
  if (mine > RANK[tier]) {
    return <p className="text-body text-muted-foreground">{m['pricing.in_ultra']()}</p>
  }
  const buy = async () => {
    setPending(true)
    setFailed(false)
    try {
      await navigate({ href: await checkoutUrl(planFor(tier, interval), 'pricing', '/pricing') })
    } catch {
      setFailed(true)
    } finally {
      setPending(false)
    }
  }
  return (
    <>
      {!me ? (
        <Link
          to="/auth/sign-in"
          search={{ next: '/pricing' }}
          className={buttonVariants({ variant, size: 'lg', block: true })}
        >
          {cta}
        </Link>
      ) : mine === RANK[tier] ? (
        <Link to="/settings/plan" className={buttonVariants({ size: 'lg', block: true })}>
          {m['pricing.manage']()}
        </Link>
      ) : (
        <Button variant={variant} size="lg" block loading={pending} onClick={buy}>
          {cta}
        </Button>
      )}
      {failed && <InlineError title={m['billing.action_failed']()} />}
      <p className="text-body-sm text-pretty text-muted-foreground">
        {mine === RANK.plus && tier === 'ultra'
          ? m['billing.upgrade_note']()
          : m['pricing.cancel_note']()}
      </p>
    </>
  )
}

/**
 * Pricing before the prices arrive, or when they could not be loaded: the page's title, then what
 * happened, that every practice tool is free anyway, and the ways on (try again, or the example
 * song), so a failed request never drops the visitor out of the marketing pages.
 */
export function PricingUnavailable({
  signedIn,
  failed,
  onRetry,
}: {
  signedIn: boolean
  failed: boolean
  onRetry: () => void
}) {
  return (
    <div className="stage-ground bg-background">
      <div className={cn(GRID, OPENING, 'pb-24')}>
        <Statement
          as="h1"
          size="headline"
          claim={`${m['pricing.title']()}.`}
          className="max-w-[14ch]"
        />
        {failed && (
          <InlineError
            className="w-full max-w-2xl text-left"
            title={m['plan.prices_failed']()}
            description={m['pricing.failed_body']()}
            actions={
              <>
                <Button variant="outline" onClick={onRetry}>
                  {m['common.try_again']()}
                </Button>
                {!signedIn && (
                  <Link to="/start" className={buttonVariants({ variant: 'quiet' })}>
                    {m['home.cta_example']()}
                  </Link>
                )}
              </>
            }
          />
        )}
      </div>
    </div>
  )
}

/** Monthly or yearly, as one two-way switch (radio buttons): the chosen half is filled with ink. */
function IntervalSwitch({
  value,
  onChange,
}: {
  value: Interval
  onChange: (interval: Interval) => void
}) {
  const name = useId()
  return (
    <fieldset className="flex w-fit rounded-full border border-border bg-background p-1">
      <legend className="sr-only">{m['plan.interval']()}</legend>
      {(['month', 'year'] as const).map((interval) => (
        <label
          key={interval}
          className="relative inline-flex min-h-target-min cursor-pointer items-center rounded-full px-3.5 text-label-sm text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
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

/**
 * One plan's tile: name, price, what it is for and what it gives, then its action. Side by side
 * the three tiles share their four rows, so the prices, the lists and the actions start on the
 * same lines whatever wraps in one of them.
 */
function PlanTile({
  title,
  current,
  price,
  per,
  lead,
  action,
  points,
}: {
  title: string
  current: boolean
  price: string
  per?: string
  lead: string
  action: React.ReactNode
  points: string[]
}) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className={cn(
        TILE,
        'flex flex-col gap-6 bg-panel p-7 sm:p-10 lg:row-span-4 lg:grid lg:grid-rows-subgrid lg:p-8',
      )}
    >
      <h2 id={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-heading">
        {title}
        {current && <Status kind="ready">{m['billing.current_plan']()}</Status>}
      </h2>
      <div className="flex flex-col gap-3">
        <p className="flex flex-wrap items-baseline gap-x-2">
          {/* Keyed by the price, so it rises in again when the interval changes. */}
          <span key={price} className="animate-rise-in text-statement tabular-nums">
            {price}
          </span>
          {per && <span className="text-body text-muted-foreground">{per}</span>}
        </p>
        <p className="max-w-[36ch] text-intro text-pretty text-muted-foreground">{lead}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {points.map((point) => (
          <li key={point} className="flex gap-3 text-body">
            <CheckIcon aria-hidden strokeWidth={1.8} className="mt-0.5 size-4.5 shrink-0" />
            {point}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3 pt-2">{action}</div>
    </section>
  )
}

/**
 * A comparison cell: a check for "Included" (the word is there for a screen reader), a dash and
 * the words for "Coming soon", or the value.
 */
function Cell({ value }: { value: string }) {
  if (value === m['pricing.included']()) {
    return (
      <span className="inline-flex items-center gap-2">
        <CheckIcon aria-hidden strokeWidth={1.8} className="size-4.5" />
        <span className="sr-only">{value}</span>
      </span>
    )
  }
  if (value === m['pricing.coming_soon']()) {
    return (
      <span className="inline-flex items-center gap-2 text-muted-foreground">
        <MinusIcon aria-hidden strokeWidth={1.8} className="size-4.5" />
        {value}
      </span>
    )
  }
  return <>{value}</>
}

const FAQ = [
  { q: () => m['pricing.faq_demo_q'](), a: () => m['pricing.faq_demo_a']() },
  { q: () => m['pricing.faq_kinds_q'](), a: () => m['pricing.faq_kinds_a']() },
  { q: () => m['pricing.faq_failed_q'](), a: () => m['pricing.faq_failed_a']() },
  { q: () => m['pricing.faq_unlimited_q'](), a: () => m['pricing.faq_unlimited_a']() },
  { q: () => m['pricing.faq_upgrade_q'](), a: () => m['pricing.faq_upgrade_a']() },
  { q: () => m['pricing.faq_cancel_q'](), a: () => m['pricing.faq_cancel_a']() },
  { q: () => m['pricing.faq_free_q'](), a: () => m['pricing.faq_free_a']() },
]

export function PricingPage({ me, plans }: { me: MeData | null; plans: Plans }) {
  const [interval, chooseInterval] = useState<Interval>(DEFAULT_INTERVAL)
  const mine = me === null ? undefined : tierOfMe(me)
  const priced = (tier: PaidTierName): Plan | undefined =>
    plansOf(plans.plans, tier).find((p) => p.interval === interval)
  const price = (plan: Plan | undefined) =>
    plan ? formatPrice(plan.price_minor, plan.currency) : ''
  const per = interval === 'year' ? m['pricing.per_year_suffix']() : m['pricing.per_month_suffix']()

  useEffect(() => {
    if (me?.plan === 'free') analytics.track('paywall_viewed', { trigger: 'pricing' })
  }, [me?.plan])

  return (
    <div className="stage-ground bg-background">
      <header className={cn(GRID, OPENING)}>
        <Statement
          as="h1"
          size="headline"
          claim={`${m['pricing.title']()}.`}
          className="max-w-[14ch]"
        />
        <p className="max-w-[44ch] text-intro text-balance text-muted-foreground">
          {m['pricing.lead']()}
        </p>
      </header>

      <div className={cn(GRID, 'flex flex-col items-center gap-8 pt-10 pb-24 sm:pb-32 lg:pb-40')}>
        <IntervalSwitch value={interval} onChange={chooseInterval} />
        <div className="grid w-full gap-4 lg:grid-cols-3 lg:gap-5">
          <PlanTile
            title={m['pricing.free_name']()}
            current={mine === 'free'}
            price={m['pricing.free_price']()}
            per={m['pricing.free_price_note']()}
            lead={m['pricing.free_lead']()}
            points={[
              m['pricing.free_point_welcome'](),
              m['pricing.free_point_lite']({ count: String(plans.allowances.free_lite_per_month) }),
              m['pricing.free_point_tools'](),
            ]}
            action={
              me ? (
                <Link to="/library" className={buttonVariants({ size: 'lg', block: true })}>
                  {m['system.go_library']()}
                </Link>
              ) : (
                <Link to="/start" className={buttonVariants({ size: 'lg', block: true })}>
                  {m['home.cta_example']()}
                </Link>
              )
            }
          />
          <PlanTile
            title={m['pricing.plus_name']()}
            current={mine === 'plus'}
            price={price(priced('plus'))}
            per={per}
            lead={m['pricing.plus_lead']()}
            points={[
              m['pricing.plus_point_full']({
                count: String(plans.allowances.plus_full_per_period),
              }),
              m['pricing.plus_point_lite'](),
              m['pricing.plus_point_extra'](),
              m['pricing.plus_point_priority'](),
            ]}
            action={<PaidAction me={me} tier="plus" interval={interval} />}
          />
          <PlanTile
            title={m['pricing.ultra_name']()}
            current={mine === 'ultra'}
            price={price(priced('ultra'))}
            per={per}
            lead={m['pricing.ultra_lead']()}
            points={[
              m['pricing.ultra_point_unlimited'](),
              m['pricing.ultra_point_instruments'](),
              m['pricing.ultra_point_priority'](),
              m['pricing.ultra_point_stems'](),
            ]}
            action={<PaidAction me={me} tier="ultra" interval={interval} />}
          />
        </div>
      </div>

      <section aria-labelledby="compare" className="bg-panel py-24 sm:py-32 lg:py-40">
        <div className={cn(GRID, 'flex flex-col items-center gap-12 sm:gap-16')}>
          <Reveal className="text-center">
            <Statement
              id="compare"
              stacked
              claim={`${m['pricing.compare']()}.`}
              tail={m['pricing.compare_tail']()}
            />
          </Reveal>
          <Reveal order={1} className="w-full max-w-240">
            <table className="w-full border-separate border-spacing-0 text-left text-body-sm sm:text-body">
              <thead>
                <tr className="text-title">
                  <th scope="col" className={cn(HEAD, 'pr-3')}>
                    <span className="sr-only">{m['pricing.feature']()}</span>
                  </th>
                  {[
                    m['pricing.free_name'](),
                    m['pricing.plus_name'](),
                    m['pricing.ultra_name'](),
                  ].map((name) => (
                    <th
                      key={name}
                      scope="col"
                      className={cn(HEAD, 'w-20 px-1.5 text-center sm:w-32 sm:px-2 md:w-44')}
                    >
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {compareRows(plans).map(([feature, free, plus, ultra]) => (
                  <tr
                    key={feature}
                    className="align-top transition-colors duration-(--duration-base) ease-standard hover:bg-hover hover:transition-none *:border-b *:border-border"
                  >
                    <th scope="row" className="py-4 pr-3 font-normal">
                      {feature}
                    </th>
                    {[free, plus, ultra].every((value) => value === m['pricing.coming_soon']()) ? (
                      // No plan has it yet: said once, across all three.
                      <td colSpan={3} className="px-2 py-4 text-center">
                        <Cell value={free} />
                      </td>
                    ) : (
                      (
                        [
                          ['free', free],
                          ['plus', plus],
                          ['ultra', ultra],
                        ] as const
                      ).map(([column, value]) => (
                        <td key={column} className="px-1.5 py-4 text-center text-pretty sm:px-2">
                          <Cell value={value} />
                        </td>
                      ))
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </Reveal>
        </div>
      </section>

      <section aria-labelledby="questions" className="py-24 sm:py-32 lg:py-40">
        <div className={cn(GRID, 'flex flex-col items-center gap-12 sm:gap-16')}>
          <Reveal className="text-center">
            <Statement id="questions" claim={m['pricing.faq_title']()} />
          </Reveal>
          <Reveal as="div" order={1} className="w-full max-w-200">
            <Questions items={FAQ.map(({ q, a }) => ({ q: q(), a: a() }))} />
          </Reveal>
        </div>
      </section>
    </div>
  )
}
