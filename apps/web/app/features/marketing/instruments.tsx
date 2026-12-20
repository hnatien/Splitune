import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import type * as React from 'react'
import { useEffect, useState } from 'react'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import { ExampleLink } from '../onboarding/example-link'
import { EXTRA, PARTS, type Part, range, SCALE, score } from './benchmarks-data'
import { DemoClockProvider, MotionToggle } from './demo-clock'
import { LiveView } from './live-player'
import {
  ARROW_LINK,
  Band,
  CARD,
  CELL,
  Close,
  ExampleTag,
  Head,
  LinkArrow,
  OnPlate,
  Page,
  type Plate,
  SHEET,
  SITE,
  StagePanel,
  StageTabs,
  WayIn,
} from './page-kit'
import { Reveal } from './reveal'
import { barStart } from './riff'

// Instruments and songs (27 §3.2), for the question "will it work for my instrument and my song?".
// A page of facts, so everything stands on the leading edge. The title beside its sentence and the
// way in; then the five parts as tabs over one stage: the chosen part's view in practice plays the
// example riff on its plate (live-part.tsx), over what the part gets and its three facts (its
// held-out note score from benchmarks-data.ts, how it is written, and its limit, said plainly).
// Then what a song can be brought as, as three cards; where the analysis struggles; and the close.
//
// The part's view runs silently round the example's loop on the page's one clock, with the clock's
// pause on the view's foot (WCAG 2.2.2). The clock starts on bar 8, where the doubts are, and
// stays there when motion is reduced. Only the chosen part's view is drawn.
//
// Every claim states what the code does today (packages/contracts/src/instruments.ts,
// services/ml/config, the import checks); every number is one of benchmarks-data.ts's.

/** The plate a part stands on (26 §4.8): its stem's hue, or the nearest plate there is. */
const PLATE: Record<Part, Plate> = {
  guitar: 'teal',
  bass: 'violet',
  piano: 'lime',
  drums: 'sand',
  vocals: 'sky',
}

/** Where the page's clock starts: just past bar 8's line, the bar with every part's doubts. */
const START = barStart(8) + 0.02

const piece = (id: (typeof EXTRA.drums.pieces)[number]['id']) =>
  String(score(EXTRA.drums.pieces.find((p) => p.id === id)?.f1 ?? 0))

/** What each part gets and does not, in its own words. */
const ABOUT: Record<Part, { lead: () => string; written: () => string; limit: () => string }> = {
  guitar: {
    lead: () => m['instruments.guitar_lead'](),
    written: () => m['instruments.written_tab'](),
    limit: () => m['instruments.guitar_limit'](),
  },
  bass: {
    lead: () => m['instruments.bass_lead'](),
    written: () => m['instruments.written_tab'](),
    limit: () => m['instruments.bass_limit'](),
  },
  piano: {
    lead: () => m['instruments.piano_lead'](),
    written: () => m['instruments.written_piano'](),
    limit: () =>
      m['instruments.piano_limit']({
        share: String(score(EXTRA.piano.staff)),
        scale: String(SCALE),
      }),
  },
  drums: {
    lead: () => m['instruments.drums_lead'](),
    written: () => m['instruments.written_drums'](),
    limit: () =>
      m['instruments.drums_limit']({
        kick: piece('kick'),
        snare: piece('snare'),
        toms: piece('toms'),
        cymbals: piece('cymbals'),
      }),
  },
  vocals: {
    lead: () => m['instruments.vocals_lead'](),
    written: () => m['instruments.written_vocals'](),
    limit: () =>
      m['instruments.vocals_limit']({
        agree: String(score(EXTRA.vocals.annotators)),
        scale: String(SCALE),
      }),
  },
}

/** The practice view each part is shown in. */
const VIEW: Record<Part, () => string> = {
  guitar: () => m['practice.view_notes'](),
  bass: () => m['practice.view_notes'](),
  piano: () => m['practice.view_notes'](),
  drums: () => m['practice.view_grid'](),
  vocals: () => m['practice.view_melody'](),
}

/** The headline's sentences, so each can hold its own line. */
const sentences = (text: string) => text.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? [text]

const isPart = (value: string): value is Part => (PARTS as readonly string[]).includes(value)

/**
 * The part the page shows: guitar, or the one its address names (`/instruments#bass`). The server
 * never sees that part of the address, so it is read after the first paint. Choosing a tab writes
 * the part back, so the address can be shared.
 */
