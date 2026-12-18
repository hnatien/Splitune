import { Link } from '@tanstack/react-router'
import { ChevronRightIcon } from 'lucide-react'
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
  TEST_SETS,
  type TestSet,
  TOTAL_RECORDINGS,
  TOTAL_SETS,
} from './benchmarks-data'
import {
  CHAPTER,
  GRID,
  MORE,
  NoteMark,
  Notes,
  SectionRow,
  type Spec,
  Specs,
  Statement,
  TILE,
} from './page-kit'
import { Reveal } from './reveal'
import { useCurrentSection } from './use-current-section'

// Benchmarks (27 §3.2): how many notes each part gets right, as measured. A visitor asks "how
// right will my part be?", and the answer depends on the song, so no part gets one flattering
// number: the overview draws every test set of a part on one 0–100 scale, and each part's tile
// lists its test sets from best to worst with what was measured beside them. Every figure comes
// from `benchmarks-data.ts` (the eval reports' held-out figures), so the overview, the tiles and
// the table at the foot cannot disagree. Marks are ink on the ground, as everywhere (26 §4.5):
// today's score is the ink bar, the score before the last change a thin grey one under it, and
// every value is also written out, so nothing is told by a bar alone. A part's hue is the 4 px
// rule beside its name (26 §4.4). Nothing moves but the chapters arriving.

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

/** Every test set of a part, as the sets and the recordings they hold. */
const sizeOf = (part: Part) => ({
  sets: setsOf(part).length,
  recordings: setsOf(part).reduce((sum, set) => sum + set.recordings, 0),
})

const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** The days of the last changes (docs/progress-log.md, the accuracy pass and the guitar chain). */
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

const BOARD_ROW =
  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-8 gap-y-3 lg:grid-cols-[10rem_minmax(0,1fr)_8rem]'

const OVERVIEW: Record<Part, () => string> = {
  guitar: () => m['benchmarks.overview_guitar'](),
  bass: () => m['benchmarks.overview_bass'](),
  piano: () => m['benchmarks.overview_piano'](),
  drums: () => m['benchmarks.overview_drums'](),
  vocals: () => m['benchmarks.overview_vocals'](),
}

/** The scale's marks: none, half and all of the notes. */
const TICKS = [0, 50, 100] as const
const tickAt = (tick: number): React.CSSProperties =>
  tick === 100 ? { right: 0 } : { left: `${tick}%` }

/**
 * The overview: one row a part, all on the same 0–100 scale. A dot is a test set and the grey bar
 * behind the dots runs from the part's lowest score to its highest, so how far a part's results
 * spread is as plain as how high they sit. The row's words and its range say the same.
 */
function Scoreboard() {
  return (
    <div className={cn(TILE, 'bg-background px-7 py-4 sm:px-10 sm:py-6')}>
      <ul className="flex flex-col">
        {PARTS.map((part) => {
          const { low, high } = range(part)
          const size = sizeOf(part)
          return (
            <li key={part} className={cn(BOARD_ROW, 'border-b border-border py-6')}>
              <a
                href={`#${part}`}
                className="w-fit rounded-media text-heading underline-offset-4 hover:underline"
              >
                <PartName part={part} />
              </a>
              <p
                aria-hidden
                className="text-right text-tile whitespace-nowrap tabular-nums lg:order-last"
              >
                {span(low, high)}
              </p>
              <div className="col-span-full flex flex-col gap-2.5 lg:col-span-1">
                <div
                  role="img"
                  aria-label={m['benchmarks.overview_alt']({
                    part: instrumentLabel(part),
                    low: String(low),
                    high: String(high),
                    sets: String(size.sets),
                  })}
                  className="relative h-6"
                >
                  {TICKS.map((tick) => (
                    <span
                      key={tick}
                      className="absolute inset-y-0 w-px bg-border"
                      style={tickAt(tick)}
                    />
                  ))}
                  <span
                    className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full bg-edge"
                    style={{ left: `${low}%`, width: `${high - low}%` }}
                  />
                  {setsOf(part).map((set) => (
                    <span
                      key={set.id}
                      className="absolute top-1/2 size-3.5 -translate-1/2 rounded-full bg-foreground ring-2 ring-background"
                      style={{ left: `${score(set.f1)}%` }}
                    />
                  ))}
                </div>
                <p className="text-body-sm text-pretty text-muted-foreground">{OVERVIEW[part]()}</p>
              </div>
            </li>
          )
        })}
        <li aria-hidden className={cn(BOARD_ROW, 'pt-3 pb-2')}>
          <div className="relative col-span-full h-4 text-caption text-muted-foreground tabular-nums lg:col-span-1 lg:col-start-2">
            <span className="absolute left-0">0</span>
            <span className="absolute left-1/2 -translate-x-1/2">50</span>
            <span className="absolute right-0">100</span>
          </div>
        </li>
      </ul>
    </div>
  )
}

