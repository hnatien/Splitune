import type { Tone } from './band'
import { renderTone } from './tones'

// Renders the band's sounds off the main thread (tones.ts), in the order they are asked for.

export interface ToneReply {
  tone: Tone
  samples: Float32Array<ArrayBuffer>
}

self.onmessage = (event: MessageEvent<readonly Tone[]>) => {
  for (const tone of event.data) {
    const reply: ToneReply = { tone, samples: renderTone(tone) }
    self.postMessage(reply, { transfer: [reply.samples.buffer] })
  }
}
