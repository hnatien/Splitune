import { Link } from '@tanstack/react-router'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { ExampleLink } from '../onboarding/example-link'
import { PARTS, type Part, range } from './accuracy-data'
import { Columns, Tops } from './instruments/columns'
import {
  AlongPicture,
  BassPicture,
  DrumsPicture,
  GuitarPicture,
  PianoPicture,
  VocalsPicture,
} from './instruments/pictures'
import { Questions, Section, SITE, WayIn } from './site'

// Instruments (27 §3.2): "will it work for mine?". Five columns open the page and lead to five
// chapters, each laid out its own way around what that part looks like in practice; then the facts
// side by side, what another instrument gets, and the questions. Every score is a range from
// accuracy-data.ts. The columns' pictures rise once; everything else is still.

const PART: Record<
  Part,
  {
    name: () => string
    body: () => string
    note: () => string
    open: () => string
    read: () => string
    start: () => string
    set: () => string
  }
> = {
  guitar: {
    name: () => m['instrument.guitar'](),
    body: () => m['instruments.guitar_body'](),
    note: () => m['instruments.guitar_note'](),
    open: () => m['instruments.guitar_open'](),
    read: () => m['instruments.guitar_read'](),
    start: () => m['instruments.guitar_start'](),
    set: () => m['instruments.guitar_set'](),
  },
  bass: {
    name: () => m['instrument.bass'](),
    body: () => m['instruments.bass_body'](),
    note: () => m['instruments.bass_note'](),
    open: () => m['instruments.bass_open'](),
    read: () => m['instruments.bass_read'](),
    start: () => m['instruments.bass_start'](),
    set: () => m['instruments.bass_set'](),
  },
  piano: {
    name: () => m['instrument.piano'](),
    body: () => m['instruments.piano_body'](),
    note: () => m['instruments.piano_note'](),
    open: () => m['instruments.piano_open'](),
    read: () => m['instruments.piano_read'](),
    start: () => m['instruments.piano_start'](),
    set: () => m['instruments.piano_set'](),
  },
  drums: {
    name: () => m['instrument.drums'](),
    body: () => m['instruments.drums_body'](),
    note: () => m['instruments.drums_note'](),
    open: () => m['instruments.drums_open'](),
    read: () => m['instruments.drums_read'](),
    start: () => m['instruments.drums_start'](),
    set: () => m['instruments.drums_set'](),
  },
  vocals: {
    name: () => m['instrument.vocals'](),
    body: () => m['instruments.vocals_body'](),
    note: () => m['instruments.vocals_note'](),
    open: () => m['instruments.vocals_open'](),
    read: () => m['instruments.vocals_read'](),
    start: () => m['instruments.vocals_start'](),
    set: () => m['instruments.vocals_set'](),
  },
}

/** A part's name, what it gets, what to know first, and its own example. */
function About({
  part,
  className,
  wide = false,
}: {
  part: Part
  className?: string
  wide?: boolean
}) {
  const { name, body, note, open } = PART[part]
  return (
    <div className={cn(wide && 'grid gap-x-16 gap-y-6 lg:grid-cols-2', className)}>
      <h2 id={`${part}-title`} className="text-show">
        {name()}
      </h2>
      <div className={cn('flex flex-col items-start', !wide && 'mt-6')}>
        <p className="max-w-[42ch] text-deck text-pretty">{body()}</p>
        <p className="mt-4 max-w-[48ch] text-lead text-pretty text-muted-foreground">{note()}</p>
        <ExampleLink
          instrument={part}
          className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'mt-8')}
        >
          {open()}
        </ExampleLink>
      </div>
    </div>
  )
}

