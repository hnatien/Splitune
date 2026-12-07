// Streamed stems (docs/specs/11-audio-engine.md §4): the main thread decides which chunks of
// each stem the worklet holds — a window ahead of the playhead that follows loop wraps, a little
// behind it, the region a seek is going to and the last loop — asks the stem's source for the
// missing ones and frees the rest. The worklet never plays a chunk it doesn't have: it waits
// (transport 'waiting') until the chunk arrives, so a slow decode delays sound but never
// misplaces it.
import type { Command } from './protocol.ts'

// Decoded PCM of one stem, a chunk at a time (decode.ts `openStem`).
export interface StemSource {
  readonly frames: number
  readonly chunkFrames: number
  // Interleaved stereo Int16 of frames index × chunkFrames onwards (the last chunk is shorter).
  chunk(index: number): Promise<Int16Array>
}

export interface Span {
  start: number
  end: number
}

export interface PlanInput {
  chunkFrames: number
  // Longest stem, in frames.
  duration: number
  // Positions playback is at or about to be at, most urgent first (a seek target, then the heard
  // position).
  anchors: readonly number[]
  loop: Span | null
  // Kept resident however far the playhead is (the last loop, for a loop with a rest between
  // passes, which seeks back to its start).
  pinned: Span | null
  // Frames before the loop start that the seam crossfades in.
  crossfade: number
  // Frames after the loop end, read at once if the loop is cleared there.
  exit: number
  ahead: number
  behind: number
  // Most chunks per stem.
  limit: number
}

// The chunks to hold, most urgent first: for each anchor the frames playback reads next (wrapping
// at the loop end like the DSP, which wraps whenever the read position reaches it), then the
// frames after the loop end, the pinned loop, and the frames just behind each anchor.
export function planChunks(input: PlanInput): number[] {
  const { chunkFrames, duration, loop, crossfade } = input
  const chunks: number[] = []
  const seen = new Set<number>()
  const add = (from: number, to: number) => {
    const lo = Math.max(0, from)
    const hi = Math.min(duration, to)
    if (lo >= hi) return
    for (let chunk = Math.floor(lo / chunkFrames); chunk * chunkFrames < hi; chunk++) {
      if (seen.has(chunk)) continue
      seen.add(chunk)
      chunks.push(chunk)
    }
  }
  for (const anchor of input.anchors) {
    // Whole frames: the heard position is fractional, and a fractional walk can be left with a
    // remainder too small to move the position, which would never end.
    let position = Math.floor(anchor)
    let left = Math.ceil(input.ahead)
    while (left > 0) {
      if (loop && position === loop.end) position = loop.start
      const wraps = loop !== null && position < loop.end
      if (!wraps && position >= duration) break
      const end = wraps ? Math.min(loop.end, position + left) : Math.min(duration, position + left)
      add(position, end)
      if (wraps && end === loop.end) add(loop.start - crossfade, loop.start)
      left -= end - position
      position = end
    }
  }
  if (loop) add(loop.end, loop.end + input.exit)
  if (input.pinned) add(input.pinned.start - crossfade, input.pinned.end)
  for (const anchor of input.anchors) add(anchor - input.behind, anchor)
  return chunks.slice(0, input.limit)
}

const AHEAD_SECONDS = 8
const BEHIND_SECONDS = 2
const EXIT_SECONDS = 1
// The longest loop kept resident once the playhead leaves it.
const PIN_SECONDS = 30
const MAX_CHUNKS_SECONDS = 80
const CROSSFADE_SECONDS = 0.008 // the DSP's seam crossfade (audio-dsp engine.cpp kLoopCrossfade)
// Attempts at a chunk before it is replaced by silence, so playback can't wait forever.
const ATTEMPTS = 3

interface Stream {
  source: StemSource
  // Chunks the worklet holds.
  resident: Set<number>
  // The chunk being decoded (one at a time per stem, so a seek's chunks come next).
  pending: number | null
  failures: Map<number, number>
}

export class Streamer {
  readonly #send: (command: Command, transfer?: Transferable[]) => void
  readonly #error: (message: string) => void
  readonly #sampleRate: number
  readonly #streams = new Map<number, Stream>()
  #heard = 0
  #target: number | null = null
  #loop: Span | null = null
  #pinned: Span | null = null
  #wanted = new Set<number>()
  #order: number[] = []

