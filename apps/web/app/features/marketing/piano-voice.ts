import type { ToneRequest, ToneResponse } from './piano-tone.worker'

// The hero piano's sound (hero-piano.tsx): the modelled notes of piano-tone.ts, rendered in a
// worker when the sound is first switched on and played through Web Audio. A voice is the note's
// buffer through a filter that opens with how hard the key was struck, placed left or right as
// the key is on the keyboard, in a small room. Made only after the visitor's own gesture, so
// nothing sounds before they ask (27 §3.1).

export interface PianoVoice {
  /** Have these keys' notes ready before they are played. */
  prepare: (midis: readonly number[]) => void
  /**
   * Strike a key: `velocity` 0–1, `when` on the audio clock, and `hold` seconds until it is
   * damped. A key whose note is not ready, with none near enough to stand in, is silent.
   */
  strike: (midi: number, velocity: number, when: number, hold: number) => void
  /** Damp everything now, the notes scheduled ahead included. */
  silence: () => void
  /** The audio clock, in seconds. */
  now: () => number
  close: () => void
}

interface Sounding {
  source: AudioBufferSourceNode
  gain: GainNode
}

/** How far a ready note may be re-pitched to stand in for a key that is not rendered yet. */
const BORROW_SEMITONES = 5
const DAMP_S = 0.09

/** A short room: decaying noise, a little duller towards its end. */
function room(context: AudioContext): AudioBuffer {
  const length = Math.floor(context.sampleRate * 1.5)
  const buffer = context.createBuffer(2, length, context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    let smooth = 0
    for (let i = 0; i < length; i++) {
      const t = i / context.sampleRate
      smooth += (0.5 - t * 0.2) * (Math.random() * 2 - 1 - smooth)
      data[i] = smooth * Math.exp(-t / 0.32)
    }
  }
  return buffer
}

/** The piano's voice, or null where the browser has no Web Audio or no workers. */
export function createPianoVoice(): PianoVoice | null {
  if (typeof AudioContext === 'undefined' || typeof Worker === 'undefined') return null
  const context = new AudioContext({ latencyHint: 'interactive' })
  const worker = new Worker(new URL('./piano-tone.worker.ts', import.meta.url), { type: 'module' })

  const out = context.createDynamicsCompressor()
  out.threshold.value = -14
  out.ratio.value = 3
  out.attack.value = 0.003
  out.release.value = 0.25
  out.connect(context.destination)
  const mix = context.createGain()
  mix.gain.value = 0.85
  mix.connect(out)
  const reverb = context.createConvolver()
  reverb.buffer = room(context)
  const wet = context.createGain()
  wet.gain.value = 0.18
  mix.connect(reverb).connect(wet).connect(out)

  const notes = new Map<number, AudioBuffer>()
  const asked = new Set<number>()
  const sounding = new Set<Sounding>()

  const ask = (midi: number) => {
    if (notes.has(midi) || asked.has(midi)) return
    asked.add(midi)
    const request: ToneRequest = { midi }
    worker.postMessage(request)
  }

  const start = (midi: number, from: number, velocity: number, when: number, hold: number) => {
    const buffer = notes.get(from)
    if (!buffer) return
    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = 2 ** ((midi - from) / 12)
    const tone = context.createBiquadFilter()
    tone.type = 'lowpass'
    tone.Q.value = 0.3
    tone.frequency.value = 700 + velocity * velocity * 14_000
    const gain = context.createGain()
    const register = Math.min(1, Math.max(0, (midi - 21) / 87))
    gain.gain.value = velocity ** 1.4 * (1.05 - 0.25 * register)
    source.connect(tone).connect(gain)
    if (typeof context.createStereoPanner === 'function') {
      const pan = context.createStereoPanner()
      pan.pan.value = (register - 0.45) * 0.7
      gain.connect(pan).connect(mix)
    } else {
      gain.connect(mix)
    }
    source.start(when)
    const voice = { source, gain }
    sounding.add(voice)
    source.onended = () => sounding.delete(voice)
    gain.gain.setTargetAtTime(0, when + hold, DAMP_S)
    source.stop(when + hold + DAMP_S * 8)
  }

  /** The rendered key nearest to `midi`, within reach of re-pitching. */
  const nearest = (midi: number) => {
    for (let away = 0; away <= BORROW_SEMITONES; away++) {
      if (notes.has(midi - away)) return midi - away
      if (notes.has(midi + away)) return midi + away
    }
    return undefined
  }

  worker.onmessage = (event: MessageEvent<ToneResponse>) => {
    const { midi, sampleRate, samples } = event.data
    const buffer = context.createBuffer(1, samples.length, sampleRate)
    buffer.copyToChannel(samples, 0)
    notes.set(midi, buffer)
    asked.delete(midi)
  }

  return {
    prepare: (midis) => {
      for (const midi of midis) ask(midi)
    },
    strike: (midi, velocity, when, hold) => {
      // Closing the piano while the context is still waking rejects the wake: nothing is left to play.
      if (context.state === 'suspended') context.resume().catch(() => undefined)
      const from = nearest(midi)
      if (from !== midi) ask(midi)
      if (from !== undefined) start(midi, from, velocity, when, hold)
    },
    silence: () => {
      for (const held of sounding) {
        held.gain.gain.cancelScheduledValues(context.currentTime)
        held.gain.gain.setTargetAtTime(0, context.currentTime, 0.03)
        held.source.stop(context.currentTime + 0.25)
      }
    },
    now: () => context.currentTime,
    close: () => {
      worker.terminate()
      void context.close()
    },
  }
}
