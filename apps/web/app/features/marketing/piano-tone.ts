// The hero piano's tone (hero-piano.tsx), made here instead of downloaded: the page ships no audio
// file and fetches none (27 §3.1). A note is modelled the way a struck string sounds. Its partials
// are stretched sharp of the harmonic series (a stiff string's are), the hammer leaves out the
// partials that have a node where it strikes, the high ones die away first, each has a quick decay
// and a slow one under it, and two or three strings a hair apart beat against each other. A short
// knock of the hammer starts it. Pure arithmetic, so the same key always gives the same samples;
// piano-tone.worker.ts runs it off the main thread and piano-voice.ts plays the result.

/** Rendered below the output rate: nothing in the model is above 14 kHz. */
export const RENDER_RATE = 32_000

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** How long a key's note is rendered for: the bass rings longest. */
export const noteSeconds = (midi: number) => clamp(5.5 - (midi - 21) * 0.048, 1.4, 5.5)

export const noteHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** A repeatable random source, so a key's phases and knock are the same every time. */
function seeded(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return state / 2 ** 32
  }
}

const MAX_PARTIALS = 44
/** The hammer strikes about an eighth of the way along the string. */
const STRIKE = 1 / 7.4
/** Felt is soft: it rolls the partials off above this. */
const HAMMER_HZ = 4200

/** One key's note at forte, mono, peaking at 0.9. */
export function renderPianoNote(midi: number, sampleRate = RENDER_RATE): Float32Array<ArrayBuffer> {
  const f0 = noteHz(midi)
  const length = Math.floor(noteSeconds(midi) * sampleRate)
  const out = new Float32Array(length)
  const random = seeded(midi * 7919)
  const register = clamp((midi - 21) / 87, 0, 1)
  // Stiffness grows up the keyboard; one string in the low bass, two above it, three from D3.
  const stiffness = 0.00005 * 2 ** Math.max(0, (midi - 36) / 12)
  const strings = midi < 36 ? 1 : midi < 50 ? 2 : 3
  const slow = 4.2 * 2 ** (-(midi - 21) / 24)
  const ceiling = Math.min(sampleRate * 0.45, 14_000)

  for (let n = 1; n <= MAX_PARTIALS; n++) {
    const hz = n * f0 * Math.sqrt(1 + stiffness * n * n)
    if (hz > ceiling) break
    const level = (Math.abs(Math.sin(n * Math.PI * STRIKE)) / n ** 0.85) * Math.exp(-hz / HAMMER_HZ)
    if (level < 0.0005) continue
    const decay = slow / (1 + 0.28 * (n - 1))
    for (let string = 0; string < strings; string++) {
      const cents = (string - (strings - 1) / 2) * 0.9 + (random() - 0.5) * 0.3
      const step = (2 * Math.PI * hz * 2 ** (cents / 1200)) / sampleRate
      const phase = random() * 2 * Math.PI
      const turn = 2 * Math.cos(step)
      let previous = Math.sin(phase - step)
      let before = Math.sin(phase - 2 * step)
      // The quick decay and the slow one under it, each a little different per string.
      const spread = 1 + (random() - 0.5) * 0.2
      let quick = (0.7 * level) / strings
      let lasting = (0.3 * level) / strings
      const quickRate = Math.exp(-1 / (decay * 0.45 * spread * sampleRate))
      const lastingRate = Math.exp(-1 / (decay * 1.9 * spread * sampleRate))
      // Nothing is left of a partial after nine of its slow time constants.
      const end = Math.min(length, Math.ceil(decay * 1.9 * spread * 9.2 * sampleRate))
      for (let i = 0; i < end; i++) {
        const sample = turn * previous - before
        before = previous
        previous = sample
        out[i] = (out[i] as number) + (quick + lasting) * sample
        quick *= quickRate
        lasting *= lastingRate
      }
    }
  }

  let peak = 0
  for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(out[i] as number))
  if (peak === 0) return out

  // The hammer's contact rounds the first milliseconds; its knock and the thump of the key on
  // its bed start the note.
  const contact = (0.0008 + 0.0022 * (1 - register)) * sampleRate
  const knock = Math.floor(0.04 * sampleRate)
  const thumpStep = (2 * Math.PI * (70 + register * 120)) / sampleRate
  let noise = 0
  for (let i = 0; i < length; i++) {
    let sample = (out[i] as number) * (1 - Math.exp(-i / contact))
    if (i < knock) {
      noise += 0.25 * (random() * 2 - 1 - noise)
      sample += peak * 0.1 * noise * Math.exp(-i / (0.006 * sampleRate))
      sample += peak * 0.05 * Math.sin(thumpStep * i) * Math.exp(-i / (0.02 * sampleRate))
    }
    out[i] = sample
  }

  // The last 60 ms run out to silence, then the whole note is brought to its level.
  const tail = Math.floor(0.06 * sampleRate)
  peak = 0
  for (let i = 0; i < length; i++) {
    if (i >= length - tail) out[i] = ((out[i] as number) * (length - i)) / tail
    peak = Math.max(peak, Math.abs(out[i] as number))
  }
  const gain = 0.9 / peak
  for (let i = 0; i < length; i++) out[i] = (out[i] as number) * gain
  return out
}
