import { intervalOf, planFor, tierOf } from '@splitune/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { CheckIcon } from 'lucide-react'
import type * as React from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import { analytics } from '@/lib/analytics'
import { formatDate } from '@/lib/format'
import { m } from '@/lib/i18n'
import { type MeData, meQuery } from '@/lib/session'
import { useHydrated } from '@/lib/use-hydrated'
import { useOnline } from '@/lib/use-online'
import { Button, buttonVariants } from '@/ui/button'
import { Skeleton } from '@/ui/skeleton'
import { Status } from '@/ui/status'
import { InlineError, type StatusTone } from '@/ui/status-message'
import {
  fairUseOf,
  IntervalSwitch,
  type Plans,
  perOf,
  planPoints,
  priceOf,
  TIER_NAME,
  type Tier,
} from './plan-parts'
import {
  billingOrpc,
  checkoutUrl,
  DEFAULT_INTERVAL,
  type Interval,
  type PaidTierName,
  type PortalAction,
  planName,
  plansQuery,
  portalAction,
  tierOfMe,
  useRefreshMe,
} from './plans'
import { TierMark } from './tier-mark'

// The plans page (27 §3.10): Plus and Ultra side by side, each with the one thing the account can do
// with it. Down to Free is Billing's Cancel. Up goes through checkout and starts today; down starts when the paid period ends
// (23 §7), happens here, and Keep undoes it until then. From 768 px the spacing is tight so that the
// whole page stands in a desktop window without scrolling.

const RETURN_PATH = '/plans?checkout=cancelled'
const RANK = { free: 0, plus: 1, ultra: 2 } as const
const TIERS = ['plus', 'ultra'] as const
const BELOW = { plus: 'free', ultra: 'plus' } as const
const LEAD: Record<PaidTierName, () => string> = {
  plus: () => m['pricing.plus_lead'](),
  ultra: () => m['pricing.ultra_lead'](),
}

type Outcome = { tone: StatusTone; text: string }

