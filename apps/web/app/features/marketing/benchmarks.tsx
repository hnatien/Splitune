import { Link } from '@tanstack/react-router'
import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import {
  EXTRA,
  MEASURED,
  ONSET_MS,
  PARTS,
  PASS,
  type Part,
  POP_LABEL_SHIFT_MS,
  range,
  SCALE,
  score,
  setsOf,
  type TEST_SETS,
  type TestSet,
  TOTAL_RECORDINGS,
  TOTAL_SETS,
  tenths,
} from './benchmarks-data'
import { ARROW_LINK, Band, CARD, Close, Head, LinkArrow, NoteMark, Page, SITE } from './page-kit'
import { Reveal } from './reveal'

// Benchmarks (27 §3.2): how each part scores, as measured. A visitor asks "how right will my
// part be?", and the answer depends on the song, so no part gets one flattering number. In the
// bands of the public pages (27 §3.2) and, for the figures, like a model card: almost everything
// is a chart or a table, with one line of words under each. Four answers: every part on one scale
// (the chart the page opens on), every test set (a table with a bar a row), what else a player
// would notice (a table), and how it is measured beside what the numbers leave out. Every figure
// comes from `benchmarks-data.ts`, so no two places can disagree. Marks are ink on the ground
// (26 §4.5) and every value a bar shows is also written, so nothing is told by a bar alone; a
// part's hue is the rule beside its name (26 §4.4). A page of facts: every band but the close
// stands on the leading edge, its head beside what it heads from 1024 px.

/** A part's stem hue, as the rule beside its name. */
const HUE: Record<Part, string> = {
  guitar: 'bg-stem-guitar',
  bass: 'bg-stem-bass',
  piano: 'bg-stem-keys',
  drums: 'bg-stem-drums',
  vocals: 'bg-stem-vocals',
}

type SetKey = { [P in Part]: `${P}.${(typeof TEST_SETS)[P][number]['id']}` }[Part]

/** What each test set is, in a player's words, and the public data it is made of. */
const SET_COPY: Record<SetKey, { name: () => string; source: () => string; note?: number }> = {
  'guitar.guitarset': {
    name: () => m['benchmarks.guitar_guitarset'](),
    source: () => m['benchmarks.guitar_guitarset_source'](),
  },
  'guitar.idmt': {
    name: () => m['benchmarks.guitar_idmt'](),
    source: () => m['benchmarks.guitar_idmt_source'](),
  },
  'guitar.techs': {
    name: () => m['benchmarks.guitar_techs'](),
    source: () => m['benchmarks.guitar_techs_source'](),
  },
  'bass.electric': {
    name: () => m['benchmarks.bass_electric'](),
    source: () => m['benchmarks.bass_electric_source'](),
  },
  'bass.slakh': {
    name: () => m['benchmarks.bass_slakh'](),
    source: () => m['benchmarks.bass_slakh_source'](),
  },
  'piano.real_band': {
    name: () => m['benchmarks.piano_real_band'](),
    source: () => m['benchmarks.piano_real_band_source'](),
  },
  'piano.real_solo': {
    name: () => m['benchmarks.piano_real_solo'](),
    source: () => m['benchmarks.piano_real_solo_source'](),
  },
  'piano.pop_solo': {
    name: () => m['benchmarks.piano_pop_solo'](),
    source: () => m['benchmarks.piano_pop_solo_source'](),
  },
  'piano.pop_band': {
    name: () => m['benchmarks.piano_pop_band'](),
    source: () => m['benchmarks.piano_pop_band_source'](),
  },
  'piano.legacy': {
    name: () => m['benchmarks.piano_legacy'](),
    source: () => m['benchmarks.piano_legacy_source'](),
  },
  'drums.solo': {
    name: () => m['benchmarks.drums_solo'](),
    source: () => m['benchmarks.drums_solo_source'](),
    note: 1,
  },
  'drums.machine': {
    name: () => m['benchmarks.drums_machine'](),
    source: () => m['benchmarks.drums_machine_source'](),
  },
  'drums.mdb': {
    name: () => m['benchmarks.drums_mdb'](),
    source: () => m['benchmarks.drums_mdb_source'](),
  },
  'drums.rendered': {
    name: () => m['benchmarks.drums_rendered'](),
    source: () => m['benchmarks.drums_rendered_source'](),
  },
  'drums.enst': {
    name: () => m['benchmarks.drums_enst'](),
    source: () => m['benchmarks.drums_enst_source'](),
  },
  'vocals.pop': {
    name: () => m['benchmarks.vocals_pop'](),
    source: () => m['benchmarks.vocals_pop_source'](),
    note: 2,
  },
  'vocals.solo': {
    name: () => m['benchmarks.vocals_solo'](),
    source: () => m['benchmarks.vocals_solo_source'](),
  },
}

