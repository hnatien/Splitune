// The press that starts the example song (27 §3.3) is a user gesture, and browsers only let a page
// start sound from one (iOS unlocks audio there). So the press opens an AudioContext at once and
// the practice screen that follows plays into it: the first loop starts on its own, one action
// from the press. Kept apart from the engine so every public page can link to the example without
// loading it.

/** The engine's rate (`CONTEXT_SAMPLE_RATE` in @splitune/audio-engine; audio-unlock.test.ts). */
export const UNLOCK_SAMPLE_RATE = 48_000
/** An unclaimed context closes after this: the press led nowhere that plays. */
const UNCLAIMED_MS = 60_000

let primed: AudioContext | null = null
let expiry: ReturnType<typeof setTimeout> | undefined

/** Call inside the gesture's handler: opens (or wakes) the context the next practice screen uses. */
export function primeAudio(): void {
  if (typeof AudioContext !== 'function') return
  if (!primed || primed.state === 'closed') {
    try {
      primed = new AudioContext({ latencyHint: 'interactive', sampleRate: UNLOCK_SAMPLE_RATE })
    } catch {
      // No audio output, or the rate refused: the practice screen asks for Play instead.
      primed = null
      return
    }
  }
  primed.resume().catch(() => undefined)
  clearTimeout(expiry)
  expiry = setTimeout(() => {
    void takePrimedAudio()
      ?.close()
      .catch(() => undefined)
  }, UNCLAIMED_MS)
}

/**
 * The gesture's context, handed over once (the practice audio owns it from then on); null when
 * no press opened one.
 */
export function takePrimedAudio(): AudioContext | null {
  const context = primed
  primed = null
  clearTimeout(expiry)
  return context
}
