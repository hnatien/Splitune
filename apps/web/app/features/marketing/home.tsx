import { Link } from '@tanstack/react-router'
import { CheckIcon } from 'lucide-react'
import type * as React from 'react'
import { useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { DemoClockProvider, MotionToggle } from './demo-clock'
import { HeroPiano } from './hero-piano'
import type { LivePartName } from './live-part'
import { LivePlayer } from './live-player'
import {
  ARROW_LINK,
  Asked,
  Band,
  CELL,
  Close,
  ExampleTag,
  Head,
  LinkArrow,
  OnPlate,
  Page,
  type Plate,
  type Question,
  SHEET,
  SITE,
  Stage,
  StagePanel,
  StageTabs,
  WayIn,
} from './page-kit'
import { MixStill, ReadingTab } from './practice-still'
import { Still, TabStill } from './product-still'
import { Reveal } from './reveal'

// Home (27 §3.1), in the bands of the public pages' kit (page-kit.tsx): the promise and the one
// action over the live player on a plate that takes the chosen part's hue; the three practice
// tools as tabs over one stage; a session in four steps; where the transcription struggles; the
// questions; and the close, black, over the piano that plays the example riff.
//
// The headline and its paragraph never animate: one of them is the LCP element (10 §9). Every
// looping picture reads one clock and has a pause, and the page is silent until the visitor
// switches the piano on. Honesty gates (27 §3.1): no claim of a step that hasn't shipped.

/** The headline's sentences, so each can hold its own line. */
const sentences = (text: string) => text.match(/[^.!?]+[.!?]+/g)?.map((s) => s.trim()) ?? [text]

/** The plate a part's stage stands on: its stem's hue. */
const PART_PLATE: Record<LivePartName, Plate> = { guitar: 'teal', bass: 'violet', piano: 'lime' }

/** The keys that run a session in practice. */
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

function Hero({ signedIn }: { signedIn: boolean }) {
  const [part, setPart] = useState<LivePartName>('guitar')
  return (
    <section aria-labelledby="home-title" className="pt-14 pb-24 sm:pt-20 sm:pb-32 lg:pb-40">
      <div className={cn(SITE, 'flex flex-col items-center gap-6 text-center')}>
        <h1 id="home-title" className="text-show text-balance">
          {sentences(m['home.headline']()).map((sentence, i) => (
            <span key={sentence} className="block">
              {i > 0 && ' '}
              {sentence}
            </span>
          ))}
        </h1>
        <p className="max-w-[46ch] text-deck text-pretty text-muted-foreground">
          {m['home.subhead']()}
        </p>
        <div className="arrive flex flex-wrap items-center justify-center gap-3 pt-3">
          <WayIn signedIn={signedIn} />
          <Link to="/how-it-works" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
            {m['nav.how_it_works']()}
          </Link>
        </div>
        <p
          className="arrive text-body-sm text-pretty text-faint-foreground"
          style={{ '--i': 1 } as React.CSSProperties}
        >
          {signedIn ? m['home.note']() : `${m['home.badge']()} · ${m['home.note']()}`}
        </p>
      </div>
      <div
        className={cn(SITE, 'arrive flex flex-col gap-5 pt-14 sm:pt-20')}
        style={{ '--i': 2 } as React.CSSProperties}
      >
        <Stage plate={PART_PLATE[part]} className="px-4 py-8 sm:p-10 lg:px-20 lg:py-16">
          <LivePlayer onPartChange={setPart} className="shadow-(--elevation-popover)" />
        </Stage>
        <p className="text-center text-body-sm text-pretty text-faint-foreground">
          {m['home.parts_note']()}
        </p>
      </div>
    </section>
  )
}

/**
 * A tool's view under the tabs, as a `StagePanel`'s two rows: the product showing it on a plate,
 * labelled as the example song, then its claim and how it works.
 */
function Tool({
  title,
  body,
  more,
  children,
}: {
  title: string
  body: string
  /** What follows the words: a link. */
  more?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <>
      {/* 8 px at the plate's sides on a phone: any more and the tab's digits fall under 11 px (26 §6.2). */}
      <OnPlate className="px-2 py-8 sm:px-10 sm:py-12 lg:px-20 lg:py-16">
        <div className="flex flex-col items-center gap-5">
          <ExampleTag />
          {children}
        </div>
      </OnPlate>
      <div className="mx-auto flex max-w-[58ch] flex-col items-center gap-3 text-center">
        <h3 className="text-scene text-balance">{title}</h3>
        <p className="text-lead text-pretty text-muted-foreground">{body}</p>
        {more}
      </div>
    </>
  )
}

/** The Mix panel: your part loud over the rest of the band. */
function Mix() {
  return (
    <Tool title={m['home.proof_isolate_title']()} body={m['home.proof_isolate_body']()}>
      <MixStill className={cn(SHEET, 'w-full max-w-xl')} />
    </Tool>
  )
}

/** The honest tab: two unsure notes, and the other likely notes for one of them. */
function Honest() {
  return (
    <Tool
      title={m['home.proof_honest_title']()}
      body={m['home.proof_honest_body']()}
      more={
        <Link to="/benchmarks" className={ARROW_LINK}>
          {m['home.accuracy_link']()}
          <LinkArrow />
        </Link>
      }
    >
      <Still label={m['home.fix_alt']()} className={cn(SHEET, 'w-full max-w-2xl pt-6')}>
        <div className="relative px-1 pb-28 sm:px-6">
          <TabStill bars={{ from: 7, to: 8 }} loop={false} playhead={null} />
          <div className="absolute right-4 bottom-5 flex flex-col gap-2 rounded-panel border border-border-strong bg-raised p-3 shadow-(--elevation-popover) sm:right-8">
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
    </Tool>
  )
}

/**
 * The keys that run a session, as key caps beside what each does, on the steps' own columns: two
 * to a row, so each pair (slower and faster, clean and not yet) stays together.
 */
function Keys() {
  return (
    <Reveal
      order={4}
      className="grid gap-x-8 gap-y-6 border-t border-border-strong pt-6 sm:grid-cols-2 lg:grid-cols-4"
    >
      <p className="max-w-[40ch] text-lead text-pretty text-muted-foreground sm:col-span-2">
        <span className="text-foreground">{m['home.stand_pedal_title']()}</span>{' '}
        {m['home.stand_pedal_body']()}
      </p>
      <ul
        aria-label={m['home.keys_label']()}
        className="grid grid-cols-2 gap-x-8 gap-y-3 sm:col-span-2"
      >
        {KEYS.map(({ cap, does }) => (
          <li key={cap()} className="flex items-center gap-3">
            <kbd className="grid h-8 min-w-8 place-items-center rounded-field bg-panel px-2 font-mono text-label-sm text-foreground inset-ring inset-ring-border-strong">
              {cap()}
            </kbd>
            <span className="text-body-sm text-pretty text-muted-foreground">{does()}</span>
          </li>
        ))}
      </ul>
    </Reveal>
  )
}

/** The loop: bars 5–8 with the playhead moving through them, and the passes so far. */
function Loop() {
  return (
    <Tool title={m['home.loop_title']()} body={m['home.proof_loop_body']()}>
      <div className={cn(SHEET, 'flex w-full max-w-4xl flex-col gap-3 px-1 pt-4 sm:px-6 sm:pt-5')}>
        <div className="flex items-center gap-3 max-sm:px-2">
          <span className="text-label">{m['practice.loop_badge']({ bars: '5–8' })}</span>
          <span className="text-body-sm text-muted-foreground tabular-nums">70 %</span>
          <MotionToggle className="ml-auto" />
        </div>
        <Still label={m['home.loop_alt']()}>
          <ReadingTab live boxed />
        </Still>
        <ol className="grid grid-cols-2 gap-x-6 max-sm:px-2 sm:grid-cols-4">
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
                  clean ? 'text-foreground' : 'text-muted-foreground',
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
    </Tool>
  )
}

const TOOLS = ['mix', 'tab', 'loop'] as const
/** The plate under each tool: the whole song, where doubt is marked, the guitar part (26 §4.8). */
const TOOL_PLATE = { mix: 'sand', tab: 'sky', loop: 'teal' } as const satisfies Record<
  (typeof TOOLS)[number],
  Plate
>
type ToolName = (typeof TOOLS)[number]

/** The three practice tools, one at a time on one stage. */
function Tools() {
  const [tool, setTool] = useState<ToolName>('mix')
  const names: Record<ToolName, string> = {
    mix: m['home.tool_mix'](),
    tab: m['home.tool_tab'](),
    loop: m['home.tool_loop'](),
  }
  return (
    <Band labelledBy="tools" ground="alt" className="flex flex-col gap-12 sm:gap-16">
      <Head id="tools" title={m['home.tools_title']()} body={m['home.tools_body']()} />
      <Reveal order={1}>
        <StageTabs
          label={m['home.tools_label']()}
          tabs={TOOLS.map((id) => ({ id, name: names[id] }))}
          value={tool}
          onValueChange={setTool}
          plate={TOOL_PLATE[tool]}
        >
          <StagePanel value="mix">
            <Mix />
          </StagePanel>
          <StagePanel value="tab">
            <Honest />
          </StagePanel>
          <StagePanel value="loop">
            <Loop />
          </StagePanel>
        </StageTabs>
      </Reveal>
    </Band>
  )
}

/** The four steps of a session, in order, as words only, and the keys that run it. */
function Session() {
  const steps = [
    { title: m['home.step_1_title'](), body: m['home.step_1']() },
    { title: m['home.step_2_title'](), body: m['home.step_2']() },
    { title: m['home.step_3_title'](), body: m['home.step_3']() },
    { title: m['home.step_4_title'](), body: m['home.step_4']() },
  ]
  return (
    <Band labelledBy="session" className="flex flex-col gap-12 sm:gap-16">
      <Head
        id="session"
        align="start"
        title={m['home.session_title']()}
        action={
          <Link to="/how-it-works" className={ARROW_LINK}>
            {m['nav.how_it_works']()}
            <LinkArrow />
          </Link>
        }
      />
      <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, i) => (
          <Reveal as="li" key={step.title} order={i} className={CELL}>
            <span aria-hidden className="text-label text-faint-foreground tabular-nums">
              {i + 1}
            </span>
            <h3 className="text-heading text-balance">{step.title}</h3>
            <p className="max-w-[34ch] text-lead text-pretty text-muted-foreground">{step.body}</p>
          </Reveal>
        ))}
      </ol>
      <Keys />
    </Band>
  )
}

