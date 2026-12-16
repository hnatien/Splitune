import { describe, expect, it } from 'vitest'
import { type MidiKeys, readMidiMessage } from './wait-mode-midi'

function keys() {
  const calls: string[] = []
  const target: MidiKeys = {
    noteOn: (pitch) => calls.push(`on ${pitch}`),
    noteOff: (pitch) => calls.push(`off ${pitch}`),
    allNotesOff: () => calls.push('all off'),
    inputs: () => {},
  }
  return { calls, target }
}

describe('readMidiMessage', () => {
  it('reads note-on and both kinds of note-off on any channel', () => {
    const { calls, target } = keys()
    readMidiMessage(new Uint8Array([0x90, 60, 100]), 0, target)
    readMidiMessage(new Uint8Array([0x93, 64, 1]), 0, target)
    readMidiMessage(new Uint8Array([0x80, 60, 0]), 0, target)
    readMidiMessage(new Uint8Array([0x93, 64, 0]), 0, target)
    expect(calls).toEqual(['on 60', 'on 64', 'off 60', 'off 64'])
  })

  it('lifts every key on All Notes Off and All Sound Off', () => {
    const { calls, target } = keys()
    readMidiMessage(new Uint8Array([0xb0, 123, 0]), 0, target)
    readMidiMessage(new Uint8Array([0xb2, 120, 0]), 0, target)
    expect(calls).toEqual(['all off', 'all off'])
  })

  it('ignores the pedal, the clock, active sensing and short messages', () => {
    const { calls, target } = keys()
    readMidiMessage(new Uint8Array([0xb0, 64, 127]), 0, target)
    readMidiMessage(new Uint8Array([0xf8]), 0, target)
    readMidiMessage(new Uint8Array([0xfe]), 0, target)
    readMidiMessage(new Uint8Array([0xe0, 0, 64]), 0, target)
    readMidiMessage(new Uint8Array([0x90]), 0, target)
    readMidiMessage(null, 0, target)
    expect(calls).toEqual([])
  })
})
