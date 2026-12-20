import { intervalOf } from '@splitune/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { formatDate } from '@/lib/format'
import { m } from '@/lib/i18n'
import { type MeData, meQuery } from '@/lib/session'
import { useHydrated } from '@/lib/use-hydrated'
import { useOnline } from '@/lib/use-online'
import { Button } from '@/ui/button'
import { Skeleton } from '@/ui/skeleton'
import { Status } from '@/ui/status'
import { InlineError, type StatusTone } from '@/ui/status-message'
import { SettingRows, SettingSection, SettingsPage } from '../settings/setting-row'
import {
  billingOrpc,
  type PaidPlanName,
  type Plan,
  type PortalAction,
  planName,
  planPrice,
  plansQuery,
  portalAction,
  tierName,
  tierOfMe,
  useRefreshMe,
} from './plans'
import { TierMark } from './tier-mark'
import { UpgradeSheet } from './upgrade-sheet'

// Settings → Billing (27 §3.9, §3.10): the plan first (its mark, name, what it includes and what
// happens next, with the one action this state is for), the line that no card is charged, then
// changing the plan (the interval, the tier above), the history of what happened to it, and
// cancelling last and quiet (14 §4.4: one tap, never a retention maze). The mock portal's actions
// happen here; checkout returns here. Usage owns the figures; this page links to none of them.

// A checkout cancelled from Settings comes back here to say so.
export const CANCELLED_PATH = '/settings/billing?checkout=cancelled'

// History rows shown before "Show all".
const HISTORY_SHOWN = 5

type Outcome = { tone: StatusTone; text: string }
type HistoryEntry = { id: string; kind: string; at: string; plan: PaidPlanName | null }

const dateOf = (iso: string | null | undefined, timeZone?: string) =>
  iso ? formatDate(new Date(iso), undefined, timeZone) : ''

/** The state the page is in, from the cached subscription and the latest history entry. */
export function billingState(me: MeData, latest?: HistoryEntry) {
  const subscription = me.plan !== 'free' ? me.subscription : null
  if (!subscription) return 'free' as const
  if (subscription.status === 'past_due') return 'past_due' as const
  if (subscription.cancel_at_period_end) return 'cancelling' as const
  if (latest?.kind === 'refunded') return 'refunded' as const
  return 'active' as const
}

function includes(me: MeData) {
  const tier = tierOfMe(me)
  if (tier === 'ultra') return m['billing.includes_ultra']()
  if (tier === 'plus') return m['billing.includes_plus']({ limit: String(me.usage.full.cap ?? 0) })
  return m['billing.includes_free']({ lite: String(me.usage.lite.cap ?? 0) })
}

function historyText(entry: HistoryEntry) {
  const plan = entry.plan ? planName(entry.plan) : ''
  switch (entry.kind) {
    case 'started':
      return m['billing.history_started']({ plan })
    case 'renewed':
      return m['billing.history_renewed']({ plan })
    case 'switched':
      return m['billing.history_switched']({ plan })
    case 'cancelled':
      return m['billing.history_cancelled']({ plan })
    case 'resumed':
      return m['billing.history_resumed']({ plan })
    case 'payment_failed':
      return m['billing.history_payment_failed']()
    case 'refunded':
      return m['billing.history_refunded']()
    default:
      return m['billing.history_ended']()
  }
}