/** Where the transcription struggles, said plainly, with the way to the numbers. */
function Limits() {
  const troubles = [
    {
      title: m['instruments.trouble_distortion'](),
      body: m['instruments.trouble_distortion_body'](),
    },
    { title: m['instruments.trouble_guitars'](), body: m['instruments.trouble_guitars_body']() },
    { title: m['instruments.trouble_live'](), body: m['instruments.trouble_live_body']() },
    { title: m['instruments.trouble_dense'](), body: m['instruments.trouble_dense_body']() },
    { title: m['instruments.trouble_speech'](), body: m['instruments.trouble_speech_body']() },
  ]
  return (
    <Band
      labelledBy="limits"
      ground="alt"
      className="grid gap-x-16 gap-y-12 lg:grid-cols-12 lg:items-start"
    >
      <Head
        id="limits"
        align="start"
        className="lg:col-span-5"
        title={m['instruments.limits_title']()}
        body={m['home.limits_body']()}
        action={
          <Link to="/benchmarks" className={ARROW_LINK}>
            {m['instruments.limits_benchmarks']()}
            <LinkArrow />
          </Link>
        }
      />
      <Reveal order={1} className="flex min-w-0 flex-col items-start gap-4 lg:col-span-7">
        <ul className="w-full border-t border-border-strong">
          {troubles.map((trouble) => (
            <li
              key={trouble.title}
              className="grid gap-x-8 gap-y-1 border-b border-border py-6 sm:grid-cols-[13rem_minmax(0,1fr)]"
            >
              <span className="text-title">{trouble.title}</span>
              <span className="text-lead text-pretty text-muted-foreground">{trouble.body}</span>
            </li>
          ))}
        </ul>
        <Link to="/instruments" className={ARROW_LINK}>
          {m['how.instruments_link']()}
          <LinkArrow />
        </Link>
      </Reveal>
    </Band>
  )
}

