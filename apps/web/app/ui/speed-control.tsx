import { MinusIcon, PlusIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { LadderIcon } from '@/ui/speed-ladder'
import { TransportButton } from '@/ui/transport-button'

// Doc 26 §12.2, 27 §5.3, s47 direction §6–§7: − / readout / +. The readout has a fixed width in
// tabular figures so the transport never moves as the speed changes. While the speed ladder is
// on, it says so ("72 BPM · → 100").

export const SPEED_STEP = 5
export const SPEED_FINE_STEP = 1

type SpeedControlProps = {
  /** Playback rate in percent of the original. */
  value: number
  onValueChange: (value: number) => void
  /** Original tempo; omit when the beat grid is unknown (the readout shows % only). */
  bpm?: number | undefined
  /** The speed ladder's goal: `text` after the BPM ("→ 100"), `label` in the readout's name. */
  goal?: { text: string; label: string } | undefined
  advanced?: boolean
  labels: {
    /** Accessible name of the readout, e.g. "Speed". */
    speed: string
    decrease: string
    increase: string
  }
  /** Keys, named to assistive tech. */
  shortcuts?: { decrease?: string; increase?: string }
  /** Phones: a narrower readout, so the control fits beside its neighbours. */
  compact?: boolean
  className?: string
}

const NBSP = '\u00a0'

/** The readout's number counts from the old speed to the new one over the base duration. */
function useTweened(target: number) {
  const [shown, setShown] = useState(target)
  const current = useRef(target)
  useEffect(() => {
    const root = document.documentElement
    const motion = root.getAttribute('data-motion')
    const reduced =
      motion === 'reduce' || (!motion && matchMedia('(prefers-reduced-motion: reduce)').matches)
    const duration = Number.parseFloat(getComputedStyle(root).getPropertyValue('--duration-base'))
    const origin = current.current
    if (reduced || !(duration > 0) || origin === target) {
      current.current = target
      setShown(target)
      return
    }
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      current.current = progress < 1 ? Math.round(origin + (target - origin) * progress) : target
      setShown(current.current)
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target])
  return shown
}

export function formatSpeed(percent: number, bpm?: number) {
  const pct = `${percent}${NBSP}%`
  return bpm === undefined ? pct : `${pct} · ${Math.round((bpm * percent) / 100)}${NBSP}BPM`
}

function SpeedControl({
  value,
  onValueChange,
  bpm,
  goal,
  advanced = false,
  labels,
  shortcuts,
  compact = false,
  className,
}: SpeedControlProps) {
  const [min, max] = advanced ? [25, 200] : [50, 100]
  const shown = useTweened(value)
  const set = (next: number) => onValueChange(Math.min(max, Math.max(min, next)))
  const step = (direction: 1 | -1) => (event: React.MouseEvent) =>
    set(value + direction * (event.shiftKey ? SPEED_FINE_STEP : SPEED_STEP))

  return (
    <div data-slot="speed-control" className={cn('inline-flex items-center', className)}>
      <TransportButton
        icon={<MinusIcon aria-hidden />}
        label={labels.decrease}
        showLabel={false}
        shortcut={shortcuts?.decrease}
        disabled={value <= min}
        onClick={step(-1)}
      />
      <span
        role="img"
        aria-label={`${labels.speed}: ${formatSpeed(value, bpm)}${goal ? ` · ${goal.text}, ${goal.label}` : ''}`}
        data-slot="speed-readout"
        data-ladder={goal ? '' : undefined}
        className={cn(
          'inline-flex min-h-target-practice items-center justify-center px-3 text-center',
          compact ? 'min-w-18' : 'min-w-24',
        )}
      >
        <span aria-hidden className="flex flex-col items-center leading-none">
          <span className="min-w-[5ch] text-center font-reading text-read-readout tabular-nums">
            {shown}
            {NBSP}%
          </span>
          {/* The line is kept before the tempo is known, so the control (and the transport
                with it) is the same height when the beat arrives. */}
          <span
            data-slot="speed-detail"
            className="flex items-center gap-1 text-caption whitespace-nowrap text-muted-foreground tabular-nums"
          >
            {bpm === undefined && !goal && NBSP}
            {bpm !== undefined && `${Math.round((bpm * shown) / 100)}${NBSP}BPM`}
            {goal && (
              <>
                {bpm !== undefined && ' · '}
                <LadderIcon aria-hidden className="size-3.5 stroke-[1.8]" />
                {goal.text}
              </>
            )}
          </span>
        </span>
      </span>
      <TransportButton
        icon={<PlusIcon aria-hidden />}
        label={labels.increase}
        showLabel={false}
        shortcut={shortcuts?.increase}
        disabled={value >= max}
        onClick={step(1)}
      />
    </div>
  )
}

export { SpeedControl }
