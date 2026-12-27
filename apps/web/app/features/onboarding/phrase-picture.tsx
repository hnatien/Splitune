import type { InstrumentName } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import type { ExampleSong } from './examples'

// An example song's picture (27 §3.3) is what the learner is about to play: the loop's notes, high
// ones high, or a groove's hits, one row to a drum. In the hue of the part's stem (26 §4.7).

const HUE: Record<InstrumentName, string> = {
  guitar: 'text-stem-guitar',
  bass: 'text-stem-bass',
  piano: 'text-stem-keys',
  drums: 'text-stem-drums',
  vocals: 'text-stem-vocals',
  other: 'text-stem-other',
}

const WIDTH = 1000
const HEIGHT = 100
/** Taken off each end of a mark for its round cap, so repeated notes stay apart. */
const CAP = 14

/** Every mark in one path; the stroke keeps its width however the picture is stretched. */
export function phrasePath(phrase: ExampleSong['phrase']): string {
  return phrase
    .map(([start, length, height]) => {
      const x = Math.round(start * WIDTH) + CAP
      const y = Math.round((1 - height) * HEIGHT)
      return `M${x} ${y}h${Math.max(0.1, Math.round(length * WIDTH) - 2 * CAP)}`
    })
    .join('')
}

export function PhrasePicture({
  example,
  index = 0,
  className,
}: {
  example: Pick<ExampleSong, 'instrument' | 'phrase'>
  /** Its place on the shelf: the pictures play one after another as they arrive. */
  index?: number
  className?: string
}) {
  const marks = (
    <svg
      aria-hidden
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      className="absolute inset-0 size-full overflow-visible"
    >
      <path d={phrasePath(example.phrase)} vectorEffect="non-scaling-stroke" />
    </svg>
  )
  return (
    <span
      aria-hidden
      data-slot="phrase-picture"
      className={cn(
        'phrase-picture relative block overflow-hidden',
        HUE[example.instrument],
        className,
      )}
      style={{ '--i': index } as React.CSSProperties}
    >
      <span className="phrase-rest absolute inset-(--inset)">{marks}</span>
      <span className="phrase-lit absolute inset-0 overflow-hidden">
        <span className="phrase-lit-marks absolute inset-0">
          <span className="absolute inset-(--inset)">{marks}</span>
        </span>
      </span>
    </span>
  )
}
