import type { ReactNode } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { CHORDS, loudness, PARTS, type Part } from '../home/song'
import { HUE, Tab, together, wavePath } from '../how/draw'

// What each kind of analysis gives (27 §3.2), from the same bars as every other picture
// (home/song.ts): five tracks and a written part, or the one recording with its chords and beat.

const NAME: Record<Part, () => string> = {
  vocals: () => m['instrument.vocals'](),
  guitar: () => m['instrument.guitar'](),
  piano: () => m['instrument.piano'](),
  bass: () => m['instrument.bass'](),
  drums: () => m['instrument.drums'](),
}
const STEPS = 32

/** A waveform that takes the width it is given; its strokes keep their weight, and a phone has fewer. */
function Wave({
  level,
  gap,
  className,
}: {
  level: (step: number) => number
  gap: number
  className: string
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 600 40"
      preserveAspectRatio="none"
      className="block size-full min-w-0"
    >
      {[gap * 2, gap].map((each, i) => (
        <path
          key={each}
          d={wavePath(level, { x0: 0, x1: 600, y: 20, tall: 19, gap: each, steps: STEPS })}
          strokeWidth="2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className={cn(className, i ? 'max-sm:hidden' : 'sm:hidden')}
        />
      ))}
    </svg>
  )
}

function Frame({ alt, children }: { alt: string; children: ReactNode }) {
  return (
    <div
      role="img"
      aria-label={alt}
      className="flex h-96 flex-col rounded-tile bg-background p-5 sm:h-112 sm:p-8"
    >
      {children}
    </div>
  )
}

export function FullPicture() {
  return (
    <Frame alt={m['pricing.page_full_alt']()}>
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        {PARTS.map((part) => (
          <div key={part} className="flex min-h-0 flex-1 items-center gap-3">
            <span className="w-14 shrink-0 text-label sm:w-18">{NAME[part]()}</span>
            <Wave
              level={(step) => loudness(part, step)}
              gap={5.5}
              className={cn('fill-none', HUE[part].stroke)}
            />
          </div>
        ))}
      </div>
      {/* One bar of it where the picture is narrow and two where it is wide, so that the frets keep a readable size. */}
      {[1, 2].map((bars) => (
        <svg
          key={bars}
          aria-hidden
          viewBox={`0 0 ${bars * 480} 200`}
          className={cn(
            'mt-5 w-full shrink-0 border-t border-border pt-4',
            bars === 1 ? 'sm:max-lg:hidden xl:hidden' : 'max-sm:hidden lg:max-xl:hidden',
          )}
        >
          <Tab x0={0} x1={bars * 480} y0={68} y1={184} steps={bars * 16} size={21} onPlate />
        </svg>
      ))}
    </Frame>
  )
}

export function LitePicture() {
  return (
    <Frame alt={m['pricing.page_lite_alt']()}>
      <div className="grid grid-cols-4">
        {CHORDS.map((chord) => (
          <span key={chord} className="border-l border-border-strong pl-3 text-chapter">
            {chord}
          </span>
        ))}
      </div>
      <div className="min-h-0 flex-1 py-8 sm:py-12">
        <Wave
          level={(step) => together(step * 2)}
          gap={4.5}
          className="fill-none stroke-foreground"
        />
      </div>
      <div className="grid grid-cols-16 items-end">
        {Array.from({ length: 16 }, (_, beat) => beat).map((beat) => (
          <span
            key={beat}
            className={cn('w-0.5 bg-foreground', beat % 4 ? 'h-3 opacity-50' : 'h-7')}
          />
        ))}
      </div>
    </Frame>
  )
}
