import { useCallback, useEffect, useId, useSyncExternalStore } from 'react'
import { RENDER_RATE } from '../piano-tone'
import { BAND, DAMP_S, STEMS, type Stem, TONES, toneKey } from './band'
import type { ToneReply } from './tones.worker'

// Home's sound (27 §3.1): the riff's notes, struck on the audio clock from sounds made in the
// browser (tones.ts). Nothing is downloaded, and the audio is opened only by the visitor's own
// press. Notes are struck one by one, so a slower speed keeps its pitch as it does in the app.
// One picture sounds at a time.

export type Levels = Readonly<Record<Stem, number>>

export interface Take {
  /** The seconds of the four bars it goes round. */
  from: number
  to: number
  /** Where it starts; `from` when left out. */
  at?: number
  levels: Levels
  /** The speed of a pass (0, 1, 2…), 1 being the riff's own tempo. */
  speed: (pass: number) => number
}

/** Where a take is: the seconds in the four bars, and how many times round it has been. */
export interface Place {
  at: number
  pass: number
}

type State = 'idle' | 'loading' | 'playing'

/** How far ahead of its moment a note is handed to the audio clock, and how often that is done. */
const AHEAD_S = 0.18
const TICK_MS = 50
/** Room between the press and the first note. */
const LEAD_S = 0.06

let state: State = 'idle'
let owner: string | undefined
const listeners = new Set<() => void>()
const announce = (next: State, by?: string) => {
  state = next
  owner = by
  for (const listener of listeners) listener()
}

const sounds = new Map<string, Float32Array<ArrayBuffer>>()
let making: Promise<void> | undefined

/** Makes the sounds, once and off the main thread; needs no press and opens no audio. */
export function prepareSounds(): Promise<void> {
  if (typeof Worker === 'undefined') return Promise.reject(new Error('No workers'))
  making ??= new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./tones.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<ToneReply>) => {
      sounds.set(toneKey(data.tone), data.samples)
      if (sounds.size < TONES.length) return
      worker.terminate()
      resolve()
    }
    worker.onerror = () => {
      worker.terminate()
      making = undefined
      reject(new Error('The sounds could not be made'))
    }
    worker.postMessage(TONES)
  })
  return making
}

interface Desk {
  context: AudioContext
  buses: Record<Stem, GainNode>
  buffers: Map<string, AudioBuffer>
}
let desk: Desk | undefined

/** Where each part sits from left to right. */
const PAN: Record<Stem, number> = { vocals: 0, guitar: -0.22, bass: 0, keys: 0.26, drums: 0.04 }

function openDesk(): Desk {
  if (desk) return desk
  const context = new AudioContext({ latencyHint: 'interactive' })
  const out = context.createDynamicsCompressor()
  out.threshold.value = -12
  out.ratio.value = 3
  out.attack.value = 0.004
  out.release.value = 0.2
  out.connect(context.destination)
  const buses = Object.fromEntries(
    STEMS.map((stem) => {
      const gain = context.createGain()
      if (typeof context.createStereoPanner === 'function') {
        const pan = context.createStereoPanner()
        pan.pan.value = PAN[stem]
        gain.connect(pan).connect(out)
      } else gain.connect(out)
      return [stem, gain]
    }),
  ) as Record<Stem, GainNode>
  desk = { context, buses, buffers: new Map() }
  return desk
}

/** A stretch of the take at one speed: the song's seconds run from `song` at the clock's `time`. */
interface Stretch {
  song: number
  time: number
  rate: number
}

let take: Take | undefined
let stretches: Stretch[] = []
let cursor = 0
let timer: ReturnType<typeof setInterval> | undefined
const sounding = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>()

const timeOf = (song: number, { song: s, time, rate }: Stretch) => time + (song - s) / rate

function strike({ context, buses, buffers }: Desk, index: number, when: number, rate: number) {
  const note = BAND[index]
  if (!note) return
  const key = toneKey(note)
  let buffer = buffers.get(key)
  if (!buffer) {
    const samples = sounds.get(key)
    if (!samples) return
    buffer = context.createBuffer(1, samples.length, RENDER_RATE)
    buffer.copyToChannel(samples, 0)
    buffers.set(key, buffer)
  }
  const source = context.createBufferSource()
  source.buffer = buffer
  const gain = context.createGain()
  gain.gain.value = note.level
  source.connect(gain).connect(buses[note.stem])
  source.start(when)
  const off = when + note.hold / rate
  gain.gain.setTargetAtTime(0, off, DAMP_S)
  source.stop(off + DAMP_S * 7)
  const voice = { source, gain }
  sounding.add(voice)
  source.onended = () => sounding.delete(voice)
}

