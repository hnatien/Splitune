// Browser side of the audio suite: renders a scenario through createEngine() and the real
// AudioWorklet in an OfflineAudioContext, and decodes stem fixtures through decodeStem().
import { type DecodePath, decodeStem, openStem, webCodecsAvailable } from '../../src/decode.ts'
import { createEngine, loadDspModule } from '../../src/engine.ts'
import { chunkFrames } from '../../src/pcm.ts'
import type { ProcessorEvent } from '../../src/protocol.ts'
import { resample } from '../../src/resample.ts'
import type { StemSource } from '../../src/streaming.ts'
import { type Measurement, SAMPLE_RATE, scenarios } from '../scenarios.ts'
import { chord } from '../signals.ts'

const QUANTUM = 128
const LAG_SEARCH = 4096

async function run(name: string): Promise<Measurement> {
  const scenario = scenarios.find((candidate) => candidate.name === name)
  if (!scenario) throw new Error(`unknown scenario ${name}`)
  const setup = scenario.setup()
  const length = Math.ceil((setup.seconds * SAMPLE_RATE) / QUANTUM) * QUANTUM + QUANTUM
  const context = new OfflineAudioContext({ numberOfChannels: 2, length, sampleRate: SAMPLE_RATE })
  const engine = await createEngine({ context, module: await loadDspModule(), tier: 'high' })
  const events: ProcessorEvent[] = []
  engine.on('processor', (event) => events.push(event))

  const configure = async () => {
    await engine.ready
    // The engine transfers the PCM away; scenarios may still measure their source.
    await Promise.all(setup.stems.map((pcm, stem) => engine.loadStem(stem, pcm.slice())))
    for (const command of setup.commands) engine.send(command)
    await engine.flush()
  }
  let rendered: AudioBuffer
  if (typeof context.suspend === 'function') {
    // Pause after the first quantum (the processor exists by then), configure, continue:
    // commands apply from frame 128.
    const configured = context.suspend(QUANTUM / SAMPLE_RATE).then(async () => {
      await configure()
      await context.resume()
    })
    rendered = await context.startRendering()
    await configured
  } else {
    // Firefox has no OfflineAudioContext.suspend() but runs the processor before rendering.
    await configure()
    rendered = await context.startRendering()
  }
  // Let the processor's last messages arrive.
  await new Promise((resolve) => setTimeout(resolve, 100))
  return scenario.measure(rendered.getChannelData(0), events)
}

interface DecodeCheck {
  file: string
  reference: string
  durationSeconds: number
  path: DecodePath
}

// The lag search spans ±4096 frames, more than any encoder's priming (AAC: 1024 or 2112 at
// 44.1 kHz).
async function decode(check: DecodeCheck) {
  if (check.path === 'webcodecs' && !webCodecsAvailable()) return { skipped: 'no WebCodecs' }
  const bytes = await (await fetch(check.file)).arrayBuffer()
  const source = new Float32Array(await (await fetch(check.reference)).arrayBuffer())
  const sourceLeft = source.filter((_, i) => i % 2 === 0)
  const reference = resample(sourceLeft, 44100, SAMPLE_RATE)
  let stem: Awaited<ReturnType<typeof decodeStem>>
  try {
    stem = await decodeStem(bytes, {
      sampleRate: SAMPLE_RATE,
      durationSeconds: check.durationSeconds,
      path: check.path,
    })
  } catch (error) {
    return { error: String(error) }
  }
  const left = Float32Array.from({ length: stem.frames }, (_, i) => (stem.pcm[2 * i] ?? 0) / 32768)
  const start = Math.floor(stem.frames / 2) - SAMPLE_RATE / 2
  let best = Number.NEGATIVE_INFINITY
  let lag = 0
  for (let k = -LAG_SEARCH; k <= LAG_SEARCH; k++) {
    let score = 0
    for (let i = start; i < start + SAMPLE_RATE; i++)
      score += (left[i + k] ?? 0) * (reference[i] ?? 0)
    if (score > best) {
      best = score
      lag = k
    }
  }
  return { frames: stem.frames, path: stem.path, lag, peaks: stem.peaks.length }
}

// A stem opened for streaming joins its chunks into the PCM decodeStem gives on the same path:
// same length, and the samples that differ (`differing`), in all and within 0.1 s of a chunk
// boundary (`atBoundaries`).
async function streamDecode(check: Omit<DecodeCheck, 'reference'>) {
  if (check.path === 'webcodecs' && !webCodecsAvailable()) return { skipped: 'no WebCodecs' }
  const bytes = await (await fetch(check.file)).arrayBuffer()
  const options = {
    sampleRate: SAMPLE_RATE,
    durationSeconds: check.durationSeconds,
    path: check.path,
  }
  const whole = await decodeStem(bytes, options)
  const stream = await openStem(bytes, options)
  try {
    // The whole pass for the waveform is asked for first and must not hold up a chunk.
    const answered: string[] = []
    const reading = stream.levels().then((levels) => {
      answered.push('levels')
      return levels
    })
    await stream.chunk(0).then(() => answered.push('chunk'))
    const { peaks, rms } = await reading
    const close = (a: Float32Array, b: Float32Array) =>
      a.length === b.length && a.every((value, i) => Math.abs(value - (b[i] ?? 0)) < 0.01)
    const levels = close(peaks, whole.peaks) && close(rms, whole.rms)
    const joined = new Int16Array(stream.frames * 2)
    let chunks = 0
    for (let index = 0; index * stream.chunkFrames < stream.frames; index++) {
      joined.set(await stream.chunk(index), index * stream.chunkFrames * 2)
      chunks++
    }
    const near = 0.1 * SAMPLE_RATE
    let differing = 0
    let atBoundaries = 0
    for (let i = 0; i < joined.length; i++) {
      if (joined[i] === whole.pcm[i]) continue
      differing++
      const frame = i >> 1
      const boundary = Math.round(frame / stream.chunkFrames) * stream.chunkFrames
      if (boundary > 0 && boundary < stream.frames && Math.abs(frame - boundary) < near) {
        atBoundaries++
      }
    }
    return {
      frames: stream.frames,
      path: stream.path,
      chunks,
      differing,
      atBoundaries,
      levels,
      answered,
    }
  } finally {
    stream.close()
  }
}

