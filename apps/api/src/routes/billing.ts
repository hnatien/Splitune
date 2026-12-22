import { intervalOf, type MockSession, PaidPlan, tierOf, tierRank } from '@splitune/contracts'
import type { z } from 'zod'
import { type MockSessionData, MockSessionInvalid } from '../billing/mock.ts'
import { limitsFrom, planOf } from '../entitlements.ts'
import { apiError } from '../errors.ts'
import { type ApiDeps, authed, pub } from '../procedures.ts'

// Billing (04 "Billing", 14 §3): plans and prices, checkout and portal links from the provider, the
// account's history, and the mock checkout's and Settings → Billing's actions (25 §2). Entitlements
// change only through the webhook.

const SUCCESS_PATH = '/settings/billing?checkout=success'
const BILLING_PATH = '/settings/billing'

function sessionOf(deps: ApiDeps, token: string, userId: string): MockSessionData {
  try {
    return deps.billing.provider.session(token, userId)
  } catch (error) {
    if (error instanceof MockSessionInvalid) {
      throw apiError('not_found', { details: { reason: 'billing_session_invalid' } })
    }
    throw error
  }
}

const toSession = (session: MockSessionData): z.infer<typeof MockSession> => ({
  kind: session.kind,
  plan: session.plan,
  return_url: session.returnUrl,
})

export const billing = {
  plans: pub.billing.plans.handler(async ({ context }) => {
    const { billing } = context.deps.config
    const limits = limitsFrom(await context.deps.repos.flags.list())
    return {
      provider: billing.provider,
      plans: PaidPlan.options.map((plan) => ({
        plan,
        tier: tierOf(plan),
        interval: intervalOf(plan),
        price_minor: billing.priceMinor[plan],
        currency: billing.currency,
      })),
      allowances: {
        welcome: limits.welcomeLifetime,
        free_lite_per_month: limits.freeLitePerPeriod,
        plus_full_per_period: limits.plusFullPerPeriod,
        plus_lite_fair_use: limits.plusLiteFairUse,
        ultra_fair_use: limits.ultraFairUse,
      },
    }
  }),

  checkout: authed.billing.checkout.handler(async ({ context, input }) => {
    const { deps, userId } = context
    // Checkout sells a tier above the current one: Free buys Plus or Ultra, Plus buys Ultra (a new
    // period starts at once). Other changes go through the portal.
    const subscription = await deps.repos.billing.subscription(userId)
    if (tierRank(planOf(subscription, deps.billing.clock.now())) >= tierRank(input.plan)) {
      throw apiError('conflict', {
        message: 'Already on this plan.',
        details: { reason: 'already_subscribed' },
      })
    }
    return deps.billing.provider.createCheckout({
      userId,
      plan: input.plan,
      successUrl: SUCCESS_PATH,
      cancelUrl: input.return_path ?? '/pricing',
    })
  }),

  portal: authed.billing.portal.handler(async ({ context }) => {
    const { deps, userId } = context
    if (!(await deps.repos.billing.subscription(userId))) throw apiError('not_found')
    return deps.billing.provider.createPortal({ userId, returnUrl: BILLING_PATH })
  }),

  history: authed.billing.history.handler(async ({ context }) => ({
    entries: await context.deps.repos.billing.history(context.userId),
  })),

  mockSession: authed.billing.mockSession.handler(({ context, input }) =>
    toSession(sessionOf(context.deps, input.session, context.userId)),
  ),

  mockCheckout: authed.billing.mockCheckout.handler(async ({ context, input }) => {
    const { deps, userId } = context
    const session = sessionOf(deps, input.session, userId)
    if (session.kind !== 'checkout') throw apiError('not_found')
    switch (input.outcome) {
      case 'success': {
        const event = deps.billing.provider.checkout(input.session, session)
        // The same session again activates nothing new; another one can't buy the tier twice.
        const subscription = await deps.repos.billing.subscription(userId)
        if (
          session.plan !== null &&
          tierRank(planOf(subscription, deps.billing.clock.now())) >= tierRank(session.plan) &&
          !(await deps.repos.billing.hasEvent(userId, event.id))
        ) {
          throw apiError('conflict', {
            message: 'Already on this plan.',
            details: { reason: 'already_subscribed' },
          })
        }
        await deps.billing.emit(event)
        return { outcome: input.outcome, url: session.returnUrl }
      }
      case 'cancel':
        return { outcome: input.outcome, url: session.cancelUrl ?? '/pricing' }
    }
  }),

  mockPortal: authed.billing.mockPortal.handler(async ({ context, input }) => {
    const { deps, userId } = context
    const session = sessionOf(deps, input.session, userId)
    if (session.kind !== 'portal') throw apiError('not_found')
    const subscription = await deps.repos.billing.subscription(userId)
    const live = planOf(subscription, deps.billing.clock.now()) !== 'free'
    const pointless =
      (input.action === 'cancel' && subscription?.cancelAtPeriodEnd) ||
      (input.action === 'resume' && !subscription?.cancelAtPeriodEnd && !subscription?.nextPlan) ||
      (input.action === 'switch' && subscription?.nextPlan) ||
      // Only to a lower paid tier, once, and only when a renewal is coming (past due ends instead).
      (input.action === 'downgrade' &&
        (!input.plan ||
          !subscription ||
          tierRank(input.plan) >= tierRank(subscription.plan) ||
          subscription.nextPlan === input.plan ||
          subscription.status === 'past_due'))
    if (!subscription || !live || pointless) {
      throw apiError('conflict', { details: { reason: 'subscription_state' } })
    }
    await deps.billing.emit(
      deps.billing.provider.portal(session, input.action, subscription, input.plan),
    )
    return { action: input.action }
  }),
}
