import { Link } from '@tanstack/react-router'
import {
  ArrowRightIcon,
  CheckIcon,
  CloudOffIcon,
  type LucideIcon,
  TrendingUpIcon,
} from 'lucide-react'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { CountInIcon, DistanceStandIcon, TwoPedalsIcon } from '@/ui/icons'
import { Kbd } from '@/ui/kbd'
import { DemoClockProvider, MotionToggle } from './demo-clock'
import { HeroPiano } from './hero-piano'
import { LivePlayer, LiveView } from './live-player'
import { FRAME, GRID, Section, Statement } from './page-kit'
import { MixStill, ReadingTab } from './practice-still'
import { Still, TabStill } from './product-still'

// Home (27 §3.1): the promise first, then the practice desk already running. The hero fills the
// first screen: the two-tone headline, the lead and the example song as the one filled control,
// centred over a drawn piano (hero-piano.tsx) along its foot. The headline and the lead never
// animate in, since one of them is the LCP element (budget ≤ 2.5 s, 10 §9); the lines under them
// fade in one after another on arrival. Under it the live player: the riff's band, one part chosen, playing in practice's own
// Notes view on the page's clock (silently; the frame says it is the example song). Then your part
// out of the band (the mix, and the piano falling onto its keys), the loop with its playhead and
// passes, the honest tab, the music stand with the keys that run a session, how a session goes,
// and the close. Every moving picture reads one clock and has a pause beside it. Signed-in
// visitors get the way back to their library instead of the guest pitch. Honesty gates (27 §3.1):
// no claim of a step that hasn't shipped (Stand view, the speed ladder, beat lights, a fader for
// every stem); drums and piano are named as early access.

/** The headline's sentences, so each can hold its own line. */
const sentences = (text: string) => text.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? [text]

const STAND: { icon: LucideIcon | React.ComponentType; title: () => string; body: () => string }[] =
  [
    {
      icon: TwoPedalsIcon,
      title: () => m['home.stand_pedal_title'](),
      body: () => m['home.stand_pedal_body'](),
    },
    {
      icon: DistanceStandIcon,
      title: () => m['home.stand_read_title'](),
      body: () => m['home.stand_read_body'](),
    },
    {
      icon: CountInIcon,
      title: () => m['home.stand_beat_title'](),
      body: () => m['home.stand_beat_body'](),
    },
    {
      icon: CloudOffIcon,
      title: () => m['home.stand_offline_title'](),
      body: () => m['home.stand_offline_body'](),
    },
    {
      icon: TrendingUpIcon,
      title: () => m['home.stand_progress_title'](),
      body: () => m['home.stand_progress_body'](),
    },
  ]

/** The keys that run a session, as practice prints them on its controls. */
const KEYS: { cap: () => string; does: () => string }[] = [
  { cap: () => m['practice.key_space'](), does: () => m['shortcuts.play_pause']() },
  { cap: () => 'L', does: () => m['practice.loop']() },
  { cap: () => ',', does: () => m['shortcuts.slower']() },
  { cap: () => '.', does: () => m['shortcuts.faster']() },
  { cap: () => 'C', does: () => m['practice.felt_clean']() },
  { cap: () => 'N', does: () => m['practice.not_yet']() },
]

/** The loop's passes so far: [pass, speed %, felt clean (null: the pass up next)]. */
const PASSES: [number, number, boolean | null][] = [
  [1, 60, false],
  [2, 60, true],
  [3, 65, true],
  [4, 70, null],
]

function WayIn({ signedIn }: { signedIn: boolean }) {
  return signedIn ? (
    <Link to="/library" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
      {m['home.cta_library']()}
    </Link>
  ) : (
    <Link to="/start" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
      {m['home.cta_example']()}
    </Link>
  )
}

