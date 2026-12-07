// Decoded channels → the engine's stem format: interleaved stereo Int16 at the context rate,
// exactly `frames` long (docs/specs/11-audio-engine.md §4), plus waveform levels. The engine
// holds a stem in CHUNK_SECONDS chunks, so a streamed stem keeps only a window in memory.

export const PEAK_BLOCK = 512
// Whole seconds, so a chunk starts on a whole source frame at any integer source rate and the
// resampled chunks are exactly the frames of the resampled whole (decode.worker.ts).
export const CHUNK_SECONDS = 2

export interface StemLevels {
  // Min/max pairs of the mono mix per PEAK_BLOCK frames, for the timeline.
  peaks: Float32Array
  // RMS of the mono mix per PEAK_BLOCK frames.
  rms: Float32Array
}

export interface StemPcm extends StemLevels {
  // Interleaved stereo Int16 (≈ 42 MB for 4 minutes at 48 kHz).
  pcm: Int16Array
  frames: number
}

// Frames on the decoded-PCM timeline for a duration (stems.json `duration_s`).
export function timelineFrames(durationSeconds: number, sampleRate: number): number {
  return Math.round(durationSeconds * sampleRate)
}

export function chunkFrames(sampleRate: number): number {
  return CHUNK_SECONDS * sampleRate
}

// Mono is duplicated, extra channels are dropped; frames `from`…`from + frames` of the channels
// are taken, and frames past their end are silence.
export function interleave(channels: Float32Array[], frames: number, from = 0): Int16Array {
  const left = channels[0] ?? new Float32Array(0)
  const right = channels[1] ?? left
  const pcm = new Int16Array(frames * 2)
  const available = Math.max(0, Math.min(frames, left.length - from, right.length - from))
  for (let i = 0; i < available; i++) {
    pcm[2 * i] = toInt16(left[from + i] as number)
    pcm[2 * i + 1] = toInt16(right[from + i] as number)
  }
  return pcm
}

// Peaks and RMS of the mono mix per PEAK_BLOCK, accumulated a piece of PCM at a time.
export class LevelMeter {
  readonly #peaks: Float32Array
  readonly #sums: Float64Array
  readonly #frames: number

  constructor(frames: number) {
    this.#frames = frames
    const blocks = Math.ceil(frames / PEAK_BLOCK)
    this.#peaks = new Float32Array(blocks * 2)
    this.#sums = new Float64Array(blocks)
  }

  // Interleaved stereo Int16 placed at timeline frame `start`.
  add(start: number, pcm: Int16Array): void {
    const peaks = this.#peaks
    const sums = this.#sums
    const frames = Math.min(pcm.length >> 1, this.#frames - start)
    for (let i = 0; i < frames; i++) {
      const block = Math.floor((start + i) / PEAK_BLOCK)
      const mono = ((pcm[2 * i] as number) + (pcm[2 * i + 1] as number)) / 65536
      if (mono < (peaks[2 * block] as number)) peaks[2 * block] = mono
      if (mono > (peaks[2 * block + 1] as number)) peaks[2 * block + 1] = mono
      sums[block] = (sums[block] as number) + mono * mono
    }
  }

  levels(): StemLevels {
    const rms = new Float32Array(this.#sums.length)
    for (let block = 0; block < rms.length; block++) {
      const length = Math.min(PEAK_BLOCK, this.#frames - block * PEAK_BLOCK)
      rms[block] = Math.sqrt((this.#sums[block] as number) / Math.max(1, length))
    }
    return { peaks: this.#peaks, rms }
  }
}

// The decoder's end padding is trimmed and a short decode is padded with silence so every stem
// has the same length.
export function toStemPcm(channels: Float32Array[], frames: number): StemPcm {
  const pcm = interleave(channels, frames)
  const meter = new LevelMeter(frames)
  meter.add(0, pcm)
  return { pcm, frames, ...meter.levels() }
}

function toInt16(sample: number): number {
  if (Number.isNaN(sample)) return 0
  if (sample <= -1) return -32768
  if (sample >= 1) return 32767
  return Math.round(sample < 0 ? sample * 32768 : sample * 32767)
}
