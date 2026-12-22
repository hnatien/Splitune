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
import { ChordChip } from '@/ui/chord-chip'
import { SEGMENT_BOX, SEGMENT_TRACK } from '@/ui/segment'
import { Status } from '@/ui/status'
import { InlineError } from '@/ui/status-message'
import {
  ARROW_LINK,
  Asked,
  Band,
  CARD,
  ExampleTag,
  Head,
  LinkArrow,
  Page,
  Peaks,
  type Plate,
  SHAPES,
  SHEET,
  SITE,
  Stage,
} from '../marketing/page-kit'
import { Still, TabStill } from '../marketing/product-still'
import { Reveal } from '../marketing/reveal'
import { chordOf, chordUnsure } from '../marketing/riff'
import { ExampleLink } from '../onboarding/example-link'
import {
  checkoutUrl,
  DEFAULT_INTERVAL,
  type Interval,
  type PaidTierName,
  plansOf,
  tierOfMe,
} from './plans'
import { formatPrice } from './price'
import { TierMark } from './tier-mark'

// Pricing (27 §3.2; 23 §3 and §5), in the bands of the public pages (27 §3.1): it reads like
// documentation. A plain title and one sentence, centred. The billing period is one choice for
// both paid plans (monthly chosen, neither emphasised: no pre-selected annual, no discount badge).
// Free, Plus and Ultra are three cards of one anatomy on the other grey, so the eye compares only
// what is in them: a mark that fills as the plans rise, the name, who it is for, the price with
// one line under it, the action, then what the plan adds ("Everything in Free, plus:"), so each
// list is only the difference. Every card's action is the same filled pill (the owner's call,
// 2026-12-19, and claude.com's way): the plans are ranked by what they list, not by their
// buttons. The limits are said where the claim is: an asterisk on "unlimited" and the fair-use
// numbers under the cards. Then the unit the plans are counted in, shown: a Lite and a full
// analysis, each a picture on a plate with how many each plan gets. Then the comparison as a
// table in two groups whose head (the three plans and their prices) stays under the bar: a plain
// check for what's included (the word is there for a screen reader), a dash and "Coming soon"
// once across the plans for what isn't yet. Then the questions before paying. The page ends
// there: its three cards are its actions, so it has no closing pitch. No countdowns, no "most
// popular" badge, never a card field (25 §2). Honesty gates (27 §3.1, flipped in s45): the speed
// ladder (s37), beat lights (s42) and Stand view (s43) stay out until they ship.

/** A cell of the comparison's head: held under the bar while the rows scroll, with its line. */
const HEAD =
  'sticky top-16 z-(--z-sticky) border-b border-border-strong bg-background py-4 align-bottom'

/** The page's opening: its title and one sentence, centred. Neither animates in (the LCP). */
const OPENING = 'flex flex-col items-center gap-6 pt-14 text-center sm:pt-20'

/** Three cards across at 768 px leave a pill about 190 px: it gives up some of its side padding. */
const NARROW = 'md:max-lg:px-3'

/** A card's action: the same filled pill on every card. */
const ACTION = cn(buttonVariants({ variant: 'primary', size: 'lg', block: true }), NARROW)

type Plans = z.infer<typeof BillingPlansOutput>

type Tier = 'free' | PaidTierName

const RANK = { free: 0, plus: 1, ultra: 2 } as const

const TIER_NAME: Record<Tier, () => string> = {
  free: () => m['pricing.free_name'](),
  plus: () => m['pricing.plus_name'](),
  ultra: () => m['pricing.ultra_name'](),
}

/** A row of the comparison: a feature and what Free, Plus and Ultra give of it. */
type Row = [string, string, string, string]