const copyOf = (part: Part, set: TestSet) => SET_COPY[`${part}.${set.id}` as SetKey]

const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** "{low}–{high}", or the one number when they are the same. */
const span = (low: number, high: number) =>
  low === high
    ? String(low)
    : m['benchmarks.overview_range']({ low: String(low), high: String(high) })

/** A part's name with its hue beside it. */
function PartName({ part, className }: { part: Part; className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <span aria-hidden className={cn('h-[0.8em] w-1 shrink-0 rounded-full', HUE[part])} />
      {instrumentLabel(part)}
    </span>
  )
}

/** One line of words under a chart or a table. */
function Caption({ children }: { children: React.ReactNode }) {
  return <p className="max-w-reading text-body-sm text-pretty text-muted-foreground">{children}</p>
}

/**
 * A band of figures: its head on the leading columns, held under the bar while what it heads
 * scrolls beside it from 1024 px.
 */
function Figures({
  id,
  ground = 'base',
  title,
  body,
  children,
}: {
  id: string
  ground?: 'base' | 'alt'
  title: string
  body: string
  children: React.ReactNode
}) {
  return (
    <Band
      labelledBy={id}
      ground={ground}
      className="grid gap-x-16 gap-y-12 sm:gap-y-16 lg:grid-cols-12"
    >
      <div className="lg:col-span-4">
        <Head id={id} align="start" title={title} body={body} className="lg:sticky lg:top-28" />
      </div>
      <Reveal order={1} className="flex min-w-0 flex-col gap-5 lg:col-span-8">
        {children}
      </Reveal>
    </Band>
  )
}

/** A score as a bar in the part's hue on a 0–100 track. Its value is written beside it. */
function Bar({ value, hue }: { value: number; hue: string }) {
  return (
    <span aria-hidden className="block h-2 bg-border">
      <span className={cn('block h-full', hue)} style={{ width: `${value}%` }} />
    </span>
  )
}

type ChartGroup = {
  key: string
  label: string
  sub?: string
  hue: string
  bars: { key: string; value: number }[]
}

/** The scale's lines, every 20 points of 100. */
const GRIDLINES = [0, 20, 40, 60, 80, 100] as const
const PLOT = 'relative h-60 sm:h-72 lg:h-80'

