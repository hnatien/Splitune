import { ArrowRightIcon } from 'lucide-react'
import type * as React from 'react'
import { Fragment } from 'react'
import { cn } from '@/lib/utils'
import { type Question, Questions, SITE } from '../marketing/site'
import { Reveal } from './reveal'

// What lies under the auth page's door (27 §3.4) is built from these: full-width bands on the
// theme's two greys, each opening with one head, and their quiet links.

/** A public page's root: the scope of its motion (styles.css, `.site`). */
export function Page({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('site bg-background text-foreground', className)}>{children}</div>
}

const GROUNDS = {
  base: 'bg-background',
  alt: 'ground-alt bg-background',
} as const

/**
 * A band: one full-width section on one of the page's grounds, its content on the site's column.
 *
 */
export function Band({
  labelledBy,
  ground = 'base',
  className,
  children,
  ...props
}: Omit<React.ComponentProps<'section'>, 'aria-labelledby'> & {
  labelledBy: string
  ground?: keyof typeof GROUNDS
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      data-ground={ground}
      className={cn(GROUNDS[ground], 'py-24 sm:py-32 lg:py-40')}
      {...props}
    >
      <div className={cn(SITE, className)}>{children}</div>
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

/** A card: a choice among a few, on the other grey. */
export const CARD = 'min-w-0 rounded-tile bg-panel'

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
 * that holds them arrives (styles.css, `.word`). The spaces stand between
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
