import { useState } from 'react'
import { formatDuration } from '@/lib/format'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { resample } from './waveform'

/** Within this share of the place the learner stopped, the pointer means that place. */
const SNAP = 0.012

function Bars({ levels, className }: { levels: number[]; className: string }) {
  const step = 100 / levels.length
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden
      className={cn('absolute inset-0 size-full', className)}
    >
      <path
        d={levels
          .map((level, index) => {
            const x = ((index + 0.5) * step).toFixed(2)
            const half = Math.max(1, level * 0.47)
            return `M${x} ${(50 - half).toFixed(1)}V${(50 + half).toFixed(1)}`
          })
          .join('')}
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

// The song's waveform as the place to start from (27 §3.5): ink up to the playhead, grey after
// it, the clip being worked on as a bracket over its bars. It is a slider: press or drag anywhere,
// or use the arrow keys, and the button beside it says where practice will start; Enter starts.
// The place the learner stopped keeps a tick, and pressing near it goes back to exactly there.
export function StartPoint({
  levels,
  bars,
  duration,
  stopped,
  value,
  clip,
  draw = false,
  onChange,
  onStart,
  className,
}: {
  levels: readonly number[]
  bars: number
  /** The song's length, in seconds. */
  duration: number
  /** Where the learner stopped, in seconds. */
  stopped: number
  value: number
  clip?: { start: number; end: number } | undefined
  /** Draw the waveform in from the left, once, as the page arrives. */
  draw?: boolean
  onChange: (seconds: number) => void
  onStart: () => void
  className?: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const shown = resample(levels, bars)
  const percent = (seconds: number) => `${Math.min(100, (seconds / duration) * 100)}%`
  const at = percent(value)
  return (
    <div
      data-slot="start-point"
      className={cn(
        'relative h-20 rounded-media has-[input:focus-visible]:outline-(length:--focus-width) has-[input:focus-visible]:outline-offset-4 has-[input:focus-visible]:outline-ring has-[input:focus-visible]:outline-solid',
        className,
      )}
    >
      <div className={cn('absolute inset-0', draw && 'wave-draw')}>
        <Bars levels={shown} className="stroke-waveform-peak" />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 calc(100% - ${at}) 0 0)` }}>
          <Bars levels={shown} className="stroke-foreground" />
        </div>
      </div>
      {clip && (
        <span
          aria-hidden
          data-slot="start-point-clip"
          className="absolute -top-1 h-1.5 border-x-2 border-t-2 border-foreground"
          style={{
            left: percent(clip.start),
            width: `calc(${percent(clip.end)} - ${percent(clip.start)})`,
          }}
        />
      )}
      {stopped > 0 && Math.abs(stopped - value) > duration * SNAP && (
        <span
          aria-hidden
          className="absolute -bottom-1.5 size-1.5 -translate-x-1/2 rounded-full bg-foreground"
          style={{ left: percent(stopped) }}
        />
      )}
      {value > 0 && (
        <span
          aria-hidden
          className="absolute -inset-y-1.5 w-0.5 -translate-x-1/2 rounded-full bg-playhead"
          style={{ left: at }}
        />
      )}
      {hover !== null && (
        <span
          aria-hidden
          className="pointer-events-none absolute -inset-y-1.5 w-px bg-foreground"
          style={{ left: percent(hover) }}
        >
          <span
            className="absolute bottom-full mb-1 rounded-media bg-foreground px-1.5 py-0.5 text-caption font-medium text-background tabular-nums"
            style={{ transform: `translateX(-${(hover / duration) * 100}%)` }}
          >
            {formatDuration(hover)}
          </span>
        </span>
      )}
      <input
        type="range"
        min={0}
        max={Math.floor(duration)}
        step={1}
        value={Math.round(value)}
        aria-label={m['library.start_point']()}
        aria-valuetext={m['library.start_point_value']({
          time: formatDuration(value),
          total: formatDuration(duration),
        })}
        className="start-point-range absolute -inset-y-1.5 w-full cursor-pointer touch-pan-y opacity-0"
        onChange={(event) => {
          const next = Number(event.target.value)
          onChange(stopped > 0 && Math.abs(next - stopped) <= duration * SNAP ? stopped : next)
        }}
        onKeyDown={(event) => {
          setHover(null)
          if (event.key === 'Enter') onStart()
        }}
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse') return
          const box = event.currentTarget.getBoundingClientRect()
          const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
          setHover(share * duration)
        }}
        onPointerLeave={() => setHover(null)}
      />
    </div>
  )
}
