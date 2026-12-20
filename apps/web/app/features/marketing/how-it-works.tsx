import { Link } from '@tanstack/react-router'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { DemoClockProvider, MotionToggle } from './demo-clock'
import { BringFigure, PractiseFigure, SplitFigure, Tape, WriteFigure } from './how/figures'
import {
  ARROW_LINK,
  Asked,
  CELL,
  Close,
  LinkArrow,
  Page,
  type Plate,
  type Question,
  Rail,
  SHEET,
  SITE,
  Stage,
  WayIn,
  Words,
} from './page-kit'
import { Reveal } from './reveal'
import { useCurrentSection } from './use-current-section'

// How it works (27 §3.2): one song in four states, to be skimmed in a minute. The title beside
// its paragraph over the song running in as sound and out as tab; then the four steps in one
// band, each a claim over the stage where it happens by itself (how/figures.tsx), beside a rail
// that marks the step being read; the marks of doubt stand with the step that writes the part
// out, since trust is what a learner asks about next. Nothing follows the scroll: the rail only
// reports it. Then the questions about the process and the close.

const stepId = (step: number) => `how-step-${step}`
const STEPS = [1, 2, 3, 4].map(stepId)

/** The room a plate keeps round the sheet that stands on it. */
const ON_STAGE = 'px-4 py-8 sm:p-10 lg:px-14 lg:py-12'

/** A link inside a sentence: ink and underlined, so it is not told apart by colour alone. */
const INLINE = 'rounded-media text-foreground underline underline-offset-4 hover:decoration-2'

/**
 * One step: its number in a ring (the order is what the page is about), its claim and how it does
 * it, over the stage where it happens. `more` is what belongs to the step after its stage.
 */
function Step({
  step,
  plate,
  title,
  lead,
  link,
  note,
  more,
  children,
}: {
  step: number
  plate: Plate
  title: string
  lead: string
  link?: React.ReactNode
  /** A line under the stage. */
  note?: string
  more?: React.ReactNode
  children: React.ReactNode
}) {
  const id = stepId(step)
  return (
    <section
      id={id}
      aria-labelledby={`${id}-number ${id}-title`}
      className="flex scroll-mt-24 flex-col gap-10 sm:gap-12"
    >
      <Reveal className="flex flex-col items-start gap-5">
        <span
          id={`${id}-number`}
          data-slot="step-number"
          className="grid size-9 place-items-center rounded-full text-label tabular-nums inset-ring inset-ring-border-strong"
        >
          {step}
        </span>
        <h2 id={`${id}-title`} className="max-w-[20ch] text-chapter text-balance">
          <Words text={title} />
        </h2>
        <p className="max-w-[50ch] text-deck text-pretty text-muted-foreground">{lead}</p>
        {link}
      </Reveal>
      <Reveal order={1} className="flex flex-col gap-4">
        <Stage plate={plate} className={ON_STAGE}>
          {children}
        </Stage>
        {note && <p className="text-body-sm text-pretty text-faint-foreground">{note}</p>}
      </Reveal>
      {more}
    </section>
  )
}

/** The app's marks (26 §5): the same note, surer and less sure. */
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

/** How far to trust what step 3 wrote: the three marks as cells, each told in words. */
function Marks() {
  return (
    <div className="flex flex-col gap-10 pt-6 sm:pt-10">
      <Reveal className="flex flex-col items-start gap-4">
        <h3 id="accuracy" className="max-w-[24ch] text-scene text-balance">
          {m['how.accuracy_title']()}
        </h3>
        <p className="max-w-[54ch] text-lead text-pretty text-muted-foreground">
          {m['how.accuracy_lead']()} {m['how.accuracy_body']()}
        </p>
        <Link to="/benchmarks" className={ARROW_LINK}>
          {m['home.accuracy_link']()}
          <LinkArrow />
        </Link>
      </Reveal>
      <ul className="grid gap-x-8 gap-y-8 md:grid-cols-3">
        {MARKS.map(({ id, edge, asks, title, body }, i) => (
          <Reveal as="li" key={id} order={i} className={cn(CELL, 'gap-5 max-md:flex-row')}>
            <span
              aria-hidden
              className={cn(
                'relative grid size-16 shrink-0 place-items-center rounded-panel border-2 bg-panel font-reading text-scene tabular-nums',
                edge,
              )}
            >
              3
              {asks && (
                <span className="absolute -top-4 -right-4 text-heading text-conf-low-edge">?</span>
              )}
            </span>
            <div className="flex flex-col gap-1.5">
              <h4 className="text-heading">{title()}</h4>
              <p className="max-w-[36ch] text-lead text-pretty text-muted-foreground">{body()}</p>
            </div>
          </Reveal>
        ))}
      </ul>
    </div>
  )
}

