import type { BillingPlansOutput } from '@splitune/contracts'
import { Link, useNavigate } from '@tanstack/react-router'
import { CheckIcon, InfoIcon, MinusIcon, PlusIcon } from 'lucide-react'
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
import { GRID, Statement } from '../marketing/page-kit'
import { checkoutUrl, DEFAULT_PLAN, type PaidPlanName, type Plan } from './plans'
import { formatPrice } from './price'

// Pricing (27 §3.2; 23 §3 and §5): "Every practice tool is free" with its lead and the demo-mode
// notice as one quiet line, then Free and Plus as two columns between hairlines, split by one
// more: no boxes, no lifted card. Plus is marked only by the page's one filled control, Get Plus;
// its billing interval is a two-way switch (monthly chosen, neither emphasised: no pre-selected
// annual, no discount badge) and its price comes from the provider at statement size. Both
// columns end on their action, on one line. Then the comparison table (a check and the word for
// what's included, a dash for what isn't yet; a row lights at once under the pointer and fades
// off) and plain answers to the questions people ask before paying. No countdowns, no "most
// popular" badge, never a card field (25 §2). Honesty gates (27 §3.1, flipped in s45): the mixer phrase of
// the lead (s40b), the speed ladder (s37), beat lights (s42) and Stand view (s43) stay out until
// they ship.

type Plans = z.infer<typeof BillingPlansOutput>

function compareRows(plans: Plans): [string, string, string][] {
  const { allowances } = plans
  const included = m['pricing.included']()
  const soon = m['pricing.coming_soon']()
  return [
    [m['pricing.row_loops'](), included, included],
    [m['pricing.row_slow'](), included, included],
    [m['pricing.row_count_in'](), included, included],
    [m['pricing.row_tools'](), included, included],
    [m['pricing.row_keys'](), included, included],
    [
      m['pricing.row_full'](),
      m['pricing.welcome_one'](),
      m['pricing.per_month']({ count: String(allowances.plus_full_per_period) }),
    ],
    [
      m['pricing.row_lite'](),
      m['pricing.per_month']({ count: String(allowances.free_lite_per_month) }),
      m['pricing.no_limit'](),
    ],
    [m['pricing.row_export'](), soon, soon],
  ]
}

