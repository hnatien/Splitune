import { Link } from '@tanstack/react-router'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import {
  EXTRA,
  MEASURED,
  PARTS,
  type Part,
  range,
  score,
  setsOf,
  type TEST_SETS,
  type TestSet,
  TOTAL_RECORDINGS,
  TOTAL_SETS,
} from './benchmarks-data'
import { GRID, JOINED, NoteMark, Statement } from './page-kit'

// Benchmarks (27 §3.2): how many notes each part gets right, as measured. A visitor asks "how
// right will my part be?", and the answer depends on the song, so no part gets one flattering
// number. Built like Home (two-tone headings on the content edge, cells joined by hairlines) and,
// for the figures, like a model card: almost everything is a chart or a table, with one line of
// words under each. Four answers: every part on one scale (a chart), every test set (a table
// with a bar a row), what else a player would notice (a table and a chart), and how it is
// measured beside what the numbers leave out. Every figure comes from `benchmarks-data.ts`, so
// no two places can disagree. Marks are ink on the ground (26 §4.5) and every value a bar shows
// is also written, so nothing is told by a bar alone; a part's hue is the rule beside its name
// (26 §4.4). Nothing moves; only the close is centred.

const SECTION = 'py-20 sm:py-28'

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

/** The day of the accuracy pass that last changed bass and vocals (docs/progress-log.md). */
const PASS = new Date(Date.UTC(2026, 11, 17))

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

/** A section's words: the heading on the leading edge, and beside it what else it needs. */
function Words({
  id,
  claim,
  tail,
  children,
}: {
  id: string
  claim: string
  tail: string
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
      <Statement
        id={id}
        size="section"
        stacked
        claim={claim}
        tail={tail}
        className="max-w-[30ch]"
      />
      {children}
    </div>
  )
}

/** A frame round a chart or a table: the hairline of the joined cells, with no cells. */
const FRAME = 'overflow-hidden rounded-dialog border border-border'

/** One line of words under a chart or a table. */
function Caption({ children }: { children: React.ReactNode }) {
  return <p className="max-w-reading text-body-sm text-pretty text-muted-foreground">{children}</p>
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
const PLOT = 'relative h-60 sm:h-72'

/**
 * Bars on a 0–100 scale, as a model card draws them: a frame with the title and what the bars
 * count, an optional legend, gridlines with the scale beside them, every value printed over its
 * bar and each group named under it. The picture is hidden from a screen reader; `children`
 * says the same in words.
 */
function BarChart({
  title,
  aside,
  legend,
  groups,
  children,
}: {
  title: string
  aside?: string
  legend?: { label: string; hue: string }[]
  groups: ChartGroup[]
  children: React.ReactNode
}) {
  const flex = (group: ChartGroup): React.CSSProperties => ({
    flexGrow: group.bars.length,
    flexBasis: 0,
  })
  return (
    <figure className="flex min-w-0 flex-col gap-4 p-6 sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <figcaption className="text-title">{title}</figcaption>
        {aside && <p className="text-body-sm text-muted-foreground tabular-nums">{aside}</p>}
      </div>
      {legend && (
        <ul aria-hidden className="flex flex-wrap gap-x-5 gap-y-2 text-body-sm">
          {legend.map((item) => (
            <li key={item.label} className="flex items-center gap-2">
              <span className={cn('size-2.5', item.hue)} />
              {item.label}
            </li>
          ))}
        </ul>
      )}
      <div className="sr-only">{children}</div>
      <div aria-hidden className="-mx-6 overflow-x-auto px-6 pt-6 sm:-mx-8 sm:px-8">
        <div
          className={cn(
            'grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3',
            // Many bars: below `md` the plot keeps its width and scrolls inside the frame.
            'max-md:min-w-[36rem]',
          )}
        >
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
    <div className={FRAME}>
      <BarChart
        title={m['benchmarks.chart_title']()}
        aside={m['benchmarks.chart_size']({
          sets: String(TOTAL_SETS),
          recordings: String(TOTAL_RECORDINGS),
        })}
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
                  sets: String(setsOf(part).length),
                })}
              </li>
            )
          })}
        </ul>
      </BarChart>
    </div>
  )
}

const HEAD = 'py-3 font-normal text-body-sm text-muted-foreground'
const CELL = 'border-t border-border py-3.5'

