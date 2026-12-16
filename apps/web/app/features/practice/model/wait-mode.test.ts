import { describe, expect, it } from 'vitest'
import { WaitGate, WaitMatcher, type WaitNote, waitEvents } from './wait-mode'

const note = (t0: number, pitch: number, hand: 'left' | 'right' = 'right'): WaitNote => ({
  t0,
  pitch,
  hand,
})

describe('waitEvents', () => {
  it('groups the notes that start together and keeps a run of notes apart', () => {
    const events = waitEvents([note(1, 64), note(1.02, 60), note(1.04, 67), note(1.08, 72)])
    expect(events).toEqual([
      { t: 1, pitches: [60, 64, 67] },
      { t: 1.08, pitches: [72] },
    ])
  })

  it('keeps one hand when hands are practised apart', () => {
    const notes = [note(0, 48, 'left'), note(0, 72), note(1, 50, 'left'), note(2, 74)]
    expect(waitEvents(notes, 'left').map((e) => e.pitches)).toEqual([[48], [50]])
    expect(waitEvents(notes, 'right').map((e) => e.pitches)).toEqual([[72], [74]])
    expect(waitEvents(notes).map((e) => e.pitches)).toEqual([[48, 72], [50], [74]])
  })
})

describe('WaitMatcher', () => {
  const chord = { t: 0, pitches: [60, 64, 67] }

  it('needs every key of the chord, in any order', () => {
    const matcher = new WaitMatcher()
    matcher.noteOn(67)
    matcher.noteOn(60)
    expect(matcher.plays(chord)).toBe(false)
    matcher.noteOn(64)
    expect(matcher.plays(chord)).toBe(true)
  })

  it('is blocked by a wrong key until it is let go', () => {
    const matcher = new WaitMatcher()
    for (const pitch of [60, 61, 64, 67]) matcher.noteOn(pitch)
    expect(matcher.plays(chord)).toBe(false)
    matcher.noteOff(61)
    expect(matcher.plays(chord)).toBe(true)
  })

  it('wants a repeated note struck again', () => {
    const matcher = new WaitMatcher()
    matcher.noteOn(60)
    expect(matcher.plays({ t: 0, pitches: [60] })).toBe(true)
    matcher.consume()
    expect(matcher.plays({ t: 1, pitches: [60] })).toBe(false)
    matcher.noteOff(60)
    matcher.noteOn(60)
    expect(matcher.plays({ t: 1, pitches: [60] })).toBe(true)
  })

  it('takes any octave only when asked to', () => {
    const strict = new WaitMatcher()
    const free = new WaitMatcher({ octaveFree: true })
    for (const matcher of [strict, free]) for (const pitch of [48, 76, 79]) matcher.noteOn(pitch)
    expect(strict.plays(chord)).toBe(false)
    expect(free.plays(chord)).toBe(true)
    free.noteOn(61)
    expect(free.plays(chord)).toBe(false)
  })
})

// A player on a frame clock: it moves 1/60 s a frame while playing.
class FakeTransport {
  time = 0
  playing = false
  position = () => this.time
  play = () => {
    this.playing = true
  }
  pause = () => {
    this.playing = false
  }
  seek = (time: number) => {
    this.time = time
  }
  frame(gate: WaitGate) {
    if (this.playing) this.time += 1 / 60
    gate.tick(this.playing)
  }
}

// Deterministic "random" numbers, so the script is the same on every run.
function lcg(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32
    return state / 2 ** 32
  }
}

