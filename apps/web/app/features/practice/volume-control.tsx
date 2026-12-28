import { Volume1Icon, Volume2Icon, VolumeXIcon } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Popover, PopoverTrigger } from '@/ui/popover'
import { TransportValue, transportButtonClass } from '@/ui/transport-button'

// Volume on the transport (12 §7, 27 §3.7.1; owner's decision of 2026-12-29): the master volume on
// this device. On the one-row transport its speaker and fader are one capsule in the bar; where the
// row is narrow it is "Volume" over its level, opening the same capsule. The fader loads after the
// screen, so the slider stays out of the route's JS budget (12 §10).

const VolumeRow = lazy(() =>
  import('./volume-row').then((module) => ({ default: module.VolumeRow })),
)
const VolumePanel = lazy(() =>
  import('./volume-panel').then((module) => ({ default: module.VolumePanel })),
)

export const volumeIcon = (volume: number) =>
  volume === 0 ? VolumeXIcon : volume < 50 ? Volume1Icon : Volume2Icon

/** The one-row transport's Volume: no press to open anything. */
export function VolumeInline() {
  // A fixed width, so the speed doesn't move when the fader arrives.
  return (
    <div
      data-slot="volume-control"
      className="h-target-practice w-46 shrink-0 rounded-full bg-hover"
    >
      <Suspense fallback={null}>
        <VolumeRow />
      </Suspense>
    </div>
  )
}

export function VolumeControl({
  iconless = false,
  className,
}: {
  /** Words alone, where the row is narrow. */
  iconless?: boolean
  className?: string
}) {
  const volume = usePracticeDefaults((s) => s.volumePct)
  const Icon = volumeIcon(volume)
  const label = m['practice.volume']()
  const value = volume === 0 ? m['practice.volume_muted']() : `${volume} %`
  return (
    <Popover>
      <PopoverTrigger
        data-slot="volume-control"
        data-tone="neutral"
        className={cn(
          transportButtonClass(),
          'aria-expanded:text-foreground aria-expanded:inset-ring-[1.5px] aria-expanded:inset-ring-selected',
          className,
        )}
      >
        <span className="sr-only">{`${label}: ${value}`}</span>
        {!iconless && <Icon aria-hidden />}
        <TransportValue label={label} value={value} />
      </PopoverTrigger>
      <Suspense fallback={null}>
        <VolumePanel />
      </Suspense>
    </Popover>
  )
}
