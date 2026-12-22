import { z } from 'zod'
import { BillingInterval, PaidPlan, PaidTier } from './plan.ts'

export const BillingPlan = z.object({
  plan: PaidPlan,
  tier: PaidTier,
  interval: BillingInterval,
  price_minor: z.number().int().nonnegative(), // e.g. 999 = 9.99 in `currency`
  currency: z.string().regex(/^[A-Z]{3}$/),
})

// What each plan includes per period (23 §2; remote-configurable, so never hard-coded in clients).
export const PlanAllowances = z.object({
  welcome: z.number().int().nonnegative(),
  free_lite_per_month: z.number().int().nonnegative(),
  plus_full_per_period: z.number().int().nonnegative(),
  // The fair-use bounds behind "no monthly limit" (23 §7), published wherever that is said.
  plus_lite_fair_use: z.number().int().nonnegative(),
  ultra_fair_use: z.number().int().nonnegative(),
})

export const BillingPlansOutput = z.object({
  provider: z.enum(['mock', 'stripe', 'paddle']),
  plans: z.array(BillingPlan),
  allowances: PlanAllowances,
})

// A same-origin path (no scheme, no `//host`, no backslashes).
const AppPath = z
  .string()
  .max(500)
  .regex(/^\/(?!\/)[^\s\\]*$/)

// return_path: where a cancelled checkout goes back to (default /pricing).
export const CheckoutInput = z.object({ plan: PaidPlan, return_path: AppPath.optional() })

// Normalised provider event posted to /internal/billing/webhook (HMAC-signed). The mock checkout
// and portal pages emit these too, so entitlement code runs unchanged in personal mode. `id` is the
// provider's event id: the handler applies each id once (14 §3 "store raw event id").
const EventId = z.string().min(1).max(200)

const PeriodEvent = z.object({
  id: EventId,
  user_id: z.string().min(1),
  plan: PaidPlan,
  period_start: z.iso.datetime(),
  period_end: z.iso.datetime(),
  cancel_at_period_end: z.boolean(),
  // The lower plan the next renewal starts (23 §7); absent or null = the same plan renews.
  next_plan: PaidPlan.nullable().optional(),
})

export const BillingEvent = z.discriminatedUnion('type', [
  PeriodEvent.extend({ type: z.literal('subscription.activated') }),
  PeriodEvent.extend({ type: z.literal('subscription.renewed') }),
  PeriodEvent.extend({ type: z.literal('subscription.updated') }),
  z.object({
    type: z.enum(['subscription.cancelled', 'subscription.expired', 'payment.failed']),
    id: EventId,
    user_id: z.string().min(1),
    at: z.iso.datetime(),
  }),
  z.object({
    type: z.literal('refund.issued'),
    id: EventId,
    user_id: z.string().min(1),
    amount_minor: z.number().int().positive(),
    currency: z.string().regex(/^[A-Z]{3}$/),
  }),
])

// Mock checkout and portal (25 §2): the pages hold an opaque session from createCheckout /
// createPortal and ask the API to emit the simulated provider's events for it.
export const MockSessionInput = z.object({ session: z.string().min(1).max(2000) })

export const MockSession = z.object({
  kind: z.enum(['checkout', 'portal']),
  // The plan being bought (checkout only).
  plan: PaidPlan.nullable(),
  // Where the page sends the user back to (same-origin path).
  return_url: z.string().min(1),
})

// The checkout page's two buttons: start the plan, or go back without it. No card, no outcomes to
// rehearse (25 §2): a failed payment or a refund reaches the webhook only as a signed event.
export const MockCheckoutOutcome = z.enum(['success', 'cancel'])

export const MockCheckoutInput = MockSessionInput.extend({ outcome: MockCheckoutOutcome })

export const MockCheckoutOutput = z.object({
  outcome: MockCheckoutOutcome,
  // Where to go next: Billing after success, the page checkout started from after cancel.
  url: z.string().min(1),
})

// What Billing and the plans page change through the portal session (14 §4.4). `resume` undoes a
// cancel or a downgrade that hasn't started.
export const MockPortalAction = z.enum(['cancel', 'resume', 'switch', 'downgrade'])

export const MockPortalInput = MockSessionInput.extend({
  action: MockPortalAction,
  // The lower paid plan to move to (downgrade only).
  plan: PaidPlan.optional(),
})

export const MockPortalOutput = z.object({ action: MockPortalAction })

// The account's billing history (27 §3.10): the provider events already applied, newest first, as
// what happened to the plan. No amounts: personal mode charges nothing (25 §2).
export const BillingHistoryKind = z.enum([
  'started',
  'renewed',
  'switched',
  'downgraded',
  'cancelled',
  'resumed',
  'payment_failed',
  'refunded',
  'ended',
])

export const BillingHistoryEntry = z.object({
  id: z.string().min(1),
  kind: BillingHistoryKind,
  at: z.iso.datetime(),
  // The plan the entry is about; null when the event names none (a failed payment, a refund).
  plan: PaidPlan.nullable(),
})

export const BillingHistoryOutput = z.object({ entries: z.array(BillingHistoryEntry) })

// POST /internal/dev/clock (dev/admin only, mock mode): advance the billing clock.
export const DevClockInput = z.object({ advance_days: z.number().int().min(1).max(3660) })
export const DevClockOutput = z.object({ now: z.iso.datetime() })
