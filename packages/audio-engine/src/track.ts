// WebCodecs decoding of a stem file for the decode Workers: Mediabunny demux + AudioDecoder,
// samples placed on the timeline by timestamp, resampled to the AudioContext rate
// (docs/specs/11-audio-engine.md §4). AAC priming: FFmpeg's encoder writes an MP4 edit list,
// which Mediabunny applies (the priming gets negative timestamps); AudioToolbox, which encodes
// stems on the Mac worker, writes only the iTunes gapless record, applied here.
//
// A chunk is decoded from a little before it (the decoder's pre-roll) to a little after it and
// resampled from a margin on both sides, so its frames are the very frames of the whole stem
// decoded and resampled at once: chunks join without a seam. That holds for AAC-LC (the stems'
// format; tested for FFmpeg and AudioToolbox encodes). Opus decoded from the middle of a stream
// lands 48 frames late in Chromium, so other codecs are decoded from the start (`seekable`).
import { ALL_FORMATS, AudioSampleSink, BufferSource, Input, type InputAudioTrack } from 'mediabunny'
import { itunesGapless } from './gapless.ts'
import { interleave, timelineFrames } from './pcm.ts'
import { resample, resampledLength } from './resample.ts'

// Decoding starts this long before the frames wanted (AAC needs the frame before, for its
// overlap-add) and runs this long after them: Mediabunny stops feeding the decoder a variable
// number of packets past the end of a range before flushing it, which changes the last frames.
const PRE_ROLL_SECONDS = 0.12
const POST_ROLL_SECONDS = 0.1
const SEEKABLE_CODECS = new Set(['mp4a.40.2'])
// A stream Worker decodes hundreds of chunks, and typed arrays this large are freed only by a
// full GC, so fresh ones per chunk pile up to hundreds of MB first: chunk-sized buffers are reused.
const REUSE_LIMIT = 4 * 48000

const buffers = new Map<string, Float32Array>()
function buffer(key: string, length: number): Float32Array {
  if (length > REUSE_LIMIT) return new Float32Array(length)
  let reused = buffers.get(key)
  if (!reused || reused.length < length) {
    reused = new Float32Array(REUSE_LIMIT)
    buffers.set(key, reused)
  }
  return reused.subarray(0, length).fill(0)
}
// Source frames of context on each side of a resampled chunk; at least the resampler's filter
// half-width (17 taps at 44.1 → 48 kHz).
const RESAMPLE_MARGIN = 64

export interface StemTrack {
  input: Input
  track: InputAudioTrack
  sourceRate: number
  sampleRate: number
  channels: number
  // Whether a range decodes to the same frames as the whole file (decodeFrames from anywhere).
  seekable: boolean
  // Frames of the iTunes priming still at the start of the decode (no edit list).
  priming: number
  firstTimestamp: number
  // Timeline length at the source rate and at the context rate.
  sourceFrames: number
  frames: number
}

export async function openTrack(
  bytes: ArrayBuffer,
  sampleRate: number,
  durationSeconds: number | undefined,
): Promise<StemTrack> {
  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryAudioTrack()
    if (!track) throw new Error('no audio track')
    if (!(await track.canDecode())) throw new Error(`cannot decode ${track.codec ?? 'unknown'}`)
    const sourceRate = track.sampleRate
    const seconds = durationSeconds ?? (await track.computeDuration())
    const firstTimestamp = await track.getFirstTimestamp()
    const editListApplied = firstTimestamp < 0
    return {
      input,
      track,
      sourceRate,
      sampleRate,
      channels: Math.max(1, Math.min(2, track.numberOfChannels)),
      seekable: SEEKABLE_CODECS.has((await track.getCodecParameterString()) ?? ''),
      priming: editListApplied ? 0 : (itunesGapless(new Uint8Array(bytes))?.priming ?? 0),
      firstTimestamp,
      sourceFrames: timelineFrames(seconds, sourceRate),
      frames: timelineFrames(seconds, sampleRate),
    }
  } catch (error) {
    input.dispose()
    throw error
  }
}

// Source frames [from, to) of the timeline at the file's rate, one plane per channel; silence
// before the start and past the timeline's end. A chunk's planes are reused by the next call.
export async function decodeSource(
  t: StemTrack,
  from: number,
  to: number,
): Promise<Float32Array[]> {
  const planes = Array.from({ length: t.channels }, (_, c) => buffer(`plane${c}`, to - from))
  const lo = Math.max(from, 0)
  const hi = Math.min(to, t.sourceFrames)
  if (lo >= hi) return planes
  const start = Math.max(
    t.firstTimestamp,
    (lo - Math.round(PRE_ROLL_SECONDS * t.sourceRate) + t.priming) / t.sourceRate,
  )
  const end = (hi + t.priming) / t.sourceRate + POST_ROLL_SECONDS
  for await (const sample of new AudioSampleSink(t.track).samples(start, end)) {
    const at = Math.round(sample.timestamp * t.sourceRate) - t.priming
    for (let c = 0; c < Math.min(t.channels, sample.numberOfChannels); c++) {
      const data = buffer('sample', sample.numberOfFrames)
      sample.copyTo(data, { planeIndex: c, format: 'f32-planar' })
      const first = Math.max(0, lo - at)
      const last = Math.min(data.length, hi - at)
      if (last > first) planes[c]?.set(data.subarray(first, last), at + first - from)
    }
    sample.close()
  }
  return planes
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

// Frames [from, from + frames) of the timeline at the context rate as interleaved stereo Int16.
// `from` must sit on a whole source frame (from × sourceRate / sampleRate an integer), which a
// chunk start (whole seconds) always does.
export async function decodeFrames(
  t: StemTrack,
  from: number,
  frames: number,
): Promise<Int16Array> {
  if (t.sourceRate === t.sampleRate) {
    return interleave(await decodeSource(t, from, from + frames), frames)
  }
  const divisor = gcd(t.sourceRate, t.sampleRate)
  const up = t.sampleRate / divisor
  const down = t.sourceRate / divisor
  const sourceFrom = (from * down) / up
  if (!Number.isInteger(sourceFrom)) throw new RangeError(`frame ${from} is between source frames`)
  // A multiple of `down`, so output frame 0 of the window falls on the chunk's first frame's phase.
  const margin = down * Math.ceil(RESAMPLE_MARGIN / down)
  const window = await decodeSource(
    t,
    sourceFrom - margin,
    sourceFrom + Math.ceil((frames * down) / up) + margin,
  )
  const offset = (margin * up) / down
  // The whole stem's resample ends here; the timeline pads past it with silence.
  const audible = Math.max(
    0,
    Math.min(frames, resampledLength(t.sourceFrames, t.sourceRate, t.sampleRate) - from),
  )
  const channels = window.map((plane, c) => {
    const out = resample(plane, t.sourceRate, t.sampleRate, (length) => buffer(`out${c}`, length))
    return out.subarray(offset, offset + audible)
  })
  return interleave(channels, frames)
}
