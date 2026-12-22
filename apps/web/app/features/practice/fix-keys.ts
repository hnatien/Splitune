import { useEffect, useRef } from 'react'
import { usePracticeDefaults } from '@/lib/display-store'
import type { FixPlayer } from './fix-player'
import type { FixSession } from './fix-session'
import { useKeys } from './keys-store'
import { ignoredTarget, resolveKey } from './model/keymap'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'

// The Fix page's keys and pedal (12 §8, 27 §3.7.6). The same key map as Practice, meaning what
// this page can do: Space hears, a digit chooses an answer, Y is the main button, J and K (or the
// arrows) step through the spots. The pedal keeps its two sides: left is "again" (hear it again),
// right is "go" (hear it, and once heard the main button), so a spot is settled hands-free.

export interface FixKeysInput {
  session: FixSession
  player: Pick<FixPlayer, 'toggle' | 'again' | 'play'>
  /** The answers' ids in the order they are shown, for the digits. */
  answers: readonly string[]
  leave: () => void
}

export function useFixKeys(input: FixKeysInput) {
  const practice = usePractice()
  const latest = useRef({ ...input, practice })
  latest.current = { ...input, practice }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { session, player, answers, leave, practice: now } = latest.current
      const keys = useKeys.getState()
      if (keys.learning) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        if (ignoredTarget({ ...event, target: event.target, metaKey: false, ctrlKey: false }))
          return
        event.preventDefault()
        if (event.shiftKey) session.redo()
        else session.undo()
        return
      }
      if (event.defaultPrevented || ignoredTarget(event)) return
      if (event.key === 'Escape') {
        leave()
        return
      }
      if (event.key === '?' && keys.singleKeys) {
        event.preventDefault()
        usePracticeUi.setState({ shortcutsOpen: true })
        return
      }
      const arrow = event.key.startsWith('Arrow')
      // The answers are a radio group: its arrows move the choice, as in any other.
      if (arrow && (event.target as Element | null)?.closest?.('[role="radiogroup"]')) return
      const { subject } = session
      const act = (run: () => void) => {
        event.preventDefault()
        run()
      }
      const digit = keys.singleKeys && !event.shiftKey ? Number(event.key) : Number.NaN
      const picked = Number.isInteger(digit) ? answers[digit - 1] : undefined
      if (picked) return act(() => session.choose(picked))
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (subject?.kind === 'note' && !event.repeat) act(() => session.choose('gone'))
        return
      }
      const result = resolveKey(event, keys.learned, keys.singleKeys)
      if (result.kind === 'speed') return act(() => now.setSpeed(result.pct))
      if (result.kind !== 'action') return
      const decide = () => {
        if (!event.repeat && session.primary.ready) session.decide()
      }
      switch (result.action) {
        case 'playPause':
          return act(player.toggle)
        case 'pedalLeft':
        case 'restart':
        case 'fromTop':
          // ← is the spot before, as K; a pedal's left side and R hear it again.
          return act(event.key === 'ArrowLeft' ? () => session.step(-1) : player.again)
        case 'pedalRight':
          return act(() => {
            if (!subject) leave()
            else if (session.answering.heard && subject.kind !== 'choose') decide()
            else player.play()
          })
        case 'next':
        case 'nextUnsure':
          return act(() => session.step(1))
        case 'previousUnsure':
          return act(() => session.step(-1))
        case 'acceptFix':
          return act(decide)
        case 'slower':
        case 'faster':
          return act(() =>
            now.setSpeed(
              now.player.speedPct + (result.action === 'faster' ? 1 : -1) * (result.fine ? 1 : 5),
            ),
          )
        case 'marks':
          return act(() => {
            const defaults = usePracticeDefaults.getState()
            defaults.update({ showUncertainty: !defaults.showUncertainty })
          })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
