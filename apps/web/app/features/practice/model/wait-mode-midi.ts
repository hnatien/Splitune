// Web MIDI for piano wait mode (21 V5): the keys of every connected MIDI keyboard, as note-on and
// note-off calls. Chromium and Firefox desktop have Web MIDI; Safari and every iOS browser do not
// (docs/research/web-midi-wait-mode.md), so callers feature-detect `requestMIDIAccess` first.

export interface MidiKeys {
  noteOn(pitch: number, receivedAt: number): void
  noteOff(pitch: number): void
  /** Every key is up: All Notes Off, All Sound Off, or a keyboard unplugged. */
  allNotesOff(): void
  /** The keyboards connected now, by name; called on open and on every plug or unplug. */
  inputs(names: string[]): void
}

/** One MIDI message to the keys it means. Exported for tests. */
export function readMidiMessage(data: Uint8Array | null, receivedAt: number, keys: MidiKeys): void {
  if (!data || data.length < 2) return
  const status = data[0] ?? 0
  // System messages (clock, active sensing) carry no keys.
  if (status >= 0xf0) return
  const kind = status & 0xf0
  const first = data[1] ?? 0
  const second = data[2] ?? 0
  if (kind === 0x90 && second > 0) keys.noteOn(first, receivedAt)
  // A note-on at velocity 0 is a note-off (MIDI 1.0).
  else if (kind === 0x80 || kind === 0x90) keys.noteOff(first)
  // Controllers 120 (All Sound Off) and 123 (All Notes Off). The sustain pedal (64) is left out
  // on purpose: wait mode wants the keys themselves held.
  else if (kind === 0xb0 && (first === 120 || first === 123)) keys.allNotesOff()
}

export type MidiOpenError = 'denied' | 'unavailable'

/**
 * Listens to every MIDI input, now and as keyboards are plugged in. Resolves to a function that
 * stops listening; rejects with a `MidiOpenError` when the browser has no Web MIDI or the learner
 * (or the browser's policy) says no. Sysex is never asked for.
 */
export async function listenToMidi(keys: MidiKeys): Promise<() => void> {
  if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) {
    throw 'unavailable' satisfies MidiOpenError
  }
  let access: MIDIAccess
  try {
    access = await navigator.requestMIDIAccess({ sysex: false })
  } catch {
    throw 'denied' satisfies MidiOpenError
  }
  const onMessage = (event: MIDIMessageEvent) =>
    // `timeStamp` is when the system received the message, before the main thread got to it.
    readMidiMessage(event.data, event.timeStamp, keys)
  const heard = new Set<MIDIInput>()
  const attach = () => {
    const names: string[] = []
    const present = new Set<MIDIInput>()
    for (const input of access.inputs.values()) {
      if (input.state === 'disconnected') continue
      present.add(input)
      names.push(input.name ?? '')
      if (!heard.has(input)) {
        heard.add(input)
        input.addEventListener('midimessage', onMessage)
      }
    }
    let gone = false
    for (const input of heard) {
      if (present.has(input)) continue
      heard.delete(input)
      input.removeEventListener('midimessage', onMessage)
      gone = true
    }
    // An unplugged keyboard never sends its note-offs.
    if (gone) keys.allNotesOff()
    keys.inputs(names)
  }
  attach()
  access.addEventListener('statechange', attach)
  return () => {
    access.removeEventListener('statechange', attach)
    for (const input of heard) input.removeEventListener('midimessage', onMessage)
    heard.clear()
  }
}
