import { Link } from '@tanstack/react-router'
import { CheckIcon, ChevronRightIcon } from 'lucide-react'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { stageRef } from '../shell/marketing-shell'
import { DemoClockProvider, MotionToggle } from './demo-clock'
import { HeroPiano } from './hero-piano'
import { LivePlayer } from './live-player'
import { GRID, MORE, Statement, TILE } from './page-kit'
import { MixStill, ReadingTab } from './practice-still'
import { Still, TabStill } from './product-still'
import { Reveal } from './reveal'

// Home (27 §3.1): a product page in chapters, each one claim wide and one picture deep.
//
// The hero is a black stage in both themes: the two-tone headline, the intro, the example song as
// the one filled control beside a text link, and along its foot a grand piano's keyboard that
// plays the example riff (hero-piano.tsx). The headline and the intro never
// animate in, since one of them is the LCP element (budget ≤ 2.5 s, 10 §9); the lines under them
// rise in on arrival.
//
// Under it the chapters alternate between the page and the panel ground, and everything they
// show sits in a tile: a 28 px corner, no line and no shadow, the ground's other grey. Your part
// out of the band (the live player: the riff's band, one part chosen, playing in practice's own
// Notes view), practising (the loop with its playhead and passes, the honest tab, the mix), the
// music stand (the keys that run a session, and what it does for a player whose hands are full),
// how a session goes, and the close. A chapter arrives as it is scrolled to (reveal.tsx). Every
// moving picture reads one clock and has a pause beside it, and the page is silent until the
// visitor switches the piano's sound on.
//
// Signed-in visitors get the way back to their library instead of the guest pitch. Honesty gates
// (27 §3.1): no claim of a step that hasn't shipped (Stand view, the speed ladder, beat lights, a
// fader for every stem); drums and piano are named as early access, and the footnote says what
// the pictures are.

/** The headline's sentences, so each can hold its own line. */
const sentences = (text: string) => text.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? [text]

const STAND: { title: () => string; body: () => string }[] = [
  { title: () => m['home.stand_read_title'](), body: () => m['home.stand_read_body']() },
  { title: () => m['home.stand_beat_title'](), body: () => m['home.stand_beat_body']() },
  { title: () => m['home.stand_pedal_title'](), body: () => m['home.stand_pedal_body']() },
  { title: () => m['home.stand_offline_title'](), body: () => m['home.stand_offline_body']() },
  { title: () => m['home.stand_progress_title'](), body: () => m['home.stand_progress_body']() },
]

/** The keys that run a session in practice. */
const KEYS: { cap: () => string; does: () => string; wide?: boolean }[] = [
  { cap: () => m['practice.key_space'](), does: () => m['shortcuts.play_pause'](), wide: true },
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

/** A chapter's vertical room: the page's rhythm. */
const CHAPTER = 'py-24 sm:py-32 lg:py-40'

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
    <section
      aria-labelledby="home-title"
      ref={stageRef}
      data-appearance="dark"
      className="flex min-h-[min(calc(100svh-3.25rem),60rem)] flex-col overflow-hidden bg-stage text-foreground"
    >
      <div
        className={cn(
          GRID,
          'hero-enter flex flex-1 flex-col items-center justify-center gap-5 pt-10 pb-6 text-center sm:pb-8',
        )}
      >
        <Statement
          as="h1"
          id="home-title"
          size="headline"
          stacked
          claim={claim ?? ''}
          tail={rest.join(' ')}
        />
        <p className="max-w-[50ch] text-intro text-pretty text-muted-foreground">
          {m['home.subhead']()}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-2">
          <WayIn signedIn={signedIn} />
          <Link to="/how-it-works" className={MORE}>
            {m['nav.how_it_works']()}
            <ChevronRightIcon aria-hidden className="size-4" />
          </Link>
        </div>
        <p className="text-caption text-pretty text-muted-foreground">
          {signedIn ? m['home.note']() : `${m['home.badge']()} · ${m['home.note']()}`}
        </p>
      </div>
      {/* As tall as the screen leaves under the text (about 32rem with the bar, 33rem where a phone
          wraps the text), within its limits. */}
      <HeroPiano className="h-[clamp(13rem,calc(100svh-33rem),27.5rem)] shrink-0 sm:h-[clamp(13rem,calc(100svh-32rem),27.5rem)]" />
    </section>
  )
}