/** A score as a bar on the 0–100 scale; the score before it, if any, thin and grey under it. */
function Bars({ now, before }: { now: number; before?: number | undefined }) {
  return (
    <div aria-hidden className="flex flex-col gap-1">
      <span className="block h-2.5 rounded-full bg-border">
        <span className="block h-full rounded-full bg-foreground" style={{ width: `${now}%` }} />
      </span>
      {before !== undefined && (
        <span className="block h-1 rounded-full bg-edge" style={{ width: `${before}%` }} />
      )}
    </div>
  )
}

/** One test set of a part: what it is, what it is made of, its score, and the score before. */
function SetRow({ part, set }: { part: Part; set: TestSet }) {
  const copy = copyOf(part, set)
  const now = score(set.f1)
  const before = set.before === undefined ? undefined : score(set.before)
  return (
    <li className="flex flex-col gap-3 border-t border-border py-5">
      <div className="flex items-end justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-title text-pretty">
            {copy.name()}
            {copy.note && <NoteMark n={copy.note} />}
          </span>
          <span className="text-body-sm text-pretty text-muted-foreground">
            {m['benchmarks.set_meta']({ source: copy.source(), count: String(set.recordings) })}
          </span>
        </div>
        <p className="flex shrink-0 items-baseline gap-2.5 tabular-nums">
          {before !== undefined && (
            <span className="text-body-sm text-muted-foreground">
              {m['benchmarks.score_before']({ score: String(before) })}
            </span>
          )}
          <span aria-hidden className="text-readout">
            {now}
          </span>
          <span className="sr-only">{m['benchmarks.score_alt']({ score: String(now) })}</span>
        </p>
      </div>
      <Bars now={now} before={before} />
    </li>
  )
}

type Fact = { value: string; label: string }

/** What else was measured for a part: the figure over the words that say what it counts. */
function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
      {facts.map((fact) => (
        <div
          key={fact.label}
          className="flex flex-col-reverse justify-end gap-1 border-t border-border py-4"
        >
          <dt className="text-body-sm text-pretty text-muted-foreground">{fact.label}</dt>
          <dd className="text-heading tabular-nums">{fact.value}</dd>
        </div>
      ))}
    </dl>
  )
}

const inN = (value: number, of: number) =>
  m['benchmarks.in_n']({ count: String(Math.round(value * of)), of: String(of) })