function Hero({ signedIn }: { signedIn: boolean }) {
  const [claim, ...rest] = sentences(m['home.headline']())
  return (
    <section aria-labelledby="home-title">
      <div className="relative isolate flex min-h-[min(calc(100svh-4rem),56rem)] flex-col overflow-hidden">
        <HeroPiano className="absolute inset-x-0 bottom-0 -z-10 h-[46%] w-full" />
        <div
          className={cn(
            GRID,
            'hero-enter pointer-events-none flex flex-1 flex-col items-center justify-center gap-6 pt-14 pb-[28svh] text-center *:pointer-events-auto',
          )}
        >
          <h1 id="home-title" className="text-headline">
            <span className="block text-balance">{claim}</span>{' '}
            <span className="block text-balance text-muted-foreground">{rest.join(' ')}</span>
          </h1>
          <p className="max-w-[56ch] text-lead text-pretty text-muted-foreground">
            {m['home.subhead']()}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 max-sm:w-full max-sm:flex-col max-sm:items-stretch">
            <WayIn signedIn={signedIn} />
            <Link to="/how-it-works" className={buttonVariants({ variant: 'quiet', size: 'lg' })}>
              {m['nav.how_it_works']()}
              <ArrowRightIcon aria-hidden />
            </Link>
          </div>
          <p className="text-body-sm text-pretty text-muted-foreground">
            {signedIn ? m['home.note']() : `${m['home.badge']()} · ${m['home.note']()}`}
          </p>
        </div>
      </div>
      <div className={cn(GRID, 'flex flex-col gap-4 pt-12 sm:pt-16')}>
        <LivePlayer className="demo-enter" />
        <p className="text-body-sm text-pretty text-muted-foreground">{m['home.parts_note']()}</p>
      </div>
    </section>
  )
}

/** A picture of the app in its frame: what it is on a line above it, with the pause for one that moves. */
function Figure({
  title,
  note,
  moving = false,
  className,
  children,
}: {
  title: string
  note?: string
  moving?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <figure className={cn(FRAME, 'flex min-w-0 flex-col', className)}>
      <figcaption className="flex min-h-12 items-center gap-3 border-b border-border py-1 pr-2 pl-4">
        <span className="text-label">{title}</span>
        {note && <span className="text-body-sm text-muted-foreground">{note}</span>}
        {moving && <MotionToggle className="ml-auto" />}
      </figcaption>
      {children}
    </figure>
  )
}

