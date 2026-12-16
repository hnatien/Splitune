import type { CSSProperties } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { ExampleSong } from './examples'

// The example song coming apart (/start's song card): four lanes that begin as one mix, glide to
// their own rows, then the learner's lane lights in its stem colour while the others step back,
// and a playhead sweeps the loop the practice screen will open on. It is a picture of what
// Splitune does with the song, not a measurement of it: the envelopes are drawn from the
// example's id (the same every render) and the loop sits where it reads best. Everything it says
// is in the card's text, so the picture is hidden from assistive tech. It plays once per song
// (the key is the example) and under reduced motion simply shows its last frame.

const LANES = ['vocals', 'guitar', 'bass', 'drums'] as const
type Lane = (typeof LANES)[number]

const LABEL: Record<Lane, () => string> = {
  vocals: () => m['instrument.vocals'](),
  guitar: () => m['instrument.guitar'](),
  bass: () => m['instrument.bass'](),
  drums: () => m['instrument.drums'](),
}

const STEM_COLOUR: Record<Lane, string> = {
  vocals: 'text-stem-vocals',
  guitar: 'text-stem-guitar',
  bass: 'text-stem-bass',
  drums: 'text-stem-drums',
}

/** Bars across a lane. */
const BINS = 56
/** Where the loop sits, as bins: the second third, where a loop reads as "a part of the song". */
const LOOP = { from: 22, to: 38 }

function seedOf(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return hash >>> 0
}

/** A steady unevenness: the same numbers for the same seed, in [0, 1). */
function grain(i: number, seed: number): number {
  const x = Math.sin((i + 1) * 12.9898 + (seed % 9973) * 78.233) * 43758.5453
  return x - Math.floor(x)
}

/** Each lane's shape: vocals phrase, guitar strums, bass holds roots, drums hit on the beat. */
function envelope(lane: Lane, seed: number): number[] {
  return Array.from({ length: BINS }, (_, i) => {
    const g = grain(i, seed + LANES.indexOf(lane) * 101)
    const swell = 0.55 + 0.45 * Math.sin((i / BINS) * Math.PI * 1.6 + (seed % 7))
    let level: number
    if (lane === 'vocals') level = i % 14 < 10 ? 0.35 + 0.5 * swell * g : 0.08
    else if (lane === 'guitar') level = (i % 2 === 0 ? 0.7 : 0.42) * (0.75 + 0.35 * g)
    else if (lane === 'bass') level = i % 4 === 3 ? 0.28 : 0.62 - (i % 4) * 0.08 + 0.12 * g
    else level = i % 4 === 0 ? 0.95 : i % 2 === 0 ? 0.5 + 0.2 * g : 0.18 + 0.12 * g
    return Math.min(1, Math.max(0.06, level))
  })
}

/** The learner's lane: the example's own instrument (a guitar part for "Something else"). */
function laneOf(example: ExampleSong): Lane {
  return example.instrument === 'bass' ? 'bass' : 'guitar'
}

export function SongSplit({ example, className }: { example: ExampleSong; className?: string }) {
  const seed = seedOf(example.id)
  const yours = laneOf(example)
  return (
    <div
      aria-hidden
      data-slot="song-split"
      // Always the dark stage, like a product shot: the stem colours are tuned for it in both
      // themes, and the picture reads the same on a light page.
      data-appearance="dark"
      className={cn(
        // A size container: when the picture is short, the lane names step aside for the lanes.
        'relative isolate flex flex-col overflow-hidden rounded-tile bg-stage text-foreground [container-type:size]',
        className,
      )}
    >
      {/* A soft light from above, in the learner's stem colour. */}
      <div
        className={cn(
          'song-split-glow pointer-events-none absolute inset-x-[10%] -top-2/3 -z-10 h-full rounded-full bg-current blur-3xl',
          STEM_COLOUR[yours],
        )}
      />
      <div className="grid min-h-0 flex-1 grid-rows-4 gap-[clamp(0.25rem,1.4dvh,1rem)] px-4 py-[clamp(0.75rem,2.4dvh,2rem)] sm:px-7">
        {LANES.map((lane, index) => {
          const own = lane === yours
          return (
            <div
              key={lane}
              data-own={own || undefined}
              className="song-split-lane grid min-h-0 grid-cols-[4rem_1fr] items-center gap-3 sm:grid-cols-[5.5rem_1fr] [@container(max-height:7.5rem)]:grid-cols-1"
              style={
                {
                  // Every lane starts on the mix's row (the middle of the stack) and glides out.
                  '--from': `${(1.5 - index) * 100}%`,
                  '--i': index,
                } as CSSProperties
              }
            >
              <span
                className={cn(
                  'song-split-label truncate text-caption [@container(max-height:7.5rem)]:hidden',
                  own ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                {LABEL[lane]()}
              </span>
              <Lane
                values={envelope(lane, seed)}
                own={own}
                colour={own ? STEM_COLOUR[lane] : 'text-edge'}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Lane({ values, own, colour }: { values: number[]; own: boolean; colour: string }) {
  const width = BINS * 4
  return (
    <div className="relative h-full max-h-12 min-h-2">
      <svg
        aria-hidden
        viewBox={`0 0 ${width} 32`}
        preserveAspectRatio="none"
        className={cn('song-split-wave absolute inset-0 size-full', colour)}
      >
        {values.map((value, i) => {
          const h = Math.max(2, value * 30)
          const inLoop = i >= LOOP.from && i < LOOP.to
          return (
            <rect
              // biome-ignore lint/suspicious/noArrayIndexKey: the bins are positions, never reordered
              key={i}
              x={i * 4 + 0.75}
              y={16 - h / 2}
              width={2.5}
              height={h}
              rx={1.25}
              fill="currentColor"
              opacity={own ? (inLoop ? 1 : 0.55) : 0.9}
            />
          )
        })}
      </svg>
      {own && (
        <>
          {/* The loop the practice screen opens on, and a playhead going round it. */}
          <span
            className="song-split-loop absolute inset-y-[-0.375rem] rounded-field inset-ring inset-ring-foreground/40 bg-foreground/8"
            style={{
              left: `${(LOOP.from / BINS) * 100}%`,
              width: `${((LOOP.to - LOOP.from) / BINS) * 100}%`,
            }}
          >
            <span className="song-split-playhead absolute inset-y-0 left-0 w-0.5 rounded-full bg-foreground" />
          </span>
        </>
      )}
    </div>
  )
}
