import { type RefObject, useEffect, useState } from 'react'
import { m } from '@/lib/i18n'
import { actionLabel, keyLabel } from '../practice/input-mapper'
import { useKeys } from '../practice/keys-store'
import { isCharacterKey, keyOf, type LearnedKeys, resolveKey } from '../practice/model/keymap'
import { CONTROLS, pointerFocus } from '../practice/model/pointer-focus'
import type { PedalSide } from './pedal-picture'

// Settings → Keyboard & pedal listens to every key while it is open (27 §3.9): the one being
// learned is taken whole, and any other says what it would do on the practice screen. Nothing has
// to be focused first, since a learner's foot is on the pedal and not on a field.

export type KeyPress = { key: string; does: string; side: PedalSide | null }

/** How long a press stays drawn: a pedal lets go of its key at once. */
const PRESS_MS = 600

/** Never a pedal's key, and never worth naming: they move focus, or belong to a chord. */
const SILENT = new Set(['Tab', 'Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Fn'])

/** What a key does on the practice screen, in the words this page uses for it. */
export function describeKey(
  event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'code'>,
  learned: LearnedKeys,
  singleKeys: boolean,
): KeyPress {
  const key = keyOf(event)
  const press = (does: string, side: PedalSide | null = null) => ({
    key: keyLabel(key),
    does,
    side,
  })
  const result = resolveKey(event, learned, singleKeys)
  switch (result.kind) {
    case 'action':
      if (result.action === 'pedalLeft') return press(m['shortcuts.test_left'](), 'left')
      if (result.action === 'pedalRight') return press(m['shortcuts.test_right'](), 'right')
      return press(actionLabel(result.action))
    case 'loop-bars':
      return press(m['shortcuts.loop_bars']())
    case 'speed':
      return press(m['shortcuts.speed_keys']())
    case 'pedal-hint':
      return press(m['shortcuts.test_arrow']())
    case 'none': {
      const on = key === '?' || resolveKey(event, learned, true).kind !== 'none'
      if (!singleKeys && isCharacterKey(key) && on) return press(m['shortcuts.test_off']())
      return press(key === '?' ? m['practice.shortcuts']() : m['shortcuts.test_nothing']())
    }
  }
}

export function useKeyTest(picture: RefObject<HTMLElement | null>) {
  const [last, setLast] = useState<(KeyPress & { at: number }) | null>(null)
  const [down, setDown] = useState(false)

  useEffect(() => {
    if (last === null) return
    setDown(true)
    const timer = setTimeout(() => setDown(false), PRESS_MS)
    return () => clearTimeout(timer)
  }, [last])

  useEffect(() => {
    const show = (event: KeyboardEvent) => {
      const { learned, singleKeys } = useKeys.getState()
      const press = describeKey(event, learned, singleKeys)
      setLast({ ...press, at: event.timeStamp })
      return press
    }
    const onKey = (event: KeyboardEvent) => {
      if (SILENT.has(event.key)) return
      const { learning, bind, cancel } = useKeys.getState()
      const target = event.target instanceof HTMLElement ? event.target : null
      if (learning) {
        // Tabbed to on purpose: Enter there takes the learned key away and is not a pedal.
        const away = target?.closest('[data-slot=remove-pedal]')
        if (away && !pointerFocus.holds(away)) return
        event.preventDefault()
        event.stopImmediatePropagation()
        if (event.key === 'Escape') cancel()
        else {
          bind(keyOf(event))
          show(event)
        }
        return
      }
      if (event.key === 'Escape' || event.altKey || event.ctrlKey || event.metaKey) return
      const dialog = picture.current?.closest('[role=dialog]')
      if (target && target !== document.body && dialog && !dialog.contains(target)) return
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (event.key === ' ' || event.key === 'Enter') {
        // As on the practice screen: a control the keyboard is on keeps them.
        const control = target?.closest(CONTROLS)
        if (control && !pointerFocus.holds(control)) return
        if (control) event.preventDefault()
      }
      const { side } = show(event)
      // A pedal's Page down would scroll its own picture away. Once it is out of view they scroll.
      if (side && inView(picture.current)) event.preventDefault()
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true })
      // Left waiting, it would swallow the next key on the practice screen.
      useKeys.getState().cancel()
    }
  }, [picture])

  return { last, pressed: down ? last : null }
}

function inView(element: HTMLElement | null): boolean {
  if (!element) return false
  const top = element.closest('[data-slot=settings-section]')?.getBoundingClientRect().top ?? 0
  return element.getBoundingClientRect().bottom > top
}

/** A cap that single-key shortcuts switch off, told from its label: one character, or ⇧ and one. */
export const isSingleKeyCap = (cap: string): boolean => /^⇧?[^\s⇧←→↑↓]$/.test(cap)
