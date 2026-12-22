import { Tabs as TabsPrimitive } from '@base-ui/react/tabs'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon, PlusIcon } from 'lucide-react'
import type * as React from 'react'
import { Fragment, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { SEGMENT, SEGMENT_BOX, SEGMENT_TRACK } from '@/ui/segment'
import { ExampleLink } from '../onboarding/example-link'
import { Reveal } from './reveal'

// The public pages' kit (27 §3): Home, How it works, Instruments, Pricing, Benchmarks, Help and
// the legal pages are built from these parts and nothing else, on the patterns of claude.com's
// product pages (design_reference/claude-com). A page is a column of full-width bands on the
// theme's two greys; a band opens with one head (a heading, a paragraph, one action) and
// then shows the product. Four containers, each with one job: the cell (facts in a row, under a
// hairline), the card (a choice or a thing set apart, on the other grey), the plate (a stage the
// product stands on) and the sheet (the app's own UI, lifted off a plate). Only the product's
// pictures loop, on the page's clock; everything else arrives once.

/** The site's column: 90 rem, its margins growing from 20 to 64 px. */
export const SITE = 'mx-auto w-full max-w-site px-5 sm:px-8 lg:px-12 xl:px-16'

/** A public page's root: the scope of its motion (styles.css, `.site`). */
export function Page({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('site bg-background text-foreground', className)}>{children}</div>
}

const GROUNDS = {
  base: 'bg-background',
  alt: 'ground-alt bg-background',
  ink: 'bg-stage text-foreground',
} as const

const ROOM = 'py-24 sm:py-32 lg:py-40'

/**
 * A band: one full-width section on one of the page's grounds, its content on the site's column.
 * `ink` is black in both themes. `after` is what follows the column at the band's full width.
 */
export function Band({
  labelledBy,
  ground = 'base',
  className,
  after,
  children,
  ...props
}: Omit<React.ComponentProps<'section'>, 'aria-labelledby'> & {
  labelledBy: string
  ground?: keyof typeof GROUNDS
  after?: React.ReactNode
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      data-ground={ground}
      data-appearance={ground === 'ink' ? 'dark' : undefined}
      className={cn(GROUNDS[ground], after ? 'flex flex-col overflow-hidden' : ROOM)}
      {...props}
    >
      <div className={cn(SITE, after && ROOM, className)}>{children}</div>
      {after}
    </section>
  )
}

/**
 * A band's head, the one pattern every band opens with: the heading (its words fade in one after
 * another as the band arrives), one paragraph and at most one action.
 */
export function Head({
  id,
  title,
  body,
  action,
  align = 'center',
  className,
}: {
  id: string
  title: string
  body?: string | undefined
  action?: React.ReactNode
  align?: 'center' | 'start'
  className?: string
}) {
  return (
    <Reveal
      className={cn(
        'flex flex-col gap-5',
        align === 'center' ? 'items-center text-center' : 'items-start',
        className,
      )}
    >
      <h2 id={id} className="max-w-[20ch] text-chapter text-balance">
        <Words text={title} />
      </h2>
      {body && (
        <p
          className={cn(
            'max-w-[50ch] text-deck text-muted-foreground',
            align === 'center' ? 'text-balance' : 'text-pretty',
          )}
        >
          {body}
        </p>
      )}
      {action}
    </Reveal>
  )
}

/** The way into the app, the page's one filled action: the example song, or the library. */
export function WayIn({ signedIn, className }: { signedIn: boolean; className?: string }) {
  const classes = cn(buttonVariants({ variant: 'primary', size: 'lg' }), className)
  return signedIn ? (
    <Link to="/library" className={classes}>
      {m['home.cta_library']()}
    </Link>
  ) : (
    <ExampleLink className={classes}>{m['home.cta_example']()}</ExampleLink>
  )
}

/**
 * The band a page closes on: black in both themes, the offer and the one action, centred.
 * `note` is a quiet line under the action (small print, or a link on) and `after` what stands
 * along the band's foot.
 */
export function Close({
  id,
  title,
  body,
  signedIn,
  note,
  after,
}: {
  id: string
  title: string
  body: string
  signedIn: boolean
  note?: React.ReactNode
  after?: React.ReactNode
}) {
  return (
    <Band
      labelledBy={id}
      ground="ink"
      after={after}
      className={cn('flex flex-col items-center gap-10', after && 'pb-10 sm:pb-12 lg:pb-14')}
    >
      <Head
        id={id}
        title={title}
        body={body}
        action={
          <div className="pt-3">
            <WayIn signedIn={signedIn} />
          </div>
        }
      />
      {note && (
        <Reveal
          order={1}
          className="flex max-w-[60ch] flex-col items-center text-center text-body-sm text-pretty text-muted-foreground"
        >
          {note}
        </Reveal>
      )}
    </Band>
  )
}

/**
 * The rail beside a run of sections: their names down a hairline, with an ink mark that slides to
 * the one being read (`current`, from `useCurrentSection`). A name goes to its section. Steps are
 * numbered; sections with no order (`numbered={false}`) are not.
 */
export function Rail({
  label,
  steps,
  current,
  numbered = true,
}: {
  label: string
  steps: readonly { id: string; name: string }[]
  current: string | undefined
  numbered?: boolean
}) {
  const at = steps.findIndex((step) => step.id === current)
  return (
    <nav aria-label={label} data-slot="rail" className="sticky top-28">
      <div
        style={{ '--at': Math.max(0, at) } as React.CSSProperties}
        className="relative border-l border-border"
      >
        <span
          aria-hidden
          className={cn(
            'absolute top-0 -left-px h-11 w-0.5 translate-y-[calc(100%*var(--at))] bg-foreground transition-[translate,opacity] duration-(--duration-slow) ease-standard',
            at < 0 && 'opacity-0',
          )}
        />
        <ol className="flex flex-col">
          {steps.map((step, i) => (
            <li key={step.id}>
              <a
                href={`#${step.id}`}
                aria-current={current === step.id ? 'location' : undefined}
                className="flex h-11 items-center gap-4 rounded-media pl-6 text-label text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground aria-[current]:text-foreground"
              >
                {numbered && (
                  <span aria-hidden className="text-faint-foreground tabular-nums">
                    {i + 1}
                  </span>
                )}
                {step.name}
              </a>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  )
}

/** A cell: a fact or a step in a row of them, under a hairline. */
export const CELL = 'flex min-w-0 flex-col gap-2 border-t border-border-strong pt-6'

/** A card: a choice among a few, on the other grey. */
export const CARD = 'min-w-0 rounded-tile bg-panel'

/**
 * Tabs over a stage: a few views of one thing, chosen from a row of equal tabs whose marker
 * slides to the chosen one. The arrow keys move the choice (Base UI). Each view is a `StagePanel`;
 * the views share one cell, so the page under them holds still when the choice changes, and one
 * plate (`plate`, the chosen view's), so its hue crosses from one view's to the next under them.
 */
export function StageTabs<T extends string>({
  label,
  tabs,
  value,
  onValueChange,
  plate,
  className,
  children,
}: {
  label: string
  tabs: readonly { id: T; name: string }[]
  value: T
  onValueChange: (id: T) => void
  plate: Plate
  className?: string
  children: React.ReactNode
}) {
  const at = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === value),
  )
  return (
    <TabsPrimitive.Root
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      className={cn('flex flex-col items-center gap-8 sm:gap-10', className)}
    >
      <TabsPrimitive.List
        aria-label={label}
        activateOnFocus
        data-slot="stage-tabs"
        style={{ '--n': tabs.length, '--at': at } as React.CSSProperties}
        className={cn(
          'grid w-full max-w-xl auto-cols-fr grid-flow-col px-0.5 [--box:var(--control-size)]',
          SEGMENT_TRACK,
        )}
      >
        <span
          aria-hidden
          className={cn(
            'absolute inset-y-[calc((var(--box)-1.75rem)/2)] left-0.5 -z-10 w-[calc((100%-0.25rem)/var(--n))] translate-x-[calc(100%*var(--at))] rounded-media transition-transform duration-(--duration-slow) ease-standard',
            SEGMENT,
          )}
        />
        {tabs.map((tab) => (
          <TabsPrimitive.Tab
            key={tab.id}
            value={tab.id}
            className={cn(
              SEGMENT_BOX,
              'min-w-0 px-1 text-label text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground data-active:text-foreground sm:px-4',
            )}
          >
            <span className="block truncate">{tab.name}</span>
          </TabsPrimitive.Tab>
        ))}
      </TabsPrimitive.List>
      <div className="grid w-full min-w-0 grid-cols-1 gap-y-8 sm:gap-y-10">
        <Stage plate={plate} className="col-start-1 row-start-1" />
        {children}
      </div>
    </TabsPrimitive.Root>
  )
}

/**
 * One view under a `StageTabs` row: what stands on the plate (`OnPlate`), then the words that go
 * with it. It rises in as its tab is chosen (styles.css). Every view stays in the page, in the
 * same two rows, so all of them are as tall as the tallest; the ones not chosen are inert and
 * unseen.
 */
export function StagePanel({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      keepMounted
      hidden={false}
      data-slot="stage-panel"
      className={cn(
        'relative col-start-1 row-span-2 row-start-1 grid min-w-0 grid-rows-subgrid inert:invisible',
        className,
      )}
      {...props}
    />
  )
}

/** A view's picture on the plate its tabs share, shown in Light as on any stage. */
export function OnPlate({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <div data-appearance="light" className={cn('min-w-0 text-foreground', className)}>
      {children}
    </div>
  )
}

/** The frame round a picture of the app: a hairline and the panel surface, nothing lifted. */
export const FRAME = 'overflow-hidden rounded-dialog border border-border bg-panel'

// A stage (26 §4.8, 27 §3.1): how a public page shows the product. A flat plate in one of the
// stems' hues with staff lines drawn faintly across it, and the app's own UI standing on it. The
// plate is the same colour in both themes, so what stands on it is always shown in Light.
const PLATES = {
  teal: 'bg-plate-teal',
  violet: 'bg-plate-violet',
  lime: 'bg-plate-lime',
  sand: 'bg-plate-sand',
  sky: 'bg-plate-sky',
} as const

export type Plate = keyof typeof PLATES

/** The five lines of a staff, crossing the plate in its own ink. */
function StaffLines() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 1200 600"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 size-full fill-none stroke-current opacity-15"
    >
      {[0, 1, 2, 3, 4].map((line) => (
        <path
          key={line}
          d="M-40 372 C 200 252, 420 462, 640 342 S 1010 142, 1240 232"
          transform={`translate(0 ${line * 18})`}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  )
}

export function Stage({
  plate,
  className,
  children,
}: {
  plate: Plate
  className?: string
  children?: React.ReactNode
}) {
  // A stage that changes its plate keeps the old one over the new and fades it out (styles.css):
  // only opacity moves, never a colour (27 §3.1).
  const [shown, setShown] = useState(plate)
  const [before, setBefore] = useState<Plate>()
  if (plate !== shown) {
    setBefore(shown)
    setShown(plate)
  }
  return (
    <div
      data-slot="stage"
      data-plate={plate}
      data-appearance="light"
      className={cn(
        'relative isolate overflow-hidden rounded-tile text-foreground',
        PLATES[plate],
        className,
      )}
    >
      {before && (
        <span
          key={plate}
          aria-hidden
          data-slot="plate-before"
          className={cn('absolute inset-0', PLATES[before])}
        />
      )}
      <StaffLines />
      <div className="relative min-w-0">{children}</div>
    </div>
  )
}

/** The tag on a stage whose picture is the example song, so no one takes it for their own. */
export function ExampleTag() {
  return (
    <span className="rounded-full bg-background px-3 py-1 text-label-sm text-muted-foreground">
      {m['home.demo_label']()}
    </span>
  )
}

/** What stands on a stage: a sheet of the app, lifted a little off the plate. */
export const SHEET =
  'min-w-0 overflow-hidden rounded-dialog bg-background shadow-(--elevation-popover)'

/** A quiet link beside a heading, with the arrow that says it goes somewhere. */
export const ARROW_LINK =
  'group inline-flex min-h-target-min items-center gap-1.5 rounded-media text-label text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground'

/** The arrow of an `ARROW_LINK`, which leans on hover. */
export function LinkArrow() {
  return (
    <ArrowRightIcon
      aria-hidden
      className="size-4 transition-transform duration-(--duration-fast) group-hover:translate-x-0.5"
    />
  )
}

/**
 * A heading's words, each in its own span so they can fade in one after another as the block
 * that holds them arrives (styles.css, `.word`, on Home, Pricing and How it works). The spaces stand between
 * the spans, so the heading reads, wraps and is named as one sentence.
 */
export function Words({ text }: { text: string }) {
  return text.split(' ').map((word, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a sentence's words are positional and never reorder
    <Fragment key={i}>
      {i > 0 && ' '}
      <span className="word" style={{ '--w': i } as React.CSSProperties}>
        {word}
      </span>
    </Fragment>
  ))
}

/**
 * Questions and their plain answers, one list between hairlines (Pricing, Help): a question opens
 * its answer under it and the plus turns to a cross. `more` is what follows an answer's words,
 * such as the links it names.
 */
export type Question = { q: string; a: string; more?: React.ReactNode }

export function Questions({ items, className }: { items: Question[]; className?: string }) {
  return (
    <ul className={cn('flex flex-col border-t border-border', className)}>
      {items.map(({ q, a, more }) => (
        <li key={q} className="border-b border-border">
          <details className="group">
            <summary className="-mx-2 flex min-h-target cursor-pointer list-none items-center justify-between gap-6 rounded-media px-2 py-6 text-heading text-pretty sm:-mx-3 sm:px-3 sm:py-7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              {q}
              <PlusIcon
                aria-hidden
                className="size-5 shrink-0 text-muted-foreground transition-transform duration-(--duration-base) ease-standard group-open:rotate-45"
              />
            </summary>
            <div className="flex max-w-[60ch] flex-col gap-3 pb-8 text-lead text-pretty text-muted-foreground">
              <p>{a}</p>
              {more}
            </div>
          </details>
        </li>
      ))}
    </ul>
  )
}

/**
 * The band of questions: its heading, the answers and one way on, in one 704 px column and on one
 * leading edge.
 */
export function Asked({
  id,
  title,
  body,
  items,
  ground = 'base',
  children,
}: {
  id: string
  title: string
  body?: string | undefined
  items: Question[]
  ground?: 'base' | 'alt'
  children?: React.ReactNode
}) {
  return (
    <Band labelledBy={id} ground={ground}>
      <div className="mx-auto flex max-w-176 flex-col gap-10 sm:gap-14">
        <Head id={id} align="start" title={title} body={body} />
        <Reveal order={1} className="flex flex-col items-start gap-6">
          <Questions items={items} className="w-full" />
          {children}
        </Reveal>
      </div>
    </Band>
  )
}

/** The mark of a numbered note, after the words it qualifies; it links to the note. */
export function NoteMark({ n }: { n: number }) {
  return (
    <sup className="ml-0.5 text-caption">
      <a
        href={`#note-${n}`}
        aria-label={m['marketing.note_ref']({ n: String(n) })}
        className="-mx-1 rounded-media px-1.5 py-1.5 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
      >
        {n}
      </a>
    </sup>
  )
}

// Peaks for a positional waveform, 0–1. Deterministic so stories and visual tests never change.
export type Shape = (i: number) => number
export const SHAPES = {
  mix: (i) =>
    0.35 + 0.45 * Math.abs(Math.sin(i * 0.23) * Math.cos(i * 0.051)) + ((i * 37) % 7) / 40,
  guitar: (i) => 0.25 + 0.6 * (1 - (i % 4) / 4) ** 2,
  bass: (i) => 0.2 + 0.55 * (1 - (i % 8) / 8),
  drums: (i) => (i % 4 === 0 ? 0.95 : i % 2 === 0 ? 0.45 : 0.12),
  vocals: (i) => (i % 32 < 22 ? 0.25 + 0.5 * Math.abs(Math.sin(i * 0.31)) : 0.05),
  piano: (i) => 0.3 + 0.4 * Math.abs(Math.sin(i * 0.11)) * (1 - (i % 16) / 24),
} satisfies Record<string, Shape>

/** A waveform as bars, stretched to its box; no text, so its width never matters. */
export function Peaks({
  bins,
  shape,
  className,
}: {
  bins: number
  shape: Shape
  className: string
}) {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${bins} 40`}
      preserveAspectRatio="none"
      className={cn('block h-10 w-full', className)}
    >
      {Array.from({ length: bins }, (_, i) => {
        // To a hundredth: sin and cos differ in their last digits between the server and a browser.
        const h = Math.round(Math.max(2, shape(i) * 36) * 100) / 100
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: bins are positional and never reorder
          <rect key={i} x={i + 0.2} y={20 - h / 2} width={0.6} height={h} />
        )
      })}
    </svg>
  )
}