describe('WaitGate', () => {
  it('advances on all 100 events of a scripted performance and on nothing else', () => {
    const random = lcg(7)
    const pick = (from: number, to: number) => from + Math.floor(random() * (to - from + 1))
    // 100 events half a second apart: single notes, and chords of two to four keys.
    const notes: WaitNote[] = []
    for (let i = 0; i < 100; i++) {
      const size = i % 3 === 0 ? pick(2, 4) : 1
      const root = pick(48, 76)
      for (let k = 0; k < size; k++)
        notes.push(note(1 + i * 0.5 + k * 0.01, root + k * 3 + (k % 2)))
    }
    const events = waitEvents(notes)
    expect(events).toHaveLength(100)

    const transport = new FakeTransport()
    const gate = new WaitGate(events, transport)
    transport.play()
    let advances = 0
    let falseAdvances = 0
    let last = gate.state.next
    // Every advance has to come from the event's own keys: the script says when that is allowed.
    let allowed = false
    gate.subscribe((state) => {
      if (state.next === last) return
      advances += state.next - last
      if (!allowed || state.next !== last + 1) falseAdvances++
      last = state.next
    })
    const run = (frames: number) => {
      for (let f = 0; f < frames; f++) transport.frame(gate)
    }

    for (const [index, event] of events.entries()) {
      // The song runs up to the event and stops there.
      run(90)
      expect(gate.state).toEqual({ next: index, waiting: true })
      expect(transport.playing).toBe(false)
      expect(transport.time).toBeCloseTo(event.t, 6)
      const expected = new Set(event.pitches)
      const wrong = (): number => {
        const pitch = pick(36, 96)
        return expected.has(pitch) ? wrong() : pitch
      }

      // Distractions that must not advance: wrong keys, the same keys an octave off, the chord
      // short of a key, the chord with a wrong key on top, and pressing play.
      const down: number[] = []
      for (let n = pick(1, 4); n > 0; n--) down.push(wrong())
      for (const pitch of down) gate.noteOn(pitch)
      run(3)
      for (const pitch of down) gate.noteOff(pitch)
      for (const pitch of event.pitches) gate.noteOn(pitch + 12)
      run(2)
      for (const pitch of event.pitches) gate.noteOff(pitch + 12)
      if (event.pitches.length > 1) {
        for (const pitch of event.pitches.slice(1)) gate.noteOn(pitch)
        run(2)
        for (const pitch of event.pitches.slice(1)) gate.noteOff(pitch)
      }
      const extra = wrong()
      gate.noteOn(extra)
      for (const pitch of event.pitches) gate.noteOn(pitch)
      run(2)
      for (const pitch of event.pitches) gate.noteOff(pitch)
      gate.noteOff(extra)
      transport.play()
      run(2)
      expect(gate.state).toEqual({ next: index, waiting: true })
      expect(transport.time).toBeCloseTo(event.t, 6)

      // The event's own keys, one at a time: the last one resumes the song at once.
      allowed = true
      for (const pitch of event.pitches) {
        expect(transport.playing).toBe(false)
        gate.noteOn(pitch)
      }
      allowed = false
      expect(transport.playing).toBe(true)
      expect(gate.state).toEqual({ next: index + 1, waiting: false })
      // The keys stay down into the next event on every other one (legato): they must not count.
      if (index % 2 === 0) for (const pitch of event.pitches) gate.noteOff(pitch)
    }
    expect(advances).toBe(100)
    expect(falseAdvances).toBe(0)
  })

  it('lets a learner who is on time play through without a stop', () => {
    const events = waitEvents([note(1, 60), note(2, 62)])
    const transport = new FakeTransport()
    const gate = new WaitGate(events, transport)
    transport.play()
    // Too early: half a second before the note.
    for (let f = 0; f < 30; f++) transport.frame(gate)
    gate.noteOn(60)
    gate.noteOff(60)
    expect(gate.state.next).toBe(0)
    // A tenth of a second early counts.
    for (let f = 0; f < 24; f++) transport.frame(gate)
    gate.noteOn(60)
    expect(gate.state).toEqual({ next: 1, waiting: false })
    for (let f = 0; f < 30; f++) transport.frame(gate)
    expect(transport.playing).toBe(true)
    expect(transport.time).toBeGreaterThan(1.2)
  })

  it('follows a seek and a loop back to the event there', () => {
    const events = waitEvents([note(1, 60), note(2, 62), note(3, 64)])
    const transport = new FakeTransport()
    const gate = new WaitGate(events, transport)
    transport.play()
    for (let f = 0; f < 70; f++) transport.frame(gate)
    gate.noteOn(60)
    gate.noteOff(60)
    expect(gate.state.next).toBe(1)
    transport.seek(2.5)
    transport.frame(gate)
    expect(gate.state).toEqual({ next: 2, waiting: false })
    transport.seek(0.5)
    transport.frame(gate)
    expect(gate.state).toEqual({ next: 0, waiting: false })
    for (let f = 0; f < 40; f++) transport.frame(gate)
    expect(gate.state).toEqual({ next: 0, waiting: true })
  })

  it('gives the song back when wait mode is turned off', () => {
    const events = waitEvents([note(0.1, 60)])
    const transport = new FakeTransport()
    const gate = new WaitGate(events, transport)
    transport.play()
    for (let f = 0; f < 10; f++) transport.frame(gate)
    expect(gate.expected).toEqual([60])
    gate.release()
    expect(transport.playing).toBe(true)
    expect(gate.expected).toEqual([])
  })
})