export function BillingSettings({
  me,
  checkout,
}: {
  me: MeData
  checkout?: 'success' | 'cancelled' | undefined
}) {
  const current = useQuery({ ...meQuery, initialData: me }).data ?? me
  const plans = useQuery(plansQuery)
  const subscription = current.plan !== 'free' ? current.subscription : null
  // Free accounts that never paid have nothing to list; a lapsed one still has its history.
  const historyOn = current.subscription !== null
  const history = useQuery({ ...billingOrpc.billing.history.queryOptions(), enabled: historyOn })
  const queryClient = useQueryClient()
  const refreshMe = useRefreshMe()
  const online = useOnline()
  // Server-rendered: dates in UTC until hydrated (formatDate).
  const zone = useHydrated() ? undefined : 'UTC'
  const [upgrading, setUpgrading] = useState<'plus' | 'ultra' | undefined>()
  const [pending, setPending] = useState<PortalAction | undefined>()
  const [outcome, setOutcome] = useState<Outcome | undefined>()
  const [showAll, setShowAll] = useState(false)
  const outcomeLine = useRef<HTMLDivElement>(null)
  const offlineLine = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (outcome) outcomeLine.current?.focus()
  }, [outcome])

  const entries = history.data?.entries ?? []
  const state = billingState(current, entries[0])
  const tier = tierOfMe(current)
  const plan = tier === 'free' ? '' : tierName(tier)
  const end = dateOf(subscription?.current_period_end, zone)
  const own: Plan | undefined = plans.data?.plans.find((p) => p.plan === subscription?.plan)
  const other: Plan | undefined = subscription
    ? plans.data?.plans.find((p) => p.tier === tier && p.interval !== intervalOf(subscription.plan))
    : undefined

  const run = async (action: PortalAction) => {
    setPending(action)
    setOutcome(undefined)
    try {
      await portalAction(action)
      await Promise.all([
        refreshMe(),
        queryClient.invalidateQueries({ queryKey: billingOrpc.billing.history.key() }),
      ])
      const fresh = queryClient.getQueryData(meQuery.queryKey) ?? current
      const date = dateOf(fresh.subscription?.current_period_end)
      setOutcome(
        action === 'cancel'
          ? { tone: 'info', text: m['billing.cancelled']({ plan, date }) }
          : action === 'resume'
            ? { tone: 'success', text: m['billing.resumed']({ plan, date }) }
            : {
                tone: 'success',
                text: m['billing.switched']({
                  plan: planName(fresh.subscription?.plan ?? 'paid_monthly'),
                  date,
                }),
              },
      )
    } catch {
      // Offline already has its standing line above the page; focus that instead of repeating it.
      if (navigator.onLine) setOutcome({ tone: 'error', text: m['billing.action_failed']() })
      else offlineLine.current?.focus()
    } finally {
      setPending(undefined)
    }
  }
  const busy = pending !== undefined

  // The renewal line: what happens next, and its price when the prices have loaded.
  const next =
    state === 'free'
      ? current.usage.welcome_available
        ? m['billing.welcome_unused']()
        : m['billing.welcome_used']()
      : state === 'cancelling'
        ? m['billing.cancelled_at_period_end']({ plan, date: end })
        : state === 'past_due'
          ? m['billing.past_due_line']({ plan, date: end })
          : own
            ? m['billing.renews_price']({ date: end, price: planPrice(own) })
            : m['billing.renews_on']({ date: end })

  // Past due: the next renewal may not happen (the plan ends instead), so no switch is offered.
  const switchable = state !== 'past_due'
  const shown = showAll ? entries : entries.slice(0, HISTORY_SHOWN)
  const live = state !== 'free'

  return (
    <SettingsPage title={m['settings.billing']()}>
      {(outcome || checkout || !online) && (
        <div className="-mb-4 flex flex-col gap-1">
          {!online && (
            <div ref={offlineLine} tabIndex={-1} className="rounded-field">
              <InlineError tone="warning" title={m['billing.offline']()} />
            </div>
          )}
          {outcome ? (
            <div ref={outcomeLine} tabIndex={-1} className="rounded-field">
              <InlineError tone={outcome.tone} title={outcome.text} />
            </div>
          ) : checkout === 'success' && live ? (
            <InlineError
              tone="success"
              title={tier === 'ultra' ? m['billing.success_ultra']() : m['billing.success']()}
            />
          ) : checkout === 'cancelled' ? (
            <InlineError tone="info" title={m['billing.checkout_cancelled']()} />
          ) : null}
        </div>
      )}

      {/* The plan: the answer to "what am I on", with this state's one action beside it. */}
      <section aria-labelledby="plan-title" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <div className="flex min-w-0 grow basis-72 items-start gap-4">
            <TierMark tier={tier} className="size-12" />
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 id="plan-title" className="text-title">
                  {subscription ? planName(subscription.plan) : m['billing.plan_free']()}
                </h2>
                {state === 'past_due' && (
                  <Status kind="failed">{m['billing.status_failed']()}</Status>
                )}
                {state === 'cancelling' && (
                  <Status kind="expired">{m['billing.status_ending']()}</Status>
                )}
              </div>
              <p className="text-body text-pretty">{includes(current)}</p>
              <p className="text-body-sm text-pretty text-muted-foreground tabular-nums">{next}</p>
              {state === 'refunded' && entries[0] && (
                <p className="text-body-sm text-muted-foreground">
                  {m['billing.refunded_line']({ date: dateOf(entries[0].at, zone) })}
                </p>
              )}
              {live && plans.isError && (
                <div className="flex flex-wrap items-center gap-x-1 text-body-sm text-muted-foreground">
                  <span>{m['billing.price_unavailable']()}</span>
                  <Button
                    variant="link"
                    size="sm"
                    className="px-1"
                    onClick={() => void plans.refetch()}
                  >
                    {m['common.try_again']()}
                  </Button>
                </div>
              )}
            </div>
          </div>
          {state === 'free' && (
            <Button variant="primary" className="max-sm:ms-16" onClick={() => setUpgrading('plus')}>
              {m['plan.see_plus']()}
            </Button>
          )}
          {state === 'cancelling' && (
            <Button
              variant="primary"
              className="max-sm:ms-16"
              loading={pending === 'resume'}
              disabled={busy}
              onClick={() => run('resume')}
            >
              {m['billing.resume_plan']({ plan })}
            </Button>
          )}
        </div>
        <p className="border-t border-border pt-3 text-body-sm text-muted-foreground">
          {m['billing.no_charge']()}
        </p>
      </section>

      {live && state !== 'cancelling' && subscription && (switchable || tier === 'plus') && (
        <SettingSection id="change" title={m['billing.change_title']()}>
          <SettingRows>
            {switchable && (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <div className="flex min-w-0 grow basis-60 flex-col gap-0.5">
                  <span className="text-label">
                    {intervalOf(subscription.plan) === 'year'
                      ? m['billing.billed_yearly']()
                      : m['billing.billed_monthly']()}
                  </span>
                  <span className="text-body-sm text-muted-foreground tabular-nums">
                    {!other
                      ? m['billing.switch_hint_no_price']({ date: end })
                      : other.interval === 'year'
                        ? m['billing.switch_hint_yearly']({ price: planPrice(other), date: end })
                        : m['billing.switch_hint_monthly']({ price: planPrice(other), date: end })}
                  </span>
                </div>
                <Button
                  loading={pending === 'switch'}
                  disabled={busy}
                  onClick={() => run('switch')}
                >
                  {intervalOf(subscription.plan) === 'year'
                    ? m['billing.switch_monthly']()
                    : m['billing.switch_yearly']()}
                </Button>
              </div>
            )}
            {tier === 'plus' && (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <div className="flex min-w-0 grow basis-60 flex-col gap-0.5">
                  <span className="text-label">{m['billing.ultra_label']()}</span>
                  <span className="text-body-sm text-muted-foreground">
                    {m['billing.ultra_hint']()}
                  </span>
                </div>
                <Button disabled={busy} onClick={() => setUpgrading('ultra')}>
                  {m['plan.see_ultra']()}
                </Button>
              </div>
            )}
          </SettingRows>
        </SettingSection>
      )}

      {historyOn && (history.isPending || history.isError || entries.length > 0) && (
        <SettingSection
          id="history"
          title={m['billing.history_title']()}
          aside={
            entries.length > HISTORY_SHOWN ? (
              <Button
                variant="quiet"
                size="sm"
                className="-me-3.5"
                aria-expanded={showAll}
                aria-controls="history-rows"
                onClick={() => setShowAll((all) => !all)}
              >
                {showAll
                  ? m['billing.history_less']()
                  : m['billing.history_more']({ count: String(entries.length) })}
              </Button>
            ) : undefined
          }
        >
          {history.isError ? (
            <InlineError
              title={m['billing.history_failed']()}
              actions={
                <Button variant="outline" onClick={() => void history.refetch()}>
                  {m['common.try_again']()}
                </Button>
              }
            />
          ) : history.isPending ? (
            <div className="flex flex-col gap-4 py-3" aria-hidden>
              <Skeleton className="h-5 w-64 max-w-full" />
              <Skeleton className="h-5 w-48 max-w-full" />
            </div>
          ) : (
            <ul
              id="history-rows"
              className="m-0 flex list-none flex-col divide-y divide-border p-0"
            >
              {shown.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 py-3"
                >
                  <span className="text-body">{historyText(entry)}</span>
                  <time
                    dateTime={entry.at}
                    className="text-body-sm text-muted-foreground tabular-nums"
                  >
                    {dateOf(entry.at, zone)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </SettingSection>
      )}

      {/* Cancelling is last: always reachable, by scrolling or by Tab, never the loudest control. */}
      {live && state !== 'cancelling' && (
        <SettingSection id="cancel" title={m['billing.cancel_title']()}>
          <SettingRows>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <p className="min-w-0 grow basis-60 text-body-sm text-pretty text-muted-foreground">
                {m['billing.cancel_hint']({ plan, date: end })}
              </p>
              <Button
                variant="destructive"
                loading={pending === 'cancel'}
                disabled={busy}
                onClick={() => run('cancel')}
              >
                {m['billing.cancel_plan']({ plan })}
              </Button>
            </div>
          </SettingRows>
        </SettingSection>
      )}

      <UpgradeSheet
        open={upgrading !== undefined}
        onClose={() => setUpgrading(undefined)}
        trigger="settings"
        tier={upgrading ?? 'plus'}
        returnPath={CANCELLED_PATH}
      />
    </SettingsPage>
  )
}