/** The questions a visitor asks before trying it, answered as the app works today. */
function CommonQuestions() {
  const items: Question[] = [
    { q: m['help.q_account'](), a: m['help.a_account']() },
    { q: m['help.q_time'](), a: m['help.a_time']() },
    { q: m['help.q_songs'](), a: m['help.a_songs']() },
    { q: m['help.q_phone'](), a: m['help.a_phone']() },
    { q: m['help.q_keys'](), a: m['help.a_keys']() },
    { q: m['help.q_export'](), a: m['help.a_export']() },
  ]
  return (
    <Asked id="questions" title={m['help.questions_title']()} items={items}>
      <Link to="/help" className={ARROW_LINK}>
        {m['instruments.close_help']()}
        <LinkArrow />
      </Link>
    </Asked>
  )
}

export function Home({ signedIn }: { signedIn: boolean }) {
  return (
    <DemoClockProvider>
      <Page>
        <Hero signedIn={signedIn} />
        <Tools />
        <Session />
        <Limits />
        <CommonQuestions />
        <Close
          id="free"
          signedIn={signedIn}
          title={m['home.pricing_title']()}
          body={m['home.pricing_body']()}
          note={
            <Link to="/pricing" className={ARROW_LINK}>
              {m['home.pricing_link']()}
              <LinkArrow />
            </Link>
          }
          after={<HeroPiano className="h-[clamp(13rem,30vw,24rem)]" />}
        />
      </Page>
    </DemoClockProvider>
  )
}
