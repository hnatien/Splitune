import { useQuery } from '@tanstack/react-query'
import { KeyboardMusicIcon, LockIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { meQuery } from '@/lib/session'
import { chordText } from '@/ui/chord-chip'
import { TransportButton } from '@/ui/transport-button'
import { nextTier } from '../billing/plans'
import { UpgradeSheet } from '../billing/upgrade-sheet'
import { WaitGate, type WaitGateState, waitEvents } from './model/wait-mode'
import { listenToMidi, type MidiOpenError } from './model/wait-mode-midi'
import { usePractice } from './practice-context'
import { showHud } from './practice-store'
import type { WaitAvailability } from './wait-availability'

// "Wait for me" (21 V5, 27 §3.7.5): with a MIDI keyboard plugged in, the song stops at each note
// of the piano part until those keys are held, then goes on. One toggle in the transport, loaded
// on demand (12 §10 route budget); the screen's status line says what it hears. The
// hands being practised (Piano options) are the ones it waits for, and the level's notes are the
// ones it expects, so it works the same over the falling notes, the staff and the chart.
//
// The gate holds the audio engine itself and leaves the player's state alone: the screen stays
// "playing" while it waits, so Pause, the loop and the speed keep their meaning.

/** How long the last key press took to restart the song, for the browser test (21 V5: < 30 ms). */
export const waitStats = { advances: 0, lastMs: 0, maxMs: 0 }

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export function WaitForMe({ availability }: { availability: Exclude<WaitAvailability, 'none'> }) {
  const { audio, state, music, songId } = usePractice()
  const me = useQuery(meQuery).data
  const hands = usePracticeDefaults((s) => s.pianoHands)
  const octaveFree = usePracticeDefaults((s) => s.waitAnyOctave)
  const [on, setOn] = useState(false)
  const [upgrading, setUpgrading] = useState(false)
  // The keyboards heard; null until the browser has answered.
  const [inputs, setInputs] = useState<string[] | null>(null)
  const [error, setError] = useState<MidiOpenError | null>(null)
  const [gateState, setGateState] = useState<WaitGateState>({ next: 0, waiting: false })
  const notes = music?.piano?.notes
  const events = useMemo(() => waitEvents(notes ?? [], hands), [notes, hands])
  const playerState = useRef(state)
  playerState.current = state

  useEffect(() => {
    if (!on) return
    const gate = new WaitGate(
      events,
      {
        position: () => audio.position(),
        pause: () => audio.pause(),
        seek: (seconds) => audio.seek(seconds),
        // Only what the gate itself stopped: a song the learner paused stays paused.
        play: () => {
          if (playerState.current === 'playing') audio.play(0)
        },
      },
      { octaveFree },
    )
    setGateState(gate.state)
    let pressedAt = 0
    const unsubscribe = gate.subscribe((next) => {
      setGateState((previous) => {
        if (next.next === previous.next + 1 && pressedAt > 0) {
          const ms = performance.now() - pressedAt
          waitStats.advances += 1
          waitStats.lastMs = ms
          waitStats.maxMs = Math.max(waitStats.maxMs, ms)
        }
        return next
      })
    })
    let frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      gate.tick(playerState.current === 'playing' && audio.playing())
    }
    frame = requestAnimationFrame(tick)
    let closed = false
    let stop: (() => void) | undefined
    listenToMidi({
      noteOn: (pitch, receivedAt) => {
        pressedAt = receivedAt
        gate.noteOn(pitch)
      },
      noteOff: (pitch) => gate.noteOff(pitch),
      allNotesOff: () => gate.allNotesOff(),
      inputs: setInputs,
    }).then(
      (close) => {
        if (closed) close()
        else stop = close
      },
      (reason: MidiOpenError) => setError(reason),
    )
    return () => {
      closed = true
      stop?.()
      cancelAnimationFrame(frame)
      unsubscribe()
      gate.release()
    }
  }, [on, events, octaveFree, audio])

  const detail =
    error === 'denied'
      ? m['practice.wait_denied']()
      : inputs === null
        ? null
        : inputs.length === 0
          ? m['practice.wait_no_keyboard']()
          : m['practice.wait_listening']({ name: inputs[0] ?? '' })
  // Said once in the screen's own line whenever it changes (on, a keyboard plugged in or out, MIDI
  // blocked): the transport has no room for words, on a phone least of all.
  useEffect(() => {
    if (on && detail) showHud(detail, { source: m['practice.wait_for_me']() })
  }, [on, detail])

  if (availability === 'locked') {
    const tier = nextTier(me)
    return (
      <>
        <TransportButton
          size="practice"
          icon={<LockIcon aria-hidden />}
          label={`${m['practice.wait_for_me']()} · ${m['practice.wait_locked']()}`}
          showLabel={false}
          onClick={() => setUpgrading(true)}
        />
        {tier && (
          <UpgradeSheet
            open={upgrading}
            onClose={() => setUpgrading(false)}
            trigger="pricing"
            tier={tier}
            returnPath={`/songs/${songId}/practice`}
          />
        )}
      </>
    )
  }

  // Named in the song's key (E♭4, not D#4), like the falling notes.
  const name = (pitch: number) => {
    const letter = music?.noteNames?.[pitch % 12] ?? NOTE_NAMES[pitch % 12] ?? ''
    return octaveFree ? chordText(letter) : `${chordText(letter)}${Math.floor(pitch / 12) - 1}`
  }
  const expected = gateState.waiting ? (events[gateState.next]?.pitches ?? []) : []
  // The keys it is stopped at, for a screen reader; the falling notes show them to the eye.
  const waitingFor =
    expected.length > 0
      ? m['practice.wait_waiting']({ keys: [...new Set(expected.map(name))].join(' ') })
      : (detail ?? '')
  return (
    <>
      <TransportButton
        size="practice"
        icon={<KeyboardMusicIcon aria-hidden />}
        label={m['practice.wait_for_me']()}
        showLabel={false}
        pressed={on}
        onPressedChange={(next) => {
          setError(null)
          setInputs(null)
          setOn(next)
        }}
      />
      {/* What it waits for, for a screen reader: the printed word beside the icon is decoration. */}
      <span
        role="status"
        aria-live="polite"
        className="sr-only"
        data-slot="wait-status"
        // The stop it is at and the keys it wants there, for the browser tests.
        data-next={on ? gateState.next : undefined}
        data-expected={expected.join(' ')}
      >
        {on ? waitingFor : ''}
      </span>
    </>
  )
}