function usePart(): [Part, (part: Part) => void] {
  const named = useLocation({ select: (location) => location.hash })
  const navigate = useNavigate()
  const [part, setPart] = useState<Part>('guitar')
  useEffect(() => {
    if (isPart(named)) setPart(named)
  }, [named])
  const choose = (next: Part) => {
    setPart(next)
    void navigate({ to: '/instruments', hash: next, replace: true, resetScroll: false })
  }
  return [part, choose]
}

/** One of a part's facts: its name in grey, then the fact. */
function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className={CELL}>
      <dt className="text-label text-muted-foreground">{name}</dt>
      <dd className="text-lead text-pretty">{children}</dd>
    </div>
  )
}

/**
 * One part, as a `StagePanel`'s two rows: its view in practice on its plate, then its name, what
 * it gets and its three facts as cells. `chosen` draws the view; the others keep its room.
 */
function PartView({ part, chosen }: { part: Part; chosen: boolean }) {
  const { low, high } = range(part)
  const { lead, written, limit } = ABOUT[part]
  const name = instrumentLabel(part)
  return (
    <>
      <OnPlate className="px-3 py-8 sm:p-10 lg:px-20 lg:py-16">
        <div className="flex flex-col items-start gap-5">
          <ExampleTag />
          <div className={cn(SHEET, 'w-full [--paper:var(--background)]')}>
            {chosen ? (
              <LiveView part={part} className="h-64 sm:h-80 lg:h-96" />
            ) : (
              <div className="h-64 sm:h-80 lg:h-96" />
            )}
            <div className="flex min-h-13 items-center justify-between gap-4 border-t border-border py-2 pr-3 pl-4 sm:pl-5">
              {/* The key to the dashed marks stays on a phone, on a line under the name. */}
              <p className="flex flex-col text-label text-muted-foreground sm:block">
                {m['practice.view_named']({ view: VIEW[part]() })}
                <span className="text-faint-foreground">
                  <span className="max-sm:hidden">{' · '}</span>
                  {m['instruments.view_unsure']()}
                </span>
              </p>
              {/* In words from 640 px; on a phone the icon alone, so the key keeps its line. */}
              <MotionToggle labelled className="-mr-2 shrink-0 max-sm:hidden" />
              <MotionToggle className="shrink-0 sm:hidden" />
            </div>
          </div>
        </div>
      </OnPlate>
      <div className="grid content-start gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
        <div className={cn(CELL, 'items-start gap-3')}>
          <h2 id={`${part}-title`} className="text-scene">
            {name}
          </h2>
          <p className="text-lead text-pretty text-muted-foreground">{lead()}</p>
          <ExampleLink
            instrument={part}
            aria-label={`${m['instruments.example_link']()}: ${name}`}
            className={ARROW_LINK}
          >
            {m['instruments.example_link']()}
            <LinkArrow />
          </ExampleLink>
        </div>
        <dl className="contents">
          <Fact name={m['instruments.score_label']()}>
            <span className="flex flex-col gap-1">
              <span className="text-chapter tabular-nums">
                {low === high ? low : `${low}–${high}`}
              </span>
              <span className="text-body-sm text-pretty text-muted-foreground">
                {m['instruments.score_note']({ scale: String(SCALE) })}
              </span>
            </span>
          </Fact>
          <Fact name={m['instruments.written_label']()}>{written()}</Fact>
          <Fact name={m['instruments.limit_label']()}>{limit()}</Fact>
        </dl>
      </div>
    </>
  )
}

function Hero({ signedIn }: { signedIn: boolean }) {
  const [part, choose] = usePart()
  return (
    <section aria-labelledby="instruments-title" className="pt-14 pb-24 sm:pt-20 sm:pb-32 lg:pb-40">
      <div className={cn(SITE, 'grid items-end gap-x-16 gap-y-8 lg:grid-cols-12')}>
        {/* Neither the title nor the sentence animates in: one of them is the LCP. */}
        <h1 id="instruments-title" className="text-show text-balance lg:col-span-7">
          {sentences(m['instruments.headline']()).map((sentence, i) => (
            <span key={sentence} className="block">
              {i > 0 && ' '}
              {sentence}
            </span>
          ))}
        </h1>
        <div className="flex flex-col items-start gap-6 lg:col-span-5 lg:pb-2">
          <p className="max-w-[44ch] text-deck text-pretty text-muted-foreground">
            {m['instruments.intro']()}
          </p>
          <div className="arrive flex flex-wrap items-center gap-x-5 gap-y-3">
            <WayIn signedIn={signedIn} />
            {!signedIn && (
              <p className="text-body-sm text-pretty text-faint-foreground">{m['home.badge']()}</p>
            )}
          </div>
        </div>
      </div>
      <div
        className={cn(SITE, 'arrive flex flex-col gap-10 pt-14 sm:pt-20')}
        style={{ '--i': 1 } as React.CSSProperties}
      >
        <DemoClockProvider at={START}>
          <StageTabs
            label={m['instruments.parts_nav']()}
            tabs={PARTS.map((id) => ({ id, name: instrumentLabel(id) }))}
            value={part}
            onValueChange={choose}
            plate={PLATE[part]}
            className="items-start"
          >
            {PARTS.map((id) => (
              <StagePanel key={id} value={id} data-part={id}>
                <PartView part={id} chosen={id === part} />
              </StagePanel>
            ))}
          </StageTabs>
        </DemoClockProvider>
        {/* What another instrument gets: no part of its own, the rest of the kit. */}
        <p className="max-w-[60ch] text-lead text-pretty text-muted-foreground">
          <span className="text-foreground">{m['instruments.other_title']()}</span>{' '}
          {m['instruments.other_note']()}
        </p>
      </div>
    </section>
  )
}

