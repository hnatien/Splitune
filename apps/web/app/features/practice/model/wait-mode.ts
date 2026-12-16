// Piano wait mode (21 V5): the song stops at each note event until the learner holds the expected
// keys on a MIDI keyboard. This file is the logic alone, with no MIDI, audio or React in it: the
// events of a part, the matcher that decides when an event is played, and the gate that holds the
// transport at the event. `wait-mode-midi.ts` feeds it from Web MIDI.

export type WaitHands = 'both' | 'left' | 'right'

export interface WaitNote {
  pitch: number
  hand: 'left' | 'right'
  t0: number
}

/** One stop: the keys that start together. */
export interface WaitEvent {
  t: number
  pitches: readonly number[]
}

/** Onsets closer than this are one event: a chord's notes are never transcribed on one instant. */
export const SAME_EVENT_S = 0.05

/** The stops of a part: its notes grouped by onset, for the hands being practised. */
export function waitEvents(notes: readonly WaitNote[], hands: WaitHands = 'both'): WaitEvent[] {
  const mine = notes
    .filter((note) => hands === 'both' || note.hand === hands)
    .slice()
    .sort((a, b) => a.t0 - b.t0 || a.pitch - b.pitch)
  const events: { t: number; pitches: number[] }[] = []
  for (const note of mine) {
    const last = events[events.length - 1]
    // Measured from the event's first onset, so a slow run of notes never chains into one chord.
    if (last && note.t0 - last.t < SAME_EVENT_S) {
      if (!last.pitches.includes(note.pitch)) last.pitches.push(note.pitch)
    } else {
      events.push({ t: note.t0, pitches: [note.pitch] })
    }
  }
  for (const event of events) event.pitches.sort((x, y) => x - y)
  return events
}

export interface MatcherOptions {
  /** Beginner option: any octave of the right note counts. */
  octaveFree?: boolean
}

/**
 * Which keys are down, and whether they play an event.
 *
 * An event is played when every expected key is held and was struck since the last event was
 * played, and no other key struck since then is held. So:
 * - a key still held from the event before neither plays the next event (a repeated note has to be
 *   struck again) nor blocks it (legato is fine);
 * - a wrong key blocks the event until it is let go, so pressing many keys at once never advances;
 * - the keys of a chord may go down in any order, at any spacing.
 */
export class WaitMatcher {
  /** Keys that are down and were struck since the last event was played. */
  private readonly fresh = new Set<number>()
  private readonly octaveFree: boolean

  constructor(options: MatcherOptions = {}) {
    this.octaveFree = options.octaveFree ?? false
  }

  noteOn(pitch: number): void {
    this.fresh.add(pitch)
  }

  noteOff(pitch: number): void {
    this.fresh.delete(pitch)
  }

  /** All keys up (a keyboard unplugged, All Notes Off, a seek). */
  reset(): void {
    this.fresh.clear()
  }

  /** The event was played: its keys no longer count for the next one. */
  consume(): void {
    this.fresh.clear()
  }

  plays(event: WaitEvent): boolean {
    if (event.pitches.length === 0 || this.fresh.size === 0) return false
    const key = this.octaveFree ? (pitch: number) => pitch % 12 : (pitch: number) => pitch
    const expected = new Set(event.pitches.map(key))
    const held = new Set<number>()
    for (const pitch of this.fresh) {
      const k = key(pitch)
      if (!expected.has(k)) return false
      held.add(k)
    }
    return held.size === expected.size
  }
}

/** What the gate needs of the player: the practice screen's engine has all of it. */
export interface WaitTransport {
  position(): number
  play(): void
  pause(): void
  seek(time: number): void
}

/** Keys played this long before their event count for it, so a learner on time is never stopped. */
export const EARLY_S = 0.2
// A position this far outside the stretch between the last played event and the next one is a
// seek or a loop's jump, not playback.
const JUMP_S = 0.25

export interface WaitGateState {
  /** The event the learner has to play next; `events.length` when the part is over. */
  next: number
  /** Stopped at `next`, waiting for its keys. */
  waiting: boolean
}

/**
 * Holds the transport at each event until the matcher says it is played.
 *
 * `tick()` runs every frame while wait mode is on; `noteOn`/`noteOff` run straight from the MIDI
 * message, so the song resumes in the same task as the key press.
 */
export class WaitGate {
  private readonly matcher: WaitMatcher
  private next = 0
  private waiting = false
  private listeners = new Set<(state: WaitGateState) => void>()

  private readonly events: readonly WaitEvent[]
  private readonly transport: WaitTransport

  constructor(
    events: readonly WaitEvent[],
    transport: WaitTransport,
    options: MatcherOptions = {},
  ) {
    this.events = events
    this.transport = transport
    this.matcher = new WaitMatcher(options)
    this.sync(transport.position())
  }

  get state(): WaitGateState {
    return { next: this.next, waiting: this.waiting }
  }

  /** The keys to play now, while waiting. */
  get expected(): readonly number[] {
    return this.waiting ? (this.events[this.next]?.pitches ?? []) : []
  }

  subscribe(listener: (state: WaitGateState) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  noteOn(pitch: number): void {
    this.matcher.noteOn(pitch)
    this.check()
  }

  noteOff(pitch: number): void {
    this.matcher.noteOff(pitch)
    // Letting go of a wrong key can complete the event.
    this.check()
  }

  allNotesOff(): void {
    this.matcher.reset()
  }

  /** Every frame: stop at the next event, and follow seeks and loops. `playing` is the player's. */
  tick(playing: boolean): void {
    const position = this.transport.position()
    const event = this.events[this.next]
    const previous = this.events[this.next - 1]
    const behind = previous !== undefined && position < previous.t - JUMP_S
    const ahead = event !== undefined ? position > event.t + JUMP_S : false
    if (behind || ahead || (this.waiting && event && Math.abs(position - event.t) > JUMP_S)) {
      this.sync(position)
      return
    }
    if (this.waiting) {
      // The learner pressed play: the gate still holds, so stop again, back on the event.
      if (playing && event) {
        this.transport.pause()
        this.transport.seek(event.t)
      }
      return
    }
    if (!event || !playing) return
    if (position >= event.t) {
      this.transport.pause()
      this.transport.seek(event.t)
      this.set(this.next, true)
    }
  }

  /** Stop holding the song (wait mode off): resume if the gate had stopped it. */
  release(): void {
    const resume = this.waiting
    this.set(this.next, false)
    this.matcher.reset()
    if (resume) this.transport.play()
  }

  private check(): void {
    const event = this.events[this.next]
    if (!event) return
    // Keys count once the song is close to the event, or stopped at it.
    if (!this.waiting && this.transport.position() < event.t - EARLY_S) return
    if (!this.matcher.plays(event)) return
    this.matcher.consume()
    const resume = this.waiting
    this.set(this.next + 1, false)
    if (resume) this.transport.play()
  }

  private sync(position: number): void {
    this.matcher.reset()
    let next = this.events.findIndex((event) => event.t >= position - 0.001)
    if (next < 0) next = this.events.length
    this.set(next, false)
  }

  private set(next: number, waiting: boolean): void {
    if (next === this.next && waiting === this.waiting) return
    this.next = next
    this.waiting = waiting
    const state = this.state
    for (const listener of this.listeners) listener(state)
  }
}
