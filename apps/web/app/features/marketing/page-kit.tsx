import { cn } from '@/lib/utils'

// The public pages' kit (Home, How it works, Pricing, auth): a quiet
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
