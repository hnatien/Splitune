// Decode Worker for a whole stem (decodeStem): the file decoded and resampled at once
// (track.ts), converted to stem PCM.
import { LevelMeter, type StemPcm } from './pcm.ts'
import { decodeFrames, openTrack } from './track.ts'

export interface DecodeRequest {
  bytes: ArrayBuffer
  sampleRate: number
  durationSeconds: number | undefined
}

export type DecodeResponse = ({ ok: true } & StemPcm) | { ok: false; reason: string }

async function decode({ bytes, sampleRate, durationSeconds }: DecodeRequest): Promise<StemPcm> {
  const track = await openTrack(bytes, sampleRate, durationSeconds)
  try {
    const pcm = await decodeFrames(track, 0, track.frames)
    const meter = new LevelMeter(track.frames)
    meter.add(0, pcm)
    return { pcm, frames: track.frames, ...meter.levels() }
  } finally {
    track.input.dispose()
  }
}

self.onmessage = async (event: MessageEvent<DecodeRequest>) => {
  try {
    const stem = await decode(event.data)
    const response: DecodeResponse = { ok: true, ...stem }
    self.postMessage(response, {
      transfer: [stem.pcm.buffer, stem.peaks.buffer, stem.rms.buffer],
    })
  } catch (error) {
    const response: DecodeResponse = { ok: false, reason: String(error) }
    self.postMessage(response)
  }
}
