import { RENDER_RATE, renderPianoNote } from './piano-tone'

// Renders a key's note off the main thread (piano-tone.ts) and hands the samples back.
export interface ToneRequest {
  midi: number
}
export interface ToneResponse {
  midi: number
  sampleRate: number
  samples: Float32Array<ArrayBuffer>
}

self.onmessage = (event: MessageEvent<ToneRequest>) => {
  const samples = renderPianoNote(event.data.midi)
  const response: ToneResponse = { midi: event.data.midi, sampleRate: RENDER_RATE, samples }
  self.postMessage(response, { transfer: [samples.buffer] })
}
