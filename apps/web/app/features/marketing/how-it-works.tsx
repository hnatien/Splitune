import { Link } from '@tanstack/react-router'
import { ChevronRightIcon } from 'lucide-react'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { DemoClockProvider } from './demo-clock'
import { BringFigure, PractiseFigure, SplitFigure, Tape, WriteFigure } from './how/figures'
import { GRID, MORE, Statement, TILE } from './page-kit'

// How it works (27 §3.2): what goes in, what comes out, and why it helps, in a minute.
//
// One song in four states. Every section is built the same way, so it can be skimmed down one
// edge: a claim that says the result in plain words, a line or two beside it with the fact in ink,
// and under them one figure as wide as the page, because music is read from left to right. The
// figures (how/figures.tsx) play by themselves, over and over; the words never move, and nothing
// on the page follows the scroll. Between writing the part out and practising it, the marks of
// doubt are shown at the size of a headline, since trust is what a learner asks about next.

const stepId = (step: number) => `how-step-${step}`

const SECTION = 'pt-28 sm:pt-36 lg:pt-44'

/** A link inside a sentence: ink and underlined, so it is not told apart by colour alone. */
const INLINE = 'rounded-media text-foreground underline underline-offset-4 hover:decoration-2'

/** What a section says: the claim on the leading edge, the explanation beside or under it. */
function Words({
  id,
  step,
  claim,
  lead,
  body,
  children,
}: {
  id: string
  step?: number
  claim: string
  lead: string
  body: string
  children?: React.ReactNode
}) {
  return (
    <div className="grid gap-x-16 gap-y-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end">
      <h2 id={id} className="max-w-[15ch] text-statement text-balance">
        {step && <span className="text-faint-foreground tabular-nums">{step}. </span>}
        {claim}
      </h2>
      <div className="flex max-w-[46ch] flex-col items-start gap-2 lg:pb-1.5">
        <p className="text-intro text-pretty text-muted-foreground">
          <span className="text-foreground">{lead}</span> {body}
        </p>
        {children}
      </div>
    </div>
  )
}

function Step({
  step,
  claim,
  lead,
  body,
  more,
  children,
}: {
  step: number
  claim: string
  lead: string
  body: string
  more?: React.ReactNode
  children: React.ReactNode
}) {
  const id = stepId(step)
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={SECTION}>
      <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-12 lg:gap-16')}>
        <Words id={`${id}-title`} step={step} claim={claim} lead={lead} body={body}>
          {more}
        </Words>
        {children}
      </div>
    </section>
  )
}

/** The app's marks (26 §5) at the size of a headline: the same note, surer and less sure. */
const MARKS = [
  {
    id: 'sure',
    edge: 'border-transparent',
    asks: false,
    title: () => m['how.sure_title'](),
    body: () => m['how.sure_body'](),
  },
  {
    id: 'probably',
    edge: 'border-dotted border-conf-medium-edge',
    asks: false,
    title: () => m['how.probably_title'](),
    body: () => m['how.probably_body'](),
  },
  {
    id: 'unsure',
    edge: 'border-dashed border-conf-low-edge',
    asks: true,
    title: () => m['how.unsure_title'](),
    body: () => m['how.unsure_body'](),
  },
] as const

