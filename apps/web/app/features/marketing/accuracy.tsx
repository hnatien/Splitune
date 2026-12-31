import type { ReactNode } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Bends, Drum, Fork, Hundred, Worked } from './accuracy/pictures'
import {
  EXTRA,
  MEASURED,
  PARTS,
  type Part,
  range,
  SCALE,
  score,
  setsOf,
  type TestSet,
} from './accuracy-data'
import { InstrumentPicture } from './instrument-picture'
import { Section, SITE, WayIn } from './site'

// Accuracy (27 §3.2): how well each instrument is written down, where it fails, and how the app shows
// its doubt. Every figure comes from accuracy-data.ts. No score stands for the whole app, none carries
// a per cent sign, and no chart sets one instrument beside another. Everything here is still.

const PART: Record<
  Part,
  {
    name: () => string
    verdict: () => string
    plate: string
    bar: string
    ink: string
    sets: Record<string, () => string>
  }
> = {
  guitar: {
    name: () => m['instrument.guitar'](),
    verdict: () => m['accuracy.guitar_verdict'](),
    plate: 'bg-plate-teal',
    bar: 'bg-stem-guitar',
    ink: 'text-stem-guitar',
    sets: {
      guitarset: () => m['accuracy.guitar_guitarset'](),
      idmt: () => m['accuracy.guitar_idmt'](),
      techs: () => m['accuracy.guitar_techs'](),
    },
  },
  bass: {
    name: () => m['instrument.bass'](),
    verdict: () => m['accuracy.bass_verdict'](),
    plate: 'bg-plate-violet',
    bar: 'bg-stem-bass',
    ink: 'text-stem-bass',
    sets: {
      slakh: () => m['accuracy.bass_slakh'](),
      electric: () => m['accuracy.bass_electric'](),
    },
  },
  piano: {
    name: () => m['instrument.piano'](),
    verdict: () => m['accuracy.piano_verdict'](),
    plate: 'bg-plate-lime',
    bar: 'bg-stem-keys',
    ink: 'text-stem-keys',
    sets: {
      real_band: () => m['accuracy.piano_real_band'](),
      real_solo: () => m['accuracy.piano_real_solo'](),
      pop_solo: () => m['accuracy.piano_pop_solo'](),
      pop_band: () => m['accuracy.piano_pop_band'](),
      legacy: () => m['accuracy.piano_legacy'](),
    },
  },
  drums: {
    name: () => m['instrument.drums'](),
    verdict: () => m['accuracy.drums_verdict'](),
    plate: 'bg-plate-sky',
    bar: 'bg-stem-drums',
    ink: 'text-stem-drums',
    sets: {
      solo: () => m['accuracy.drums_solo'](),
      machine: () => m['accuracy.drums_machine'](),
      mdb: () => m['accuracy.drums_mdb'](),
      rendered: () => m['accuracy.drums_rendered'](),
      enst: () => m['accuracy.drums_enst'](),
    },
  },
  vocals: {
    name: () => m['instrument.vocals'](),
    verdict: () => m['accuracy.vocals_verdict'](),
    plate: 'bg-plate-pink',
    bar: 'bg-stem-vocals',
    ink: 'text-stem-vocals',
    sets: {
      pop: () => m['accuracy.vocals_pop'](),
      solo: () => m['accuracy.vocals_solo'](),
    },
  },
}
const nameOf = (part: Part, set: TestSet) => PART[part].sets[set.id]?.() ?? set.id
const date = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(MEASURED)