/** A chapter's claim, centred over what it shows: the claim in ink, its second clause in grey under it. */
function Claim({ id, claim, tail }: { id: string; claim: string; tail?: string }) {
  return (
    <Reveal className="text-center">
      <Statement id={id} stacked claim={claim} tail={tail} />
    </Reveal>
  )
}

/** A tile's words: what it shows, in a heading and a line under it. */
function TileText({ title, body, className }: { title: string; body: string; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3 p-7 sm:p-10', className)}>
      <h3 className="max-w-[16ch] text-tile text-balance">{title}</h3>
      <p className="max-w-[38ch] text-intro text-pretty text-muted-foreground">{body}</p>
    </div>
  )
}

function LoopTile() {
  return (
    <Reveal as="article" className={cn(TILE, 'flex flex-col bg-background lg:col-span-2')}>
      <div className="grid lg:grid-cols-2 lg:items-end">
        <TileText title={m['home.practise_tail']()} body={m['home.proof_loop_body']()} />
        <ol className="flex flex-col px-7 pb-7 sm:px-10 sm:pb-10">
          {PASSES.map(([pass, speed, clean]) => (
            <li
              key={pass}
              className="flex items-baseline gap-4 border-t border-border py-3 text-body last:border-b"
            >
              <span className="w-16 shrink-0 text-muted-foreground">
                {m['home.pass_row']({ pass: String(pass) })}
              </span>
              <span className="w-14 shrink-0 tabular-nums">{`${speed} %`}</span>
              <span
                className={cn(
                  'ml-auto flex items-center gap-1.5',
                  clean ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                {clean && <CheckIcon aria-hidden className="size-4 self-center" />}
                {clean === null
                  ? m['home.pass_now']()
                  : clean
                    ? m['practice.felt_clean']()
                    : m['practice.not_yet']()}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <div className="flex flex-col gap-3 px-4 pb-6 sm:px-10 sm:pb-10">
        <div className="flex items-center gap-3">
          <span className="text-label">{m['practice.loop_badge']({ bars: '5–8' })}</span>
          <span className="text-body-sm text-muted-foreground tabular-nums">70 %</span>
          <MotionToggle className="ml-auto" />
        </div>
        <Still label={m['home.loop_alt']()}>
          <ReadingTab live wide />
        </Still>
      </div>
    </Reveal>
  )
}

function HonestTile() {
  return (
    <Reveal as="article" order={1} className={cn(TILE, 'flex flex-col bg-background')}>
      <TileText title={m['home.proof_honest_title']()} body={m['home.proof_honest_body']()} />
      <Still label={m['home.fix_alt']()} className="mt-auto">
        <div className="relative px-4 pb-28 sm:px-10">
          <TabStill bars={{ from: 7, to: 8 }} loop={false} playhead={null} />
          <div className="absolute right-6 bottom-7 flex flex-col gap-2 rounded-panel border border-border-strong bg-raised p-3 shadow-(--elevation-popover) sm:right-12 sm:bottom-9">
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
    </Reveal>
  )
}

function MixTile() {
  return (
    <Reveal as="article" order={2} className={cn(TILE, 'flex flex-col bg-background')}>
      <TileText title={m['home.proof_isolate_title']()} body={m['home.proof_isolate_body']()} />
      <MixStill className="mt-auto px-2 pb-5 sm:px-7 sm:pb-8" />
    </Reveal>
  )
}

function KeysTile() {
  return (
    <Reveal className={cn(TILE, 'bg-panel p-7 sm:p-10')}>
      <ul
        aria-label={m['home.keys_label']()}
        className="grid grid-cols-3 gap-x-4 gap-y-8 lg:flex lg:justify-between"
      >
        {KEYS.map(({ cap, does, wide }) => (
          <li
            key={cap()}
            className={cn('flex flex-col gap-3', wide && 'max-lg:col-span-3 lg:w-56')}
          >
            <kbd
              className={cn(
                'flex h-16 items-end rounded-panel bg-background px-4 pb-2.5 font-mono text-title text-foreground inset-ring inset-ring-border-strong sm:h-20',
                wide ? 'w-full max-w-56' : 'w-16 sm:w-20',
              )}
            >
              {cap()}
            </kbd>
            <span className="text-body text-pretty text-muted-foreground">{does()}</span>
          </li>
        ))}
      </ul>
    </Reveal>
  )
}

function Tiles({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">{children}</div>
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
      <div className="stage-ground bg-background">
        <Hero signedIn={signedIn} />

        <section aria-labelledby="parts" className={CHAPTER}>
          <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
            <Claim id="parts" claim={m['home.parts_title']()} tail={m['home.parts_tail']()} />
            <Reveal order={1} className="flex flex-col gap-5">
              <LivePlayer className="rounded-tile border-transparent" />
              <p className="text-center text-caption text-pretty text-muted-foreground">
                {m['home.parts_note']()}
              </p>
            </Reveal>
          </div>
        </section>

        <section aria-labelledby="practise" className={cn(CHAPTER, 'bg-panel')}>
          <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
            <Claim id="practise" claim={m['home.practise_title']()} />
            <Tiles>
              <LoopTile />
              <HonestTile />
              <MixTile />
            </Tiles>
          </div>
        </section>

        <section aria-labelledby="stand" className={CHAPTER}>
          <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
            <Claim id="stand" claim={m['home.stand_title']()} tail={m['home.stand_tail']()} />
            <KeysTile />
            <ul className="flex flex-col gap-8 sm:gap-10">
              {STAND.map(({ title, body }, i) => (
                <Reveal
                  as="li"
                  key={title()}
                  order={i % 3}
                  className="grid gap-x-10 gap-y-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
                >
                  <h3 className="text-heading text-balance">{title()}</h3>
                  <p className="max-w-[52ch] text-intro text-pretty text-muted-foreground">
                    {body()}
                  </p>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="session" className={cn(CHAPTER, 'bg-panel')}>
          <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
            <Claim id="session" claim={m['home.session_title']()} tail={m['home.session_tail']()} />
            {/* Four across only where every title holds one line (from 1280 px), two by two under
              that. Each step shares its rows with the others beside it (number, title, text), so
              titles and texts start on the same lines even where a title does wrap. */}
            <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 xl:gap-5">
              {steps.map((step, i) => (
                <Reveal
                  as="li"
                  key={step.title}
                  order={i}
                  className={cn(
                    TILE,
                    'row-span-3 grid grid-rows-subgrid gap-y-0 bg-background p-7',
                  )}
                >
                  <span aria-hidden className="text-tile text-faint-foreground tabular-nums">
                    {i + 1}
                  </span>
                  <h3 className="pt-6 text-title text-balance">{step.title}</h3>
                  <p className="pt-1.5 text-body text-balance text-muted-foreground">{step.body}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="free" className={CHAPTER}>
          <Reveal className={cn(GRID, 'flex flex-col items-center gap-5 text-center')}>
            <Statement
              id="free"
              size="headline"
              claim={m['home.pricing_title']()}
              className="max-w-[14ch]"
            />
            <p className="max-w-[40ch] text-intro text-pretty text-muted-foreground">
              {m['home.pricing_body']()}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-2">
              <WayIn signedIn={signedIn} />
              <Link to="/pricing" className={MORE}>
                {m['home.pricing_link']()}
                <ChevronRightIcon aria-hidden className="size-4" />
              </Link>
            </div>
          </Reveal>
        </section>

        <aside className="bg-panel">
          <div className={cn(GRID, 'pt-10')}>
            <p className="border-b border-border pb-5 text-caption text-pretty text-muted-foreground">
              {m['home.footnote']()}
            </p>
          </div>
        </aside>
      </div>
    </DemoClockProvider>
  )
}
