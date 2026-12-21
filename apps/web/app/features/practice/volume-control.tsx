import { Volume1Icon, Volume2Icon, VolumeXIcon } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Popover, PopoverTrigger } from '@/ui/popover'
import { TransportValue, transportButtonClass } from '@/ui/transport-button'

// Volume on the transport (12 §1.1, 27 §3.7.1; owner's decision of 2026-12-22): the master volume
// on this device, said under its name ("Volume" over "80 %", "Muted"), opening its fader and Mute.
// The popover's body loads on first open (12 §10).

const VolumePanel = lazy(() =>
  import('./volume-panel').then((module) => ({ default: module.VolumePanel })),
)

export const volumeIcon = (volume: number) =>
  volume === 0 ? VolumeXIcon : volume < 50 ? Volume1Icon : Volume2Icon

/** The level unmuting returns to: the last one above zero. */
export const restoreVolume = { level: 100 }

export function setMuted(muted: boolean) {
  const { volumePct, update } = usePracticeDefaults.getState()
  if (muted && volumePct > 0) restoreVolume.level = volumePct
  update({ volumePct: muted ? 0 : restoreVolume.level || 100 })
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
