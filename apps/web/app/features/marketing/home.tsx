import { Link } from '@tanstack/react-router'
import { CheckIcon } from 'lucide-react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { stageRef } from '../shell/marketing-shell'
import { PARTS, type Part, range } from './benchmarks-data'
import { DemoClockProvider, MotionToggle } from './demo-clock'
import { HeroPiano } from './hero-piano'
import { LivePlayer } from './live-player'
import { ARROW_LINK, Caption, GRID, JOINED, LinkArrow, Statement } from './page-kit'
import { MixStill, ReadingTab } from './practice-still'
import { Still, TabStill } from './product-still'

// Home (27 §3.1): the product first, the words short. The hero is the black stage with the grand
// piano that plays the example riff along its foot (hero-piano.tsx); over it, the promise on the
// left and the one action on the right. Under it, in order of what a learner asks: how well it
// hears each part (the held-out scores of the Benchmarks page), the part out of the band (the live
// player, with the mix and the honest tab beside it), the practising (the loop and the keys), how
// a session goes, and the close, the page's largest line.
//
// One card system: cells on the page's ground joined by hairlines (the grid's ground showing
// through a 1 px gap), a picture over a caption whose first sentence is the name in ink. Section
// headings are two-tone, the claim in ink and the how in grey, left on the content edge; only the
// close is centred. The headline and the intro never animate in, since one of them is the LCP
// element (10 §9); the hero's other lines rise in once on arrival. Every moving picture reads one
// clock with a pause beside it, and the page is silent until the visitor switches the piano on.
//
// Signed-in visitors get the way back to their library instead of the guest pitch. Honesty gates
// (27 §3.1): no claim of a step that hasn't shipped, and the scores are the measured ones.

/** The headline's sentences, so each can hold its own line. */
const sentences = (text: string) => text.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? [text]

const PART_NAME: Record<Part, () => string> = {
  guitar: () => m['instrument.guitar'](),
  bass: () => m['instrument.bass'](),
  piano: () => m['instrument.piano'](),
  drums: () => m['instrument.drums'](),
  vocals: () => m['instrument.vocals'](),
}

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

/** A section's room above and below. */
const SECTION = 'py-24 sm:py-32'

function WayIn({ signedIn, className }: { signedIn: boolean; className?: string }) {
  const classes = cn(buttonVariants({ variant: 'primary', size: 'lg' }), className)
  return signedIn ? (
    <Link to="/library" className={classes}>
      {m['home.cta_library']()}
    </Link>
  ) : (
    <Link to="/start" className={classes}>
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
          'grid flex-1 content-center gap-x-16 gap-y-7 pt-14 pb-8 sm:pt-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:items-end lg:pb-10',
        )}
      >
        <h1 id="home-title" className="text-statement text-balance">
          <span className="block">{claim}</span>{' '}
          <span className="block text-faint-foreground">{rest.join(' ')}</span>
        </h1>
        <div className="flex flex-col items-start gap-6">
          <p className="text-lead text-pretty text-muted-foreground">{m['home.subhead']()}</p>
          <div className="home-rise flex flex-wrap items-center gap-3">
            <WayIn signedIn={signedIn} />
            <Link to="/how-it-works" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              {m['nav.how_it_works']()}
            </Link>
          </div>
          <p className="home-rise text-caption text-pretty text-faint-foreground">
            {signedIn ? m['home.note']() : `${m['home.badge']()} · ${m['home.note']()}`}
          </p>
        </div>
      </div>
      {/* As tall as the screen leaves under the text, within its limits: the text stands beside
          its action from `lg`, so the piano gets more of the screen there. */}
      <HeroPiano className="h-[clamp(13rem,calc(100svh-33rem),27.5rem)] shrink-0 lg:h-[clamp(13rem,calc(100svh-26rem),27.5rem)]" />
    </section>
  )
}