function Marks() {
  return (
    <ul className={cn(TILE, 'grid bg-panel px-5 py-4 sm:px-10 md:grid-cols-3 md:py-16 lg:px-14')}>
      {MARKS.map(({ id, edge, asks, title, body }) => (
        <li
          key={id}
          className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-x-5 py-5 md:grid-cols-1 md:content-start md:justify-items-center md:gap-y-10 md:py-0 md:text-center"
        >
          {/* Side by side, one string of the staff runs behind all three. */}
          <span aria-hidden className="relative grid w-full place-items-center">
            <span className="absolute inset-x-0 top-1/2 h-px bg-staff max-md:hidden" />
            <span
              className={cn(
                'relative grid size-20 place-items-center rounded-panel border-3 bg-panel font-reading text-headline tabular-nums md:size-32 md:border-4 lg:size-36',
                edge,
              )}
            >
              3
              {asks && (
                <span className="absolute -top-5 -right-4 text-readout text-conf-low-edge md:-top-8 md:-right-7 md:text-statement">
                  ?
                </span>
              )}
            </span>
          </span>
          <div className="flex flex-col gap-1">
            <h3 className="text-heading">{title()}</h3>
            <p className="max-w-[26ch] text-lead text-pretty text-muted-foreground">{body()}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

function WayIn({ signedIn }: { signedIn: boolean }) {
  const className = buttonVariants({ variant: 'primary', size: 'lg' })
  return signedIn ? (
    <Link to="/library" className={className}>
      {m['home.cta_library']()}
    </Link>
  ) : (
    <Link to="/start" className={className}>
      {m['home.cta_example']()}
    </Link>
  )
}

export function HowItWorks({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <DemoClockProvider initialSpeed={70}>
      <div className="stage-ground overflow-x-clip bg-background">
        <header>
          <div
            className={cn(
              GRID,
              'grid gap-x-16 gap-y-6 pt-16 pb-14 sm:pt-24 sm:pb-20 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-end',
            )}
          >
            {/* Each sentence keeps to one line from a tablet up, and breaks evenly on a phone. */}
            <h1 className="text-headline sm:whitespace-nowrap">
              <span className="block text-balance">{m['how.intro']()}</span>{' '}
              <span className="block text-balance">{m['how.intro_out']()}</span>
            </h1>
            <div className="flex max-w-[46ch] flex-col items-start gap-6 lg:pb-2">
              <p className="text-intro text-pretty text-muted-foreground">{m['how.lead']()}</p>
              <WayIn signedIn={signedIn} />
            </div>
          </div>
          <Tape />
        </header>

        <Step
          step={1}
          claim={m['how.step_1_title']()}
          lead={m['how.step_1_lead']()}
          body={m['how.step_1_body']()}
        >
          <BringFigure />
        </Step>

        <Step
          step={2}
          claim={m['how.step_2_title']()}
          lead={m['how.step_2_lead']()}
          body={m['how.step_2_body']()}
        >
          <SplitFigure />
        </Step>

        <Step
          step={3}
          claim={m['how.step_3_title']()}
          lead={m['how.step_3_lead']()}
          body={m['how.step_3_body']()}
          more={
            <Link to="/instruments" className={MORE}>
              {m['how.instruments_link']()}
              <ChevronRightIcon aria-hidden className="size-4" />
            </Link>
          }
        >
          <WriteFigure />
        </Step>

        <section aria-labelledby="accuracy" className={SECTION}>
          <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-12 lg:gap-16')}>
            <Words
              id="accuracy"
              claim={m['how.accuracy_title']()}
              lead={m['how.accuracy_lead']()}
              body={m['how.accuracy_body']()}
            />
            <Marks />
          </div>
        </section>

        <Step
          step={4}
          claim={m['how.step_4_title']()}
          lead={m['how.step_4_lead']()}
          body={m['how.step_4_body']()}
        >
          <div className="flex flex-col gap-5">
            <PractiseFigure />
            <p className="text-body-sm text-pretty text-muted-foreground">
              {m['how.practise_note']()}
            </p>
          </div>
        </Step>

        <section aria-labelledby="how-close" className={cn(SECTION, 'pb-28 sm:pb-36 lg:pb-44')}>
          <div className={cn(GRID, 'flex flex-col items-start gap-8')}>
            <Statement
              id="how-close"
              size="headline"
              stacked
              claim={m['how.close_title']()}
              tail={m['how.close_tail']()}
            />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <WayIn signedIn={signedIn} />
              <Link to="/pricing" className={MORE}>
                {m['home.pricing_link']()}
                <ChevronRightIcon aria-hidden className="size-4" />
              </Link>
            </div>
            {/* What happens to a song that is added, in one sentence, and where it is written. */}
            <p className="max-w-[60ch] text-body text-pretty text-muted-foreground">
              {m['how.songs_note']()}{' '}
              <Link
                to="/legal/$page"
                params={{ page: 'terms' }}
                hash="your-songs"
                className={INLINE}
              >
                {m['how.songs_terms']()}
              </Link>
              {' · '}
              <Link to="/legal/$page" params={{ page: 'privacy' }} className={INLINE}>
                {m['legal.privacy_title']()}
              </Link>
            </p>
          </div>
        </section>
      </div>
    </DemoClockProvider>
  )
}
