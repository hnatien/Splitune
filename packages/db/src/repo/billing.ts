import { BillingEvent, intervalOf, PaidPlan } from '@splitune/contracts'
import { and, asc, eq, inArray, isNull, lte, or, sql } from 'drizzle-orm'
import type { z } from 'zod'
import { type Database, withUser } from '../client.ts'
import { billingEvents, subscriptions } from '../schema/index.ts'
import type { Subscription } from './users.ts'

type Event = z.infer<typeof BillingEvent>
type PaidPlanName = z.infer<typeof PaidPlan>

export interface BillingHistoryEntry {
  id: string
  kind:
    | 'started'
    | 'renewed'
    | 'switched'
    | 'downgraded'
    | 'cancelled'
    | 'resumed'
    | 'payment_failed'
    | 'refunded'
    | 'ended'
  at: string
  plan: PaidPlanName | null
}

// Entries Settings → Billing shows at most (27 §3.10).
const HISTORY_LIMIT = 24

/**
 * The applied events as what happened to the plan, newest first. An update is a switch, a downgrade
 * to come, a cancel or a resume by what it changed against the event before it; one that changed nothing is left out.
 * Dates come from the event where it has one (the billing clock), else from when it was applied.
 */
export function historyOf(
  rows: { id: string; type: string; payload: Record<string, unknown>; receivedAt: Date }[],
): BillingHistoryEntry[] {
  const entries: BillingHistoryEntry[] = []
  let plan: PaidPlanName | null = null
  let cancelling = false
  let next: PaidPlanName | null = null
  for (const row of rows) {
    const parsed = BillingEvent.safeParse(row.payload)
    if (!parsed.success) continue
    const event = parsed.data
    const received = row.receivedAt.toISOString()
    const push = (kind: BillingHistoryEntry['kind'], at: string, about = plan) =>
      entries.push({ id: row.id, kind, at, plan: about })
    switch (event.type) {
      case 'subscription.activated':
      case 'subscription.renewed': {
        const kind =
          event.type === 'subscription.activated'
            ? 'started'
            : plan !== null && event.plan !== plan
              ? 'switched'
              : 'renewed'
        plan = event.plan
        cancelling = event.cancel_at_period_end
        next = event.next_plan ?? null
        push(kind, event.period_start)
        break
      }
      case 'subscription.updated': {
        const to = event.next_plan ?? null
        const kind =
          plan !== null && event.plan !== plan
            ? 'switched'
            : event.cancel_at_period_end && !cancelling
              ? 'cancelled'
              : to !== null && to !== next
                ? 'downgraded'
                : !event.cancel_at_period_end && (cancelling || next !== null) && to === null
                  ? 'resumed'
                  : undefined
        plan = event.plan
        cancelling = event.cancel_at_period_end
        next = to
        if (kind) push(kind, received, kind === 'downgraded' ? to : plan)
        break
      }
      case 'payment.failed':
        push('payment_failed', event.at)
        break
      case 'refund.issued':
        push('refunded', received)
        break
      case 'subscription.cancelled':
      case 'subscription.expired':
        push('ended', event.at)
        cancelling = false
        next = null
        break
    }
  }
  return entries.reverse().slice(0, HISTORY_LIMIT)
}

export interface AppliedBillingEvent {
  // false: this event id was applied before (the webhook is idempotent).
  applied: boolean
  before: Subscription | undefined
  after: Subscription | undefined
}

// Statuses with a period still running: renewals, expiry and reminders apply to these.
const LIVE_STATUSES = ['active', 'trialing', 'past_due'] as const
const YEARLY_PLANS = PaidPlan.options.filter((plan) => intervalOf(plan) === 'year')

