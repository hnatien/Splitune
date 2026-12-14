import { z } from 'zod'

// The plans (23-plans-free-and-paid.md). Apart from the billing schemas (billing.ts) because every
// screen reads the plan (`Me`), while only billing pages need those (10 §9 bundle budget).
// `paid_*` is Plus (the first paid plan kept its ids); `ultra_*` is Ultra.
export const PaidPlan = z.enum(['paid_monthly', 'paid_yearly', 'ultra_monthly', 'ultra_yearly'])
export const Plan = z.enum(['free', ...PaidPlan.options])

// What a plan gives (tier) apart from how often it is billed (interval).
export const PaidTier = z.enum(['plus', 'ultra'])
export const Tier = z.enum(['free', ...PaidTier.options])
export const BillingInterval = z.enum(['month', 'year'])

type PlanName = z.infer<typeof Plan>
type PaidPlanName = z.infer<typeof PaidPlan>
type PaidTierName = z.infer<typeof PaidTier>
type Interval = z.infer<typeof BillingInterval>

const PAID_PLANS: Record<PaidPlanName, { tier: PaidTierName; interval: Interval }> = {
  paid_monthly: { tier: 'plus', interval: 'month' },
  paid_yearly: { tier: 'plus', interval: 'year' },
  ultra_monthly: { tier: 'ultra', interval: 'month' },
  ultra_yearly: { tier: 'ultra', interval: 'year' },
}

export function tierOf(plan: PaidPlanName): PaidTierName
export function tierOf(plan: PlanName): z.infer<typeof Tier>
export function tierOf(plan: PlanName): z.infer<typeof Tier> {
  return plan === 'free' ? 'free' : PAID_PLANS[plan].tier
}

export const intervalOf = (plan: PaidPlanName): Interval => PAID_PLANS[plan].interval

export const planFor = (tier: PaidTierName, interval: Interval): PaidPlanName =>
  PaidPlan.options.find(
    (plan) => PAID_PLANS[plan].tier === tier && PAID_PLANS[plan].interval === interval,
  ) as PaidPlanName

// Free < Plus < Ultra: checkout sells only a tier above the current one.
export const tierRank = (plan: PlanName): number => Tier.options.indexOf(tierOf(plan))