// The render stops every 0.256 s for the streamer to catch up, as real time would let it. With the
// chunks there in time the output is the same sample for sample; `starve` holds the far seek's
// chunks back until the next stop, so playback waits for them.
const STREAM_SECONDS = 20
const STEP_FRAMES = 96 * QUANTUM // 0.256 s
const SEEK_STEP = 16 // the far seek, at 4.096 s

async function stream(options: { streamed: boolean; starve?: boolean }) {
  const seconds = 8
  const length = Math.ceil((seconds * SAMPLE_RATE) / QUANTUM) * QUANTUM
  const context = new OfflineAudioContext({ numberOfChannels: 2, length, sampleRate: SAMPLE_RATE })
  if (typeof context.suspend !== 'function') return { skipped: 'no OfflineAudioContext.suspend' }
  const engine = await createEngine({ context, module: await loadDspModule(), tier: 'high' })
  const events: ProcessorEvent[] = []
  engine.on('processor', (event) => events.push(event))
  const pcm = chord(SAMPLE_RATE, STREAM_SECONDS)
  let held: Promise<void> | null = null
  let release: () => void = () => undefined
  const source: StemSource = {
    frames: pcm.length / 2,
    chunkFrames: chunkFrames(SAMPLE_RATE),
    chunk: async (index) => {
      await new Promise((resolve) => setTimeout(resolve, 1))
      await held
      const size = chunkFrames(SAMPLE_RATE) * 2
      return pcm.slice(index * size, (index + 1) * size)
    },
  }
  const settle = async () => {
    let before = ''
    for (;;) {
      await engine.flush()
      await new Promise((resolve) => setTimeout(resolve, 20))
      const now = JSON.stringify([engine.residentChunks(0), engine.residentChunks(1)])
      if (now === before) return
      before = now
    }
  }
  const steps: Promise<void>[] = []
  // Commands apply in the quantum after the stop; streamed stems get their chunks there too.
  const pause = (frame: number, action: () => Promise<void> | void) => {
    steps.push(
      context.suspend(frame / SAMPLE_RATE).then(async () => {
        await action()
        await engine.flush()
        if (options.streamed) await settle()
        await context.resume()
      }),
    )
  }
  pause(QUANTUM, async () => {
    await engine.ready
    for (const stem of [0, 1]) {
      if (options.streamed) await engine.loadStream(stem, source)
      else await engine.loadStem(stem, pcm.slice())
    }
    engine.setRate(0.75)
    engine.setLoop({ start: 9.3, end: 11.1 })
    engine.seek(10)
    void engine.play()
  })
  for (let step = 1; step * STEP_FRAMES < length - QUANTUM; step++) {
    if (step === SEEK_STEP) {
      pause(step * STEP_FRAMES, () => {
        if (options.starve) held = new Promise((resolve) => (release = resolve))
        engine.setLoop(null)
        engine.seek(17)
      })
    } else {
      pause(step * STEP_FRAMES, () => {
        held = null
        release()
      })
    }
  }
  const rendered = await context.startRendering()
  await Promise.all(steps)
  await new Promise((resolve) => setTimeout(resolve, 100))
  const output = rendered.getChannelData(0)
  return {
    output: Array.from(output),
    wraps: events.filter((e) => e.type === 'loopWrap').length,
    started: events.flatMap((e) => (e.type === 'started' ? [e.position / SAMPLE_RATE] : [])),

    waited: events.some((e) => e.type === 'position' && e.transport === 'waiting'),
    resident: Math.max(engine.residentChunks(0).length, engine.residentChunks(1).length),
  }
}

async function streamMatches() {
  const whole = await stream({ streamed: false })
  if ('skipped' in whole) return { skipped: whole.skipped }
  const streamed = await stream({ streamed: true })
  const starved = await stream({ streamed: true, starve: true })
  if ('skipped' in streamed || 'skipped' in starved) throw new Error('unreachable')
  let differing = 0
  for (let i = 0; i < whole.output.length; i++) {
    if (whole.output[i] !== streamed.output[i]) differing++
  }
  return {
    wraps: [whole.wraps, streamed.wraps],
    started: [whole.started, streamed.started, starved.started],
    waited: [whole.waited, streamed.waited, starved.waited],
    differing,
    resident: streamed.resident,
  }
}

const harness = { run, decode, streamDecode, streamMatches }
export type Harness = typeof harness

declare global {
  interface Window {
    harness: Harness
  }
}

window.harness = harness