/** A part's own words: the one sentence to take away, how its recordings are made, its facts. */
function partCopy(part: Part): { take: string; setup: string; facts: Fact[] } {
  switch (part) {
    case 'guitar': {
      const [acoustic, clean, amp] = EXTRA.guitar.tab
      return {
        take: m['benchmarks.guitar_take']({
          missed: String(Math.round((1 - TEST_SETS.guitar[2].recall) * 10)),
        }),
        setup: m['benchmarks.guitar_setup'](),
        facts: [
          {
            value: String(score(acoustic)),
            label: m['benchmarks.guitar_fact_tab']({
              clean: String(score(clean)),
              amp: String(score(amp)),
            }),
          },
          {
            value: m['benchmarks.in_n']({
              count: String(EXTRA.guitar.bends.found),
              of: String(EXTRA.guitar.bends.of),
            }),
            label: m['benchmarks.guitar_fact_bends'](),
          },
        ],
      }
    }
    case 'bass': {
      const electric = TEST_SETS.bass[1]
      const [low, high] = EXTRA.bass.electricInterval
      return {
        take: m['benchmarks.bass_take']({
          gain: String(score(electric.f1) - score(electric.before)),
          count: String(electric.recordings),
          score: String(score(electric.f1)),
        }),
        setup: m['benchmarks.bass_setup'](),
        facts: [
          { value: span(score(low), score(high)), label: m['benchmarks.bass_fact_interval']() },
          { value: String(score(EXTRA.bass.upright)), label: m['benchmarks.bass_fact_upright']() },
        ],
      }
    }
    case 'piano':
      return {
        take: m['benchmarks.piano_take'](),
        setup: m['benchmarks.piano_setup'](),
        facts: [
          { value: inN(EXTRA.piano.sure, 20), label: m['benchmarks.piano_fact_sure']() },
          { value: inN(EXTRA.piano.probably, 10), label: m['benchmarks.piano_fact_probably']() },
          { value: inN(EXTRA.piano.unsure, 10), label: m['benchmarks.piano_fact_unsure']() },
          { value: inN(EXTRA.piano.staff, 10), label: m['benchmarks.piano_fact_staff']() },
        ],
      }
    case 'drums':
      return {
        take: m['benchmarks.drums_take'](),
        setup: m['benchmarks.drums_setup'](),
        facts: [
          {
            value: String(score(EXTRA.drums.all)),
            label: m['benchmarks.drums_fact_all']({
              count: String(sizeOf('drums').recordings),
            }),
          },
        ],
      }
    case 'vocals': {
      const [pop, solo] = EXTRA.vocals.onsetOnly
      return {
        take: m['benchmarks.vocals_take']({
          people: String(score(EXTRA.vocals.annotators)),
          score: String(score(TEST_SETS.vocals[1].f1)),
        }),
        setup: m['benchmarks.vocals_setup'](),
        facts: [
          {
            value: m['benchmarks.pair']({ a: String(score(pop)), b: String(score(solo)) }),
            label: m['benchmarks.vocals_fact_timing'](),
          },
          {
            value: String(score(EXTRA.vocals.annotators)),
            label: m['benchmarks.vocals_fact_people'](),
          },
          { value: inN(EXTRA.vocals.curve, 100), label: m['benchmarks.vocals_fact_curve']() },
        ],
      }
    }
  }
}

const PIECES: Record<(typeof EXTRA.drums.pieces)[number]['id'], () => string> = {
  kick: () => m['benchmarks.drums_kick'](),
  snare: () => m['benchmarks.drums_snare'](),
  hihat: () => m['benchmarks.drums_hihat'](),
  cymbals: () => m['benchmarks.drums_cymbals'](),
  toms: () => m['benchmarks.drums_toms'](),
}

