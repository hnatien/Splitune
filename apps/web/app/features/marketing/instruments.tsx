import { Link } from '@tanstack/react-router'
import { CheckIcon, ChevronRightIcon } from 'lucide-react'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { Status, type StatusKind } from '@/ui/status'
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

// Instruments and songs (27 §3.2): the site's spec sheet. A visitor asks "will it work for my
// instrument and my song?", so the page answers in rows, not in claims: what each part gets from
// one full analysis as a comparison (a table from `lg`, with its head held under the bar; one
// sheet per part below that, from the same rows), what piano and drums get in detail,
// what a song can be brought as and how big, and where the analysis struggles. A check is
// "included" and a dash "not available", each with the words for a screen reader; whatever
// qualifies a value is a numbered note at the foot of the page. Every row states what the code
// does today (packages/contracts/src/instruments.ts, services/ml/config, the import checks), and
// nothing moves but the chapters arriving.

type Cell = { text: string; note?: number } | boolean

const PARTS = ['guitar', 'bass', 'piano', 'drums', 'vocals'] as const
type Part = (typeof PARTS)[number]

/** Where each part stands, by the shape of its glyph and in words. */
const STANDING: Record<Part, { kind: StatusKind; label: () => string }> = {
  guitar: { kind: 'ready', label: () => m['instruments.status_ready']() },
  bass: { kind: 'ready', label: () => m['instruments.status_ready']() },
  piano: { kind: 'ready', label: () => m['instruments.status_ready']() },
  drums: { kind: 'ready', label: () => m['instruments.status_ready']() },
  vocals: { kind: 'ready', label: () => m['instruments.status_ready']() },
}

/** A row of the comparison and what each part has of it. */
function partRows(): { name: string; cells: Record<Part, Cell> }[] {
  return [
    {
      name: m['instruments.row_stem'](),
      cells: { guitar: true, bass: true, piano: true, drums: true, vocals: true },
    },
    {
      name: m['instruments.row_chords'](),
      cells: { guitar: true, bass: true, piano: true, drums: true, vocals: true },
    },
    {
      name: m['instruments.row_written'](),
      cells: {
        guitar: { text: m['instruments.written_tab']() },
        bass: { text: m['instruments.written_tab']() },
        piano: { text: m['instruments.written_piano']() },
        drums: { text: m['instruments.written_drums'](), note: 1 },
        vocals: { text: m['instruments.written_vocals'](), note: 2 },
      },
    },
    {
      name: m['instruments.row_staff'](),
      cells: {
        guitar: false,
        bass: false,
        piano: { text: m['instruments.staff_piano']() },
        drums: { text: m['instruments.staff_drums'](), note: 1 },
        vocals: false,
      },
    },
    {
      name: m['instruments.row_tuning'](),
      cells: {
        guitar: { text: m['instruments.tuning_guitar']() },
        bass: { text: m['instruments.tuning_bass']() },
        piano: false,
        drums: false,
        vocals: false,
      },
    },
    {
      name: m['instruments.row_example'](),
      cells: { guitar: true, bass: true, piano: true, drums: true, vocals: true },
    },
  ]
}

/** A cell: a check for included, a dash for not available (the words for a screen reader), or its value. */
function CellValue({ cell }: { cell: Cell }) {
  if (cell === true) {
    return (
      <span className="inline-flex">
        <CheckIcon aria-hidden strokeWidth={1.8} className="size-4.5" />
        <span className="sr-only">{m['pricing.included']()}</span>
      </span>
    )
  }
  if (cell === false) {
    return (
      <span className="inline-flex text-faint-foreground">
        <span aria-hidden>{'—'}</span>
        <span className="sr-only">{m['instruments.none']()}</span>
      </span>
    )
  }
  return (
    <span className="text-pretty">
      {cell.text}
      {cell.note && <NoteMark n={cell.note} />}
    </span>
  )
}

const HEAD = 'sticky top-28 border-b border-border-strong bg-panel py-4 align-bottom'