export function Instruments({ signedIn }: { signedIn: boolean }) {
  return (
    <>
      <section aria-labelledby="instruments-title">
        <div
          className={cn(
            SITE,
            'grid items-end gap-x-10 gap-y-6 pt-12 pb-12 sm:pt-20 sm:pb-16 lg:grid-cols-[7fr_5fr] xl:grid-cols-2 xl:gap-x-16',
          )}
        >
          <h1 id="instruments-title" className="max-w-[12ch] text-show text-balance">
            {m['instruments.title']()}
          </h1>
          <div className="flex flex-col items-start">
            <p className="max-w-[42ch] text-deck text-pretty text-muted-foreground">
              {m['instruments.lead']()}
            </p>
            <WayIn signedIn={signedIn} className="mt-7 max-sm:w-full" />
          </div>
        </div>
        <Columns />
      </section>

      <div id="guitar">
        <Section labelledBy="guitar-title">
          <About part="guitar" wide className="mb-12 sm:mb-16" />
          <GuitarPicture />
        </Section>
      </div>

      <div id="bass">
        <Section
          labelledBy="bass-title"
          ground="panel"
          className="grid grid-cols-1 items-center gap-x-16 gap-y-12 lg:grid-cols-[5fr_7fr]"
        >
          <About part="bass" />
          <BassPicture />
        </Section>
      </div>

      <div id="piano">
        <Section labelledBy="piano-title">
          <About part="piano" wide className="mb-12 sm:mb-16" />
          <PianoPicture />
        </Section>
      </div>

      <section
        id="drums"
        aria-labelledby="drums-title"
        data-appearance="dark"
        className="bg-stage py-20 text-foreground sm:py-28 lg:py-36"
      >
        <div className={SITE}>
          <DrumsPicture />
          <About part="drums" wide className="mt-14 sm:mt-20" />
        </div>
      </section>

      <div id="vocals">
        <Section
          labelledBy="vocals-title"
          className="grid grid-cols-1 items-center gap-x-16 gap-y-12 lg:grid-cols-[7fr_5fr]"
        >
          <div className="max-lg:order-last">
            <VocalsPicture />
          </div>
          <About part="vocals" />
        </Section>
      </div>

      <Section labelledBy="instruments-facts" ground="panel">
        <h2 id="instruments-facts" className="text-chapter text-balance">
          {m['instruments.facts_title']()}
        </h2>
        <Facts />
        <p className="mt-8 max-w-[70ch] text-body text-pretty text-muted-foreground">
          {m['instruments.score_note']()}{' '}
          <Link
            to="/accuracy"
            className="text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground"
          >
            {m['home.scores_link']()}
          </Link>
        </p>
      </Section>

      <Section labelledBy="instruments-other">
        <div className="grid grid-cols-1 items-center gap-x-16 gap-y-10 rounded-tile bg-plate-sand p-5 pt-10 sm:p-12 lg:grid-cols-2 lg:p-20">
          <div className="max-sm:px-1">
            <h2 id="instruments-other" className="max-w-[16ch] text-chapter text-balance">
              {m['instruments.other_title']()}
            </h2>
            <p className="mt-5 max-w-[42ch] text-deck text-pretty">
              {m['instruments.other_body']()}
            </p>
          </div>
          <AlongPicture />
        </div>
      </Section>

      <Section
        labelledBy="instruments-questions"
        ground="panel"
        className="grid gap-x-16 gap-y-10 lg:grid-cols-[1fr_1.6fr]"
      >
        <h2 id="instruments-questions" className="text-chapter text-balance">
          {m['home.questions_title']()}
        </h2>
        <Questions
          items={[
            { q: m['instruments.q_guitars'](), a: m['instruments.a_guitars']() },
            { q: m['instruments.q_missing'](), a: m['instruments.a_missing']() },
            { q: m['instruments.q_left'](), a: m['instruments.a_left']() },
            { q: m['instruments.q_lyrics'](), a: m['instruments.a_lyrics']() },
          ]}
        />
      </Section>

      <section aria-labelledby="instruments-close" className="pt-20 sm:pt-28 lg:pt-36">
        <div className={cn(SITE, 'flex flex-col items-center pb-16 text-center sm:pb-24')}>
          <h2 id="instruments-close" className="max-w-[16ch] text-show text-balance">
            {m['instruments.close_title']()}
          </h2>
          <WayIn signedIn={signedIn} className="mt-9 max-sm:w-full" />
        </div>
        <Tops />
      </section>
    </>
  )
}

/** The five parts' facts: a table where there is room for one, a list for each part on a phone. */
function Facts() {
  const heads = [
    m['instruments.head_read'](),
    m['instruments.head_start'](),
    m['instruments.head_set'](),
    m['instruments.head_score'](),
  ]
  const rows = PARTS.map((part) => {
    const { low, high } = range(part)
    const { name, read, start, set } = PART[part]
    return {
      part,
      name: name(),
      facts: [
        read(),
        start(),
        set(),
        m['home.scores_range']({ low: String(low), high: String(high) }),
      ],
    }
  })
  return (
    <>
      <table className="mt-12 w-full table-fixed text-left max-lg:hidden">
        <thead>
          <tr className="border-b border-border-strong align-bottom text-label text-muted-foreground">
            <td className="w-2/12 pb-4" />
            {heads.map((head, i) => (
              <th
                key={head}
                scope="col"
                className={cn('pr-8 pb-4 font-medium', i === 3 && 'w-2/12')}
              >
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ part, name, facts }) => (
            <tr key={part} className="border-b border-border align-top">
              <th scope="row" className="py-7 pr-8 text-scene font-medium">
                {name}
              </th>
              {facts.map((fact, i) => (
                <td
                  key={heads[i]}
                  className={cn(
                    'py-7 pr-8 text-pretty',
                    i === 3 ? 'text-scene tabular-nums' : 'pt-8.5 text-lead',
                  )}
                >
                  {fact}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="mt-10 grid gap-x-10 sm:grid-cols-2 lg:hidden">
        {rows.map(({ part, name, facts }) => (
          <li key={part} className="border-t border-border-strong py-7">
            <h3 className="text-scene">{name}</h3>
            <dl className="mt-4 flex flex-col gap-2.5">
              {facts.map((fact, i) => (
                <div key={heads[i]} className="grid grid-cols-[6.5rem_1fr] items-baseline gap-x-3">
                  <dt className="text-label text-muted-foreground">{heads[i]}</dt>
                  <dd className="text-lead text-pretty">{fact}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  )
}