/** The comparison in its two groups: what an analysis gives, then the tools every plan shares. */
function compareGroups(plans: Plans): { name: string; rows: Row[] }[] {
  const { allowances } = plans
  const included = m['pricing.included']()
  const soon = m['pricing.coming_soon']()
  const noLimit = m['pricing.no_limit']()
  return [
    {
      name: m['pricing.group_analysis'](),
      rows: [
        [
          m['pricing.row_full'](),
          m['pricing.welcome_one']({ count: String(allowances.welcome) }),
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
        // The 180 days are the node-worker's LIFECYCLE_STEMS_INACTIVE_DAYS, which the API can't
        // read: change the two together.
        [
          m['pricing.row_stems'](),
          m['pricing.stems_180'](),
          m['pricing.stems_180'](),
          m['pricing.stems_kept'](),
        ],
      ],
    },
    {
      name: m['pricing.group_practice'](),
      rows: [
        [m['pricing.row_loops'](), included, included, included],
        [m['pricing.row_slow'](), included, included, included],
        [m['pricing.row_count_in'](), included, included, included],
        [m['pricing.row_tools'](), included, included, included],
        [m['pricing.row_keys'](), included, included, included],
        [m['pricing.row_export'](), soon, soon, soon],
      ],
    },
  ]
}

/** A plan below the visitor's own has nothing to offer them: it says so in words. */
function PartOf({ tier, mine }: { tier: Tier; mine: Tier }) {
  return (
    <p className="flex min-h-target items-center text-body text-pretty text-muted-foreground">
      {m['pricing.part_of']({ plan: TIER_NAME[tier](), mine: TIER_NAME[mine]() })}
    </p>
  )
}

/**
 * A paid card's action, a filled pill like every card's: buy it, manage it when it is theirs, or
 * (in words) say it is part of the plan they have.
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
  const cta = tier === 'ultra' ? m['pricing.ultra_cta']() : m['pricing.plus_cta']()
  if (mine > RANK[tier]) return <PartOf tier={tier} mine={tierOfMe(me)} />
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
        <Link to="/auth/sign-in" search={{ next: '/pricing' }} className={ACTION}>
          {cta}
        </Link>
      ) : mine === RANK[tier] ? (
        <Link to="/settings/billing" className={ACTION}>
          {m['pricing.manage']()}
        </Link>
      ) : (
        <Button
          variant="primary"
          size="lg"
          block
          className={NARROW}
          loading={pending}
          onClick={buy}
        >
          {cta}
        </Button>
      )}
      {failed && <InlineError title={m['billing.action_failed']()} />}
    </>
  )
}

/** What a paid plan's price says under it: how to stop it, or how it replaces the visitor's own. */
function paidNote(me: MeData | null, tier: PaidTierName): string | undefined {
  const mine = RANK[tierOfMe(me)]
  if (mine > RANK[tier]) return undefined
  return mine === RANK.plus && tier === 'ultra'
    ? m['billing.upgrade_note']()
    : m['pricing.cancel_note']()
}

/** The page's title and the sentence under it. */
function Title() {
  return (
    <>
      <h1 className="text-show text-balance">{m['pricing.title']()}</h1>
      <p className="max-w-[46ch] text-deck text-pretty text-muted-foreground">
        {m['pricing.intro']()}
      </p>
    </>
  )
}

/**
 * Pricing before the prices arrive, or when they could not be loaded: the page's title, then what
 * happened (the sentence under the title already says every practice tool is free), and the ways
 * on (try again, or the example song), so a failed request never drops the visitor out of the
 * marketing pages.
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
    <Page>
      <div className={cn(SITE, OPENING, 'pb-24 sm:pb-32 lg:pb-40')}>
        <Title />
        {failed && (
          <InlineError
            className="w-fit max-w-full text-left"
            title={m['plan.prices_failed']()}
            description={m['pricing.failed_body']()}
            actions={
              <>
                <Button variant="outline" onClick={onRetry}>
                  {m['common.try_again']()}
                </Button>
                {!signedIn && (
                  <ExampleLink className={buttonVariants({ variant: 'quiet' })}>
                    {m['home.cta_example']()}
                  </ExampleLink>
                )}
              </>
            }
          />
        )}
      </div>
    </Page>
  )
}

/**
 * Monthly or yearly, as one choice of two (radio buttons) on the segmented bar (26 §12.1).
 */
function IntervalSwitch({
  value,
  onChange,
  className,
}: {
  value: Interval
  onChange: (interval: Interval) => void
  className?: string
}) {
  const name = useId()
  return (
    <fieldset className={cn('flex w-fit [--box:var(--control-size)]', SEGMENT_TRACK, className)}>
      <legend className="sr-only">{m['plan.interval']()}</legend>
      {(['month', 'year'] as const).map((interval) => (
        <label
          key={interval}
          className={cn(
            SEGMENT_BOX,
            'inline-flex cursor-pointer items-center px-4 text-label text-muted-foreground transition-colors duration-(--duration-fast) ease-standard hover:text-foreground has-checked:text-foreground has-checked:before:bg-segment has-checked:before:inset-ring-[1.5px] has-checked:before:inset-ring-segment-edge has-focus-visible:before:outline-(length:--focus-width) has-focus-visible:before:outline-ring has-focus-visible:before:outline-solid',
          )}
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
 * One plan's card, in the same order on all three: its mark, name and who it is for; its price
 * and one line under it; its action; then what it gives, after "Everything in …, plus:" on a paid
 * plan. Side by side the cards share these four rows, so each starts on the same line whatever
 * wraps in one of them. `order` is its place in the page's arrival.
 */
function PlanCard({
  tier,
  current,
  price,
  per,
  note,
  lead,
  action,
  builds,
  points,
  order,
  level = 2,
}: {
  tier: Tier
  current: boolean
  price: string
  per?: string
  note?: string | undefined
  lead: string
  action: React.ReactNode
  builds?: Tier
  points: string[]
  order: number
  /** Its heading's level: under the page's title, or under a band's heading. */
  level?: 2 | 3
}) {
  const id = useId()
  const Heading = level === 3 ? 'h3' : 'h2'
  return (
    <section
      aria-labelledby={id}
      style={{ '--i': order } as React.CSSProperties}
      className={cn(
        CARD,
        'arrive flex flex-col gap-7 p-6 md:row-span-4 md:grid md:grid-rows-subgrid md:gap-7 md:p-5 lg:p-8',
      )}
    >
      <div className="flex flex-col gap-5">
        <TierMark tier={tier} />
        <div className="flex flex-col gap-2">
          <Heading id={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-scene">
            {TIER_NAME[tier]()}
            {current && (
              <Status kind="ready" className="tracking-normal">
                {m['billing.current_plan']()}
              </Status>
            )}
          </Heading>
          <p className="max-w-[36ch] text-lead text-pretty text-muted-foreground">{lead}</p>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          {/* Keyed by the price, so it rises in again when the period changes. */}
          <span key={price} className="animate-rise-in text-scene tabular-nums">
            {price}
          </span>
          {per && <span className="text-body text-muted-foreground">{per}</span>}
        </p>
        {note && <p className="text-body-sm text-pretty text-muted-foreground">{note}</p>}
      </div>
      <div className="flex flex-col gap-3">{action}</div>
      <div className="flex flex-col gap-4 border-t border-border-strong pt-6">
        {builds && (
          <p className="text-label">{m['pricing.everything_in']({ plan: TIER_NAME[builds]() })}</p>
        )}
        <ul className="flex flex-col divide-y divide-border">
          {points.map((point) => (
            <li
              key={point}
              className="py-3 text-body text-pretty text-muted-foreground first:pt-0 last:pb-0"
            >
              {point}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** The four bars the Lite picture shows: the example riff's loop. */
const LITE_BARS = [5, 6, 7, 8]
const BEATS = [0, 1, 2, 3]

/** What a Lite analysis finds: the whole song's bars, and the chord over each. */
function LitePicture() {
  return (
    <Still label={m['pricing.kind_lite_alt']()} className={cn(SHEET, 'mx-auto w-full max-w-md')}>
      <div className="grid grid-cols-4 divide-x divide-border px-1 py-6 sm:px-3">
        {LITE_BARS.map((bar) => (
          <div key={bar} className="flex min-w-0 flex-col gap-3 px-2 sm:px-3">
            <span className="flex items-center justify-between gap-1">
              <ChordChip
                label={chordOf(bar)}
                confidence={chordUnsure(bar) ? 'low' : 'high'}
                className="min-w-0 justify-start bg-transparent px-1"
              />
              <span className="text-caption text-faint-foreground tabular-nums">{bar}</span>
            </span>
            <Peaks
              bins={16}
              shape={(i) => SHAPES.mix(i + bar * 16)}
              className="h-16 fill-waveform-peak"
            />
            <span aria-hidden className="flex justify-between px-0.5">
              {BEATS.map((beat) => (
                <span
                  key={beat}
                  className={cn(
                    'size-1.5 rounded-full',
                    beat === 0 ? 'bg-foreground' : 'bg-border-strong',
                  )}
                />
              ))}
            </span>
          </div>
        ))}
      </div>
    </Still>
  )
}

/** What a full analysis adds: the part on its own track, and its tab. */
function FullPicture() {
  return (
    <Still label={m['pricing.kind_full_alt']()} className={cn(SHEET, 'mx-auto w-full max-w-md')}>
      <div className="flex flex-col gap-3 px-1 py-5 sm:px-4">
        <div className="flex items-center gap-3 px-3">
          <span aria-hidden className="h-8 w-1 shrink-0 rounded-full bg-stem-guitar" />
          <span className="flex shrink-0 flex-col">
            <span className="text-label">{m['instrument.guitar']()}</span>
            <span className="text-caption text-muted-foreground">{m['mixer.your_part']()}</span>
          </span>
          <Peaks bins={48} shape={SHAPES.guitar} className="h-8 fill-stem-guitar" />
        </div>
        <TabStill bars={{ from: 5, to: 6 }} loop={false} playhead={null} />
      </div>
    </Still>
  )
}

/** One kind of analysis: its picture on a plate, its name, what it does, and who gets how many. */
function Kind({
  plate,
  name,
  body,
  plans,
  order,
  children,
}: {
  plate: Plate
  name: string
  body: string
  plans: string
  order: number
  children: React.ReactNode
}) {
  return (
    <Reveal
      as="article"
      order={order}
      className="grid min-w-0 gap-6 lg:row-span-2 lg:grid-rows-subgrid"
    >
      {/* The two plates are one height; the shorter picture stands in the middle of its own. */}
      <Stage plate={plate} className="grid px-2 py-8 sm:px-10 sm:py-12">
        <div className="flex h-full flex-col items-center gap-5">
          <ExampleTag />
          <div className="my-auto w-full">{children}</div>
        </div>
      </Stage>
      <div className="flex flex-col items-center gap-2 text-center">
        <h3 className="text-scene">{name}</h3>
        <p className="max-w-[48ch] text-lead text-balance text-muted-foreground">{body}</p>
        <p className="max-w-[48ch] pt-1 text-body text-balance">{plans}</p>
      </div>
    </Reveal>
  )
}

/**
 * A comparison cell: the cards' check for "Included" (the word is there for a screen reader), a
 * dash and the words for "Coming soon", or the value.
 */
function Cell({ value }: { value: string }) {
  if (value === m['pricing.included']()) {
    return (
      <span className="inline-flex align-middle text-foreground">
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

const COUNT = new Intl.NumberFormat('en-US')

/** The questions before paying; the fair-use bound is the plans' own (23 §7). */
const faq = ({ allowances }: Plans) => [
  { q: m['pricing.faq_demo_q'](), a: m['pricing.faq_demo_a']() },
  { q: m['pricing.faq_kinds_q'](), a: m['pricing.faq_kinds_a']() },
  { q: m['pricing.faq_failed_q'](), a: m['pricing.faq_failed_a']() },
  {
    q: m['pricing.faq_unlimited_q'](),
    a: m['pricing.faq_unlimited_a']({ count: COUNT.format(allowances.ultra_fair_use) }),
  },
  { q: m['pricing.faq_upgrade_q'](), a: m['pricing.faq_upgrade_a']() },
  { q: m['pricing.faq_cancel_q'](), a: m['pricing.faq_cancel_a']() },
  { q: m['pricing.faq_free_q'](), a: m['pricing.faq_free_a']() },
]

/** A paid plan's price for the period, as the provider sets it. */
function priceOf(plans: Plans, tier: PaidTierName, interval: Interval): string {
  const plan = plansOf(plans.plans, tier).find((p) => p.interval === interval)
  return plan ? formatPrice(plan.price_minor, plan.currency) : ''
}

const perOf = (interval: Interval) =>
  interval === 'year' ? m['pricing.per_year_suffix']() : m['pricing.per_month_suffix']()

const fairUseOf = ({ allowances }: Plans) =>
  m['pricing.fair_use']({
    plus: COUNT.format(allowances.plus_lite_fair_use),
    ultra: COUNT.format(allowances.ultra_fair_use),
  })

/**
 * The period switch, the three cards and the lines under them: the pricing page's opening, and
 * the plans under the auth page's form (claude.ai/login's way). `onChoose` makes every card's
 * action the one way back to that form, so a page whose visitor has no account yet keeps one
 * action; without it the cards buy, manage or point to the example song.
 */
export function PlanChoice({
  me,
  plans,
  interval,
  onInterval,
  onChoose,
  level = 2,
}: {
  me: MeData | null
  plans: Plans
  interval: Interval
  onInterval: (interval: Interval) => void
  onChoose?: () => void
  level?: 2 | 3
}) {
  const mine = me === null ? undefined : tierOfMe(me)
  const per = perOf(interval)
  const choose = onChoose && (
    <Button variant="primary" size="lg" block className={NARROW} onClick={onChoose}>
      {m['auth.get_started']()}
    </Button>
  )
  return (
    <div className="flex flex-col items-center gap-10">
      <IntervalSwitch value={interval} onChange={onInterval} className="arrive" />
      <div className="grid w-full gap-4 md:grid-cols-3 md:gap-3 lg:gap-5">
        <PlanCard
          tier="free"
          order={1}
          level={level}
          current={mine === 'free'}
          price={m['pricing.free_price']()}
          note={m['pricing.free_price_note']()}
          lead={m['pricing.free_lead']()}
          points={[
            m['pricing.free_point_welcome']({ count: String(plans.allowances.welcome) }),
            m['pricing.free_point_lite']({ count: String(plans.allowances.free_lite_per_month) }),
            m['pricing.free_point_tools'](),
          ]}
          action={
            choose ??
            (mine && mine !== 'free' ? (
              <PartOf tier="free" mine={mine} />
            ) : me ? (
              <Link to="/library" className={ACTION}>
                {m['system.go_library']()}
              </Link>
            ) : (
              <ExampleLink className={ACTION}>{m['home.cta_example']()}</ExampleLink>
            ))
          }
        />
        <PlanCard
          tier="plus"
          order={2}
          level={level}
          current={mine === 'plus'}
          price={priceOf(plans, 'plus', interval)}
          per={per}
          note={paidNote(me, 'plus')}
          lead={m['pricing.plus_lead']()}
          builds="free"
          points={[
            m['pricing.plus_point_full']({
              count: String(plans.allowances.plus_full_per_period),
            }),
            m['pricing.plus_point_lite'](),
            m['pricing.plus_point_extra'](),
            m['pricing.plus_point_priority'](),
          ]}
          action={choose ?? <PaidAction me={me} tier="plus" interval={interval} />}
        />
        <PlanCard
          tier="ultra"
          order={3}
          level={level}
          current={mine === 'ultra'}
          price={priceOf(plans, 'ultra', interval)}
          per={per}
          note={paidNote(me, 'ultra')}
          lead={m['pricing.ultra_lead']()}
          builds="plus"
          points={[
            m['pricing.ultra_point_unlimited'](),
            m['pricing.ultra_point_instruments'](),
            m['pricing.ultra_point_priority'](),
            m['pricing.ultra_point_stems'](),
          ]}
          action={choose ?? <PaidAction me={me} tier="ultra" interval={interval} />}
        />
      </div>
      <div
        style={{ '--i': 4 } as React.CSSProperties}
        className="arrive flex max-w-[64ch] flex-col gap-2 text-center text-body-sm text-pretty text-muted-foreground"
      >
        <p>{fairUseOf(plans)}</p>
        <p>{m['pricing.fine_print']()}</p>
      </div>
    </div>
  )
}

export function PricingPage({ me, plans }: { me: MeData | null; plans: Plans }) {
  const [interval, chooseInterval] = useState<Interval>(DEFAULT_INTERVAL)
  const per = perOf(interval)
  const heads: { tier: Tier; price: string; per: string }[] = [
    { tier: 'free', price: m['pricing.free_price'](), per: '' },
    { tier: 'plus', price: priceOf(plans, 'plus', interval), per },
    { tier: 'ultra', price: priceOf(plans, 'ultra', interval), per },
  ]
  const fairUse = fairUseOf(plans)

  useEffect(() => {
    if (me?.plan === 'free') analytics.track('paywall_viewed', { trigger: 'pricing' })
  }, [me?.plan])

  return (
    <Page>
      <header className={cn(SITE, OPENING)}>
        <Title />
      </header>

      <div className={cn(SITE, 'pt-10 pb-24 sm:pt-12 sm:pb-32 lg:pb-40')}>
        <PlanChoice me={me} plans={plans} interval={interval} onInterval={chooseInterval} />
      </div>

      <Band labelledBy="kinds" ground="alt" className="flex flex-col gap-12 sm:gap-16">
        <Head id="kinds" title={m['pricing.kinds_title']()} body={m['pricing.kinds_body']()} />
        <div className="grid gap-x-6 gap-y-12 lg:grid-cols-2">
          <Kind
            plate="sand"
            order={0}
            name={m['pricing.kind_lite_name']()}
            body={m['pricing.kind_lite_body']()}
            plans={m['pricing.kind_lite_plans']({
              count: String(plans.allowances.free_lite_per_month),
            })}
          >
            <LitePicture />
          </Kind>
          <Kind
            plate="teal"
            order={1}
            name={m['pricing.kind_full_name']()}
            body={m['pricing.kind_full_body']()}
            plans={m['pricing.kind_full_plans']({
              welcome: String(plans.allowances.welcome),
              count: String(plans.allowances.plus_full_per_period),
            })}
          >
            <FullPicture />
          </Kind>
        </div>
        <Reveal order={2} className="flex justify-center">
          <p className="max-w-[64ch] text-center text-body-sm text-pretty text-muted-foreground">
            {fairUse}
          </p>
        </Reveal>
      </Band>

      <Band labelledBy="compare" className="flex flex-col items-center gap-10 sm:gap-12">
        <Head id="compare" title={m['pricing.compare']()} body={m['pricing.compare_tail']()} />
        <Reveal order={1} className="w-full max-w-240">
          {/* Below 640 px a row is a grid (its name on a line of its own, the three values under
              it), so the table's parts say their roles: a display other than the table's own
              can drop them. */}
          {/* biome-ignore-start lint/a11y/noRedundantRoles: the rows are grids below 640 px, see above */}
          <table
            role="table"
            className="w-full border-separate border-spacing-0 text-left text-body-sm max-sm:block sm:text-body"
          >
            <thead
              role="rowgroup"
              className="max-sm:sticky max-sm:top-16 max-sm:z-(--z-sticky) max-sm:block"
            >
              <tr role="row" className="max-sm:grid max-sm:grid-cols-3">
                <th role="columnheader" scope="col" className={cn(HEAD, 'pr-3 max-sm:sr-only')}>
                  <span className="sr-only">{m['pricing.feature']()}</span>
                </th>
                {heads.map((head) => (
                  <th
                    key={head.tier}
                    role="columnheader"
                    scope="col"
                    className={cn(HEAD, 'px-1.5 text-center sm:w-32 sm:px-2 md:w-44')}
                  >
                    <span className="block text-title">{TIER_NAME[head.tier]()}</span>
                    <span className="block text-caption font-normal text-muted-foreground tabular-nums max-sm:hidden">
                      {head.per ? `${head.price} ${head.per}` : head.price}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            {compareGroups(plans).map((group) => (
              <tbody key={group.name} role="rowgroup" className="max-sm:block">
                <tr role="row" className="max-sm:block">
                  {/* biome-ignore lint/a11y/useSemanticElements: it heads a group of rows, and says its role because its row is a block below 640 px */}
                  <th
                    role="rowheader"
                    scope="rowgroup"
                    colSpan={4}
                    className="border-b border-border pt-10 pb-3 text-label text-muted-foreground max-sm:block"
                  >
                    {group.name}
                  </th>
                </tr>
                {group.rows.map(([feature, free, plus, ultra]) => (
                  <tr
                    key={feature}
                    role="row"
                    className="align-middle max-sm:grid max-sm:grid-cols-3 max-sm:border-b max-sm:border-border sm:*:border-b sm:*:border-border"
                  >
                    <th
                      role="rowheader"
                      scope="row"
                      className="py-4 pr-3 font-normal max-sm:col-span-3 max-sm:pr-0 max-sm:pb-1"
                    >
                      {feature}
                    </th>
                    {[free, plus, ultra].every((value) => value === m['pricing.coming_soon']()) ? (
                      // No plan has it yet: said once, across all three.
                      <td
                        role="cell"
                        colSpan={3}
                        className="px-2 py-4 text-center max-sm:col-span-3 max-sm:pt-1"
                      >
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
                        <td
                          key={column}
                          role="cell"
                          className="px-1.5 py-4 text-center text-pretty text-muted-foreground max-sm:pt-1 sm:px-2 sm:text-foreground"
                        >
                          <Cell value={value} />
                        </td>
                      ))
                    )}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          {/* biome-ignore-end lint/a11y/noRedundantRoles: the rows are grids below 640 px, see above */}
          <p className="pt-6 text-center text-body-sm text-pretty text-muted-foreground">
            {fairUse}
          </p>
        </Reveal>
      </Band>

      <Asked
        id="questions"
        ground="alt"
        title={m['pricing.faq_title']()}
        body={m['pricing.faq_tail']()}
        items={faq(plans)}
      >
        <Link to="/help" className={ARROW_LINK}>
          {m['instruments.close_help']()}
          <LinkArrow />
        </Link>
      </Asked>
    </Page>
  )
}
