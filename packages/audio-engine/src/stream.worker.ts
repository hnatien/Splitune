// Stream Worker: holds stem files (compressed, a few MB each) and decodes them a chunk at a time
// (docs/specs/11-audio-engine.md §4). A codec that can't be decoded from the middle (track.ts
// `seekable`) is decoded whole at once and its PCM kept here. Requests run one at a time; reading a
// stem's levels takes the whole file, so it goes on only while nothing else is asked.
import { chunkFrames, LevelMeter } from './pcm.ts'
import { decodeFrames, openTrack, type StemTrack } from './track.ts'

interface Stem {
  track: StemTrack
  // The whole PCM of a stem that isn't seekable.
  pcm: Int16Array | null
}

// A levels request and how far its pass over the stem has come.
interface LevelsJob {
  id: number
  request: number
  meter: LevelMeter | null
  next: number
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
  | { type: 'levels'; id: number; request: number }
  | { type: 'close'; id: number }

export type StreamResponse =
  | { type: 'opened'; id: number; frames: number; chunkFrames: number }
  | { type: 'levels'; id: number; request: number; peaks: Float32Array; rms: Float32Array }
  | { type: 'chunk'; id: number; request: number; pcm: Int16Array }
  | { type: 'failed'; id: number; request?: number; reason: string }

const stems = new Map<number, Stem>()
const urgent: Exclude<StreamRequest, { type: 'levels' }>[] = []
const reading: LevelsJob[] = []
let running = false

async function chunkOf({ track, pcm }: Stem, index: number): Promise<Int16Array> {
  const size = chunkFrames(track.sampleRate)
  const from = index * size
  if (index < 0 || from >= track.frames) throw new RangeError(`no chunk ${index}`)
  const frames = Math.min(size, track.frames - from)
  return pcm ? pcm.slice(from * 2, (from + frames) * 2) : decodeFrames(track, from, frames)
}

async function handle(request: (typeof urgent)[number]): Promise<void> {
  switch (request.type) {
    case 'open': {
      const track = await openTrack(request.bytes, request.sampleRate, request.durationSeconds)
      const stem: Stem = {
        track,
        pcm: track.seekable ? null : await decodeFrames(track, 0, track.frames),
      }
      // A file that opens but won't decode fails here, where openStem still has its fallback.
      if (track.frames > 0) await chunkOf(stem, 0)
      stems.set(request.id, stem)
      const response: StreamResponse = {
        type: 'opened',
        id: request.id,
        frames: track.frames,
        chunkFrames: chunkFrames(track.sampleRate),
      }
      self.postMessage(response)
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

// One chunk of the pass; true once the levels are sent.
async function readOn(job: LevelsJob): Promise<boolean> {
  const stem = stems.get(job.id)
  if (!stem) throw new Error(`stem ${job.id} is not open`)
  const { frames, sampleRate } = stem.track
  const size = chunkFrames(sampleRate)
  job.meter ??= new LevelMeter(frames)
  if (job.next * size < frames) {
    job.meter.add(job.next * size, await chunkOf(stem, job.next))
    job.next++
    return false
  }
  const { peaks, rms } = job.meter.levels()
  const response: StreamResponse = {
    type: 'levels',
    id: job.id,
    request: job.request,
    peaks,
    rms,
  }
  self.postMessage(response, { transfer: [peaks.buffer, rms.buffer] })
  return true
}

function fail(id: number, request: number | undefined, error: unknown): void {
  const response: StreamResponse = {
    type: 'failed',
    id,
    ...(request === undefined ? {} : { request }),
    reason: String(error),
  }
  self.postMessage(response)
}

async function run(): Promise<void> {
  if (running) return
  running = true
  for (;;) {
    const request = urgent.shift()
    if (request) {
      await handle(request).catch((error: unknown) =>
        fail(request.id, request.type === 'chunk' ? request.request : undefined, error),
      )
      continue
    }
    const job = reading[0]
    if (!job) break
    const done = await readOn(job).catch((error: unknown) => {
      fail(job.id, job.request, error)
      return true
    })
    if (done) reading.shift()
  }
  running = false
}

self.onmessage = (event: MessageEvent<StreamRequest>) => {
  const request = event.data
  if (request.type === 'levels') {
    reading.push({ id: request.id, request: request.request, meter: null, next: 0 })
  } else {
    urgent.push(request)
  }
  void run()
}
