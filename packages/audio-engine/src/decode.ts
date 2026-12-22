// Stem decoding (docs/specs/11-audio-engine.md §4, 24-browser-compatibility.md §3). Both paths trim
// to the timeline length from stems.json, so encoder priming and padding never shift a stem
// against the others.
//
// openStem keeps the file in a stream Worker and decodes a chunk at a time, so playback holds a
// window instead of every stem whole (≈ 46 MB per 4 minutes of stem at 48 kHz).
import type { DecodeRequest, DecodeResponse } from './decode.worker.ts'
import { itunesGapless } from './gapless.ts'
import { chunkFrames, type StemLevels, type StemPcm, timelineFrames, toStemPcm } from './pcm.ts'
import type { StreamRequest, StreamResponse } from './stream.worker.ts'
import type { StemSource } from './streaming.ts'

export type DecodePath = 'webcodecs' | 'decodeAudioData'

export interface DecodeOptions {
  sampleRate: number
  // stems.json `duration_s`; omitted for a local file, whose own duration is used.
  durationSeconds?: number
  // Forces one path (tests, and the startup check of a codec).
  path?: DecodePath
}

export interface DecodedStem extends StemPcm {
  path: DecodePath
}

// A stem opened for streaming: its length, and its PCM a chunk at a time.
export interface StemStream extends StemSource {
  readonly path: DecodePath
  // The waveform. It takes a decode of the whole stem, so it is read only when asked for, between
  // the chunks playback needs.
  levels(): Promise<StemLevels>
  // Releases the file (and the Worker once it holds no other stem).
  close(): void
}

export class DecodeError extends Error {
  override name = 'DecodeError'
}

export function webCodecsAvailable(): boolean {
  return typeof AudioDecoder !== 'undefined' && typeof Worker !== 'undefined'
}

export async function decodeStem(bytes: ArrayBuffer, options: DecodeOptions): Promise<DecodedStem> {
  const { sampleRate, durationSeconds, path } = options
  if (path !== 'decodeAudioData' && (path === 'webcodecs' || webCodecsAvailable())) {
    const result = await decodeInWorker({ bytes: bytes.slice(0), sampleRate, durationSeconds })
    if (result.ok) {
      const { pcm, frames, peaks, rms } = result
      return { path: 'webcodecs', pcm, frames, peaks, rms }
    }
    if (path === 'webcodecs') throw new DecodeError(result.reason)
  }
  return {
    path: 'decodeAudioData',
    ...(await decodeWithAudioContext(bytes, sampleRate, durationSeconds)),
  }
}

// The stem's file goes to the stream Worker as a copy (`bytes` stays usable). Where the Worker
// can't decode it, the PCM stays on this thread: no memory saving, but the same engine path.
export async function openStem(bytes: ArrayBuffer, options: DecodeOptions): Promise<StemStream> {
  const { sampleRate, durationSeconds, path } = options
  if (path !== 'decodeAudioData' && (path === 'webcodecs' || webCodecsAvailable())) {
    try {
      return await pool.open(bytes.slice(0), sampleRate, durationSeconds)
    } catch (error) {
      if (path === 'webcodecs') throw new DecodeError(String(error))
    }
  }
  const stem = await decodeWithAudioContext(bytes, sampleRate, durationSeconds)
  const size = chunkFrames(sampleRate)
  return {
    path: 'decodeAudioData',
    frames: stem.frames,
    chunkFrames: size,
    levels: () => Promise.resolve({ peaks: stem.peaks, rms: stem.rms }),
    chunk: (index) => {
      const from = index * size * 2
      if (index < 0 || from >= stem.pcm.length) {
        return Promise.reject(new RangeError(`no chunk ${index}`))
      }
      return Promise.resolve(stem.pcm.slice(from, from + size * 2))
    },
    close: () => undefined,
  }
}

// Stream Workers, each holding some of the open stems; a Worker ends with its last stem. One per
// spare core, at most four: each Worker beyond that adds its heap for little speed.
const POOL_SIZE = Math.min(4, Math.max(1, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1))

interface PoolWorker {
  worker: Worker
  stems: number
  // Answers awaited, by stem id (`open`) or stem id and request number (`chunk`, `levels`).
  waiting: Map<string, (response: StreamResponse) => void>
}

class StreamPool {
  readonly #workers: PoolWorker[] = []
  #ids = 0

