import { useRef } from 'react'
import { m } from '@/lib/i18n'
import { PopoverContent } from '@/ui/popover-content'
import { VolumeRow } from './volume-row'

// The Volume popover of the narrower transports (12 §7, 27 §3.7.1): the capsule, nothing else. It
// loads on first open (12 §10).
export function VolumePanel() {
  const popup = useRef<HTMLDivElement>(null)
  return (
    <PopoverContent
      ref={popup}
      side="top"
      align="end"
      aria-label={m['practice.volume']()}
      data-slot="volume-panel"
      className="w-64 rounded-full p-1"
      // The keyboard lands on the fader, what the popover was opened for, not on Mute.
      initialFocus={(type) =>
        type === 'keyboard' ? (popup.current?.querySelector('input') ?? true) : popup.current
      }
    >
      <VolumeRow />
    </PopoverContent>
  )
}
