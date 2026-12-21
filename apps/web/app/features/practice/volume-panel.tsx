import { usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { PopoverContent } from '@/ui/popover-content'
import { Slider } from '@/ui/slider'
import { restoreVolume, setMuted } from './volume-control'

// The transport's Volume popover (12 §7, 27 §3.7.1): the master volume on this device, its fader
// with the level right after it and Mute in words. A tap on the track or on Mute works without
// dragging (WCAG 2.5.7); unmuting returns to the level before. It loads on first open, so the
// slider stays out of the route's JS budget (12 §10).
export function VolumePanel() {
  const volume = usePracticeDefaults((s) => s.volumePct)
  const update = usePracticeDefaults((s) => s.update)
  const label = m['practice.volume']()
  return (
    <PopoverContent
      side="top"
      align="end"
      aria-label={label}
      data-slot="volume-panel"
      className="w-80 gap-3"
    >
      <p aria-hidden className="text-label">
        {label}
      </p>
      <div className="flex items-center gap-3">
        <Slider
          className="min-w-0 flex-1"
          value={volume}
          step={1}
          largeStep={10}
          onValueChange={(next) => {
            const level = Array.isArray(next) ? (next[0] ?? 0) : next
            if (level > 0) restoreVolume.level = level
            update({ volumePct: level })
          }}
          thumbLabels={[label]}
        />
        <span className="w-14 shrink-0 text-body-sm text-muted-foreground tabular-nums">
          {volume === 0 ? m['practice.volume_muted']() : `${volume} %`}
        </span>
      </div>
      <Button
        variant={volume === 0 ? 'selected' : 'outline'}
        size="practice"
        className="self-start"
        aria-pressed={volume === 0}
        onClick={() => setMuted(volume !== 0)}
      >
        {m['practice.mute']()}
      </Button>
    </PopoverContent>
  )
}