/** Every test set as one table, a part to a group, best to worst, with a bar a row. */
function SetsTable() {
  return (
    <div className={FRAME}>
      <table
        aria-labelledby="sets-title"
        className="w-full border-separate border-spacing-0 text-left text-body"
      >
        <thead>
          <tr>
            <th scope="col" className={cn(HEAD, 'pr-4 pl-6 sm:pl-8')}>
              {m['benchmarks.col_set']()}
            </th>
            <th scope="col" className={cn(HEAD, 'w-[30%] px-4 max-md:hidden')}>
              <span className="sr-only">{m['benchmarks.col_score']()}</span>
            </th>
            <th scope="col" className={cn(HEAD, 'px-4 text-right')}>
              {m['benchmarks.col_score']()}
            </th>
            <th scope="col" className={cn(HEAD, 'pr-6 pl-4 text-right max-sm:hidden sm:pr-8')}>
              {m['benchmarks.col_before']()}
            </th>
          </tr>
        </thead>
        {PARTS.map((part) => (
          <tbody key={part}>
            <tr>
              <th
                scope="colgroup"
                colSpan={4}
                className="border-t border-border bg-panel px-6 py-2.5 font-normal text-title sm:px-8"
              >
                <PartName part={part} />
              </th>
            </tr>
            {setsOf(part).map((set) => {
              const copy = copyOf(part, set)
              const now = score(set.f1)
              return (
                <tr key={set.id} className="align-middle">
                  <th scope="row" className={cn(CELL, 'pr-4 pl-6 font-normal sm:pl-8')}>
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
                  <td className={cn(CELL, 'px-4 max-md:hidden')}>
                    <Bar value={now} hue={HUE[part]} />
                  </td>
                  <td className={cn(CELL, 'px-4 text-right text-heading tabular-nums')}>
                    <span aria-hidden>{now}</span>
                    <span className="sr-only">
                      {m['benchmarks.score_alt']({ score: String(now) })}
                    </span>
                  </td>
                  <td
                    className={cn(
                      CELL,
                      'pr-6 pl-4 text-right text-muted-foreground tabular-nums max-sm:hidden sm:pr-8',
                    )}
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
    </div>
  )
}

const PIECES: Record<(typeof EXTRA.drums.pieces)[number]['id'], () => string> = {
  kick: () => m['benchmarks.drums_kick'](),
  snare: () => m['benchmarks.drums_snare'](),
  hihat: () => m['benchmarks.drums_hihat'](),
  cymbals: () => m['benchmarks.drums_cymbals'](),
  toms: () => m['benchmarks.drums_toms'](),
}

const inN = (value: number, of: number) =>
  m['benchmarks.in_n']({ count: String(Math.round(value * of)), of: String(of) })

/** What else was measured, a part to a group: what it counts, and the figure. */
function facts(): { part: Part; note?: string; rows: { label: string; value: string }[] }[] {
  const drumRecordings = setsOf('drums').reduce((sum, set) => sum + set.recordings, 0)
  const [acoustic, clean, amp] = EXTRA.guitar.tab
  return [
    {
      part: 'guitar',
      rows: [
        {
          label: m['benchmarks.guitar_fact_tab'](),
          value: m['benchmarks.pair']({
            a: m['benchmarks.pair']({ a: String(score(acoustic)), b: String(score(clean)) }),
            b: String(score(amp)),
          }),
        },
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
        { label: m['benchmarks.piano_fact_sure'](), value: inN(EXTRA.piano.sure, 20) },
        { label: m['benchmarks.piano_fact_probably'](), value: inN(EXTRA.piano.probably, 10) },
        { label: m['benchmarks.piano_fact_unsure'](), value: inN(EXTRA.piano.unsure, 10) },
        { label: m['benchmarks.piano_fact_staff'](), value: inN(EXTRA.piano.staff, 10) },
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
          <th scope="col" className={cn(HEAD, 'pr-4 pl-6 sm:pl-8')}>
            {m['benchmarks.col_measured']()}
          </th>
          <th scope="col" className={cn(HEAD, 'pr-6 pl-4 text-right sm:pr-8')}>
            {m['benchmarks.col_result']()}
          </th>
        </tr>
      </thead>
      {facts().map(({ part, note, rows }) => (
        <tbody key={part}>
          <tr>
            <th
              scope="colgroup"
              colSpan={2}
              className="border-t border-border bg-panel px-6 py-2.5 font-normal sm:px-8"
            >
              <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <span className="text-title">
                  <PartName part={part} />
                </span>
                {note && <span className="text-body-sm text-muted-foreground">{note}</span>}
              </span>
            </th>
          </tr>
          {rows.map((row) => (
            <tr key={row.label} className="align-baseline">
              <th
                scope="row"
                className={cn(CELL, 'pr-4 pl-6 font-normal text-body text-pretty sm:pl-8')}
              >
                {row.label}
              </th>
              <td
                className={cn(
                  CELL,
                  'pr-6 pl-4 text-right text-title whitespace-nowrap tabular-nums sm:pr-8',
                )}
              >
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
    <article className="flex flex-col gap-4 p-6 sm:p-8">
      <h3 className="text-title">{title}</h3>
      <dl className="flex flex-col">
        {rows.map(({ name, body }) => (
          <div key={name} className="flex flex-col gap-1 border-t border-border py-3.5">
            <dt className="text-body">{name}</dt>
            <dd className="text-body-sm text-pretty text-muted-foreground">{body}</dd>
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
      name: m['benchmarks.method_match_value'](),
      body: m['benchmarks.method_match_detail'](),
    },
    {
      name: m['benchmarks.method_score_value'](),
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
    <div className="stage-ground bg-background">
      <header className={cn(GRID, 'flex flex-col gap-5 pt-14 pb-4 sm:pt-20')}>
        <Statement
          as="h1"
          stacked
          claim={m['benchmarks.headline']()}
          tail={m['benchmarks.intro']()}
          className="max-w-[22ch]"
        />
        <p className="text-body text-pretty text-muted-foreground tabular-nums">
          {m['benchmarks.measured']({
            date: DATE.format(MEASURED),
            recordings: String(TOTAL_RECORDINGS),
            sets: String(TOTAL_SETS),
          })}
        </p>
      </header>

      <section aria-labelledby="overview-title" className={SECTION}>
        <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-14')}>
          <Words
            id="overview-title"
            claim={m['benchmarks.overview_title']()}
            tail={m['benchmarks.overview_tail']()}
          />
          <div className="flex flex-col gap-4">
            <Overview />
            <Caption>
              {m['benchmarks.overview_caption']({
                piano: span(range('piano').low, range('piano').high),
                low: String(range('guitar').low),
                high: String(range('guitar').high),
                vocals: span(range('vocals').low, range('vocals').high),
              })}
            </Caption>
          </div>
        </div>
      </section>

      <section aria-labelledby="sets-title" className={SECTION}>
        <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-14')}>
          <Words
            id="sets-title"
            claim={m['benchmarks.parts_title']()}
            tail={m['benchmarks.parts_tail']()}
          />
          <div className="flex flex-col gap-4">
            <SetsTable />
            <Caption>
              {m['benchmarks.table_legend']({
                guitar: DATE.format(MEASURED),
                pass: DATE.format(PASS),
              })}
            </Caption>
            <ol className="flex max-w-reading list-decimal flex-col gap-1.5 pl-4 text-caption text-pretty text-muted-foreground">
              {[m['benchmarks.note_drums'](), m['benchmarks.note_vocals']()].map((note, i) => (
                <li key={note} id={`note-${i + 1}`} className="scroll-mt-32 pl-1">
                  {note}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section aria-labelledby="more-title" className={SECTION}>
        <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-14')}>
          <Words
            id="more-title"
            claim={m['benchmarks.more_title']()}
            tail={m['benchmarks.more_tail']()}
          />
          <div className={FRAME}>
            <FactsTable />
          </div>
        </div>
      </section>

      <section aria-labelledby="method-title" className={SECTION}>
        <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-14')}>
          <Words
            id="method-title"
            claim={m['benchmarks.method_title']()}
            tail={m['benchmarks.method_tail']()}
          />
          <div className={cn(JOINED, 'lg:grid-cols-2')}>
            <Rows title={m['benchmarks.method_rules']()} rows={method} />
            <Rows title={m['benchmarks.limits_title']()} rows={limits} />
          </div>
        </div>
      </section>

      <section aria-labelledby="try" className="mt-8 border-t border-border py-32 sm:py-44">
        <div className={cn(GRID, 'flex flex-col items-center gap-6 text-center')}>
          <Statement
            id="try"
            size="headline"
            claim={m['benchmarks.close_title']()}
            className="max-w-[16ch]"
          />
          <p className="max-w-[40ch] text-lead text-pretty text-muted-foreground">
            {m['benchmarks.close_body']()}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {signedIn ? (
              <Link to="/library" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
                {m['home.cta_library']()}
              </Link>
            ) : (
              <Link to="/start" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
                {m['home.cta_example']()}
              </Link>
            )}
            <Link to="/instruments" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              {m['benchmarks.close_parts']()}
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
