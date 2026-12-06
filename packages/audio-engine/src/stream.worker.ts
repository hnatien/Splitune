// Stream Worker: holds stem files (compressed, a few MB each) and decodes them a chunk at a time
// for streamed playback (docs/specs/11-audio-engine.md §4). Opening a stem decodes it once, chunk
// by chunk, for its waveform levels; after that each chunk is decoded when the engine asks for
// it. A codec that can't be decoded from the middle (track.ts `seekable`) is decoded whole at
// once and its PCM kept here instead. Requests run one at a time in arrival order.
import { chunkFrames, LevelMeter } from './pcm.ts'
import { decodeFrames, openTrack, type StemTrack } from './track.ts'

interface Stem {
  track: StemTrack
  // The whole PCM of a stem that isn't seekable.
  pcm: Int16Array | null
}

export type StreamRequest =
  | {
      type: 'open'
      id: number
      bytes: ArrayBuffer
      sampleRate: number
      durationSeconds: number | undefined
    }
  | { type: 'chunk'; id: number; request: number; index: number }
  | { type: 'close'; id: number }

export type StreamResponse =
  | {
      type: 'opened'
      id: number
      frames: number
      chunkFrames: number
      peaks: Float32Array
      rms: Float32Array
    }
  | { type: 'chunk'; id: number; request: number; pcm: Int16Array }
  | { type: 'failed'; id: number; request?: number; reason: string }

const stems = new Map<number, Stem>()
let queue: Promise<void> = Promise.resolve()

async function chunkOf({ track, pcm }: Stem, index: number): Promise<Int16Array> {
  const size = chunkFrames(track.sampleRate)
  const from = index * size
  if (index < 0 || from >= track.frames) throw new RangeError(`no chunk ${index}`)
  const frames = Math.min(size, track.frames - from)
  return pcm ? pcm.slice(from * 2, (from + frames) * 2) : decodeFrames(track, from, frames)
}

async function handle(request: StreamRequest): Promise<void> {
  switch (request.type) {
    case 'open': {
      const track = await openTrack(request.bytes, request.sampleRate, request.durationSeconds)
      const stem: Stem = {
        track,
        pcm: track.seekable ? null : await decodeFrames(track, 0, track.frames),
      }
      const meter = new LevelMeter(track.frames)
      if (stem.pcm) {
        meter.add(0, stem.pcm)
      } else {
        const size = chunkFrames(track.sampleRate)
        for (let index = 0; index * size < track.frames; index++) {
          meter.add(index * size, await chunkOf(stem, index))
        }
      }
      stems.set(request.id, stem)
      const { peaks, rms } = meter.levels()
      const response: StreamResponse = {
        type: 'opened',
        id: request.id,
        frames: track.frames,
        chunkFrames: chunkFrames(track.sampleRate),
        peaks,
        rms,
      }
      self.postMessage(response, { transfer: [peaks.buffer, rms.buffer] })
      return
    }
    case 'chunk': {
      const stem = stems.get(request.id)
      if (!stem) throw new Error(`stem ${request.id} is not open`)
      const pcm = await chunkOf(stem, request.index)
      const response: StreamResponse = {
        type: 'chunk',
        id: request.id,
        request: request.request,
        pcm,
      }
      self.postMessage(response, { transfer: [pcm.buffer] })
      return
    }
    case 'close':
      stems.get(request.id)?.track.input.dispose()
      stems.delete(request.id)
      return
  }
}

self.onmessage = (event: MessageEvent<StreamRequest>) => {
  const request = event.data
  queue = queue.then(() =>
    handle(request).catch((error: unknown) => {
      const response: StreamResponse = {
        type: 'failed',
        id: request.id,
        ...(request.type === 'chunk' ? { request: request.request } : {}),
        reason: String(error),
      }
      self.postMessage(response)
    }),
  )
}