/** The three ways a song comes in, as three cards: what it is, what it takes, its one condition. */
function Songs() {
  const sources = [
    {
      id: 'file',
      name: m['instruments.source_file'](),
      value: m['instruments.source_file_value'](),
      detail: m['instruments.source_file_detail'](),
    },
    {
      id: 'link',
      name: m['instruments.source_link'](),
      value: m['instruments.source_link_value'](),
      detail: m['instruments.source_link_detail'](),
    },
    {
      id: 'record',
      name: m['instruments.source_record'](),
      value: m['instruments.source_record_value'](),
      detail: m['instruments.source_record_detail'](),
    },
  ]
  return (
    <Band labelledBy="songs-title" ground="alt" className="flex flex-col gap-12 sm:gap-16">
      <Head
        id="songs-title"
        align="start"
        title={m['instruments.songs_title']()}
        body={m['instruments.songs_tail']()}
      />
      <ul className="grid gap-4 lg:grid-cols-3 lg:gap-6">
        {sources.map(({ id, name, value, detail }, i) => (
          <Reveal
            as="li"
            key={id}
            order={i}
            className={cn(
              CARD,
              'grid content-start gap-x-8 gap-y-4 p-6 sm:p-8 sm:max-lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-y-10 lg:p-10',
            )}
          >
            <h3 className="text-scene">{name}</h3>
            <div className="flex flex-col gap-2">
              <p className="text-lead text-pretty">{value}</p>
              <p className="text-lead text-pretty text-muted-foreground">{detail}</p>
            </div>
          </Reveal>
        ))}
      </ul>
    </Band>
  )
}

/** Where the analysis struggles, said plainly: what works best, what happens otherwise, and why. */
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
    <Band labelledBy="limits-title" className="flex flex-col gap-12 sm:gap-16">
      <Head
        id="limits-title"
        align="start"
        title={m['instruments.limits_title']()}
        body={m['instruments.limits_tail']()}
        action={
          <Link to="/benchmarks" className={ARROW_LINK}>
            {m['instruments.limits_benchmarks']()}
            <LinkArrow />
          </Link>
        }
      />
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-12">
        <Reveal order={1} className="flex min-w-0 flex-col gap-4 lg:col-span-5">
          <h3 className="text-heading">{m['instruments.best_title']()}</h3>
          <ul className="border-t border-border-strong">
            {best.map((item) => (
              <li key={item} className="border-b border-border py-6 text-title text-pretty">
                {item}
              </li>
            ))}
          </ul>
          <p className="max-w-[44ch] pt-2 text-lead text-pretty text-muted-foreground">
            {m['instruments.fallback']()}
          </p>
        </Reveal>
        <Reveal order={2} className="flex min-w-0 flex-col gap-4 lg:col-span-7">
          <h3 className="text-heading">{m['instruments.trouble_title']()}</h3>
          <ul className="border-t border-border-strong">
            {trouble.map(({ title, body }) => (
              <li
                key={title}
                className="grid gap-x-8 gap-y-1 border-b border-border py-6 sm:grid-cols-[13rem_minmax(0,1fr)]"
              >
                <span className="text-title">{title}</span>
                <span className="text-lead text-pretty text-muted-foreground">{body}</span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </Band>
  )
}

export function Instruments({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <Page className="overflow-x-clip">
      <Hero signedIn={signedIn} />
      <Songs />
      <Limits />
      <Close
        id="try"
        signedIn={signedIn}
        title={m['instruments.close_title']()}
        body={m['instruments.close_body']()}
        note={
          <Link to="/help" className={ARROW_LINK}>
            {m['instruments.close_help']()}
            <LinkArrow />
          </Link>
        }
      />
    </Page>
  )
}