  open(
    bytes: ArrayBuffer,
    sampleRate: number,
    durationSeconds: number | undefined,
  ): Promise<StemStream> {
    const id = ++this.#ids
    const slot = this.#pick()
    slot.stems++
    const request = (message: StreamRequest, key: string, transfer: Transferable[] = []) =>
      new Promise<StreamResponse>((resolve) => {
        slot.waiting.set(key, resolve)
        slot.worker.postMessage(message, transfer)
      })
    let closed = false
    const close = () => {
      if (closed) return
      closed = true
      slot.worker.postMessage({ type: 'close', id } satisfies StreamRequest)
      if (--slot.stems === 0) {
        slot.worker.terminate()
        this.#workers.splice(this.#workers.indexOf(slot), 1)
      }
    }
    let requests = 0
    const ask = (message: { type: 'chunk'; index: number } | { type: 'levels' }) => {
      if (closed) return Promise.reject(new DecodeError('stem closed'))
      const number = ++requests
      return request({ ...message, id, request: number }, `${id}:${number}`)
    }
    const refused = (response: StreamResponse) =>
      new DecodeError(response.type === 'failed' ? response.reason : 'stream worker')
    return request({ type: 'open', id, bytes, sampleRate, durationSeconds }, `${id}`, [bytes]).then(
      (opened) => {
        if (opened.type !== 'opened') {
          close()
          throw refused(opened)
        }
        return {
          path: 'webcodecs',
          frames: opened.frames,
          chunkFrames: opened.chunkFrames,
          levels: async () => {
            const response = await ask({ type: 'levels' })
            if (response.type !== 'levels') throw refused(response)
            return { peaks: response.peaks, rms: response.rms }
          },
          chunk: async (index) => {
            const response = await ask({ type: 'chunk', index })
            if (response.type !== 'chunk') throw refused(response)
            return response.pcm
          },
          close,
        }
      },
    )
  }

  #pick(): PoolWorker {
    const idle = this.#workers.reduce<PoolWorker | undefined>(
      (best, slot) => (best && best.stems <= slot.stems ? best : slot),
      undefined,
    )
    if (idle && (idle.stems === 0 || this.#workers.length >= POOL_SIZE)) return idle
    const worker = new Worker(new URL('./stream.worker.ts', import.meta.url), { type: 'module' })
    const slot: PoolWorker = { worker, stems: 0, waiting: new Map() }
    worker.onmessage = (event: MessageEvent<StreamResponse>) => {
      const response = event.data
      const key =
        response.type === 'opened' || response.request === undefined
          ? `${response.id}`
          : `${response.id}:${response.request}`
      const resolve = slot.waiting.get(key)
      slot.waiting.delete(key)
      resolve?.(response)
    }
    worker.onerror = (event) => {
      event.preventDefault()
      // A Worker that fails (to load, say) answers everything it was asked with the failure.
      const reason = event.message || 'worker error'
      for (const [key, resolve] of slot.waiting) {
        resolve({ type: 'failed', id: Number(key.split(':')[0]), reason })
      }
      slot.waiting.clear()
    }
    this.#workers.push(slot)
    return slot
  }
}

const pool = new StreamPool()

function decodeInWorker(request: DecodeRequest): Promise<DecodeResponse> {
  const worker = new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' })
  return new Promise<DecodeResponse>((resolve) => {
    worker.onmessage = (event: MessageEvent<DecodeResponse>) => resolve(event.data)
    worker.onerror = (event) => resolve({ ok: false, reason: event.message || 'worker error' })
    worker.postMessage(request, [request.bytes])
  }).finally(() => worker.terminate())
}

async function decodeWithAudioContext(
  bytes: ArrayBuffer,
  sampleRate: number,
  durationSeconds: number | undefined,
): Promise<StemPcm> {
  let buffer: AudioBuffer
  try {
    // decodeAudioData detaches its argument, so it gets a copy.
    buffer = await new OfflineAudioContext(2, 1, sampleRate).decodeAudioData(bytes.slice(0))
  } catch (error) {
    throw new DecodeError(String(error))
  }
  const frames =
    durationSeconds === undefined ? buffer.length : timelineFrames(durationSeconds, sampleRate)
  const skip = durationSeconds === undefined ? 0 : keptPriming(bytes, buffer.length, frames)
  const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) =>
    buffer.getChannelData(c).subarray(skip),
  )
  return toStemPcm(channels, frames)
}

// Chromium and WebKit apply an AudioToolbox file's iTunes gapless record; Firefox decodes every
// frame, priming included. When the decode is longer than the timeline by at least the priming,
// the priming (at the context rate) is still at the start.
function keptPriming(bytes: ArrayBuffer, decoded: number, frames: number): number {
  const gapless = itunesGapless(new Uint8Array(bytes))
  if (!gapless) return 0
  const priming = Math.round((gapless.priming * frames) / gapless.length)
  return decoded - frames >= priming ? priming : 0
}