// The subscriptions cache (14 §3: the provider is the source of truth; its normalised webhook
// events are the only writer).
export function billingRepo(db: Database) {
  return {
    subscription: (userId: string) =>
      withUser(db, userId, async (tx) => {
        const [row] = await tx.select().from(subscriptions).where(eq(subscriptions.userId, userId))
        return row
      }),

    // Records the event id and applies the event to the user's subscription in one transaction.
    applyEvent: (userId: string, provider: string, event: Event) =>
      withUser(db, userId, async (tx): Promise<AppliedBillingEvent> => {
        const [recorded] = await tx
          .insert(billingEvents)
          .values({ id: event.id, provider, type: event.type, userId, payload: event })
          .onConflictDoNothing()
          .returning({ id: billingEvents.id })
        const [before] = await tx
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.userId, userId))
          .for('update')
        if (!recorded) return { applied: false, before, after: before }
        const updatedAt = new Date()
        let after = before
        switch (event.type) {
          case 'subscription.activated':
          case 'subscription.renewed':
          case 'subscription.updated': {
            const period = {
              plan: event.plan,
              currentPeriodStart: new Date(event.period_start),
              currentPeriodEnd: new Date(event.period_end),
              cancelAtPeriodEnd: event.cancel_at_period_end,
              nextPlan: event.next_plan ?? null,
              updatedAt,
            }
            // An update keeps the status (e.g. past due); activation and renewal mean paid.
            const status =
              event.type === 'subscription.updated' && before ? before.status : 'active'
            ;[after] = await tx
              .insert(subscriptions)
              .values({ userId, provider, status, ...period })
              .onConflictDoUpdate({
                target: subscriptions.userId,
                set: { provider, status, ...period },
              })
              .returning()
            break
          }
          case 'subscription.cancelled':
          case 'subscription.expired':
          case 'payment.failed': {
            if (!before) break
            const status = {
              'subscription.cancelled': 'cancelled',
              'subscription.expired': 'expired',
              'payment.failed': 'past_due',
            } as const
            ;[after] = await tx
              .update(subscriptions)
              .set({
                status: status[event.type],
                // A plan that ended has no renewal for a downgrade to start at.
                ...(event.type === 'payment.failed' ? {} : { nextPlan: null }),
                updatedAt,
              })
              .where(eq(subscriptions.userId, userId))
              .returning()
            break
          }
          case 'refund.issued':
            break
        }
        return { applied: true, before, after }
      }),

    // What happened to the plan, newest first (Settings → Billing's history).
    history: (userId: string) =>
      withUser(db, userId, async (tx) =>
        historyOf(
          await tx
            .select({
              id: billingEvents.id,
              type: billingEvents.type,
              payload: billingEvents.payload,
              receivedAt: billingEvents.receivedAt,
            })
            .from(billingEvents)
            .where(eq(billingEvents.userId, userId))
            .orderBy(asc(billingEvents.receivedAt), asc(billingEvents.id)),
        ),
      ),

    hasEvent: (userId: string, eventId: string) =>
      withUser(db, userId, async (tx) => {
        const [row] = await tx
          .select({ id: billingEvents.id })
          .from(billingEvents)
          .where(and(eq(billingEvents.userId, userId), eq(billingEvents.id, eventId)))
        return row !== undefined
      }),

    // When the user first became a subscriber (the period start of the earliest activation).
    firstActivation: (userId: string) =>
      withUser(db, userId, async (tx) => {
        const [row] = await tx
          .select({ at: sql<string | null>`min(${billingEvents.payload} ->> 'period_start')` })
          .from(billingEvents)
          .where(
            and(eq(billingEvents.userId, userId), eq(billingEvents.type, 'subscription.activated')),
          )
        return row?.at ? new Date(row.at) : undefined
      }),

    // Once per renewal: true when this call marked the reminder for `periodEnd` as sent.
    markRenewalReminded: (userId: string, periodEnd: Date) =>
      withUser(db, userId, async (tx) => {
        const rows = await tx
          .update(subscriptions)
          .set({ renewalReminderFor: periodEnd })
          .where(
            and(
              eq(subscriptions.userId, userId),
              eq(subscriptions.currentPeriodEnd, periodEnd),
              or(
                isNull(subscriptions.renewalReminderFor),
                sql`${subscriptions.renewalReminderFor} <> ${periodEnd}`,
              ),
            ),
          )
          .returning({ userId: subscriptions.userId })
        return rows.length === 1
      }),
  }
}

// Subscriptions the billing provider has to act on at `now` across all users: a period that has
// ended (renew or expire) or a yearly renewal within `remindFrom` (14 §4.3). Runs as the table
// owner, like the queue's system-wide reads; the mock provider uses it to play the provider's part.
export async function dueSubscriptions(
  db: Database,
  { now, remindFrom, userId }: { now: Date; remindFrom: Date; userId?: string },
): Promise<Subscription[]> {
  return db
    .select()
    .from(subscriptions)
    .where(
      and(
        userId === undefined ? undefined : eq(subscriptions.userId, userId),
        inArray(subscriptions.status, [...LIVE_STATUSES]),
        or(
          lte(subscriptions.currentPeriodEnd, now),
          and(
            // What renews, not what runs now: a downgrade can change the interval.
            inArray(sql`coalesce(${subscriptions.nextPlan}, ${subscriptions.plan})`, YEARLY_PLANS),
            eq(subscriptions.cancelAtPeriodEnd, false),
            lte(subscriptions.currentPeriodEnd, remindFrom),
            or(
              isNull(subscriptions.renewalReminderFor),
              sql`${subscriptions.renewalReminderFor} <> ${subscriptions.currentPeriodEnd}`,
            ),
          ),
        ),
      ),
    )
}