/** The comparison as a table, from `lg`: the parts across, their rows down, the head held. */
function PartsTable() {
  const rows = partRows()
  return (
    <table
      aria-labelledby="parts-title"
      className="w-full table-fixed border-separate border-spacing-0 text-left text-body max-lg:hidden"
    >
      <thead>
        <tr>
          <th scope="col" className={cn(HEAD, 'w-[22%] pr-4')}>
            <span className="sr-only">{m['pricing.feature']()}</span>
          </th>
          {PARTS.map((part) => (
            <th key={part} scope="col" className={cn(HEAD, 'px-3 font-normal')}>
              <span className="flex flex-col gap-1">
                <span className="text-heading">{instrumentLabel(part)}</span>
                <Status kind={STANDING[part].kind}>{STANDING[part].label()}</Status>
              </span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.name}
            className="align-top transition-colors duration-(--duration-base) ease-standard hover:bg-hover hover:transition-none *:border-b *:border-border"
          >
            <th scope="row" className="py-5 pr-4 font-normal text-pretty text-muted-foreground">
              {row.name}
            </th>
            {PARTS.map((part) => (
              <td key={part} className="px-3 py-5">
                <CellValue cell={row.cells[part]} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The same rows below `lg`: one sheet per part, its name and standing over its rows. */
function PartsSheets() {
  const rows = partRows()
  return (
    <ul className="flex flex-col gap-4 lg:hidden">
      {PARTS.map((part) => (
        <li key={part} className={cn(TILE, 'bg-background p-7 sm:p-10')}>
          <h3 className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-tile">
            {instrumentLabel(part)}
            <Status kind={STANDING[part].kind} className="self-center">
              {STANDING[part].label()}
            </Status>
          </h3>
          <dl className="mt-6 flex flex-col border-b border-border">
            {rows.map((row) => (
              <div
                key={row.name}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 border-t border-border py-3.5 text-body"
              >
                <dt className="text-pretty text-muted-foreground">{row.name}</dt>
                <dd>
                  <CellValue cell={row.cells[part]} />
                </dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  )
}

const SECTIONS = [
  { id: 'parts', name: () => m['instruments.nav_parts']() },
  { id: 'piano-drums', name: () => m['instruments.nav_detail']() },
  { id: 'songs', name: () => m['instruments.nav_songs']() },
  { id: 'limits', name: () => m['instruments.nav_limits']() },
] as const

export function Instruments({ signedIn = false }: { signedIn?: boolean }) {
  const current = useCurrentSection(SECTIONS.map((section) => section.id))
  const detail = [
    { title: m['instrument.piano'](), body: m['instruments.detail_piano']() },
    { title: m['instrument.drums'](), body: m['instruments.detail_drums']() },
    { title: m['instruments.detail_try_title'](), body: m['instruments.detail_try']() },
  ]
  const sources: Spec[] = [
    {
      name: m['instruments.source_file'](),
      value: m['instruments.source_file_value'](),
      detail: m['instruments.source_file_detail'](),
    },
    {
      name: m['instruments.source_link'](),
      value: m['instruments.source_link_value'](),
      detail: m['instruments.source_link_detail'](),
      note: 3,
    },
    {
      name: m['instruments.source_record'](),
      value: m['instruments.source_record_value'](),
      detail: m['instruments.source_record_detail'](),
    },
    {
      name: m['instruments.source_length'](),
      value: m['instruments.source_length_value'](),
      detail: m['instruments.source_length_detail'](),
    },
    {
      name: m['instruments.source_kinds'](),
      value: m['instruments.source_kinds_value'](),
      detail: m['instruments.source_kinds_detail'](),
    },
    {
      name: m['instruments.source_checks'](),
      value: m['instruments.source_checks_value'](),
      detail: m['instruments.source_checks_detail'](),
    },
  ]
  const best = [
    m['instruments.best_studio'](),
    m['instruments.best_one_part'](),
    m['instruments.best_tempo'](),
  ]
  const trouble = [
    { title: m['instruments.trouble_live'](), body: m['instruments.trouble_live_body']() },
    {
      title: m['instruments.trouble_distortion'](),
      body: m['instruments.trouble_distortion_body'](),
    },
    { title: m['instruments.trouble_guitars'](), body: m['instruments.trouble_guitars_body']() },
    { title: m['instruments.trouble_dense'](), body: m['instruments.trouble_dense_body']() },
    { title: m['instruments.trouble_speech'](), body: m['instruments.trouble_speech_body']() },
  ]
  return (
    <div className="stage-ground bg-background">
      <header className={cn(GRID, 'pt-16 pb-10 text-center sm:pt-28 sm:pb-14')}>
        <Statement
          as="h1"
          size="headline"
          stacked
          claim={m['instruments.headline']()}
          tail={m['instruments.intro']()}
        />
      </header>

      <SectionRow
        label={m['instruments.nav']()}
        sections={SECTIONS.map(({ id, name }) => ({ id, name: name() }))}
        current={current}
      />

      <section id="parts" aria-labelledby="parts-title" className={cn(CHAPTER, 'bg-panel')}>
        <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
          <Reveal className="text-center">
            <Statement
              id="parts-title"
              stacked
              claim={m['instruments.parts_title']()}
              tail={m['instruments.parts_tail']()}
            />
          </Reveal>
          <Reveal order={1} className="flex flex-col gap-8">
            <PartsTable />
            <PartsSheets />
            <div className="flex max-w-reading flex-col gap-3 text-lead text-pretty text-muted-foreground">
              <p>{m['instruments.strings_note']()}</p>
              <p>{m['instruments.other_note']()}</p>
            </div>
          </Reveal>
        </div>
      </section>

      <section id="piano-drums" aria-labelledby="detail-title" className={CHAPTER}>
        <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
          <Reveal className="text-center">
            <Statement
              id="detail-title"
              stacked
              claim={m['instruments.detail_title']()}
              tail={m['instruments.detail_tail']()}
            />
          </Reveal>
          <ul className="flex flex-col gap-8 sm:gap-10">
            {detail.map(({ title, body }, i) => (
              <Reveal
                as="li"
                key={title}
                order={i}
                className="grid gap-x-10 gap-y-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
              >
                <h3 className="text-heading text-balance">{title}</h3>
                <p className="max-w-[52ch] text-intro text-pretty text-muted-foreground">{body}</p>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      <section id="songs" aria-labelledby="songs-title" className={cn(CHAPTER, 'bg-panel')}>
        <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
          <Reveal className="text-center">
            <Statement
              id="songs-title"
              stacked
              claim={m['instruments.songs_title']()}
              tail={m['instruments.songs_tail']()}
            />
          </Reveal>
          <Reveal order={1}>
            <Specs rows={sources} />
          </Reveal>
        </div>
      </section>

      <section id="limits" aria-labelledby="limits-title" className={CHAPTER}>
        <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
          <Reveal className="text-center">
            <Statement
              id="limits-title"
              stacked
              claim={m['instruments.limits_title']()}
              tail={m['instruments.limits_tail']()}
            />
          </Reveal>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-5">
            <Reveal as="article" className={cn(TILE, 'flex flex-col gap-6 bg-panel p-7 sm:p-10')}>
              <h3 className="text-tile text-balance">{m['instruments.best_title']()}</h3>
              <ul className="flex flex-col gap-3">
                {best.map((item) => (
                  <li key={item} className="flex gap-3 text-intro text-pretty">
                    <CheckIcon aria-hidden strokeWidth={1.8} className="mt-1 size-5 shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal
              as="article"
              order={1}
              className={cn(TILE, 'flex flex-col gap-6 bg-panel p-7 sm:p-10')}
            >
              <h3 className="text-tile text-balance">{m['instruments.trouble_title']()}</h3>
              <dl className="flex flex-col border-b border-border">
                {trouble.map(({ title, body }) => (
                  <div
                    key={title}
                    className="grid gap-x-8 gap-y-1 border-t border-border py-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
                  >
                    <dt className="text-title">{title}</dt>
                    <dd className="text-body text-pretty text-muted-foreground">{body}</dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </div>
          <Reveal className="mx-auto flex max-w-[52ch] flex-col items-center gap-5 text-center">
            <p className="text-intro text-pretty text-muted-foreground">
              {m['instruments.fallback']()}
            </p>
            <Link to="/benchmarks" className={MORE}>
              {m['instruments.limits_benchmarks']()}
              <ChevronRightIcon aria-hidden className="size-4" />
            </Link>
          </Reveal>
        </div>
      </section>

      <section aria-labelledby="try" className={cn(CHAPTER, 'bg-panel')}>
        <Reveal className={cn(GRID, 'flex flex-col items-center gap-5 text-center')}>
          <Statement id="try" claim={m['instruments.close_title']()} className="max-w-[16ch]" />
          <p className="max-w-[40ch] text-intro text-pretty text-muted-foreground">
            {m['instruments.close_body']()}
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
            <Link to="/help" className={MORE}>
              {m['instruments.close_help']()}
              <ChevronRightIcon aria-hidden className="size-4" />
            </Link>
          </div>
        </Reveal>
      </section>

      <Notes
        items={[
          m['instruments.note_drums'](),
          m['instruments.note_vocals'](),
          m['instruments.note_links'](),
        ]}
      />
    </div>
  )
}
