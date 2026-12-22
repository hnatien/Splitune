import { createTanstackQueryUtils } from '@orpc/tanstack-query'
import {
  type BillingInterval,
  type BillingPlan,
  billingContract,
  type MockPortalAction,
  type PaidPlan,
  type PaidTier,
  type PaywallTrigger,
  tierOf,
} from '@splitune/contracts'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import type { z } from 'zod'
import { analytics } from '@/lib/analytics'
import { clientFor } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { m } from '@/lib/i18n'
import { reloadMe } from '@/lib/reload-me'
import type { MeData } from '@/lib/session'
import { ChoiceRow, ChoiceRowGroup } from '@/ui/choice-row'
import { formatPrice } from './price'

// Plans as the provider prices them (14 §3: never hard-coded in the client), and the way into
// checkout from every point of action (23 §5). Billing has its own client (contracts
// `billingContract`), loaded by the pricing and billing pages only.

export const billingClient = clientFor(billingContract)
export const billingOrpc = createTanstackQueryUtils(billingClient)
export const plansQuery = billingOrpc.billing.plans.queryOptions({ staleTime: 10 * 60_000 })

export type PaidPlanName = z.infer<typeof PaidPlan>
export type PaidTierName = z.infer<typeof PaidTier>
export type Interval = z.infer<typeof BillingInterval>
export type Plan = z.infer<typeof BillingPlan>
export type Trigger = z.infer<typeof PaywallTrigger>

// No pre-selected annual plan (23 §5): monthly is where every choice starts.
export const DEFAULT_INTERVAL: Interval = 'month'

const PLAN_NAMES: Record<PaidPlanName, () => string> = {
  paid_monthly: () => m['billing.plan_monthly'](),
  paid_yearly: () => m['billing.plan_yearly'](),
  ultra_monthly: () => m['billing.plan_ultra_monthly'](),
  ultra_yearly: () => m['billing.plan_ultra_yearly'](),
}

/** "Splitune Plus, monthly": the plan as a subscription names it. */
export const planName = (plan: PaidPlanName) => PLAN_NAMES[plan]()

/** "Plus" or "Ultra": the plan as a sentence or a button names it. */
export const tierName = (tier: PaidTierName) =>
  tier === 'ultra' ? m['pricing.ultra_name']() : m['pricing.plus_name']()

/** Free, Plus or Ultra, whichever the account is on now. */
export const tierOfMe = (me: MeData | null | undefined) => tierOf(me?.plan ?? 'free')

/** The plan above the account's own, which an upgrade sheet sells; none above Ultra. */
export function nextTier(me: MeData | null | undefined): PaidTierName | undefined {
  const tier = tierOfMe(me)
  return tier === 'free' ? 'plus' : tier === 'plus' ? 'ultra' : undefined
}

/** "See Plus" / "See Ultra": the button that opens the upgrade sheet for `tier`. */
export const seeTier = (tier: PaidTierName) =>
  tier === 'ultra' ? m['plan.see_ultra']() : m['plan.see_plus']()

/** The monthly and yearly plans of `tier`, from the plans the provider prices. */
export const plansOf = (plans: Plan[], tier: PaidTierName) => plans.filter((p) => p.tier === tier)

export const planPrice = (plan: Plan) => {
  const price = formatPrice(plan.price_minor, plan.currency)
  return plan.interval === 'year'
    ? m['plan.price_year']({ price })
    : m['plan.price_month']({ price })
}

/** The mock checkout link for `plan`; a cancelled checkout comes back to `returnPath`. */
export async function checkoutUrl(plan: PaidPlanName, trigger: Trigger, returnPath: string) {
  analytics.track('upgrade_clicked', { trigger, plan })
  const { url } = await billingClient.billing.checkout({ plan, return_path: returnPath })
  return url
}

/** Reloads the plan and allowances everywhere (route context and queries) after a change. */
export function useRefreshMe() {
  const queryClient = useQueryClient()
  const router = useRouter()
  return async () => {
    await reloadMe(queryClient)
    await router.invalidate()
  }
}

export type PortalAction = z.infer<typeof MockPortalAction>

/** The mock portal's session from its link (the portal page and one-tap cancel in Settings). */
export const sessionOf = (url: string) =>
  new URL(url, 'http://splitune.internal').searchParams.get('session') ?? ''

/**
 * One portal action without visiting the portal (14 §4.4): `plan` is the one a downgrade moves to.
 */
export async function portalAction(action: PortalAction, plan?: PaidPlanName) {
  const { url } = await billingClient.billing.portal()
  await billingClient.billing.mockPortal({ session: sessionOf(url), action, plan })
}

/**
 * "Renews on 5 Nov" / "Ends on 5 Nov" for a live paid subscription; `timeZone` as formatDate's
 * for server-rendered pages.
 */
export function periodLine(me: MeData, timeZone?: string): string | undefined {
  const subscription = me.subscription
  if (me.plan === 'free' || !subscription?.current_period_end) return undefined
  const date = formatDate(new Date(subscription.current_period_end), undefined, timeZone)
  return subscription.cancel_at_period_end || subscription.next_plan
    ? m['billing.ends_on']({ date })
    : m['billing.renews_on']({ date })
}

/**
 * One tier's monthly and yearly plans as equal choice rows, monthly chosen (23 §5: no pre-selected
 * annual): the interval and its price, the chosen row marked by the ink edge and a check (s47
 * direction §4).
 */
export function PlanChoice({
  plans,
  value,
  onChange,
  className,
}: {
  plans: Plan[]
  value: Interval
  onChange: (interval: Interval) => void
  className?: string
}) {
  return (
    <ChoiceRowGroup
      aria-label={m['plan.interval']()}
      value={value}
      onValueChange={(next) => onChange(next as Interval)}
      className={className}
    >
      {plans.map((p) => (
        <ChoiceRow
          key={p.plan}
          value={p.interval}
          label={p.interval === 'year' ? m['plan.yearly']() : m['plan.monthly']()}
          description={<span className="tabular-nums">{planPrice(p)}</span>}
        />
      ))}
    </ChoiceRowGroup>
  )
}