function LoopFigure() {
  return (
    <Figure title={m['practice.loop_badge']({ bars: '5–8' })} note="70 %" moving>
      <Still label={m['home.loop_alt']()}>
        <div className="bg-background px-2 py-4 sm:px-6 sm:py-8">
          <ReadingTab live wide />
        </div>
        <ol className="grid grid-cols-2 border-t border-border lg:grid-cols-4">
          {PASSES.map(([pass, speed, clean]) => (
            <li
              key={pass}
              className="flex flex-col gap-1 border-border px-4 py-4 max-lg:even:border-l max-lg:[&:nth-child(n+3)]:border-t sm:px-6 lg:not-first:border-l"
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-label">{m['home.pass_row']({ pass: String(pass) })}</span>
                <span className="text-label tabular-nums">{`${speed} %`}</span>
              </span>
              <span
                className={cn(
                  'flex items-center gap-1.5 text-body-sm',
                  clean ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                {clean && <CheckIcon aria-hidden className="size-4" />}
                {clean === null
                  ? m['home.pass_now']()
                  : clean
                    ? m['practice.felt_clean']()
                    : m['practice.not_yet']()}
              </span>
            </li>
          ))}
        </ol>
      </Still>
    </Figure>
  )
}

function FixPicture() {
  return (
    <Still label={m['home.fix_alt']()} className={FRAME}>
      <div className="relative bg-background p-3 pb-24 sm:p-8 sm:pb-24">
        <TabStill bars={{ from: 7, to: 8 }} loop={false} playhead={null} />
        <div className="absolute right-4 bottom-4 flex flex-col gap-2 rounded-panel border border-border-strong bg-raised p-3 shadow-(--elevation-popover) sm:right-8 sm:bottom-6">
          <span className="text-caption text-muted-foreground">{m['home.fix_options']()}</span>
          <span className="flex gap-1.5">
            {['3', '2', '5'].map((fret, i) => (
              <span
                key={fret}
                className={cn(
                  'grid size-9 place-items-center rounded-field font-mono text-label tabular-nums',
                  i === 0
                    ? 'inset-ring-[1.5px] inset-ring-selected'
                    : 'inset-ring inset-ring-border',
                )}
              >
                {fret}
              </span>
            ))}
          </span>
        </div>
      </div>
    </Still>
  )
}

export function Home({ signedIn }: { signedIn: boolean }) {
  const steps = [
    { title: m['home.step_1_title'](), body: m['home.step_1']() },
    { title: m['home.step_2_title'](), body: m['home.step_2']() },
    { title: m['home.step_3_title'](), body: m['home.step_3']() },
    { title: m['home.step_4_title'](), body: m['home.step_4']() },
  ]
  return (
    <DemoClockProvider>
      <div className="flex flex-col pb-24">
        <Hero signedIn={signedIn} />

        <Section
          id="parts"
          claim={m['home.parts_title']()}
          tail={m['home.parts_tail']()}
          lead={m['home.proof_isolate_body']()}
        >
          <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <Figure title={m['practice.tab_mix']()}>
              <MixStill className="my-auto" />
            </Figure>
            <Figure title={m['instrument.piano']()} note={m['home.parts_early']()} moving>
              <LiveView part="piano" className="min-h-72 flex-1 sm:min-h-80" />
            </Figure>
          </div>
        </Section>

        <Section
          id="practise"
          claim={m['home.practise_title']()}
          tail={m['home.practise_tail']()}
          lead={m['home.proof_loop_body']()}
        >
          <LoopFigure />
        </Section>

        <section
          aria-labelledby="honest"
          className={cn(
            GRID,
            'grid gap-10 pt-28 sm:pt-40 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-16',
          )}
        >
          <div className="flex flex-col gap-5">
            <Statement id="honest" claim={m['home.proof_honest_title']()} />
            <p className="max-w-[46ch] text-lead text-pretty text-muted-foreground">
              {m['home.proof_honest_body']()}
            </p>
          </div>
          <FixPicture />
        </section>

        <Section id="stand" claim={m['home.stand_title']()} tail={m['home.stand_tail']()}>
          <div className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
            <ul aria-label={m['home.keys_label']()} className="flex flex-col self-start">
              {KEYS.map(({ cap, does }) => (
                <li key={cap()} className="flex items-center gap-4 border-t border-border py-3">
                  <span className="flex w-16 shrink-0">
                    <Kbd className="h-8 min-w-8 rounded-field px-2.5 text-label text-foreground">
                      {cap()}
                    </Kbd>
                  </span>
                  <span className="text-body text-pretty text-muted-foreground">{does()}</span>
                </li>
              ))}
            </ul>
            <ul className="grid gap-x-10 sm:grid-cols-2">
              {STAND.map(({ icon: Icon, title, body }) => (
                <li key={title()} className="flex gap-4 border-t border-border py-5">
                  <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-muted-foreground" />
                  <div className="flex flex-col gap-1">
                    <h3 className="text-title text-balance">{title()}</h3>
                    <p className="text-body text-pretty text-muted-foreground">{body()}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        <Section id="session" claim={m['home.session_title']()} tail={m['home.session_tail']()}>
          <ol className="grid border-t border-border sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, i) => (
              <li
                key={step.title}
                className="flex flex-col gap-3 border-border py-6 max-sm:not-last:border-b sm:px-6 sm:first:pl-0 sm:max-lg:odd:pl-0 sm:max-lg:even:border-l sm:max-lg:[&:nth-child(-n+2)]:border-b lg:not-first:border-l"
              >
                <span aria-hidden className="text-heading text-faint-foreground tabular-nums">
                  {i + 1}
                </span>
                <h3 className="text-heading text-balance">{step.title}</h3>
                <p className="text-body text-pretty text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
        </Section>

        <section
          aria-labelledby="free"
          className={cn(GRID, 'flex flex-col items-center gap-6 pt-32 text-center sm:pt-48')}
        >
          <Statement
            id="free"
            size="headline"
            claim={m['home.pricing_title']()}
            className="max-w-[14ch]"
          />
          <p className="max-w-[46ch] text-lead text-pretty text-muted-foreground">
            {m['home.pricing_body']()}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <WayIn signedIn={signedIn} />
            <Link to="/pricing" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              {m['home.pricing_link']()}
            </Link>
          </div>
        </section>
      </div>
    </DemoClockProvider>
  )
}
