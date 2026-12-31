import { Link } from '@tanstack/react-router'
import { PlusIcon } from 'lucide-react'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { ExampleLink } from '../onboarding/example-link'
import { stringPath } from './home/scene'

// What the public pages share (27 §3): their column, a section's room and ground, the one way in,
// the questions and the house drawing. Everything here is still.

/** The site's column: 90 rem, its margins growing from 20 to 64 px. */
export const SITE = 'mx-auto w-full max-w-site px-5 sm:px-8 lg:px-12 xl:px-16'

export function Section({
  labelledBy,
  ground = 'base',
  className,
  children,
}: {
  labelledBy: string
  ground?: 'base' | 'panel'
  className?: string
  children: React.ReactNode
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      className={cn('py-20 sm:py-28 lg:py-36', ground === 'panel' && 'bg-panel')}
    >
      <div className={cn(SITE, className)}>{children}</div>
    </section>
  )
}

/** The way into the app: the example song, or the library once signed in. */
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

const HUES = [
  'stroke-stem-vocals',
  'stroke-stem-guitar',
  'stroke-stem-keys',
  'stroke-stem-bass',
  'stroke-stem-drums',
]

/** The house drawing (26 §4.8): five strings that leave together and part. */
export function Strings({
  coloured = false,
  phase = 0,
  className,
}: {
  coloured?: boolean
  phase?: number
  className?: string
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 1440 320"
      preserveAspectRatio="none"
      className={cn('block w-full fill-none', className)}
    >
      {HUES.map((hue, i) => (
        <path
          key={hue}
          d={stringPath(i, 1440, 320, 0.2, phase)}
          strokeWidth={3}
          vectorEffect="non-scaling-stroke"
          className={coloured ? hue : 'stroke-art-light opacity-45'}
        />
      ))}
    </svg>
  )
}

/** With an `id` a question has an address; `more` stands under its answer. */
export type Question = { id?: string; q: string; a: string; more?: React.ReactNode }

/** Questions between hairlines; each opens its answer under it, and the plus turns to a cross. */
export function Questions({ items, className }: { items: Question[]; className?: string }) {
  return (
    <ul className={cn('flex flex-col border-t border-border', className)}>
      {items.map(({ id, q, a, more }) => (
        <li key={q} id={id} className="scroll-mt-6 border-b border-border">
          <details className="group">
            <summary className="-mx-2 flex min-h-target cursor-pointer list-none items-center justify-between gap-6 rounded-media px-2 py-6 text-heading text-pretty sm:-mx-3 sm:px-3 sm:py-7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
              {q}
              <PlusIcon
                aria-hidden
                className="size-5 shrink-0 text-muted-foreground transition-transform duration-(--duration-base) ease-standard group-open:rotate-45"
              />
            </summary>
            <div className="flex max-w-[60ch] flex-col items-start gap-1 pb-8 text-lead text-pretty text-muted-foreground">
              <p>{a}</p>
              {more}
            </div>
          </details>
        </li>
      ))}
    </ul>
  )
}
