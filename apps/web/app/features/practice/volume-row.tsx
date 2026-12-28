import { useEffect, useRef } from 'react'
import { usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { Slider } from '@/ui/slider'
import { TransportButton } from '@/ui/transport-button'
import { volumeIcon } from './volume-control'

// The master volume in one row (12 §7, 27 §3.7.1): the speaker mutes, the fader sets. A tap on the track works without dragging (WCAG 2.5.7).

const WHEEL_STEP = 5
/** Wheel travel for one step: under a mouse's notch, and several of a trackpad's events. */
const WHEEL_TRAVEL = 60

/** The level unmuting returns to: the one before the gesture that silenced it, so a drag down to
 * zero doesn't come back at 1 %. */
let restoreLevel = 100

function remember() {
  const { volumePct } = usePracticeDefaults.getState()
  if (volumePct > 0) restoreLevel = volumePct
}

function toggleMute() {
  const { volumePct, update } = usePracticeDefaults.getState()
  remember()
  update({ volumePct: volumePct > 0 ? 0 : restoreLevel })
}

export function VolumeRow() {
  const volume = usePracticeDefaults((s) => s.volumePct)
  const update = usePracticeDefaults((s) => s.update)
  const row = useRef<HTMLFieldSetElement>(null)
  const pressed = useRef(false)
  const Icon = volumeIcon(volume)

  // Not during a press: the slider takes the focus mid-drag, at a level only passed through.
  const arrive = () => {
    if (!pressed.current) remember()
  }

  // React's wheel listener is passive, and the page must not scroll under the fader.
  useEffect(() => {
    const element = row.current
    if (!element) return
    let travel = 0
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.deltaY === 0) return
      event.preventDefault()
      travel += event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : event.deltaY * 40
      if (Math.abs(travel) < WHEEL_TRAVEL) return
      const { volumePct, update } = usePracticeDefaults.getState()
      const next = volumePct - Math.sign(travel) * WHEEL_STEP
      travel = 0
      update({ volumePct: Math.min(100, Math.max(0, next)) })
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])

  // A slider owns its keys while focused (keymap.ts `ignoredTarget`). After a drag it lets go, so
  // Space plays at once.
  const press = () => {
    remember()
    pressed.current = true
    const done = () => {
      window.removeEventListener('pointerup', done)
      window.removeEventListener('pointercancel', done)
      // The slider takes the focus a frame after the press: a quick click ends before that.
      requestAnimationFrame(() => {
        pressed.current = false
        const focused = document.activeElement
        if (focused instanceof HTMLInputElement && row.current?.contains(focused)) focused.blur()
      })
    }
    window.addEventListener('pointerup', done)
    window.addEventListener('pointercancel', done)
  }

  return (
    <fieldset
      ref={row}
      aria-label={m['practice.volume']()}
      data-slot="volume-row"
      className="m-0 flex min-w-0 items-center border-0 p-0"
      onPointerEnter={arrive}
      onFocus={arrive}
      // Capture: the slider sets the new level in its own handler, before a bubbling one here.
      onPointerDownCapture={press}
    >
      <TransportButton
        icon={<Icon aria-hidden />}
        label={m['practice.mute']()}
        showLabel={false}
        tooltip={volume === 0 ? m['practice.volume_unmute']() : m['practice.mute']()}
        pressed={volume === 0}
        onPressedChange={toggleMute}
        // The crossed speaker says it is muted; a ring inside the capsule would be a second edge.
        className="z-1 justify-end pr-1.5 data-pressed:inset-ring-transparent"
      />
      <Slider
        // Tucks the clear half of the knob's box under the speaker, so the two read as one.
        className="-ml-3 min-w-0 flex-1"
        size="small"
        value={volume}
        step={1}
        largeStep={10}
        onValueChange={(next) => update({ volumePct: Array.isArray(next) ? (next[0] ?? 0) : next })}
        thumbLabels={[m['practice.volume']()]}
      />
    </fieldset>
  )
}
