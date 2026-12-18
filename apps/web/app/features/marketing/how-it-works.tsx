import { Link } from '@tanstack/react-router'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { DemoClockProvider } from './demo-clock'
import { BringFigure, PractiseFigure, SplitFigure, Tape, WriteFigure } from './how/figures'
import { ARROW_LINK, Caption, GRID, JOINED, LinkArrow, Statement } from './page-kit'

// How it works (27 §3.2): what goes in, what comes out, and why it helps, in a minute.
//
// One song in four states, built like Home: every section is a two-tone heading on the content
// edge (the step's claim in ink, how it does it in grey), a sentence or a link beside it, and under
// them one figure as wide as the page in the app's frame, because music is read from left to
// right. The figures (how/figures.tsx) play by themselves, over and over; the words never move,
// and nothing on the page follows the scroll. Between writing the part out and practising it, the
// marks of doubt stand in three joined cells, since trust is what a learner asks about next. Only
// the close is centred, at the page's largest size.

const stepId = (step: number) => `how-step-${step}`

const SECTION = 'py-20 sm:py-28'

/** A link inside a sentence: ink and underlined, so it is not told apart by colour alone. */
const INLINE = 'rounded-media text-foreground underline underline-offset-4 hover:decoration-2'

/** A section's words: the heading on the leading edge, and beside it what else it needs. */
function Words({
  id,
  step,
  claim,
  tail,
  children,
}: {
  id: string
  step?: number
  claim: string
  tail: string
  children?: React.ReactNode
}) {
  return (
    <div className="grid gap-x-16 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-end">
      <div className="flex flex-col gap-4">
        {step && (
          <span aria-hidden className="text-label text-faint-foreground tabular-nums">
            {`0${step}`}
          </span>
        )}
        <Statement
          id={id}
          size="section"
          stacked
          claim={claim}
          tail={tail}
          className="max-w-[30ch]"
        />
      </div>
      {children && <div className="flex flex-col items-start gap-2 lg:pb-1">{children}</div>}
    </div>
  )
}

/** A sentence beside a heading. */
function Aside({ children }: { children: React.ReactNode }) {
  return <p className="text-body text-pretty text-muted-foreground">{children}</p>
}

function Step({
  step,
  claim,
  tail,
  aside,
  children,
}: {
  step: number
  claim: string
  tail: string
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  const id = stepId(step)
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={SECTION}>
      <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-14')}>
        <Words id={`${id}-title`} step={step} claim={claim} tail={tail}>
          {aside}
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
    <ul className={cn(JOINED, 'md:grid-cols-3')}>
      {MARKS.map(({ id, edge, asks, title, body }) => (
        <li key={id} className="flex flex-col">
          {/* One string of the staff runs behind the mark, as it does in the tab. */}
          <span aria-hidden className="relative grid place-items-center px-6 pt-10 pb-2 sm:pt-14">
            <span className="absolute inset-x-0 top-22 h-px bg-staff sm:top-30" />
            <span
              className={cn(
                'relative grid size-24 place-items-center rounded-panel border-3 bg-background font-reading text-headline tabular-nums sm:size-32 sm:border-4',
                edge,
              )}
            >
              3
              {asks && (
                <span className="absolute -top-6 -right-5 text-readout text-conf-low-edge sm:-top-8 sm:-right-7 sm:text-statement">
                  ?
                </span>
              )}
            </span>
          </span>
          <Caption title={title()} body={body()} />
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
              'grid gap-x-16 gap-y-7 pt-14 pb-12 sm:pt-20 sm:pb-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:items-end',
            )}
          >
            <h1 className="text-statement text-balance">
              <span className="block">{m['how.intro']()}</span>{' '}
              <span className="block text-faint-foreground">{m['how.intro_out']()}</span>
            </h1>
            <div className="flex flex-col items-start gap-6">
              <p className="text-lead text-pretty text-muted-foreground">{m['how.lead']()}</p>
              <WayIn signedIn={signedIn} />
            </div>
          </div>
          <Tape />
        </header>

        <Step
          step={1}
          claim={m['how.step_1_title']()}
          tail={m['how.step_1_lead']()}
          aside={<Aside>{m['how.step_1_body']()}</Aside>}
        >
          <BringFigure />
        </Step>

        <Step
          step={2}
          claim={m['how.step_2_title']()}
          tail={m['how.step_2_lead']()}
          aside={<Aside>{m['how.step_2_body']()}</Aside>}
        >
          <SplitFigure />
        </Step>

        <Step
          step={3}
          claim={m['how.step_3_title']()}
          tail={m['how.step_3_lead']()}
          aside={
            <>
              <Aside>{m['how.step_3_body']()}</Aside>
              <Link to="/instruments" className={ARROW_LINK}>
                {m['how.instruments_link']()}
                <LinkArrow />
              </Link>
            </>
          }
        >
          <WriteFigure />
        </Step>

        <section aria-labelledby="accuracy" className={SECTION}>
          <div className={cn(GRID, 'flex flex-col gap-10 sm:gap-14')}>
            <Words id="accuracy" claim={m['how.accuracy_title']()} tail={m['how.accuracy_lead']()}>
              <Aside>{m['how.accuracy_body']()}</Aside>
              <Link to="/benchmarks" className={ARROW_LINK}>
                {m['home.accuracy_link']()}
                <LinkArrow />
              </Link>
            </Words>
            <Marks />
          </div>
        </section>

        <Step
          step={4}
          claim={m['how.step_4_title']()}
          tail={m['how.step_4_lead']()}
          aside={<Aside>{m['how.step_4_body']()}</Aside>}
        >
          <div className="flex flex-col gap-4">
            <PractiseFigure />
            <p className="text-caption text-pretty text-faint-foreground">
              {m['how.practise_note']()}
            </p>
          </div>
        </Step>

        <section aria-labelledby="how-close" className="mt-8 border-t border-border py-32 sm:py-44">
          <div className={cn(GRID, 'flex flex-col items-center gap-6 text-center')}>
            <Statement
              id="how-close"
              size="headline"
              stacked
              claim={m['how.close_title']()}
              tail={m['how.close_tail']()}
              className="max-w-[16ch]"
            />
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <WayIn signedIn={signedIn} />
              <Link to="/pricing" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
                {m['home.pricing_link']()}
              </Link>
            </div>
            {/* What happens to a song that is added, in one sentence, and where it is written. */}
            <p className="max-w-[60ch] pt-4 text-body-sm text-pretty text-muted-foreground">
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
