import { FLAGS } from '@splitune/contracts'
import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { meQuery } from '@/lib/session'
import { usePractice } from './practice-context'

// Whether piano's wait mode (21 V5) is offered on this screen. It needs piano notes on the page, a
// browser with Web MIDI (Chromium and Firefox on desktop, Chrome on Android; never Safari or iOS:
// feature-detected, so the button is simply absent there), the `v1.midi_wait_mode` flag and an
// account. A plan without `midi.wait_mode` (Free, 23 §2) sees it locked.

const never = () => () => {}
const hasWebMidi = () => 'requestMIDIAccess' in navigator

export type WaitAvailability = 'none' | 'locked' | 'ready'

export function useWaitAvailability(): WaitAvailability {
  const { data, layers } = usePractice()
  const me = useQuery(meQuery).data
  // False on the server and during hydration, so the markup matches.
  const webMidi = useSyncExternalStore(never, hasWebMidi, () => false)
  if (data.instrument !== 'piano' || !layers.roll || !webMidi || !me) return 'none'
  if (!(me.flags['v1.midi_wait_mode'] ?? FLAGS['v1.midi_wait_mode'].default)) return 'none'
  return me.entitlements.includes('midi.wait_mode') ? 'ready' : 'locked'
}