export function HowItWorks({ signedIn = false }: { signedIn?: boolean }) {
  const current = useCurrentSection(STEPS)
  // What a learner asks about the process, in Help's own words.
  const asked: Question[] = [
    { q: m['help.q_time'](), a: m['help.a_time']() },
    { q: m['help.q_queue'](), a: m['help.a_queue']() },
    { q: m['help.q_songs'](), a: m['help.a_songs']() },
    { q: m['help.q_account'](), a: m['help.a_account']() },
  ]
  const rail = [
    m['how.rail_bring'](),
    m['how.rail_split'](),
    m['how.rail_write'](),
    m['how.rail_practise'](),
  ].map((name, i) => ({ id: stepId(i + 1), name }))
  return (
    <DemoClockProvider initialSpeed={70}>
      <Page className="overflow-x-clip">
        <section aria-labelledby="how-title" className="pt-14 pb-24 sm:pt-20 sm:pb-32 lg:pb-40">
          <div className={cn(SITE, 'grid items-end gap-x-16 gap-y-8 lg:grid-cols-12')}>
            {/* Neither the title nor the sentence animates in: one of them is the LCP. */}
            <h1 id="how-title" className="text-show text-balance lg:col-span-7">
              <span className="block">{m['how.intro']()}</span>{' '}
              <span className="block">{m['how.intro_out']()}</span>
            </h1>
            <div className="flex flex-col items-start gap-6 lg:col-span-5 lg:pb-2">
              <p className="max-w-[44ch] text-deck text-pretty text-muted-foreground">
                {m['how.lead']()}
              </p>
              <div className="arrive flex flex-wrap items-center gap-x-5 gap-y-3">
                <WayIn signedIn={signedIn} />
                {!signedIn && (
                  <p className="text-body-sm text-pretty text-faint-foreground">
                    {m['home.badge']()}
                  </p>
                )}
              </div>
            </div>
          </div>
          <div
            className={cn(SITE, 'arrive flex flex-col gap-5 pt-14 sm:pt-20')}
            style={{ '--i': 1 } as React.CSSProperties}
          >
            <Stage plate="teal" className="px-4 py-8 sm:p-10 lg:px-20 lg:py-16">
              <div className={cn(SHEET, 'pt-6 sm:pt-8 lg:pt-10')}>
                <Tape />
                {/* The tape never stops by itself, so its pause stands on its foot, where a
                    step's Replay stands (WCAG 2.2.2). */}
                <div className="flex justify-end px-5 pt-2 pb-3 sm:px-10 sm:pb-5 lg:px-14 lg:pt-4 lg:pb-7">
                  <MotionToggle labelled className="-mr-2" />
                </div>
              </div>
            </Stage>
            <p className="text-body-sm text-pretty text-faint-foreground">
              {m['home.parts_note']()}
            </p>
          </div>
        </section>

        {/* One band for the four steps: each step is a region of its own. */}
        <div data-ground="alt" className="ground-alt bg-background py-24 sm:py-32 lg:py-40">
          <div className={cn(SITE, 'grid gap-x-16 xl:grid-cols-12')}>
            <div className="max-xl:hidden xl:col-span-3">
              <Rail label={m['how.rail_label']()} steps={rail} current={current} />
            </div>
            <div className="flex min-w-0 flex-col gap-24 sm:gap-32 xl:col-span-9">
              <Step
                step={1}
                plate="sand"
                title={m['how.step_1_title']()}
                lead={`${m['how.step_1_lead']()} ${m['how.step_1_body']()}`}
              >
                <BringFigure />
              </Step>
              <Step
                step={2}
                plate="sand"
                title={m['how.step_2_title']()}
                lead={`${m['how.step_2_lead']()} ${m['how.step_2_body']()}`}
              >
                <SplitFigure />
              </Step>
              <Step
                step={3}
                plate="sky"
                title={m['how.step_3_title']()}
                lead={`${m['how.step_3_lead']()} ${m['how.step_3_body']()}`}
                link={
                  <Link to="/instruments" className={ARROW_LINK}>
                    {m['how.instruments_link']()}
                    <LinkArrow />
                  </Link>
                }
                more={<Marks />}
              >
                <WriteFigure />
              </Step>
              <Step
                step={4}
                plate="teal"
                title={m['how.step_4_title']()}
                lead={`${m['how.step_4_lead']()} ${m['how.step_4_body']()}`}
                note={m['how.practise_note']()}
              >
                <PractiseFigure />
              </Step>
            </div>
          </div>
        </div>

        <Asked id="how-questions" title={m['help.questions_title']()} items={asked}>
          <Link to="/help" className={ARROW_LINK}>
            {m['instruments.close_help']()}
            <LinkArrow />
          </Link>
        </Asked>

        <Close
          id="how-close"
          signedIn={signedIn}
          title={m['how.close_title']()}
          body={m['how.close_tail']()}
          note={
            // What happens to a song that is added, in one sentence, and where it is written.
            <p className="max-w-[60ch] text-body-sm text-pretty text-muted-foreground">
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
          }
        />
      </Page>
    </DemoClockProvider>
  )
}