/** The held-out note scores per part, as the Benchmarks page measures them. */
function Accuracy() {
  return (
    <section aria-labelledby="accuracy" className="pt-20 sm:pt-24">
      <div className={cn(GRID, 'flex flex-col gap-8')}>
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <Statement
            id="accuracy"
            size="section"
            stacked
            className="max-w-[30ch]"
            claim={m['home.accuracy_title']()}
            tail={m['home.accuracy_tail']()}
          />
          <Link to="/benchmarks" className={ARROW_LINK}>
            {m['home.accuracy_link']()}
            <LinkArrow />
          </Link>
        </div>
        <dl className={cn(JOINED, 'sm:grid-cols-5')}>
          {PARTS.map((part) => {
            const { low, high } = range(part)
            return (
              <div
                key={part}
                className="flex items-baseline justify-between gap-4 px-6 py-4 sm:flex-col sm:items-start sm:gap-6 sm:py-6"
              >
                <dt className="text-label text-muted-foreground">{PART_NAME[part]()}</dt>
                <dd className="text-heading tabular-nums sm:text-display">
                  {low === high ? low : `${low}–${high}`}
                </dd>
              </div>
            )
          })}
        </dl>
      </div>
    </section>
  )
}

/**
 * The live player with two faint frames stacked behind it, so it reads as the top of a deck of
 * the app's screens.
 */
function PlayerDeck() {
  return (
    <div className="relative pt-5">
      <span
        aria-hidden
        className="absolute inset-x-[8%] top-0 h-8 rounded-t-dialog border border-b-0 border-border bg-panel opacity-40"
      />
      <span
        aria-hidden
        className="absolute inset-x-[4%] top-2.5 h-8 rounded-t-dialog border border-b-0 border-border bg-panel opacity-70"
      />
      <LivePlayer className="relative" />
    </div>
  )
}

function HonestCell() {
  return (
    <article className="flex flex-col">
      <Still label={m['home.fix_alt']()} className="flex-1 pt-8">
        <div className="relative px-3 pb-28 sm:px-8">
          <TabStill bars={{ from: 7, to: 8 }} loop={false} playhead={null} />
          <div className="absolute right-6 bottom-6 flex flex-col gap-2 rounded-panel border border-border-strong bg-raised p-3 shadow-(--elevation-popover) sm:right-10">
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
      <Caption title={m['home.proof_honest_title']()} body={m['home.proof_honest_body']()} />
    </article>
  )
}

function MixCell() {
  return (
    <article className="flex flex-col">
      <MixStill className="flex-1 px-2 pt-6 sm:px-6" />
      <Caption title={m['home.proof_isolate_title']()} body={m['home.proof_isolate_body']()} />
    </article>
  )
}

function Parts() {
  return (
    <section aria-labelledby="parts" className={SECTION}>
      <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-20')}>
        <Statement
          id="parts"
          size="section"
          stacked
          className="max-w-[30ch]"
          claim={m['home.parts_title']()}
          tail={m['home.parts_tail']()}
        />
        <div className="flex flex-col gap-4">
          <PlayerDeck />
          <p className="text-caption text-pretty text-faint-foreground">{m['home.parts_note']()}</p>
        </div>
        <div className={cn(JOINED, 'lg:grid-cols-2')}>
          <MixCell />
          <HonestCell />
        </div>
      </div>
    </section>
  )
}