/** Hands the clock every note due soon. `cursor` counts the take's seconds without going round. */
function schedule() {
  const last = stretches.at(-1)
  if (!desk || !take || !last) return
  let stretch = last
  const length = take.to - take.from
  const horizon = desk.context.currentTime + AHEAD_S
  while (timeOf(cursor, stretch) < horizon) {
    const pass = Math.floor(cursor / length + 1e-6)
    const end = (pass + 1) * length
    const rate = take.speed(pass)
    if (rate !== stretch.rate) {
      stretch = { song: cursor, time: timeOf(cursor, stretch), rate }
      stretches = [...stretches.slice(-3), stretch]
    }
    const until = Math.min(end, cursor + (horizon - timeOf(cursor, stretch)) * rate + 1e-4)
    const start = take.from + (cursor - pass * length)
    const stop = take.from + (until - pass * length)
    for (let i = 0; i < BAND.length; i++) {
      const at = BAND[i]?.at ?? 0
      if (at >= start - 1e-6 && at < stop - 1e-6)
        strike(desk, i, timeOf(cursor + at - start, stretch), rate)
    }
    cursor = until
  }
}

function silence() {
  clearInterval(timer)
  timer = undefined
  take = undefined
  const now = desk?.context.currentTime ?? 0
  for (const { source, gain } of sounding) {
    gain.gain.cancelScheduledValues(now)
    gain.gain.setTargetAtTime(0, now, 0.02)
    source.stop(now + 0.15)
  }
}

function setBuses(levels: Levels, over: number) {
  if (!desk) return
  const now = desk.context.currentTime
  for (const stem of STEMS) desk.buses[stem].gain.setTargetAtTime(levels[stem], now, over)
}

export interface BandPlayer {
  /** This picture's own state: another one playing leaves it idle. */
  state: State
  play: (take: Take) => void
  stop: () => void
  /** Change the mix of what is sounding. */
  mix: (levels: Levels) => void
  /** Change the speed of what is sounding, from the next note. */
  retime: (speed: Take['speed']) => void
  /** Where the sound is as it is heard, or undefined while nothing plays. */
  place: () => Place | undefined
}

export function useBandPlayer(): BandPlayer {
  const id = useId()
  const mine = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => (owner === id ? state : 'idle'),
    () => 'idle' as const,
  )

  const stop = useCallback(() => {
    if (owner !== id) return
    silence()
    announce('idle')
  }, [id])

  const play = useCallback(
    (next: Take) => {
      if (typeof AudioContext === 'undefined') return
      silence()
      const { context } = openDesk()
      // Inside the press, or the browser keeps it silent.
      const awake = context.resume()
      announce('loading', id)
      take = next
      Promise.all([prepareSounds(), awake]).then(
        () => {
          // Stopped, or another picture took over, while the sounds were being made.
          if (owner !== id || state !== 'loading' || !take) return
          setBuses(take.levels, 0.001)
          cursor = Math.max(0, (take.at ?? take.from) - take.from)
          stretches = [{ song: cursor, time: context.currentTime + LEAD_S, rate: take.speed(0) }]
          schedule()
          timer = setInterval(schedule, TICK_MS)
          announce('playing', id)
        },
        () => owner === id && stop(),
      )
    },
    [id, stop],
  )

  const mix = useCallback(
    (levels: Levels) => {
      if (owner !== id || !take) return
      take = { ...take, levels }
      if (state === 'playing') setBuses(levels, 0.04)
    },
    [id],
  )

  const retime = useCallback(
    (speed: Take['speed']) => {
      if (owner === id && take) take = { ...take, speed }
    },
    [id],
  )

  const place = useCallback((): Place | undefined => {
    if (owner !== id || state !== 'playing' || !desk || !take) return undefined
    const heard = desk.context.currentTime - (desk.context.outputLatency || 0)
    const stretch = stretches.findLast(({ time }) => time <= heard) ?? stretches[0]
    if (!stretch) return undefined
    const song = Math.max(0, stretch.song + (heard - stretch.time) * stretch.rate)
    const length = take.to - take.from
    const pass = Math.floor(song / length)
    return { at: take.from + song - pass * length, pass }
  }, [id])

  // Leaving the page stops it; so does another tab, where its timer would stumble.
  useEffect(() => {
    const hide = () => document.hidden && stop()
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      stop()
    }
  }, [stop])

  return { state: mine, play, stop, mix, retime, place }
}