  constructor(
    sampleRate: number,
    send: (command: Command, transfer?: Transferable[]) => void,
    error: (message: string) => void,
  ) {
    this.#sampleRate = sampleRate
    this.#send = send
    this.#error = error
  }

  // The worklet has declared the stem (`stream` command acknowledged): start feeding it.
  add(stem: number, source: StemSource): void {
    this.#streams.set(stem, { source, resident: new Set(), pending: null, failures: new Map() })
    this.#update()
  }

  // The slot was cleared or replaced by a whole stem; a chunk still decoding for it is dropped.
  remove(stem: number): void {
    this.#streams.delete(stem)
  }

  get streaming(): boolean {
    return this.#streams.size > 0
  }

  // Chunks the worklet holds per stem (diagnostics, tests).
  resident(stem: number): number[] {
    return [...(this.#streams.get(stem)?.resident ?? [])].sort((a, b) => a - b)
  }

  setLoop(loop: Span | null): void {
    this.#loop = loop
    if (loop && loop.end - loop.start <= PIN_SECONDS * this.#sampleRate) this.#pinned = loop
    this.#update()
  }

  seek(position: number): void {
    this.#target = position
    this.#update()
  }

  // A position report: the heard position, or the start position while not playing.
  report(heard: number): void {
    this.#heard = heard
    // The worklet has taken the seek once it reports a position near the target.
    if (this.#target !== null && Math.abs(heard - this.#target) < this.#sampleRate) {
      this.#target = null
    }
    this.#update()
  }

  // The worklet couldn't store a chunk (out of memory): it may be asked for again.
  failed(stem: number, index: number): void {
    this.#streams.get(stem)?.resident.delete(index)
    this.#error(`stem ${stem}: chunk ${index} did not fit in memory`)
  }

  dispose(): void {
    this.#streams.clear()
  }

  #update(): void {
    if (this.#streams.size === 0) return
    let chunkFrames = 0
    let duration = 0
    for (const { source } of this.#streams.values()) {
      chunkFrames = source.chunkFrames
      duration = Math.max(duration, source.frames)
    }
    const sr = this.#sampleRate
    this.#order = planChunks({
      chunkFrames,
      duration,
      anchors: this.#target === null ? [this.#heard] : [this.#target, this.#heard],
      loop: this.#loop,
      pinned: this.#pinned,
      crossfade: Math.ceil(CROSSFADE_SECONDS * sr),
      exit: EXIT_SECONDS * sr,
      ahead: AHEAD_SECONDS * sr,
      behind: BEHIND_SECONDS * sr,
      limit: Math.ceil((MAX_CHUNKS_SECONDS * sr) / chunkFrames),
    })
    this.#wanted = new Set(this.#order)
    for (const [stem, stream] of this.#streams) {
      for (const index of stream.resident) {
        if (this.#wanted.has(index)) continue
        stream.resident.delete(index)
        this.#send({ type: 'evict', stem, index })
      }
      this.#fetch(stem, stream)
    }
  }

  #fetch(stem: number, stream: Stream): void {
    if (stream.pending !== null) return
    const chunks = Math.ceil(stream.source.frames / stream.source.chunkFrames)
    const index = this.#order.find((chunk) => chunk < chunks && !stream.resident.has(chunk))
    if (index === undefined) return
    stream.pending = index
    stream.source.chunk(index).then(
      (pcm) => this.#arrived(stem, stream, index, pcm),
      (error: unknown) => this.#arrived(stem, stream, index, null, String(error)),
    )
  }

  #arrived(stem: number, stream: Stream, index: number, pcm: Int16Array | null, reason = '') {
    stream.pending = null
    if (this.#streams.get(stem) !== stream) return
    if (pcm === null) {
      const failures = (stream.failures.get(index) ?? 0) + 1
      stream.failures.set(index, failures)
      if (failures < ATTEMPTS) {
        this.#fetch(stem, stream)
        return
      }
      // Silence in place of audio that won't decode, rather than waiting for it forever.
      this.#error(`stem ${stem}: chunk ${index} failed to decode (${reason})`)
      const { chunkFrames, frames } = stream.source
      pcm = new Int16Array(Math.min(chunkFrames, frames - index * chunkFrames) * 2)
    }
    if (this.#wanted.has(index)) {
      stream.resident.add(index)
      this.#send({ type: 'chunk', stem, index, pcm }, [pcm.buffer])
    }
    this.#fetch(stem, stream)
  }
}