function LoopCell() {
  return (
    <article className="flex flex-col lg:col-span-2">
      <div className="flex flex-col gap-3 px-3 pt-6 sm:px-8 sm:pt-8">
        <div className="flex items-center gap-3">
          <span className="text-label">{m['practice.loop_badge']({ bars: '5–8' })}</span>
          <span className="text-body-sm text-muted-foreground tabular-nums">70 %</span>
          <MotionToggle className="ml-auto" />
        </div>
        <Still label={m['home.loop_alt']()}>
          <ReadingTab live />
        </Still>
        <ol className="grid grid-cols-2 gap-x-6 sm:grid-cols-4">
          {PASSES.map(([pass, speed, clean]) => (
            <li
              key={pass}
              className="flex flex-col gap-0.5 border-t border-border py-3 text-body-sm whitespace-nowrap"
            >
              <span className="text-muted-foreground">
                {m['home.pass_row']({ pass: String(pass) })}
                <span className="pl-2 text-foreground tabular-nums">{`${speed} %`}</span>
              </span>
              <span
                className={cn(
                  'flex items-center gap-1',
                  clean ? 'text-foreground' : 'text-faint-foreground',
                )}
              >
                {clean && <CheckIcon aria-hidden className="size-3.5" />}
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
      <Caption title={m['home.loop_title']()} body={m['home.proof_loop_body']()} />
    </article>
  )
}

function KeysCell() {
  return (
    <article className="flex flex-col">
      <ul
        aria-label={m['home.keys_label']()}
        className="grid flex-1 grid-cols-3 content-start gap-x-3 gap-y-5 px-6 pt-8 sm:px-8"
      >
        {KEYS.map(({ cap, does, wide }) => (
          <li key={cap()} className={cn('flex flex-col gap-2', wide && 'col-span-3')}>
            <kbd
              className={cn(
                'flex h-14 items-end rounded-panel bg-panel px-3.5 pb-2 font-mono text-title text-foreground inset-ring inset-ring-border-strong',
                wide ? 'w-full' : 'w-14',
              )}
            >
              {cap()}
            </kbd>
            <span className="text-body-sm text-pretty text-muted-foreground">{does()}</span>
          </li>
        ))}
      </ul>
      <Caption title={m['home.stand_pedal_title']()} body={m['home.stand_pedal_body']()} />
    </article>
  )
}

function Practise() {
  return (
    <section aria-labelledby="practise" className={SECTION}>
      <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-20')}>
        <Statement
          id="practise"
          size="section"
          stacked
          className="max-w-[30ch]"
          claim={m['home.practise_title']()}
          tail={m['home.practise_tail']()}
        />
        <div className={cn(JOINED, 'lg:grid-cols-3')}>
          <LoopCell />
          <KeysCell />
        </div>
      </div>
    </section>
  )
}

/** The four steps as plain columns between hairlines: words only, the pictures are above. */
function Session() {
  const steps = [
    { title: m['home.step_1_title'](), body: m['home.step_1']() },
    { title: m['home.step_2_title'](), body: m['home.step_2']() },
    { title: m['home.step_3_title'](), body: m['home.step_3']() },
    { title: m['home.step_4_title'](), body: m['home.step_4']() },
  ]
  return (
    <section aria-labelledby="session" className={SECTION}>
      <div className={cn(GRID, 'flex flex-col gap-12 sm:gap-16')}>
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
          <Statement
            id="session"
            size="section"
            stacked
            className="max-w-[30ch]"
            claim={m['home.session_title']()}
            tail={m['home.session_tail']()}
          />
          <Link to="/how-it-works" className={ARROW_LINK}>
            {m['nav.how_it_works']()}
            <LinkArrow />
          </Link>
        </div>
        <ol className="grid gap-y-8 sm:grid-cols-2 xl:grid-cols-4">
          {steps.map((step, i) => (
            <li
              key={step.title}
              className="flex flex-col gap-2 border-border max-sm:border-t max-sm:pt-6 sm:border-l sm:px-6 xl:first:border-l-0 xl:first:pl-0 sm:max-xl:odd:border-l-0 sm:max-xl:odd:pl-0"
            >
              <span aria-hidden className="text-label text-faint-foreground tabular-nums">
                {`0${i + 1}`}
              </span>
              <h3 className="pt-4 text-title text-balance">{step.title}</h3>
              <p className="text-body text-pretty text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

/** The close: the page's largest line, centred, over the one action. */
function Close({ signedIn }: { signedIn: boolean }) {
  return (
    <section aria-labelledby="free" className="border-t border-border py-32 sm:py-48">
      <div className={cn(GRID, 'flex flex-col items-center gap-6 text-center')}>
        <h2 id="free" className="max-w-[14ch] text-headline text-balance">
          {m['home.pricing_title']()}
        </h2>
        <p className="max-w-[40ch] text-lead text-pretty text-muted-foreground">
          {m['home.pricing_body']()}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <WayIn signedIn={signedIn} />
          <Link to="/pricing" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
            {m['home.pricing_link']()}
          </Link>
        </div>
      </div>
    </section>
  )
}

export function Home({ signedIn }: { signedIn: boolean }) {
  return (
    <DemoClockProvider>
      <div className="stage-ground bg-background">
        <Hero signedIn={signedIn} />
        <Accuracy />
        <Parts />
        <Practise />
        <Session />
        <Close signedIn={signedIn} />
      </div>
    </DemoClockProvider>
  )
}
