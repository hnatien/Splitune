import { Link } from '@tanstack/react-router'
import { CheckIcon } from 'lucide-react'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { PARTS, type Part, range } from './benchmarks-data'
import { ARROW_LINK, GRID, JOINED, LinkArrow, Statement } from './page-kit'

// Instruments and songs (27 §3.2), for the question "will it work for my instrument and my
// song?", built like Home: a two-tone heading on the content edge over what it shows, in cells
// joined by hairlines. Three answers, in the order they are asked: what each part gets (how it is
// written, its held-out note score from benchmarks-data.ts, and its example song one click away),
// what a song can be brought as, and where the analysis struggles. What every part gets alike is
// said once in the heading, not repeated in a row per part. Every claim states what the code does
// today (packages/contracts/src/instruments.ts, services/ml/config, the import checks). Nothing
// moves; only the close is centred.

const SECTION = 'py-20 sm:py-28'

/** How each part is written out. */
const WRITTEN: Record<Part, () => string> = {
  guitar: () => m['instruments.written_tab'](),
  bass: () => m['instruments.written_tab'](),
  piano: () => m['instruments.written_piano'](),
  drums: () => m['instruments.written_drums'](),
  vocals: () => m['instruments.written_vocals'](),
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

/** One part: how it is written, how right it is, and its example song. */
function PartCell({ part }: { part: Part }) {
  const { low, high } = range(part)
  return (
    <li className="flex flex-col gap-6 p-6 sm:gap-8 sm:p-7">
      <h3 className="text-heading">{instrumentLabel(part)}</h3>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-1">
        <div className="flex flex-col gap-1">
          <dt className="text-label text-muted-foreground">{m['instruments.score_label']()}</dt>
          <dd className="text-display tabular-nums">{low === high ? low : `${low}–${high}`}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-label text-muted-foreground">{m['instruments.written_label']()}</dt>
          <dd className="text-body text-pretty">{WRITTEN[part]()}</dd>
        </div>
      </dl>
      <Link
        to="/start"
        search={{ instrument: part }}
        aria-label={`${m['instruments.example_link']()}: ${instrumentLabel(part)}`}
        className={cn(ARROW_LINK, 'mt-auto')}
      >
        {m['instruments.example_link']()}
        <LinkArrow />
      </Link>
    </li>
  )
}

function Parts() {
  return (
    <section aria-labelledby="parts-title" className={SECTION}>
      <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-14')}>
        <Words
          id="parts-title"
          claim={m['instruments.parts_title']()}
          tail={m['instruments.parts_tail']()}
        >
          <Link to="/benchmarks" className={ARROW_LINK}>
            {m['instruments.limits_benchmarks']()}
            <LinkArrow />
          </Link>
        </Words>
        <ul className={cn(JOINED, 'sm:grid-cols-2 lg:grid-cols-5')}>
          {PARTS.map((part) => (
            <PartCell key={part} part={part} />
          ))}
          {/* Two across leaves the fifth part a row of its own: the sixth cell closes it. */}
          <li aria-hidden className="max-sm:hidden lg:hidden" />
        </ul>
        <div className="grid max-w-reading gap-3 text-body text-pretty text-muted-foreground">
          <p>{m['instruments.strings_note']()}</p>
          <p>{m['instruments.other_note']()}</p>
        </div>
      </div>
    </section>
  )
}

function Songs() {
  const sources = [
    {
      name: m['instruments.source_file'](),
      value: m['instruments.source_file_value'](),
      detail: m['instruments.source_file_detail'](),
    },
    {
      name: m['instruments.source_link'](),
      value: m['instruments.source_link_value'](),
      detail: m['instruments.source_link_detail'](),
    },
    {
      name: m['instruments.source_record'](),
      value: m['instruments.source_record_value'](),
      detail: m['instruments.source_record_detail'](),
    },
  ]
  return (
    <section aria-labelledby="songs-title" className={SECTION}>
      <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-14')}>
        <Words
          id="songs-title"
          claim={m['instruments.songs_title']()}
          tail={m['instruments.songs_tail']()}
        />
        <dl className={cn(JOINED, 'md:grid-cols-3')}>
          {sources.map(({ name, value, detail }) => (
            <div key={name} className="flex flex-col gap-2 p-6 sm:p-8">
              <dt className="text-label text-muted-foreground">{name}</dt>
              <dd className="flex flex-col gap-2">
                <span className="text-title text-pretty">{value}</span>
                <span className="text-body text-pretty text-muted-foreground">{detail}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

function Limits() {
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
    <section aria-labelledby="limits-title" className={SECTION}>
      <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-14')}>
        <Words
          id="limits-title"
          claim={m['instruments.limits_title']()}
          tail={m['instruments.limits_tail']()}
        />
        <div className={cn(JOINED, 'lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]')}>
          <article className="flex flex-col gap-6 p-6 sm:p-8">
            <h3 className="text-title">{m['instruments.best_title']()}</h3>
            <ul className="flex flex-col gap-3">
              {best.map((item) => (
                <li key={item} className="flex gap-3 text-lead text-pretty">
                  <CheckIcon aria-hidden strokeWidth={1.8} className="mt-1 size-5 shrink-0" />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-auto text-body text-pretty text-muted-foreground">
              {m['instruments.fallback']()}
            </p>
          </article>
          <article className="flex flex-col gap-6 p-6 sm:p-8">
            <h3 className="text-title">{m['instruments.trouble_title']()}</h3>
            <dl className="flex flex-col border-b border-border">
              {trouble.map(({ title, body }) => (
                <div
                  key={title}
                  className="grid gap-x-8 gap-y-1 border-t border-border py-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
                >
                  <dt className="text-body">{title}</dt>
                  <dd className="text-body text-pretty text-muted-foreground">{body}</dd>
                </div>
              ))}
            </dl>
          </article>
        </div>
      </div>
    </section>
  )
}

export function Instruments({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <div className="stage-ground bg-background">
      <header className={cn(GRID, 'pt-14 pb-4 sm:pt-20')}>
        <Statement
          as="h1"
          stacked
          claim={m['instruments.headline']()}
          tail={m['instruments.intro']()}
          className="max-w-[22ch]"
        />
      </header>

      <Parts />
      <Songs />
      <Limits />

      <section aria-labelledby="try" className="mt-8 border-t border-border py-32 sm:py-44">
        <div className={cn(GRID, 'flex flex-col items-center gap-6 text-center')}>
          <Statement
            id="try"
            size="headline"
            claim={m['instruments.close_title']()}
            className="max-w-[16ch]"
          />
          <p className="max-w-[40ch] text-lead text-pretty text-muted-foreground">
            {m['instruments.close_body']()}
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
            <Link to="/help" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              {m['instruments.close_help']()}
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