/** The drum score by drum: the same bar, one line a drum. */
function Pieces() {
  return (
    <div className="flex flex-col gap-3 pt-7">
      <h4 className="text-label text-muted-foreground">
        {m['benchmarks.drums_pieces']({ count: String(sizeOf('drums').recordings) })}
      </h4>
      <ul className="flex flex-col gap-2.5">
        {EXTRA.drums.pieces.map((piece) => (
          <li
            key={piece.id}
            className="grid grid-cols-[4.5rem_minmax(0,1fr)_2rem] items-center gap-4 text-body"
          >
            <span>{PIECES[piece.id]()}</span>
            <Bars now={score(piece.f1)} />
            <span className="text-right text-label tabular-nums">
              <span aria-hidden>{score(piece.f1)}</span>
              <span className="sr-only">
                {m['benchmarks.score_alt']({ score: String(score(piece.f1)) })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A part's tile: what to take away and what else was measured, beside its test sets. */
function PartTile({ part }: { part: Part }) {
  const { take, setup, facts } = partCopy(part)
  return (
    <Reveal
      as="article"
      id={part}
      aria-labelledby={`${part}-title`}
      className={cn(
        TILE,
        'grid gap-x-14 gap-y-8 bg-panel p-7 sm:p-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]',
      )}
    >
      <div className="flex flex-col gap-5">
        <h3 id={`${part}-title`} className="text-tile">
          <PartName part={part} className="gap-3.5" />
        </h3>
        <p className="text-intro text-pretty">{take}</p>
        <p className="text-body text-pretty text-muted-foreground">{setup}</p>
        {facts.length > 0 && <Facts facts={facts} />}
      </div>
      <div className="flex flex-col">
        <ul className="flex flex-col border-b border-border">
          {setsOf(part).map((set) => (
            <SetRow key={set.id} part={part} set={set} />
          ))}
        </ul>
        {part === 'drums' && <Pieces />}
      </div>
    </Reveal>
  )
}

/** What the two bars of a test set are, with a sample of each. */
function BarLegend() {
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-body-sm text-muted-foreground">
      <li className="flex items-center gap-2.5">
        <span aria-hidden className="h-2.5 w-8 rounded-full bg-foreground" />
        {m['benchmarks.parts_legend_now']()}
      </li>
      <li className="flex items-center gap-2.5">
        <span aria-hidden className="h-1 w-8 rounded-full bg-edge" />
        {m['benchmarks.parts_legend_before']()}
      </li>
    </ul>
  )
}

const NUMBER = 'px-2 py-3.5 text-right tabular-nums sm:px-4'

/**
 * Every figure of the page as one table: the same rows, with found and right beside the score.
 * A phone leaves out the score before, which each part's tile already says.
 */
function AllNumbers() {
  const head = 'border-b border-border-strong py-3 font-normal text-muted-foreground'
  return (
    <table
      aria-labelledby="numbers-title"
      className="w-full border-separate border-spacing-0 text-left text-body"
    >
      <thead>
        <tr className="text-body-sm">
          <th scope="col" className={cn(head, 'pr-2')}>
            {m['benchmarks.col_set']()}
          </th>
          {[
            m['benchmarks.col_score'](),
            m['benchmarks.col_found'](),
            m['benchmarks.col_right'](),
          ].map((name) => (
            <th key={name} scope="col" className={cn(head, 'px-2 text-right sm:px-4')}>
              {name}
            </th>
          ))}
          <th scope="col" className={cn(head, 'px-2 text-right max-sm:hidden sm:px-4')}>
            {m['benchmarks.col_before']()}
          </th>
        </tr>
      </thead>
      {PARTS.map((part) => (
        <tbody key={part}>
          <tr>
            <th scope="colgroup" colSpan={5} className="pt-9 pb-2 text-title">
              <PartName part={part} />
            </th>
          </tr>
          {setsOf(part).map((set) => (
            <tr
              key={set.id}
              className="align-baseline transition-colors duration-(--duration-base) ease-standard hover:bg-hover hover:transition-none *:border-t *:border-border"
            >
              <th scope="row" className="py-3.5 pr-2 font-normal text-pretty">
                {copyOf(part, set).name()}
              </th>
              <td className={cn(NUMBER, 'text-label')}>{score(set.f1)}</td>
              <td className={cn(NUMBER, 'text-muted-foreground')}>{score(set.recall)}</td>
              <td className={cn(NUMBER, 'text-muted-foreground')}>{score(set.precision)}</td>
              <td className={cn(NUMBER, 'text-muted-foreground max-sm:hidden')}>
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
          ))}
        </tbody>
      ))}
    </table>
  )
}

const SECTIONS = [
  { id: 'overview', name: () => m['benchmarks.nav_overview']() },
  ...PARTS.map((part) => ({ id: part, name: () => instrumentLabel(part) })),
  { id: 'changes', name: () => m['benchmarks.nav_changes']() },
  { id: 'method', name: () => m['benchmarks.nav_method']() },
]

export function Benchmarks({ signedIn = false }: { signedIn?: boolean }) {
  const current = useCurrentSection(SECTIONS.map((section) => section.id))
  const reading = [
    { title: m['benchmarks.read_score_title'](), body: m['benchmarks.read_score']() },
    { title: m['benchmarks.read_match_title'](), body: m['benchmarks.read_match']() },
    { title: m['benchmarks.read_heldout_title'](), body: m['benchmarks.read_heldout']() },
  ]
  const [acoustic, clean, amp] = TEST_SETS.guitar
  const [slakh, electric] = TEST_SETS.bass
  const [pop, solo] = TEST_SETS.vocals
  const s = (value: number) => String(score(value))
  const changeName = (date: Date, part: string) =>
    m['benchmarks.change_name']({ date: DATE.format(date), part })
  const changes: Spec[] = [
    {
      name: changeName(MEASURED, instrumentLabel('guitar')),
      value: m['benchmarks.changes_guitar'](),
      detail: m['benchmarks.changes_guitar_detail']({
        a0: s(acoustic.before),
        a1: s(acoustic.f1),
        b0: s(clean.before),
        b1: s(clean.f1),
        c0: s(amp.before),
        c1: s(amp.f1),
      }),
    },
    {
      name: changeName(PASS, instrumentLabel('bass')),
      value: m['benchmarks.changes_bass'](),
      detail: m['benchmarks.changes_bass_detail']({
        a0: s(electric.before),
        a1: s(electric.f1),
        b0: s(slakh.before),
        b1: s(slakh.f1),
      }),
    },
    {
      name: changeName(PASS, instrumentLabel('vocals')),
      value: m['benchmarks.changes_vocals'](),
      detail: m['benchmarks.changes_vocals_detail']({
        a0: s(solo.before),
        a1: s(solo.f1),
        b1: s(pop.f1),
      }),
    },
    {
      name: changeName(PASS, m['benchmarks.changes_rest_name']()),
      value: m['benchmarks.changes_rest'](),
      detail: m['benchmarks.changes_rest_detail']({
        candidate: s(EXTRA.drums.candidate),
        current: s(EXTRA.drums.all),
      }),
    },
  ]
  const method: Spec[] = [
    {
      name: m['benchmarks.method_input'](),
      value: m['benchmarks.method_input_value'](),
      detail: m['benchmarks.method_input_detail'](),
    },
    {
      name: m['benchmarks.method_match'](),
      value: m['benchmarks.method_match_value'](),
      detail: m['benchmarks.method_match_detail'](),
    },
    {
      name: m['benchmarks.method_score'](),
      value: m['benchmarks.method_score_value'](),
      detail: m['benchmarks.method_score_detail'](),
    },
    {
      name: m['benchmarks.method_heldout'](),
      value: m['benchmarks.method_heldout_value'](),
      detail: m['benchmarks.method_heldout_detail'](),
    },
    {
      name: m['benchmarks.method_rounding'](),
      value: m['benchmarks.method_rounding_value'](),
      detail: m['benchmarks.method_rounding_detail'](),
    },
  ]
  const sizes = PARTS.flatMap((part) => setsOf(part).map((set) => set.recordings))
  const limits = [
    {
      title: m['benchmarks.limit_small'](),
      body: m['benchmarks.limit_small_body']({
        low: String(Math.min(...sizes)),
        high: String(Math.max(...sizes)),
      }),
    },
    { title: m['benchmarks.limit_bands'](), body: m['benchmarks.limit_bands_body']() },
    { title: m['benchmarks.limit_songs'](), body: m['benchmarks.limit_songs_body']() },
    { title: m['benchmarks.limit_feel'](), body: m['benchmarks.limit_feel_body']() },
  ]
  return (
    <div className="stage-ground bg-background">
      <header
        className={cn(
          GRID,
          'flex flex-col items-center gap-6 pt-16 pb-10 text-center sm:pt-28 sm:pb-14',
        )}
      >
        <Statement
          as="h1"
          size="headline"
          stacked
          claim={m['benchmarks.headline']()}
          tail={m['benchmarks.intro']()}
        />
        <p className="text-body text-pretty text-muted-foreground tabular-nums">
          {m['benchmarks.measured']({
            date: DATE.format(MEASURED),
            recordings: String(TOTAL_RECORDINGS),
            sets: String(TOTAL_SETS),
          })}
        </p>
      </header>

      <SectionRow
        label={m['benchmarks.nav']()}
        sections={SECTIONS.map(({ id, name }) => ({ id, name: name() }))}
        current={current}
      />

      <section id="overview" aria-labelledby="overview-title" className={cn(CHAPTER, 'bg-panel')}>
        <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
          <Reveal className="text-center">
            <Statement
              id="overview-title"
              stacked
              claim={m['benchmarks.overview_title']()}
              tail={m['benchmarks.overview_tail']()}
            />
          </Reveal>
          <Reveal order={1} className="flex flex-col gap-5">
            <Scoreboard />
            <p className="text-center text-body-sm text-pretty text-muted-foreground">
              {m['benchmarks.overview_legend']()}
            </p>
          </Reveal>
          <ul className="grid gap-x-10 gap-y-8 lg:grid-cols-3">
            {reading.map(({ title, body }, i) => (
              <Reveal as="li" key={title} order={i} className="flex flex-col gap-2">
                <h3 className="text-heading text-balance">{title}</h3>
                <p className="max-w-[52ch] text-lead text-pretty text-muted-foreground">{body}</p>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="parts-title" className={CHAPTER}>
        <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
          <Reveal className="flex flex-col gap-8 text-center">
            <Statement
              id="parts-title"
              stacked
              claim={m['benchmarks.parts_title']()}
              tail={m['benchmarks.parts_tail']()}
            />
            <BarLegend />
          </Reveal>
          <div className="flex flex-col gap-4 lg:gap-5">
            {PARTS.map((part) => (
              <PartTile key={part} part={part} />
            ))}
          </div>
        </div>
      </section>

      <section id="changes" aria-labelledby="changes-title" className={cn(CHAPTER, 'bg-panel')}>
        <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
          <Reveal className="text-center">
            <Statement
              id="changes-title"
              stacked
              claim={m['benchmarks.changes_title']()}
              tail={m['benchmarks.changes_tail']()}
            />
          </Reveal>
          <Reveal order={1} className="flex flex-col gap-8">
            <Specs rows={changes} />
            <p className="max-w-reading text-lead text-pretty text-muted-foreground">
              {m['benchmarks.changes_lost']()}
            </p>
          </Reveal>
        </div>
      </section>

      <section id="method" aria-labelledby="method-title" className={CHAPTER}>
        <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
          <Reveal className="text-center">
            <Statement
              id="method-title"
              stacked
              claim={m['benchmarks.method_title']()}
              tail={m['benchmarks.method_tail']()}
            />
          </Reveal>
          <Reveal order={1}>
            <Specs rows={method} />
          </Reveal>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-5">
            <Reveal as="article" className={cn(TILE, 'flex flex-col gap-4 bg-panel p-7 sm:p-10')}>
              <h3 id="numbers-title" className="text-tile text-balance">
                {m['benchmarks.table_title']()}
              </h3>
              <p className="text-body text-pretty text-muted-foreground">
                {m['benchmarks.table_legend']()}
              </p>
              <AllNumbers />
            </Reveal>
            <Reveal
              as="article"
              order={1}
              className={cn(TILE, 'flex flex-col gap-6 bg-panel p-7 sm:p-10 lg:sticky lg:top-32')}
            >
              <h3 className="text-tile text-balance">{m['benchmarks.limits_title']()}</h3>
              <dl className="flex flex-col border-b border-border">
                {limits.map(({ title, body }) => (
                  <div key={title} className="flex flex-col gap-1 border-t border-border py-4">
                    <dt className="text-title">{title}</dt>
                    <dd className="text-body text-pretty text-muted-foreground">{body}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </div>
        </div>
      </section>

      <section aria-labelledby="try" className={cn(CHAPTER, 'bg-panel')}>
        <Reveal className={cn(GRID, 'flex flex-col items-center gap-5 text-center')}>
          <Statement id="try" claim={m['benchmarks.close_title']()} className="max-w-[16ch]" />
          <p className="max-w-[40ch] text-intro text-pretty text-muted-foreground">
            {m['benchmarks.close_body']()}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-2">
            {signedIn ? (
              <Link to="/library" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
                {m['home.cta_library']()}
              </Link>
            ) : (
              <Link to="/start" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
                {m['home.cta_example']()}
              </Link>
            )}
            <Link to="/instruments" className={MORE}>
              {m['benchmarks.close_parts']()}
              <ChevronRightIcon aria-hidden className="size-4" />
            </Link>
          </div>
        </Reveal>
      </section>

      <Notes items={[m['benchmarks.note_drums'](), m['benchmarks.note_vocals']()]} />
    </div>
  )
}
