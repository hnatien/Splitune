import { PlusIcon } from 'lucide-react'
import type * as React from 'react'
import { useEffect, useRef } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'

// The public pages' kit (Home, How it works, Instruments, Pricing, Help, legal, auth): a quiet
// page of type round the product at work. Hierarchy comes from the grey tiers (ink for the claim, grey for what explains
// it), structure from the ground's two greys (a chapter's ground, and the tiles on it; hairlines
// only between rows of data), and emphasis from the one inverted pill. The only things that move
// are the product's own pictures, on the page's clock.

/** The public pages' content grid. */
export const GRID = 'mx-auto w-full max-w-page px-4 sm:px-6 lg:px-8'

/** What a chapter shows: a surface a grey away from its ground, with no line round it. */
export const TILE = 'min-w-0 overflow-hidden rounded-tile'

/** A link in the text: ink, with the chevron that says it goes somewhere. */
export const MORE =
  'inline-flex min-h-target-min items-center gap-0.5 rounded-media text-title underline-offset-4 hover:underline'

/** The frame round a picture of the app: a hairline and the panel surface, nothing lifted. */
export const FRAME = 'overflow-hidden rounded-dialog border border-border bg-panel'

/**
 * A two-tone statement heading: the claim in ink, its second clause in grey, one heading for
 * assistive tech. `as` sets the level, `size` the step (`headline` for a page's title). `stacked`
 * puts the second clause on its own line, for a heading centred over what it introduces.
 */
export function Statement({
  as: Heading = 'h2',
  id,
  claim,
  tail,
  size = 'statement',
  stacked = false,
  className,
}: {
  as?: 'h1' | 'h2'
  id?: string
  claim: string
  tail?: string | undefined
  size?: 'statement' | 'headline'
  stacked?: boolean
  className?: string
}) {
  return (
    <Heading
      id={id}
      className={cn(
        'text-balance',
        size === 'headline' ? 'text-headline' : 'text-statement',
        className,
      )}
    >
      {stacked ? <span className="block text-balance">{claim}</span> : claim}
      {tail && (
        <>
          {' '}
          <span className={cn('text-faint-foreground', stacked && 'block text-balance')}>
            {tail}
          </span>
        </>
      )}
    </Heading>
  )
}

/** A chapter of a public page: the room above and below it. */
export const CHAPTER = 'py-24 sm:py-32 lg:py-40'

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
            <summary className="flex min-h-target cursor-pointer list-none items-center justify-between gap-6 rounded-media py-6 text-heading focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              {q}
              <PlusIcon
                aria-hidden
                className="size-5 shrink-0 text-muted-foreground transition-transform duration-(--duration-base) ease-standard group-open:rotate-45"
              />
            </summary>
            <div className="flex max-w-reading flex-col gap-3 pb-7 text-lead text-pretty text-muted-foreground">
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
 * The row of a long page's sections, held under the bar as its twin (its surface and its line):
 * the section being read carries the ink edge and aria-current. On a phone the row scrolls
 * sideways and keeps the marked section in it. The page's scroll padding (styles.css,
 * [data-slot="step-row"]) puts a section reached by its link below this row.
 */
export function SectionRow({
  label,
  sections,
  current,
}: {
  label: string
  sections: { id: string; name: string }[]
  current: string | undefined
}) {
  const row = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const list = row.current
    const here = list?.querySelector<HTMLElement>('[aria-current]')
    if (!list || !here || current === undefined) return
    const start = here.offsetLeft - list.offsetLeft
    if (start < list.scrollLeft || start + here.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollLeft = start - (list.clientWidth - here.offsetWidth) / 2
    }
  }, [current])
  return (
    <nav
      aria-label={label}
      data-slot="step-row"
      className="sticky top-13 z-(--z-sticky) border-b border-border bg-background/80 backdrop-blur-xl backdrop-saturate-180"
    >
      <ol
        ref={row}
        className="mx-auto flex w-fit max-w-full overflow-x-auto px-1 py-2 sm:gap-1 sm:px-4"
      >
        {sections.map((section) => (
          <li key={section.id} className="shrink-0">
            <a
              href={`#${section.id}`}
              aria-current={current === section.id ? 'location' : undefined}
              className={cn(
                buttonVariants({ variant: 'quiet' }),
                'gap-2.5 max-sm:gap-1.5 max-sm:px-3 aria-[current]:text-foreground aria-[current]:inset-ring-[1.5px] aria-[current]:inset-ring-selected',
              )}
            >
              {section.name}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** The mark of a note at the foot of the page, after the words it qualifies. */
export function NoteMark({ n }: { n: number }) {
  return (
    <sup className="ml-0.5 text-caption">
      <a
        href={`#note-${n}`}
        aria-label={m['marketing.note_ref']({ n: String(n) })}
        className="rounded-media px-0.5 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
      >
        {n}
      </a>
    </sup>
  )
}

/** The page's notes, numbered, on the panel ground above the footer: what each mark qualifies. */
export function Notes({ items }: { items: string[] }) {
  return (
    <aside aria-label={m['marketing.notes']()} className="bg-panel">
      <div className={cn(GRID, 'pt-10')}>
        <ol className="flex list-decimal flex-col gap-2 border-b border-border pb-5 pl-4 text-caption text-pretty text-muted-foreground">
          {items.map((item, i) => (
            <li key={item} id={`note-${i + 1}`} className="max-w-reading scroll-mt-32 pl-1">
              {item}
            </li>
          ))}
        </ol>
      </div>
    </aside>
  )
}

/**
 * Rows of facts, as a spec sheet: what it is on the leading side, its value and what qualifies
 * it beside it, a hairline over every row. On a phone the value sits under its name.
 */
export type Spec = { name: string; value: string; detail?: string; note?: number }

export function Specs({ rows, className }: { rows: Spec[]; className?: string }) {
  return (
    <dl className={cn('flex flex-col border-b border-border', className)}>
      {rows.map((row) => (
        <div
          key={row.name}
          className="grid gap-x-10 gap-y-2 border-t border-border py-6 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:py-8"
        >
          <dt className="text-heading text-balance">{row.name}</dt>
          <dd className="flex max-w-[52ch] flex-col gap-1.5">
            <span className="text-intro text-pretty">
              {row.value}
              {row.note && <NoteMark n={row.note} />}
            </span>
            {row.detail && (
              <span className="text-lead text-pretty text-muted-foreground">{row.detail}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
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