export function Accuracy({ signedIn }: { signedIn: boolean }) {
  return (
    <>
      <section
        aria-labelledby="accuracy-title"
        className={cn(
          SITE,
          'grid gap-x-16 gap-y-10 pt-12 pb-20 sm:pt-20 sm:pb-28 lg:grid-cols-[7fr_5fr] lg:pt-12',
        )}
      >
        <div className="flex flex-col justify-between gap-y-6 lg:pt-8 lg:pb-4">
          <h1 id="accuracy-title" className="max-w-[9ch] text-show text-balance">
            {m['accuracy.title']()}
          </h1>
          <div>
            <p className="max-w-[42ch] text-deck text-pretty text-muted-foreground">
              {m['accuracy.body']()}
            </p>
            <nav aria-label={m['accuracy.jump']()} className="mt-8 border-t border-border-strong">
              <ul className="flex flex-wrap gap-x-3 pt-3 max-sm:justify-between sm:gap-x-7">
                {PARTS.map((part) => (
                  <li key={part}>
                    <a
                      href={`#${part}`}
                      className="inline-flex min-h-target items-center rounded-media text-title underline sm:text-heading decoration-border-strong underline-offset-6 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {PART[part].name()}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </div>
        <div className="overflow-hidden rounded-tile bg-plate-sand">
          <Fork
            of="standing"
            sizes="(min-width: 1440px) 540px, (min-width: 1024px) 38vw, 100vw"
            className="aspect-square sm:max-lg:mx-auto sm:max-lg:w-3/5 sm:max-lg:mask-x-from-88%"
          />
        </div>
      </section>

      <Section labelledBy="accuracy-read" ground="panel">
        <h2 id="accuracy-read" className="text-chapter text-balance">
          {m['accuracy.read_title']({ scale: String(SCALE) })}
        </h2>
        <div className="mt-6 mb-12 grid gap-x-12 gap-y-5 sm:mt-8 sm:mb-16 lg:grid-cols-3">
          <p className="text-lead text-pretty">{m['accuracy.read_counts']()}</p>
          <p className="text-lead text-pretty">
            {m['accuracy.read_lowers']({ scale: String(SCALE) })}
          </p>
          <p className="text-lead text-pretty">{m['accuracy.read_compare']()}</p>
        </div>
        <Worked />
      </Section>

      <Section labelledBy="accuracy-scores">
        <h2 id="accuracy-scores" className="text-chapter text-balance">
          {m['accuracy.scores_title']()}
        </h2>
        <div className="mt-12 flex flex-col gap-24 sm:mt-16 lg:gap-32">
          <Chapter part="guitar">
            <GuitarMore />
          </Chapter>
          <Chapter part="bass">
            <BassMore />
          </Chapter>
          <Chapter part="piano">
            <Tip>{m['accuracy.piano_tip']()}</Tip>
          </Chapter>
          <Chapter part="drums">
            <DrumsMore />
          </Chapter>
          <Chapter part="vocals">
            <VocalsMore />
          </Chapter>
        </div>
      </Section>

      <Marks />
      <Better />
      <Tests />

      <Section labelledBy="accuracy-close">
        <div className="grid items-center overflow-hidden rounded-tile bg-plate-sand lg:grid-cols-2">
          <div className="flex flex-col items-start p-6 pt-10 sm:p-12 lg:p-20">
            <h2 id="accuracy-close" className="text-show text-balance">
              {m['accuracy.close_title']()}
            </h2>
            <p className="mt-5 max-w-[34ch] text-deck text-pretty">{m['accuracy.close_body']()}</p>
            <WayIn signedIn={signedIn} className="mt-8 max-sm:w-full" />
            {!signedIn && <p className="mt-4 text-body">{m['accuracy.close_note']()}</p>}
          </div>
          {/* Its shadow fades out before the picture's own edge, which would show inside the plate. */}
          <Fork
            of="lying"
            sizes="(min-width: 1024px) 50vw, 100vw"
            lazy
            className="aspect-4/3 max-lg:mask-t-from-85% lg:mask-l-from-88%"
          />
        </div>
      </Section>
    </>
  )
}

/** One instrument: what it looks like, its range, a plain verdict, every test set, and what it means. */
function Chapter({ part, children }: { part: Part; children: ReactNode }) {
  const { low, high } = range(part)
  const { name, verdict, plate, bar } = PART[part]
  return (
    <article
      id={part}
      aria-labelledby={`${part}-title`}
      className="grid scroll-mt-6 gap-x-16 gap-y-8 lg:grid-cols-[4fr_8fr]"
    >
      <div
        className={cn('relative overflow-hidden rounded-tile max-lg:h-64 sm:max-lg:h-80', plate)}
      >
        <InstrumentPicture
          part={part}
          close
          lazy
          sizes="(min-width: 1440px) 420px, (min-width: 1024px) 31vw, 100vw"
          className="object-[50%_32%]"
        />
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-8">
          <h3 id={`${part}-title`} className="text-show">
            {name()}
          </h3>
          <p className="text-chapter tabular-nums">
            {m['accuracy.range']({ low: String(low), high: String(high) })}
          </p>
        </div>
        <p className="mt-3 text-scene text-balance text-muted-foreground">{verdict()}</p>
        <Scores
          rows={setsOf(part).map((set) => ({
            name: nameOf(part, set),
            note: m['accuracy.count']({ count: String(set.recordings) }),
            value: score(set.f1),
          }))}
          label={m['accuracy.score']()}
          bar={bar}
          className="mt-8"
        />
        <div className="mt-10">{children}</div>
      </div>
    </article>
  )
}

/** A row for each test set. The bar starts at 0 and its track ends at 100. */
function Scores({
  rows,
  label,
  bar,
  small = false,
  className,
}: {
  rows: { name: string; note?: string; value: number }[]
  label: string
  bar: string
  small?: boolean
  className?: string
}) {
  return (
    <table className={cn('w-full table-fixed text-left', className)}>
      <thead>
        <tr className="border-b border-border-strong text-label text-muted-foreground">
          <th scope="col" className="w-1/2 pr-4 pb-3 font-medium">
            {m['accuracy.recordings']()}
          </th>
          <th scope="col" className="pb-3 text-right font-medium">
            {label}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ name, note, value }) => (
          <tr key={name} className="border-b border-border">
            <th scope="row" className={cn('pr-4 text-left font-normal', small ? 'py-3' : 'py-4')}>
              <span className={cn('block text-pretty', small ? 'text-body' : 'text-lead')}>
                {name}
              </span>
              {note && <span className="block text-body-sm text-muted-foreground">{note}</span>}
            </th>
            <td>
              <span className="flex items-center gap-4">
                <Track className={small ? 'h-1.5' : 'h-2.5'}>
                  <span
                    style={{ width: `${(value / SCALE) * 100}%` }}
                    className={cn('absolute inset-y-0 left-0 rounded-full', bar)}
                  />
                </Track>
                <span
                  className={cn(
                    'w-[2ch] shrink-0 text-right tabular-nums',
                    small ? 'text-heading' : 'text-scene',
                  )}
                >
                  {value}
                </span>
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const Track = ({ className, children }: { className: string; children: ReactNode }) => (
  <span aria-hidden className={cn('relative min-w-0 flex-1 rounded-full bg-hover', className)}>
    {children}
  </span>
)

const Tip = ({ children }: { children: ReactNode }) => (
  <p className="max-w-[56ch] text-lead text-pretty">{children}</p>
)

function GuitarMore() {
  const { tab, bends } = EXTRA.guitar
  return (
    <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
      <div>
        <h4 className="text-heading text-balance">{m['accuracy.guitar_frets_title']()}</h4>
        <p className="mt-2 text-lead text-pretty text-muted-foreground">
          {m['accuracy.guitar_frets_body']()}
        </p>
        <Scores
          small
          rows={setsOf('guitar').map((set, i) => ({
            name: nameOf('guitar', set),
            value: score(tab[i] as number),
          }))}
          label={m['accuracy.guitar_frets_score']()}
          bar={PART.guitar.bar}
          className="mt-5"
        />
      </div>
      <div>
        <h4 className="text-heading text-balance">{m['accuracy.guitar_bends_title']()}</h4>
        <p className="mt-2 text-lead text-pretty text-muted-foreground">
          {m['accuracy.guitar_bends_body']({ found: String(bends.found), of: String(bends.of) })}
        </p>
        <Bends {...bends} className={cn('mt-6 max-w-sm', PART.guitar.ink)} />
      </div>
    </div>
  )
}

function BassMore() {
  const real = setsOf('bass').find((set) => set.id === 'electric') as TestSet
  const scale = String(SCALE)
  const shares = [
    { value: score(real.precision), words: m['accuracy.bass_right'] },
    { value: score(real.recall), words: m['accuracy.bass_found'] },
  ]
  return (
    <>
      <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
        {shares.map(({ value, words }) => (
          <div key={value} className="flex flex-col-reverse justify-end gap-5">
            <p className="max-w-[34ch] text-lead text-pretty">
              {words({ count: String(value), scale })}
            </p>
            <Hundred value={value} className={PART.bass.ink} />
          </div>
        ))}
      </div>
      <p className="mt-6 text-lead text-pretty text-muted-foreground">{m['accuracy.bass_tip']()}</p>
    </>
  )
}

const DRUM: Record<(typeof EXTRA.drums.pieces)[number]['id'], () => string> = {
  kick: () => m['accuracy.drums_kick'](),
  snare: () => m['accuracy.drums_snare'](),
  hihat: () => m['accuracy.drums_hihat'](),
  cymbals: () => m['accuracy.drums_cymbals'](),
  toms: () => m['accuracy.drums_toms'](),
}

function DrumsMore() {
  const all = setsOf('drums').reduce((sum, set) => sum + set.recordings, 0)
  const { pieces } = EXTRA.drums
  return (
    <>
      <table className="w-full table-fixed text-center">
        <caption className="mb-6 text-left text-heading">
          {m['accuracy.drums_by']({ count: String(all) })}
        </caption>
        <thead>
          <tr>
            {pieces.map(({ id }) => (
              <th key={id} scope="col" className="pb-3 text-label font-medium max-sm:text-caption">
                {DRUM[id]()}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {pieces.map(({ id, f1 }) => (
              <td key={id} className="px-1 sm:px-3">
                <span className="relative mx-auto grid max-w-32 place-items-center">
                  <Drum value={score(f1)} className={PART.drums.ink} />
                  <span className="absolute text-heading tabular-nums sm:text-scene">
                    {score(f1)}
                  </span>
                </span>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="mt-8 max-w-[62ch] text-lead text-pretty text-muted-foreground">
        {m['accuracy.drums_tip']()}
      </p>
    </>
  )
}

function VocalsMore() {
  const solo = setsOf('vocals').find((set) => set.id === 'solo') as TestSet
  const people = score(EXTRA.vocals.annotators)
  const both = [
    { name: m['accuracy.vocals_people'](), value: people, bar: 'bg-foreground' },
    { name: 'Splitune', value: score(solo.f1), bar: PART.vocals.bar },
  ]
  return (
    <>
      <div className="grid items-end gap-x-12 gap-y-6 md:grid-cols-2">
        <div>
          <h4 className="text-heading">{m['accuracy.vocals_people_title']()}</h4>
          <p className="mt-2 max-w-[44ch] text-lead text-pretty text-muted-foreground">
            {m['accuracy.vocals_people_body']({ score: String(people) })}
          </p>
        </div>
        <dl className="flex flex-col gap-3">
          {both.map(({ name, value, bar }) => (
            <div key={name} className="grid grid-cols-[8rem_1fr] items-center gap-4">
              <dt className="text-body">{name}</dt>
              <dd className="flex items-center gap-4">
                <Track className="h-2.5">
                  <span
                    style={{ width: `${(value / SCALE) * 100}%` }}
                    className={cn('absolute inset-y-0 left-0 rounded-full', bar)}
                  />
                </Track>
                <span className="w-[2ch] text-right text-heading tabular-nums">{value}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="mt-8 text-lead text-pretty text-muted-foreground">
        {m['accuracy.vocals_tip']()}
      </p>
    </>
  )
}

/** The three marks at the size of a poster, and how often each was right (26 §5). Piano alone has figures. */
function Marks() {
  const { sure, probably, unsure } = EXTRA.piano
  const tens = (value: number) =>
    m['accuracy.often']({ count: String(Math.round(value * 10)), of: '10' })
  const rows = [
    {
      mark: m['accuracy.mark_sure'](),
      meaning: m['accuracy.sure'](),
      right: m['accuracy.often']({ count: String(score(sure)), of: String(SCALE) }),
      tile: 'border-transparent',
    },
    {
      mark: m['accuracy.mark_probably'](),
      meaning: m['accuracy.probably'](),
      right: tens(probably),
      tile: 'border-dotted border-conf-medium-edge',
    },
    {
      mark: m['accuracy.mark_unsure'](),
      meaning: m['accuracy.unsure'](),
      right: tens(unsure),
      tile: 'border-dashed border-conf-low-edge',
      doubt: true,
    },
  ]
  return (
    <section
      aria-labelledby="accuracy-marks"
      data-appearance="dark"
      className="bg-stage py-20 text-foreground sm:py-28 lg:py-36"
    >
      <div className={cn(SITE, 'grid gap-x-16 gap-y-12 lg:grid-cols-[5fr_7fr]')}>
        <div className="flex flex-col justify-between gap-y-8">
          <div>
            <h2 id="accuracy-marks" className="max-w-[12ch] text-show text-balance">
              {m['accuracy.marks_title']()}
            </h2>
            <p className="mt-6 max-w-[34ch] text-deck text-pretty text-muted-foreground">
              {m['accuracy.marks_body']()}
            </p>
          </div>
          <div className="flex max-w-[44ch] flex-col gap-3 text-lead text-pretty text-muted-foreground max-lg:hidden">
            <p>{m['accuracy.marks_fix']()}</p>
            <p>{m['accuracy.marks_chords']()}</p>
          </div>
        </div>
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border-strong align-bottom text-label text-muted-foreground">
              <th scope="col" className="w-24 pr-4 pb-3 font-medium sm:w-40">
                {m['accuracy.marks_mark']()}
              </th>
              <th scope="col" className="pr-4 pb-3 font-medium">
                {m['accuracy.marks_meaning']()}
              </th>
              <th scope="col" className="w-2/5 pb-3 font-medium sm:w-1/2">
                {m['accuracy.marks_right']()}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ mark, meaning, right, tile, doubt }) => (
              <tr key={mark} className="border-b border-border">
                <td className="py-6 pr-4 sm:py-8">
                  <span className="sr-only">{mark}</span>
                  <span
                    aria-hidden
                    className={cn(
                      'relative grid size-16 place-items-center rounded-media border-3 text-chapter sm:size-24 sm:text-show',
                      tile,
                    )}
                  >
                    {'E'}
                    {doubt && (
                      <span className="absolute -top-3 -right-3 grid size-7 place-items-center bg-stage text-scene text-conf-low-edge sm:-top-4 sm:-right-4 sm:size-9">
                        ?
                      </span>
                    )}
                  </span>
                </td>
                <th scope="row" className="pr-4 text-heading font-medium sm:text-scene">
                  {meaning}
                </th>
                <td className="text-heading text-balance sm:text-scene">{right}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex max-w-[56ch] flex-col gap-3 text-lead text-pretty text-muted-foreground lg:hidden">
          <p>{m['accuracy.marks_fix']()}</p>
          <p>{m['accuracy.marks_chords']()}</p>
        </div>
      </div>
    </section>
  )
}

/** Every test set with an earlier score, none left out: from the hollow ring to the full dot. */
function Better() {
  const rows = PARTS.flatMap((part) =>
    setsOf(part).flatMap((set) =>
      set.before === undefined
        ? []
        : [
            {
              part,
              name:
                part === 'vocals' && set.id === 'pop'
                  ? m['accuracy.vocals_pop_long']()
                  : nameOf(part, set),
              before: score(set.before),
              now: score(set.f1),
            },
          ],
    ),
  )
  const at = (value: number) => `${(value / SCALE) * 100}%`
  return (
    <Section labelledBy="accuracy-better" className="grid gap-x-16 gap-y-10 lg:grid-cols-[4fr_8fr]">
      <div>
        <h2 id="accuracy-better" className="max-w-[12ch] text-chapter text-balance">
          {m['accuracy.better_title']()}
        </h2>
        <p className="mt-5 max-w-[36ch] text-lead text-pretty text-muted-foreground">
          {m['accuracy.better_body']({ month: date({ month: 'long', year: 'numeric' }) })}
        </p>
      </div>
      <table className="w-full table-fixed text-left">
        <thead>
          <tr className="border-b border-border-strong text-label text-muted-foreground">
            <th scope="col" className="w-5/12 pr-4 pb-3 font-medium">
              {m['accuracy.recordings']()}
            </th>
            <th scope="col" className="w-2/12 pb-3 text-right font-medium">
              {m['accuracy.better_before']()}
            </th>
            <th scope="col" className="pb-3 text-right font-medium">
              {m['accuracy.better_now']()}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ part, name, before, now }) => (
            <tr key={name} className="border-b border-border">
              <th scope="row" className="py-4 pr-4 text-lead font-normal text-pretty sm:py-5">
                {name}
              </th>
              <td className="text-right text-heading text-muted-foreground tabular-nums sm:text-scene">
                {before}
              </td>
              <td className="pl-4 sm:pl-10">
                <span className="flex items-center gap-4">
                  <Track className="h-1">
                    <span
                      style={{ left: at(before), right: at(SCALE - now) }}
                      className={cn('absolute inset-y-0', PART[part].bar)}
                    />
                    <span
                      style={{ left: at(before) }}
                      className="absolute top-1/2 size-3.5 -translate-1/2 rounded-full border-2 border-foreground bg-background"
                    />
                    <span
                      style={{ left: at(now) }}
                      className={cn(
                        'absolute top-1/2 -translate-1/2 rounded-full',
                        now === before ? 'size-1.5' : 'size-3.5',
                        PART[part].bar,
                      )}
                    />
                  </Track>
                  <span className="w-[2ch] shrink-0 text-right text-heading tabular-nums sm:text-scene">
                    {now}
                  </span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  )
}

/** The collections the figures come from, by the names their makers gave them. */
const COLLECTIONS = [
  'GuitarSet',
  'IDMT-SMT-Guitar',
  'Guitar-TECHS',
  'Slakh2100',
  'IDMT-SMT-Bass',
  'MAPS',
  'SMD',
  'POP909',
  'MAESTRO',
  'IDMT-SMT-Drums',
  'MDB Drums',
  'ENST-Drums',
  'Groove MIDI',
  'MIR-ST500',
  'Vocadito',
]

function Tests() {
  const facts = [
    { name: m['accuracy.test_public'](), body: m['accuracy.test_public_body']() },
    { name: m['accuracy.test_apart'](), body: m['accuracy.test_apart_body']() },
    { name: m['accuracy.test_way'](), body: m['accuracy.test_way_body']() },
    { name: m['accuracy.test_small'](), body: m['accuracy.test_small_body']() },
    { name: m['accuracy.test_yours'](), body: m['accuracy.test_yours_body']() },
    { name: m['accuracy.test_sets'](), body: COLLECTIONS.join(', ') },
  ]
  return (
    <Section labelledBy="accuracy-tests" ground="panel">
      <h2 id="accuracy-tests" className="max-w-[18ch] text-chapter text-balance">
        {m['accuracy.test_title']()}
      </h2>
      <dl className="mt-12 grid gap-x-12 gap-y-10 sm:mt-16 sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(({ name, body }) => (
          <div key={name} className="border-t border-border-strong pt-5">
            <dt className="text-heading">{name}</dt>
            <dd className="mt-2 max-w-[44ch] text-lead text-pretty text-muted-foreground">
              {body}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-12 text-body text-muted-foreground">
        {m['accuracy.test_date']({
          date: date({ day: 'numeric', month: 'long', year: 'numeric' }),
        })}
      </p>
    </Section>
  )
}
