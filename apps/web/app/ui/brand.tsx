import type * as React from 'react'
import { cn } from '@/lib/utils'

// Wordmark and mark (doc 26 §11): a 28 px disc split in two by one S-shaped cut, and "splitune" in
// lowercase. The cut is a song coming apart into parts and traces the spine of the "s". The two
// halves are one shape turned 180° about the centre, filled in the current text colour, so the mark
// is one colour wherever it sits. The PWA icons and favicon in public/ draw the same paths.

export const MARK_PATHS = {
  /** The upper half; the lower half is the same path rotated 180° about (14, 14). */
  half: 'M2.33 8.27C7.11 7.16 9.87 9.1 14 12.4C18.45 15.96 21.31 17.93 26.81 16.22A13 13 0 0 0 2.33 8.27Z',
} as const

function BrandMark({ className, ...props }: React.ComponentProps<'svg'>) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="currentColor"
      aria-hidden
      className={cn('size-7 shrink-0', className)}
      {...props}
    >
      <path d={MARK_PATHS.half} />
      <path d={MARK_PATHS.half} transform="rotate(180 14 14)" />
    </svg>
  )
}

/**
 * "splitune" in Figtree 500, −0.02em, with the mark: a logotype outside the type scale (s47
 * direction §5). The name is real text, so it is the label.
 */
function Wordmark({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2.5 font-sans text-lead leading-none font-medium tracking-[-0.02em] text-foreground',
        className,
      )}
      {...props}
    >
      <BrandMark />
      splitune
    </span>
  )
}

export { BrandMark, Wordmark }
