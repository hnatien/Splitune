import { useQuery } from '@tanstack/react-query'
import { CheckIcon, MinusIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { COUNT, type Plans, perOf, priceOf, TIER_NAME, type Tier } from '../billing/plan-parts'
import { plansQuery } from '../billing/plans'
import { DRAWN, FairUse, PlanCards, PricesMissing, Records } from './plan-cards'
import { FullPicture, LitePicture } from './pricing/pictures'
import { Questions, Section, SITE, WayIn } from './site'

// Pricing (27 §3.2): the three plans, each as a row of records; what a plan counts and what it
// doesn't; the tools no plan charges for; every line side by side; how a change of plan runs; the
// questions. Prices and allowances come from the provider (14 §3). Everything here is still.

const TIERS = ['free', 'plus', 'ultra'] as const satisfies readonly Tier[]

export function Pricing({ signedIn }: { signedIn: boolean }) {
  const plans = useQuery(plansQuery)
  return (
    <>
      <section
        aria-labelledby="pricing-title"
        className={cn(SITE, 'pt-12 pb-20 sm:pt-20 sm:pb-28')}
      >
        <div className="grid items-end gap-x-16 gap-y-6 lg:grid-cols-[auto_minmax(0,26rem)] lg:justify-between">
          <h1 id="pricing-title" className="text-show sm:whitespace-nowrap">
            {m['pricing.page_title_free']()} <br className="max-sm:hidden" />
            {m['pricing.page_title_paid']()}
          </h1>
          <p className="max-w-[42ch] text-deck text-pretty text-muted-foreground">
            {m['pricing.page_body']()}
          </p>
        </div>
        {plans.data ? (
          <>
            <PlanCards
              plans={plans.data}
              signedIn={signedIn}
              heading="h2"
              pictures
              className="mt-10 *:bg-panel sm:mt-14"
            />
            {/* Said only while the pictures and the plans agree on the number. */}
            {plans.data.allowances.welcome === DRAWN.free &&
              plans.data.allowances.plus_full_per_period === DRAWN.plus && (
                <p className="mt-8 text-body">{m['pricing.page_records']()}</p>
              )}
            <FairUse plans={plans.data} className="mt-2" />
          </>
        ) : (
          <PricesMissing className="mt-12" />
        )}
      </section>

      <Counts />
      <Tools />

      {plans.data && (
        <Section labelledBy="pricing-compare" ground="panel">
          <h2 id="pricing-compare" className="text-chapter text-balance">
            {m['pricing.page_compare_title']()}
          </h2>
          <Compare plans={plans.data} />
          <FairUse plans={plans.data} className="mt-8" />
        </Section>
      )}

      <Change />

      <Section
        labelledBy="pricing-questions"
        ground="panel"
        className="grid gap-x-16 gap-y-10 lg:grid-cols-[1fr_1.6fr]"
      >
        <h2 id="pricing-questions" className="text-chapter text-balance">
          {m['home.questions_title']()}
        </h2>
        <Questions
          items={[
            { q: m['pricing.page_q_charge'](), a: m['pricing.page_a_charge']() },
            { q: m['pricing.page_q_out'](), a: m['pricing.page_a_out']() },
            { q: m['pricing.page_q_reset'](), a: m['pricing.page_a_reset']() },
            { q: m['pricing.page_q_upgrade'](), a: m['pricing.page_a_upgrade']() },
            ...(plans.data
              ? [
                  {
                    q: m['pricing.page_q_limit'](),
                    a: m['pricing.page_a_limit']({
                      plus: COUNT.format(plans.data.allowances.plus_lite_fair_use),
                      ultra: COUNT.format(plans.data.allowances.ultra_fair_use),
                    }),
                  },
                ]
              : []),
            { q: m['pricing.page_q_tracks'](), a: m['pricing.page_a_tracks']() },
          ]}
        />
      </Section>

      <Section labelledBy="pricing-close">
        <div className="grid items-center overflow-hidden rounded-tile bg-plate-sand lg:grid-cols-2">
          <div className="flex flex-col items-start p-6 pt-10 sm:p-12 lg:p-20">
            <h2 id="pricing-close" className="max-w-[10ch] text-show text-balance">
              {m['pricing.page_close_title']()}
            </h2>
            <WayIn signedIn={signedIn} className="mt-9 max-sm:w-full" />
          </div>
          {/* Its shadow fades out before the picture's own edge, which would show inside the plate. */}
          <Records
            of="free"
            sizes="(min-width: 1024px) 50vw, 100vw"
            lazy
            className="max-lg:mask-t-from-85% lg:mask-l-from-88%"
          />
        </div>
      </Section>
    </>
  )
}

/** The metered unit: the two ways a song is analysed, and what is never counted. */
function Counts() {
  const ways = [
    {
      title: m['pricing.page_full_title'](),
      body: m['pricing.page_full_body'](),
      picture: <FullPicture />,
    },
    {
      title: m['pricing.page_lite_title'](),
      body: m['pricing.page_lite_body'](),
      picture: <LitePicture />,
    },
  ]
  return (
    <Section labelledBy="pricing-counts" ground="panel">
      <div className="mb-10 grid items-end gap-x-16 gap-y-5 sm:mb-14 lg:grid-cols-2">
        <h2 id="pricing-counts" className="text-chapter text-balance">
          {m['pricing.page_counts_title']()}
        </h2>
        <p className="max-w-[44ch] text-deck text-pretty text-muted-foreground">
          {m['pricing.page_counts_body']()}
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-x-5 gap-y-12 lg:grid-cols-2">
        {ways.map(({ title, body, picture }) => (
          <li key={title} className="flex min-w-0 flex-col">
            {picture}
            <h3 className="mt-6 text-scene">{title}</h3>
            <p className="mt-2 max-w-[48ch] text-lead text-pretty text-muted-foreground">{body}</p>
          </li>
        ))}
      </ul>
      <div className="mt-16 grid gap-x-16 gap-y-5 border-t border-border-strong pt-8 sm:mt-20 lg:grid-cols-[1fr_2fr]">
        <h3 className="text-scene text-balance">{m['pricing.page_spare_title']()}</h3>
        <ul className="grid gap-x-10 sm:grid-cols-2">
          {[
            m['pricing.page_spare_failed'](),
            m['pricing.page_spare_switch'](),
            m['pricing.page_spare_again'](),
            m['pricing.page_spare_tracks'](),
          ].map((line) => (
            <li key={line} className="border-b border-border py-4 text-lead text-pretty">
              {line}
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}

/** What nobody pays for, said large. Two inks tell one tool from the next where they share a line. */
function Tools() {
  const tools = [
    m['pricing.page_tool_loop'](),
    m['pricing.page_tool_slow'](),
    m['pricing.page_tool_count'](),
    m['pricing.page_tool_click'](),
    m['pricing.page_tool_mute'](),
    m['pricing.page_tool_level'](),
    m['pricing.page_tool_capo'](),
    m['pricing.page_tool_tuning'](),
    m['pricing.page_tool_fix'](),
    m['pricing.page_tool_pedal'](),
    m['pricing.page_tool_progress'](),
  ]
  return (
    <Section labelledBy="pricing-tools">
      <div className="flex flex-col gap-x-6 gap-y-2 sm:flex-row sm:items-baseline">
        <h2 id="pricing-tools" className="text-heading">
          {m['pricing.page_tools_title']()}
        </h2>
        <p className="text-lead text-pretty text-muted-foreground">
          {m['pricing.page_tools_body']()}
        </p>
      </div>
      <ul className="mt-8 flex flex-wrap gap-x-[0.6em] text-chapter max-sm:flex-col sm:mt-10 lg:text-show">
        {tools.map((tool, i) => (
          <li key={tool} className={cn(i % 2 === 1 && 'sm:text-muted-foreground')}>
            {tool}
          </li>
        ))}
      </ul>
      <p className="mt-10 max-w-[62ch] text-lead text-pretty text-muted-foreground sm:mt-14">
        {m['pricing.page_tools_except']()}
      </p>
    </Section>
  )
}

type Cell = string | boolean

/**
 * Every line of the three plans. One table at every width: on a phone a line's name stands over its
 * three values, so nothing is hidden and nothing scrolls sideways. The plans' names stay in view.
 */
function Compare({ plans }: { plans: Plans }) {
  const { allowances } = plans
  const soon = m['pricing.page_cell_soon']()
  const none = m['pricing.page_cell_none']()
  const fair = m['pricing.page_cell_fair']()
  const minutes = m['pricing.page_cell_minutes']()
  const tracks = m['pricing.page_cell_tracks']()
  const groups: { name: string; rows: { name: string; note?: string; cells: Cell[] }[] }[] = [
    {
      name: m['pricing.page_group_month'](),
      rows: [
        {
          name: m['pricing.page_row_full'](),
          cells: [
            m['pricing.page_cell_once']({ count: COUNT.format(allowances.welcome) }),
            COUNT.format(allowances.plus_full_per_period),
            fair,
          ],
        },
        {
          name: m['pricing.page_row_lite'](),
          cells: [COUNT.format(allowances.free_lite_per_month), fair, fair],
        },
        {
          name: m['pricing.page_row_queue'](),
          cells: [
            m['pricing.page_cell_queue_free'](),
            m['pricing.page_cell_queue_plus'](),
            m['pricing.page_cell_queue_ultra'](),
          ],
        },
      ],
    },
    {
      name: m['pricing.page_group_song'](),
      rows: [
        {
          name: m['pricing.page_row_parts'](),
          note: m['pricing.page_row_parts_note'](),
          cells: [true, true, true],
        },
        { name: m['pricing.page_row_keep'](), cells: [none, none, none] },
        { name: m['pricing.page_row_length'](), cells: [minutes, minutes, minutes] },
        {
          name: m['pricing.page_row_tracks'](),
          cells: [tracks, tracks, m['pricing.page_cell_tracks_ultra']()],
        },
      ],
    },
    {
      name: m['pricing.page_group_practice'](),
      rows: [
        { name: m['pricing.page_row_tools'](), cells: [true, true, true] },
        { name: m['pricing.page_row_midi'](), cells: [false, true, true] },
      ],
    },
    {
      name: m['pricing.page_group_later'](),
      rows: [
        { name: m['pricing.page_row_mic'](), cells: [false, soon, soon] },
        { name: m['pricing.page_row_offline'](), cells: [false, soon, soon] },
        { name: m['pricing.page_row_export'](), cells: [false, soon, soon] },
      ],
    },
  ]
  const price = (tier: Tier) =>
    tier === 'free'
      ? m['home.plan_free_price']()
      : `${priceOf(plans, tier, 'month')} ${perOf('month')}`
  // Set as a grid, which drops a table's own semantics in some browsers, so the roles are written.
  const line = 'grid grid-cols-3 gap-x-3 sm:grid-cols-[1.5fr_1fr_1fr_1fr] sm:gap-x-8'
  return (
    // biome-ignore lint/a11y/useSemanticElements: a real table cannot set a name over its values
    <div role="table" aria-labelledby="pricing-compare" className="mt-10 sm:mt-14">
      {/* biome-ignore lint/a11y/useSemanticElements: see above */}
      <div role="rowgroup" className="sticky top-16 z-10 bg-panel">
        {/* biome-ignore lint/a11y/useSemanticElements: see above */}
        {/* biome-ignore lint/a11y/useFocusableInteractive: a row of a plain table */}
        <div role="row" className={cn(line, 'border-b border-border-strong py-4')}>
          {/* biome-ignore lint/a11y/useSemanticElements: see above */}
          <span role="cell" className="max-sm:sr-only" />
          {TIERS.map((tier) => (
            // biome-ignore lint/a11y/useSemanticElements: see above
            // biome-ignore lint/a11y/useFocusableInteractive: a heading of a plain table
            <span key={tier} role="columnheader" className="min-w-0">
              <span className="block text-scene">{TIER_NAME[tier]()}</span>
              <span className="block text-body-sm text-muted-foreground tabular-nums">
                {price(tier)}
              </span>
            </span>
          ))}
        </div>
      </div>
      {groups.map(({ name, rows }) => (
        // biome-ignore lint/a11y/useSemanticElements: see above
        <div key={name} role="rowgroup" aria-label={name}>
          <p aria-hidden className="pt-12 pb-4 text-heading">
            {name}
          </p>
          {rows.map((row) => (
            // biome-ignore lint/a11y/useSemanticElements: see above
            // biome-ignore lint/a11y/useFocusableInteractive: a row of a plain table
            <div
              key={row.name}
              role="row"
              className={cn(line, 'gap-y-2 border-t border-border py-4 sm:py-5')}
            >
              {/* biome-ignore lint/a11y/useSemanticElements: see above */}
              {/* biome-ignore lint/a11y/useFocusableInteractive: see above */}
              <span role="rowheader" className="text-lead text-pretty max-sm:col-span-3">
                {row.name}
                {row.note && (
                  <span className="block text-body-sm text-muted-foreground">{row.note}</span>
                )}
              </span>
              {row.cells.map((cell, i) => (
                // biome-ignore lint/a11y/useSemanticElements: see above
                <span
                  key={TIERS[i]}
                  role="cell"
                  className="min-w-0 text-body text-pretty text-muted-foreground tabular-nums sm:text-lead"
                >
                  <Value cell={cell} />
                </span>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

function Value({ cell }: { cell: Cell }): ReactNode {
  if (typeof cell === 'string') return cell
  const Icon = cell ? CheckIcon : MinusIcon
  return (
    <>
      <Icon aria-hidden className={cn('mt-0.5 size-5', cell && 'text-foreground')} />
      <span className="sr-only">
        {cell ? m['pricing.page_cell_yes']() : m['pricing.page_cell_no']()}
      </span>
    </>
  )
}

/** A cancelled plan as one bar of time: the plan runs on to the end of what was paid for. */
function Change() {
  const steps = [
    {
      title: m['pricing.page_change_start'](),
      body: m['pricing.page_change_start_body'](),
      name: TIER_NAME.plus(),
    },
    { title: m['pricing.page_change_cancel'](), body: m['pricing.page_change_cancel_body']() },
    {
      title: m['pricing.page_change_end'](),
      body: m['pricing.page_change_end_body'](),
      name: TIER_NAME.free(),
    },
  ]
  return (
    <Section labelledBy="pricing-change">
      <div className="mb-12 grid items-end gap-x-16 gap-y-5 sm:mb-16 lg:grid-cols-2">
        <h2 id="pricing-change" className="max-w-[14ch] text-chapter text-balance">
          {m['pricing.page_change_title']()}
        </h2>
        <p className="max-w-[44ch] text-deck text-pretty text-muted-foreground">
          {m['pricing.page_change_body']()}
        </p>
      </div>
      <ol className="grid sm:grid-cols-[5fr_3fr_4fr]">
        {steps.map(({ title, body, name }, i) => (
          <li key={title} className="grid grid-cols-[4.5rem_1fr] gap-x-5 sm:block">
            <span
              aria-hidden
              className={cn(
                'flex p-3 text-title sm:h-28 sm:p-5 sm:text-scene',
                i < 2 ? 'bg-plate-sand' : 'inset-ring inset-ring-border-strong',
                i === 0 && 'rounded-t-tile sm:rounded-l-tile sm:rounded-tr-none',
                i === 1 && 'border-foreground max-sm:border-t-2 sm:border-l-2',
                i === 2 && 'rounded-b-tile sm:rounded-r-tile sm:rounded-bl-none',
              )}
            >
              {name}
            </span>
            <div className="py-4 sm:pt-6 sm:pr-8 sm:pb-0">
              <h3 className="text-heading">{title}</h3>
              <p className="mt-1.5 max-w-[34ch] text-lead text-pretty text-muted-foreground max-sm:pb-6">
                {body}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  )
}