function PlusAction({ me, plan }: { me: MeData | null; plan: PaidPlanName }) {
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!me) {
    return (
      <Link
        to="/auth/sign-in"
        search={{ next: '/pricing' }}
        className={buttonVariants({ variant: 'primary', size: 'lg', block: true })}
      >
        {m['pricing.plus_cta']()}
      </Link>
    )
  }
  if (me.plan !== 'free') {
    return (
      <Link to="/settings/plan" className={buttonVariants({ size: 'lg', block: true })}>
        {m['pricing.manage']()}
      </Link>
    )
  }
  const buy = async () => {
    setPending(true)
    setFailed(false)
    try {
      await navigate({ href: await checkoutUrl(plan, 'pricing', '/pricing') })
    } catch {
      setFailed(true)
    } finally {
      setPending(false)
    }
  }
  return (
    <>
      <Button variant="primary" size="lg" block loading={pending} onClick={buy}>
        {m['pricing.plus_cta']()}
      </Button>
      {failed && <InlineError title={m['billing.action_failed']()} />}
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
    <div className={cn(GRID, 'pt-14 pb-24 sm:pt-24')}>
      <Statement
        as="h1"
        size="headline"
        claim={`${m['pricing.title']()}.`}
        className="max-w-[14ch]"
      />
      {failed && (
        <InlineError
          className="mt-6 max-w-2xl"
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
  )
}

/** Monthly or yearly, as one two-way switch (radio buttons): the chosen half is filled with ink. */
function IntervalSwitch({
  plans,
  value,
  onChange,
}: {
  plans: Plan[]
  value: PaidPlanName
  onChange: (plan: PaidPlanName) => void
}) {
  const name = useId()
  return (
    <fieldset className="flex w-fit rounded-full border border-border bg-background p-1">
      <legend className="sr-only">{m['plan.interval']()}</legend>
      {plans.map((plan) => (
        <label
          key={plan.plan}
          className="relative inline-flex min-h-target-min cursor-pointer items-center rounded-full px-3.5 text-label-sm text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
        >
          <input
            type="radio"
            name={name}
            value={plan.plan}
            checked={plan.plan === value}
            onChange={() => onChange(plan.plan as PaidPlanName)}
            className="sr-only"
          />
          {plan.interval === 'year' ? m['plan.yearly']() : m['plan.monthly']()}
        </label>
      ))}
    </fieldset>
  )
}

/** One plan's column: name, price, what it is for and what it gives, then its action at the foot. */
function PlanColumn({
  title,
  current,
  aside,
  price,
  per,
  lead,
  action,
  points,
}: {
  title: string
  current: boolean
  aside?: React.ReactNode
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
      className="flex flex-col gap-8 py-10 md:px-10 md:first:pl-0 md:last:pr-0"
    >
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-heading">
          {title}
          {current && <Status kind="ready">{m['billing.current_plan']()}</Status>}
        </h2>
        {aside}
      </div>
      <div className="flex flex-col gap-3">
        <p className="flex flex-wrap items-baseline gap-x-2">
          {/* Keyed by the price, so it rises in again when the interval changes. */}
          <span key={price} className="animate-rise-in text-statement tabular-nums">
            {price}
          </span>
          {per && <span className="text-body text-muted-foreground">{per}</span>}
        </p>
        <p className="max-w-[36ch] text-body text-pretty text-muted-foreground">{lead}</p>
      </div>
      <ul className="flex flex-col gap-3 border-t border-border pt-8">
        {points.map((point) => (
          <li key={point} className="flex gap-3 text-body">
            <CheckIcon aria-hidden strokeWidth={1.8} className="mt-0.5 size-4.5 shrink-0" />
            {point}
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-3 pt-2 md:min-h-24">{action}</div>
    </section>
  )
}

/** A comparison cell: a check and the word for "Included", a dash for "Coming soon", or the value. */
function Cell({ value }: { value: string }) {
  if (value === m['pricing.included']()) {
    return (
      <span className="inline-flex items-center gap-2">
        <CheckIcon aria-hidden strokeWidth={1.8} className="size-4.5" />
        <span className="max-sm:sr-only">{value}</span>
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
  { q: () => m['pricing.faq_cancel_q'](), a: () => m['pricing.faq_cancel_a']() },
  { q: () => m['pricing.faq_free_q'](), a: () => m['pricing.faq_free_a']() },
]

export function PricingPage({ me, plans }: { me: MeData | null; plans: Plans }) {
  const [plan, setPlan] = useState<PaidPlanName>(DEFAULT_PLAN)
  const onPlus = me !== null && me.plan !== 'free'
  const chosen = plans.plans.find((p) => p.plan === plan) ?? plans.plans[0]

  useEffect(() => {
    if (me?.plan === 'free') analytics.track('paywall_viewed', { trigger: 'pricing' })
  }, [me?.plan])

  return (
    <div className="flex flex-col pb-24">
      <header className={cn(GRID, 'flex flex-col items-start gap-6 pt-14 sm:pt-24')}>
        <Statement
          as="h1"
          size="headline"
          claim={`${m['pricing.title']()}.`}
          className="max-w-[14ch]"
        />
        <p className="max-w-[52ch] text-lead text-pretty text-muted-foreground">
          {m['pricing.lead']()}
        </p>
        <p className="flex items-center gap-2 text-body-sm text-muted-foreground">
          <InfoIcon aria-hidden className="size-4 shrink-0" />
          {m['billing.demo']()}
        </p>
      </header>

      <div className={cn(GRID, 'pt-12 sm:pt-16')}>
        <div className="grid border-y border-border md:grid-cols-2 md:divide-x md:divide-border max-md:divide-y max-md:divide-border">
          <PlanColumn
            title={m['pricing.free_name']()}
            current={me !== null && !onPlus}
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
          <PlanColumn
            title={m['pricing.plus_name']()}
            current={onPlus}
            aside={<IntervalSwitch plans={plans.plans} value={plan} onChange={setPlan} />}
            price={chosen ? formatPrice(chosen.price_minor, chosen.currency) : ''}
            per={
              chosen?.interval === 'year'
                ? m['pricing.per_year_suffix']()
                : m['pricing.per_month_suffix']()
            }
            lead={m['pricing.plus_lead']()}
            points={[
              m['pricing.plus_point_full']({
                count: String(plans.allowances.plus_full_per_period),
              }),
              m['pricing.plus_point_lite'](),
              m['pricing.plus_point_extra'](),
              m['pricing.plus_point_priority'](),
            ]}
            action={
              <>
                <PlusAction me={me} plan={plan} />
                <p className="text-body-sm text-pretty text-muted-foreground">
                  {m['pricing.cancel_note']()}
                </p>
              </>
            }
          />
        </div>
      </div>

      <section aria-labelledby="compare" className={cn(GRID, 'flex flex-col gap-8 pt-28 sm:pt-40')}>
        <Statement
          id="compare"
          claim={`${m['pricing.compare']()}.`}
          tail={m['pricing.compare_tail']()}
        />
        <table className="w-full border-collapse text-left text-body-sm sm:text-body">
          <thead className="sticky top-16 bg-background/85 backdrop-blur-md">
            <tr className="text-label-sm text-muted-foreground">
              <th scope="col" className="border-b border-border py-3 pr-3 font-medium">
                {m['pricing.feature']()}
              </th>
              <th scope="col" className="w-24 border-b border-border py-3 pr-3 font-medium sm:w-48">
                {m['pricing.free_name']()}
              </th>
              <th scope="col" className="w-24 border-b border-border py-3 font-medium sm:w-48">
                {m['pricing.plus_name']()}
              </th>
            </tr>
          </thead>
          <tbody>
            {compareRows(plans).map(([feature, free, plus]) => (
              <tr
                key={feature}
                className="border-b border-border align-top transition-colors duration-(--duration-base) ease-standard hover:bg-hover hover:transition-none"
              >
                <th scope="row" className="py-4 pr-3 font-normal">
                  {feature}
                </th>
                <td className="py-4 pr-3 text-pretty">
                  <Cell value={free} />
                </td>
                <td className="py-4 text-pretty">
                  <Cell value={plus} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section
        aria-labelledby="questions"
        className={cn(
          GRID,
          'grid gap-8 pt-28 sm:pt-40 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16',
        )}
      >
        <Statement id="questions" claim={m['pricing.faq_title']()} className="lg:self-start" />
        <ul className="flex flex-col border-t border-border">
          {FAQ.map(({ q, a }) => (
            <li key={q()} className="border-b border-border">
              <details className="group">
                <summary className="flex min-h-target cursor-pointer list-none items-center justify-between gap-6 py-5 text-title rounded-media focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                  {q()}
                  <PlusIcon
                    aria-hidden
                    className="size-5 shrink-0 text-muted-foreground transition-transform duration-(--duration-base) ease-standard group-open:rotate-45"
                  />
                </summary>
                <p className="max-w-reading pb-6 text-body text-pretty text-muted-foreground">
                  {a()}
                </p>
              </details>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