/** Whether a box's content is wider than the box: a keyboard must then reach it to scroll it. */
function useOverflow() {
  const box = useRef<HTMLDivElement>(null)
  const [overflows, setOverflows] = useState(false)
  useEffect(() => {
    const element = box.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() =>
      setOverflows(element.scrollWidth > element.clientWidth),
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { box, overflows }
}

/**
 * Bars on a 0–100 scale, as a model card draws them: a card with its heading and what the bars
 * count, a legend, gridlines with the scale beside them, every value printed over its bar and
 * each group named under it. The picture is hidden from a screen reader; `children` says the
 * same in words. Where the plot is wider than its card it scrolls inside it: the card then says
 * so, and the scroller takes focus.
 */
function BarChart({
  id,
  title,
  body,
  aside,
  hint,
  legend,
  groups,
  children,
}: {
  id: string
  title: string
  body: string
  aside: string
  hint: string
  legend: { label: string; hue: string }[]
  groups: ChartGroup[]
  children: React.ReactNode
}) {
  const { box, overflows } = useOverflow()
  const flex = (group: ChartGroup): React.CSSProperties => ({
    flexGrow: group.bars.length,
    flexBasis: 0,
  })
  return (
    <figure className={cn(CARD, '@container flex flex-col gap-6 p-6 sm:p-8 lg:p-10')}>
      <figcaption className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        <div className="flex flex-col gap-1.5">
          <h2 id={id} className="text-scene text-balance">
            {title}
          </h2>
          <p className="text-body text-pretty text-muted-foreground">{body}</p>
        </div>
        <p className="text-body-sm text-muted-foreground tabular-nums">{aside}</p>
      </figcaption>
      <ul aria-hidden className="flex flex-wrap gap-x-5 gap-y-2 text-body-sm">
        {legend.map((item) => (
          <li key={item.label} className="flex items-center gap-2">
            <span className={cn('size-2.5', item.hue)} />
            {item.label}
          </li>
        ))}
      </ul>
      <div className="sr-only">{children}</div>
      <div
        ref={box}
        {...(overflows && {
          role: 'group',
          tabIndex: 0,
          'aria-labelledby': id,
          'aria-describedby': `${id}-hint`,
        })}
        className="-mx-6 overflow-x-auto rounded-media px-6 pt-6 sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {/* Many bars: the plot keeps 36 rem and scrolls inside a narrower card. */}
        <div aria-hidden className="grid min-w-[36rem] grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3">
          <div className={cn(PLOT, 'text-caption text-muted-foreground tabular-nums')}>
            {GRIDLINES.map((line) => (
              <span
                key={line}
                className="absolute right-0 translate-y-1/2"
                style={{ bottom: `${line}%` }}
              >
                {line}
              </span>
            ))}
          </div>
          <div className={PLOT}>
            {GRIDLINES.map((line) => (
              <span
                key={line}
                className={cn(
                  'absolute inset-x-0 h-px',
                  line === 0 ? 'bg-border-strong' : 'bg-border',
                )}
                style={{ bottom: `${line}%` }}
              />
            ))}
            <div className="absolute inset-0 flex gap-4 px-2 sm:gap-8 sm:px-4">
              {groups.map((group) => (
                <div
                  key={group.key}
                  className="flex justify-center gap-1.5 sm:gap-2"
                  style={flex(group)}
                >
                  {group.bars.map((bar) => (
                    <div key={bar.key} className="relative h-full max-w-16 flex-1">
                      <span
                        className={cn('absolute inset-x-0 bottom-0', group.hue)}
                        style={{ height: `${bar.value}%` }}
                      />
                      <span
                        className="absolute inset-x-0 text-center text-caption tabular-nums sm:text-body-sm"
                        style={{ bottom: `calc(${bar.value}% + 0.25rem)` }}
                      >
                        {bar.value}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div />
          <div className="flex gap-4 px-2 pt-3 sm:gap-8 sm:px-4">
            {groups.map((group) => (
              <div
                key={group.key}
                className="flex flex-col items-center text-center"
                style={flex(group)}
              >
                <span className="text-body-sm whitespace-nowrap sm:text-body">{group.label}</span>
                {group.sub && (
                  <span className="text-caption whitespace-nowrap text-muted-foreground">
                    {group.sub}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <p id={`${id}-hint`} className="text-caption text-muted-foreground @xl:hidden">
        {hint}
      </p>
    </figure>
  )
}

/** Every test set of every part, best to worst within a part, on the one 0–100 scale. */
function Overview() {
  const groups: ChartGroup[] = PARTS.map((part) => ({
    key: part,
    label: instrumentLabel(part),
    sub: m['benchmarks.chart_sets']({ count: String(setsOf(part).length) }),
    hue: HUE[part],
    bars: setsOf(part).map((set) => ({ key: set.id, value: score(set.f1) })),
  }))
  return (
    <BarChart
      id="overview-title"
      title={m['benchmarks.overview_title']()}
      body={m['benchmarks.overview_tail']({ scale: String(SCALE) })}
      aside={m['benchmarks.chart_size']({
        sets: String(TOTAL_SETS),
        recordings: String(TOTAL_RECORDINGS),
        scale: String(SCALE),
      })}
      hint={m['benchmarks.chart_hint']()}
      legend={PARTS.map((part) => ({ label: instrumentLabel(part), hue: HUE[part] }))}
      groups={groups}
    >
      <ul>
        {PARTS.map((part) => {
          const { low, high } = range(part)
          return (
            <li key={part}>
              {m['benchmarks.overview_alt']({
                part: instrumentLabel(part),
                low: String(low),
                high: String(high),
                scale: String(SCALE),
                sets: String(setsOf(part).length),
              })}
            </li>
          )
        })}
      </ul>
    </BarChart>
  )
}

/** A table's head, held under the bar while its rows scroll. */
const HEAD =
  'sticky top-16 z-(--z-sticky) border-b border-border-strong bg-background pt-4 pb-3 font-normal text-body-sm text-muted-foreground'
const ROW = 'border-t border-border py-3.5'
/** A part's name over its rows: the stronger hairline starts a group (the head's own, for the first). */
const GROUP =
  'border-t border-border-strong pt-6 pb-3 font-normal text-heading [tbody:first-of-type_&]:border-t-0'

/** Every test set as one table, a part to a group, best to worst, with a bar a row. */
function SetsTable() {
  return (
    <table
      aria-labelledby="sets-title"
      className="w-full border-separate border-spacing-0 text-left text-body"
    >
      <thead>
        <tr>
          <th scope="col" className={cn(HEAD, 'pr-4')}>
            {m['benchmarks.col_set']()}
          </th>
          <td aria-hidden className={cn(HEAD, 'w-[30%] px-4 max-md:hidden')} />
          <th scope="col" className={cn(HEAD, 'px-2 text-right sm:px-4')}>
            {m['benchmarks.col_score']()}
          </th>
          <th scope="col" className={cn(HEAD, 'pl-2 text-right sm:pl-4')}>
            {m['benchmarks.col_before']()}
          </th>
        </tr>
      </thead>
      {PARTS.map((part) => (
        <tbody key={part}>
          <tr>
            <th scope="rowgroup" colSpan={4} className={GROUP}>
              <PartName part={part} />
            </th>
          </tr>
          {setsOf(part).map((set) => {
            const copy = copyOf(part, set)
            const now = score(set.f1)
            return (
              <tr key={set.id} className="align-middle">
                <th scope="row" className={cn(ROW, 'pr-4 font-normal')}>
                  <span className="block text-pretty">
                    {copy.name()}
                    {copy.note && <NoteMark n={copy.note} />}
                  </span>
                  <span className="block text-body-sm text-pretty text-muted-foreground">
                    {m['benchmarks.set_meta']({
                      source: copy.source(),
                      count: String(set.recordings),
                    })}
                  </span>
                </th>
                <td aria-hidden className={cn(ROW, 'px-4 max-md:hidden')}>
                  <Bar value={now} hue={HUE[part]} />
                </td>
                <td className={cn(ROW, 'px-2 text-right text-heading tabular-nums sm:px-4')}>
                  <span aria-hidden>{now}</span>
                  <span className="sr-only">
                    {m['benchmarks.score_alt']({ score: String(now), scale: String(SCALE) })}
                  </span>
                </td>
                <td
                  className={cn(ROW, 'pl-2 text-right text-muted-foreground tabular-nums sm:pl-4')}
                >
                  {set.before === undefined ? (
                    <span className="text-faint-foreground">
                      <span aria-hidden>{'—'}</span>
                      <span className="sr-only">{m['benchmarks.unchanged']()}</span>
                    </span>
                  ) : (
                    score(set.before)
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      ))}
    </table>
  )
}

const PIECES: Record<(typeof EXTRA.drums.pieces)[number]['id'], () => string> = {
  kick: () => m['benchmarks.drums_kick'](),
  snare: () => m['benchmarks.drums_snare'](),
  hihat: () => m['benchmarks.drums_hihat'](),
  cymbals: () => m['benchmarks.drums_cymbals'](),
  toms: () => m['benchmarks.drums_toms'](),
}

/** What else was measured, a part to a group: what it counts, and the figure. */
function facts(): { part: Part; note?: string; rows: { label: string; value: string }[] }[] {
  const drumRecordings = setsOf('drums').reduce((sum, set) => sum + set.recordings, 0)
  return [
    {
      part: 'guitar',
      rows: [
        ...setsOf('guitar').flatMap((set, i) => {
          const tab = EXTRA.guitar.tab[i]
          return tab === undefined
            ? []
            : [
                {
                  label: m['benchmarks.guitar_fact_tab']({ set: copyOf('guitar', set).name() }),
                  value: String(score(tab)),
                },
              ]
        }),
        {
          label: m['benchmarks.guitar_fact_bends'](),
          value: m['benchmarks.in_n']({
            count: String(EXTRA.guitar.bends.found),
            of: String(EXTRA.guitar.bends.of),
          }),
        },
      ],
    },
    {
      part: 'piano',
      rows: [
        { label: m['benchmarks.piano_fact_sure'](), value: tenths(EXTRA.piano.sure) },
        { label: m['benchmarks.piano_fact_probably'](), value: tenths(EXTRA.piano.probably) },
        { label: m['benchmarks.piano_fact_unsure'](), value: tenths(EXTRA.piano.unsure) },
        {
          label: m['benchmarks.piano_fact_staff']({ count: String(EXTRA.piano.staffScores) }),
          value: tenths(EXTRA.piano.staff),
        },
      ],
    },
    {
      part: 'drums',
      note: m['benchmarks.drums_pieces']({ count: String(drumRecordings) }),
      rows: EXTRA.drums.pieces.map((piece) => ({
        label: PIECES[piece.id](),
        value: String(score(piece.f1)),
      })),
    },
    {
      part: 'vocals',
      rows: [
        {
          label: m['benchmarks.vocals_fact_people'](),
          value: String(score(EXTRA.vocals.annotators)),
        },
      ],
    },
  ]
}

function FactsTable() {
  return (
    <table
      aria-labelledby="more-title"
      className="w-full border-separate border-spacing-0 text-left"
    >
      <thead>
        <tr>
          <th scope="col" className={cn(HEAD, 'pr-4')}>
            {m['benchmarks.col_measured']()}
          </th>
          <th scope="col" className={cn(HEAD, 'pl-4 text-right')}>
            {m['benchmarks.col_result']()}
          </th>
        </tr>
      </thead>
      {facts().map(({ part, note, rows }) => (
        <tbody key={part}>
          <tr>
            <th scope="rowgroup" colSpan={2} className={GROUP}>
              <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <PartName part={part} />
                {note && <span className="text-body-sm text-muted-foreground">{note}</span>}
              </span>
            </th>
          </tr>
          {rows.map((row) => (
            <tr key={row.label} className="align-baseline">
              <th scope="row" className={cn(ROW, 'pr-4 font-normal text-body text-pretty')}>
                {row.label}
              </th>
              <td className={cn(ROW, 'pl-4 text-right text-title whitespace-nowrap tabular-nums')}>
                {row.value}
              </td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  )
}

/** Rows of a list: the name in ink, what it says in grey, a hairline over each. */
function Rows({ title, rows }: { title: string; rows: { name: string; body: string }[] }) {
  return (
    <article className="flex min-w-0 flex-col gap-4">
      <h3 className="text-heading">{title}</h3>
      <dl className="flex flex-col border-t border-border-strong">
        {rows.map(({ name, body }) => (
          <div key={name} className="flex flex-col gap-1.5 border-b border-border py-5">
            <dt className="text-title text-pretty">{name}</dt>
            <dd className="text-body text-pretty text-muted-foreground">{body}</dd>
          </div>
        ))}
      </dl>
    </article>
  )
}

export function Benchmarks({ signedIn = false }: { signedIn?: boolean }) {
  const sizes = PARTS.flatMap((part) => setsOf(part).map((set) => set.recordings))
  const method = [
    {
      name: m['benchmarks.method_input_value'](),
      body: m['benchmarks.method_input_detail'](),
    },
    {
      name: m['benchmarks.method_match_value']({ ms: String(ONSET_MS) }),
      body: m['benchmarks.method_match_detail'](),
    },
    {
      name: m['benchmarks.method_score_value']({ scale: String(SCALE) }),
      body: m['benchmarks.method_score_detail'](),
    },
    {
      name: m['benchmarks.method_heldout_value'](),
      body: m['benchmarks.method_heldout_detail'](),
    },
  ]
  const limits = [
    {
      name: m['benchmarks.limit_small'](),
      body: m['benchmarks.limit_small_body']({
        low: String(Math.min(...sizes)),
        high: String(Math.max(...sizes)),
      }),
    },
    { name: m['benchmarks.limit_bands'](), body: m['benchmarks.limit_bands_body']() },
    { name: m['benchmarks.limit_songs'](), body: m['benchmarks.limit_songs_body']() },
    { name: m['benchmarks.limit_feel'](), body: m['benchmarks.limit_feel_body']() },
  ]
  return (
    <Page>
      <section
        aria-labelledby="benchmarks-title"
        className="pt-14 pb-24 sm:pt-20 sm:pb-32 lg:pb-40"
      >
        <div className={cn(SITE, 'grid items-end gap-x-16 gap-y-8 lg:grid-cols-12')}>
          {/* Neither the title nor the sentence animates in: one of them is the LCP. */}
          <h1 id="benchmarks-title" className="text-show text-balance lg:col-span-7">
            {m['benchmarks.headline']()}
          </h1>
          <div className="flex flex-col items-start gap-4 lg:col-span-5 lg:pb-2">
            <p className="max-w-[44ch] text-deck text-pretty text-muted-foreground">
              {m['benchmarks.intro']()}
            </p>
            <p className="text-body-sm text-pretty text-faint-foreground tabular-nums">
              {m['benchmarks.measured']({
                date: DATE.format(MEASURED),
                recordings: String(TOTAL_RECORDINGS),
                sets: String(TOTAL_SETS),
              })}
            </p>
          </div>
        </div>
        <section
          aria-labelledby="overview-title"
          className={cn(SITE, 'arrive flex flex-col gap-5 pt-14 sm:pt-20')}
        >
          <Overview />
          <Caption>
            {m['benchmarks.overview_caption']({
              piano: String(range('piano').low),
              low: String(range('guitar').low),
              high: String(range('guitar').high),
              vocals: span(range('vocals').low, range('vocals').high),
            })}
          </Caption>
        </section>
      </section>

      <Figures
        id="sets-title"
        ground="alt"
        title={m['benchmarks.parts_title']()}
        body={m['benchmarks.parts_tail']()}
      >
        <SetsTable />
        <Caption>
          {m['benchmarks.table_legend']({
            guitar: DATE.format(MEASURED),
            pass: DATE.format(PASS),
          })}
        </Caption>
        <ol className="flex max-w-reading list-decimal flex-col gap-1.5 pl-4 text-caption text-pretty text-muted-foreground">
          {[
            m['benchmarks.note_drums'](),
            m['benchmarks.note_vocals']({ ms: String(POP_LABEL_SHIFT_MS) }),
          ].map((note, i) => (
            <li key={note} id={`note-${i + 1}`} className="scroll-mt-32 pl-1">
              {note}
            </li>
          ))}
        </ol>
      </Figures>

      <Figures
        id="more-title"
        title={m['benchmarks.more_title']()}
        body={m['benchmarks.more_tail']()}
      >
        <FactsTable />
        <Caption>{m['benchmarks.more_legend']({ scale: String(SCALE) })}</Caption>
      </Figures>

      <Figures
        id="method-title"
        ground="alt"
        title={m['benchmarks.method_title']()}
        body={m['benchmarks.method_tail']()}
      >
        <div className="grid gap-x-10 gap-y-12 sm:grid-cols-2">
          <Rows title={m['benchmarks.method_rules']()} rows={method} />
          <Rows title={m['benchmarks.limits_title']()} rows={limits} />
        </div>
      </Figures>

      <Close
        id="try"
        title={m['benchmarks.close_title']()}
        body={m['benchmarks.close_body']()}
        signedIn={signedIn}
        note={
          <Link to="/instruments" className={ARROW_LINK}>
            {m['benchmarks.close_parts']()}
            <LinkArrow />
          </Link>
        }
      />
    </Page>
  )
}