function Card({
  tier,
  plans,
  interval,
  status,
  action,
  note,
}: {
  tier: PaidTierName
  plans: Plans
  interval: Interval
  status?: string | undefined
  action: React.ReactNode
  note?: string | undefined
}) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-col gap-5 rounded-tile bg-panel p-5 sm:row-span-4 sm:grid sm:grid-rows-subgrid lg:p-6"
    >
      <div className="flex flex-col gap-3">
        <TierMark tier={tier} />
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 id={id} className="text-title">
              {TIER_NAME[tier]()}
            </h2>
            {status && <Status kind="ready">{status}</Status>}
          </div>
          <p className="text-body-sm text-pretty text-muted-foreground">{LEAD[tier]()}</p>
        </div>
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-scene tabular-nums">{priceOf(plans, tier, interval)}</span>
        <span className="text-body-sm text-muted-foreground">{perOf(interval)}</span>
      </p>
      <div className="flex flex-col gap-2">
        {action}
        {note && <p className="text-body-sm text-pretty text-muted-foreground">{note}</p>}
      </div>
      <div className="flex flex-col gap-3 border-t border-border-strong pt-5">
        <p className="text-label">
          {m['pricing.everything_in']({ plan: TIER_NAME[BELOW[tier]]() })}
        </p>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {planPoints(plans, tier).map((point) => (
            <li key={point} className="flex items-start gap-2.5 text-body-sm">
              <CheckIcon aria-hidden strokeWidth={1.8} className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 text-pretty">{point}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function PlansPage({ me, checkout }: { me: MeData; checkout?: 'cancelled' | undefined }) {
  const current = useQuery({ ...meQuery, initialData: me }).data ?? me
  const plans = useQuery(plansQuery)
  const queryClient = useQueryClient()
  const refreshMe = useRefreshMe()
  const navigate = useNavigate()
  const online = useOnline()
  // Server-rendered: dates in UTC until hydrated (formatDate).
  const zone = useHydrated() ? undefined : 'UTC'
  const mine = tierOfMe(current)
  const subscription = mine === 'free' ? null : current.subscription
  const own = subscription ? intervalOf(subscription.plan) : undefined
  const [interval, chooseInterval] = useState<Interval>(own ?? DEFAULT_INTERVAL)
  const [pending, setPending] = useState<PaidTierName | undefined>()
  const [outcome, setOutcome] = useState<Outcome | undefined>()
  const outcomeLine = useRef<HTMLDivElement>(null)
  const offlineLine = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (outcome) outcomeLine.current?.focus()
  }, [outcome])
  const sells = mine !== 'ultra'
  useEffect(() => {
    if (sells) analytics.track('paywall_viewed', { trigger: 'settings' })
  }, [sells])

  const rank = RANK[mine]
  const date = subscription?.current_period_end
    ? formatDate(new Date(subscription.current_period_end), undefined, zone)
    : ''
  // The plan that starts when this period ends, when it isn't this one again.
  const coming: Tier | undefined = subscription?.cancel_at_period_end
    ? 'free'
    : subscription?.next_plan
      ? tierOf(subscription.next_plan)
      : undefined
  const pastDue = subscription?.status === 'past_due'

  const attempt = async (tier: PaidTierName, work: () => Promise<Outcome | undefined>) => {
    setPending(tier)
    setOutcome(undefined)
    try {
      setOutcome(await work())
    } catch {
      // Offline already has its standing line; focus that instead of repeating it.
      if (navigator.onLine) setOutcome({ tone: 'error', text: m['billing.action_failed']() })
      else offlineLine.current?.focus()
    } finally {
      setPending(undefined)
    }
  }
  const buy = (tier: PaidTierName) =>
    attempt(tier, async () => {
      await navigate({ href: await checkoutUrl(planFor(tier, interval), 'settings', RETURN_PATH) })
      return undefined
    })
  const change = (tier: PaidTierName, action: PortalAction, text: string) =>
    attempt(tier, async () => {
      await portalAction(action, action === 'downgrade' ? planFor(tier, interval) : undefined)
      await Promise.all([
        refreshMe(),
        queryClient.invalidateQueries({ queryKey: billingOrpc.billing.history.key() }),
      ])
      return { tone: 'success', text }
    })

  const button = (
    tier: PaidTierName,
    label: string,
    onClick: () => void,
    variant: 'primary' | 'outline' = 'outline',
  ) => (
    <Button
      variant={variant}
      block
      loading={pending === tier}
      disabled={pending !== undefined}
      onClick={onClick}
    >
      {label}
    </Button>
  )
  const words = (text: string) => (
    <p className="flex min-h-target items-center text-body-sm text-pretty text-muted-foreground">
      {text}
    </p>
  )

  /** The one thing this account can do with `tier`, and what follows from it. */
  const offer = (tier: PaidTierName): { action: React.ReactNode; note?: string | undefined } => {
    const name = TIER_NAME[tier]()
    const plan = TIER_NAME[mine]()
    const at = RANK[tier]
    if (at === rank) {
      if (coming) {
        return {
          action: button(
            tier,
            m['plan.keep']({ plan: name }),
            () => void change(tier, 'resume', m['plan.kept']({ plan: name, date })),
            'primary',
          ),
          note: m['billing.ends_on']({ date }),
        }
      }
      if (own && own !== interval && !pastDue) {
        const next = planName(planFor(tier, interval))
        return {
          action: button(
            tier,
            interval === 'year' ? m['billing.switch_yearly']() : m['billing.switch_monthly'](),
            () => void change(tier, 'switch', m['billing.switched']({ plan: next, date })),
          ),
          note: m['billing.switch_hint_no_price']({ date }),
        }
      }
      return {
        action: words(pastDue ? m['billing.status_failed']() : m['billing.renews_on']({ date })),
      }
    }
    if (at > rank) {
      return {
        action: button(
          tier,
          tier === 'ultra' ? m['pricing.ultra_cta']() : m['pricing.plus_cta'](),
          () => void buy(tier),
          // The next plan up leads (23 §7), unless keeping the current one does.
          at === rank + 1 && !coming ? 'primary' : 'outline',
        ),
        note: mine === 'plus' ? m['billing.upgrade_note']() : m['plan.cancel_anytime'](),
      }
    }
    if (tier === coming) return { action: words(m['plan.starts_on']({ date })) }
    // Past due, the period may end without a renewal for Plus to start at.
    if (pastDue) return { action: words(m['plan.down_past_due']()) }
    return {
      action: button(
        tier,
        m['plan.downgrade']({ plan: name }),
        () => void change(tier, 'downgrade', m['plan.downgraded']({ plan, date, next: name })),
      ),
      note: m['plan.downgrade_note']({ plan, date }),
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-200 flex-col gap-8 pt-4 md:gap-5 md:pt-0">
      <div className="flex flex-col items-center gap-6 text-center md:gap-4">
        <h1 className="text-display">{m['plan.plans_title']()}</h1>
        {plans.data && <IntervalSwitch value={interval} onChange={chooseInterval} />}
      </div>
      {(outcome || checkout || !online) && (
        <div className="flex flex-col gap-1">
          {!online && (
            <div ref={offlineLine} tabIndex={-1} className="rounded-field">
              <InlineError tone="warning" title={m['billing.offline']()} />
            </div>
          )}
          {outcome ? (
            <div ref={outcomeLine} tabIndex={-1} className="rounded-field">
              <InlineError tone={outcome.tone} title={outcome.text} />
            </div>
          ) : checkout ? (
            <InlineError tone="info" title={m['billing.checkout_cancelled']()} />
          ) : null}
        </div>
      )}
      {plans.data ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {TIERS.map((tier) => (
            <Card
              key={tier}
              tier={tier}
              plans={plans.data}
              interval={interval}
              status={tier === mine ? m['billing.current_plan']() : undefined}
              {...offer(tier)}
            />
          ))}
        </div>
      ) : plans.isError ? (
        <InlineError
          title={m['plan.prices_failed']()}
          actions={
            <Button variant="outline" onClick={() => void plans.refetch()}>
              {m['common.try_again']()}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2" aria-hidden>
          {TIERS.map((tier) => (
            <Skeleton key={tier} className="h-96 rounded-tile" />
          ))}
        </div>
      )}
      <div className="flex flex-col items-center gap-1 text-center text-body-sm text-pretty text-muted-foreground">
        {plans.data && <p>{fairUseOf(plans.data)}</p>}
        <p>{m['billing.no_charge']()}</p>
        <Link to="/pricing" className={buttonVariants({ variant: 'quiet', size: 'sm' })}>
          {m['plan.compare_all']()}
        </Link>
      </div>
    </div>
  )
}
