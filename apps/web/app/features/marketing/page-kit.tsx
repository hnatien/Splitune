import type * as React from 'react'
import { cn } from '@/lib/utils'

// The public pages' kit (Home, How it works, Pricing, auth): a quiet page of type and hairlines
// round the product at work. Hierarchy comes from the grey tiers (ink for the claim, grey for
// what explains it), structure from 1 px lines instead of filled cards, and emphasis from the one
// inverted pill. The only things that move are the product's own pictures, on the page's clock.

/** The public pages' content grid. */
export const GRID = 'mx-auto w-full max-w-page px-4 sm:px-6 lg:px-8'

/** The frame round a picture of the app: a hairline and the panel surface, nothing lifted. */
export const FRAME = 'overflow-hidden rounded-dialog border border-border bg-panel'

/**
 * A two-tone statement heading: the claim in ink, its second clause in grey, one heading for
 * assistive tech. `as` sets the level, `size` the step (`headline` for a page's title).
 */
export function Statement({
  as: Heading = 'h2',
  id,
  claim,
  tail,
  size = 'statement',
  className,
}: {
  as?: 'h1' | 'h2'
  id?: string
  claim: string
  tail?: string | undefined
  size?: 'statement' | 'headline'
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
      {claim}
      {tail && (
        <>
          {' '}
          <span className="text-muted-foreground">{tail}</span>
        </>
      )}
    </Heading>
  )
}

/**
 * A section of a public page: its statement on the left and the lead beside it on wide screens,
 * then what it shows. The space above a section is the page's rhythm.
 */
export function Section({
  id,
  claim,
  tail,
  lead,
  children,
  className,
}: {
  id: string
  claim: string
  tail?: string
  lead?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(GRID, 'flex flex-col gap-10 pt-28 sm:gap-14 sm:pt-40', className)}
    >
      <div className="grid gap-5 lg:grid-cols-2 lg:items-end lg:gap-16">
        <Statement id={id} claim={claim} tail={tail} className="max-w-[18ch]" />
        {lead && <p className="max-w-[46ch] text-lead text-pretty text-muted-foreground">{lead}</p>}
      </div>
      {children}
    </section>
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
        const h = Math.max(2, shape(i) * 36)
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: bins are positional and never reorder
          <rect key={i} x={i + 0.2} y={20 - h / 2} width={0.6} height={h} />
        )
      })}
    </svg>
  )
}
