// Streamed stems (docs/specs/11-audio-engine.md §4): ProcessorCore + dsp.wasm with chunks loaded
// and evicted block by block, against the same stem loaded whole; and the main thread's chunk
// planner and streamer.
import { describe, expect, it } from 'vitest'
import { ProcessorCore } from '../src/core.ts'
import type { Command, ProcessorEvent } from '../src/protocol.ts'
import { planChunks, type StemSource, Streamer } from '../src/streaming.ts'
import { peak } from './analysis.ts'
import { dspModule } from './render.ts'
import { chord } from './signals.ts'

const sr = 48000
const QUANTUM = 128
const SECONDS = 10

function core() {
  const events: ProcessorEvent[] = []
  const processor = new ProcessorCore(
    dspModule,
    sr,
    960,
    (event) => events.push(event),
    () => 0,
  )
  let frame = 0
  const left = new Float32Array(QUANTUM)
  const right = new Float32Array(QUANTUM)
  return {
    events,
    send: (command: Command) => processor.receive(command),
    run(seconds: number) {
      const out = new Float32Array(Math.ceil((seconds * sr) / QUANTUM) * QUANTUM)
      for (let at = 0; at < out.length; at += QUANTUM) {
        processor.render(frame, left, right)
        out.set(left, at)
        frame += QUANTUM
      }
      return out
    },
    of: <T extends ProcessorEvent['type']>(type: T) =>
      events.filter((e): e is Extract<ProcessorEvent, { type: T }> => e.type === type),
    last: () => events.filter((e) => e.type === 'position').at(-1),
    get frame() {
      return frame
    },
  }
}

const source = chord(sr, SECONDS)

function whole() {
  const c = core()
  c.send({ type: 'load', stem: 0, pcm: source.slice() })
  c.send({ type: 'load', stem: 1, pcm: source.slice() })
  return c
}

// Both stems declared as streams in `size`-frame chunks; `chunks` (default: all) resident.
function streamed(size: number, chunks?: number[]) {
  const c = core()
  const count = Math.ceil(source.length / 2 / size)
  for (const stem of [0, 1])
    c.send({ type: 'stream', stem, frames: source.length / 2, chunkFrames: size })
  const load = (indexes: number[]) => {
    for (const index of indexes) {
      for (const stem of [0, 1]) {
        c.send({
          type: 'chunk',
          stem,
          index,
          pcm: source.slice(index * size * 2, (index + 1) * size * 2),
        })
      }
    }
  }
  const evict = (indexes: number[]) => {
    for (const index of indexes) for (const stem of [0, 1]) c.send({ type: 'evict', stem, index })
  }
  load(chunks ?? Array.from({ length: count }, (_, i) => i))
  return Object.assign(c, {
    load,
    evict,
    chunkOf: (seconds: number) => Math.floor((seconds * sr) / size),
  })
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i)

describe('a streamed stem', () => {
  for (const rate of [0.5, 0.75, 1]) {
    for (const size of [1000, 4801]) {
      it(`plays the same samples as a whole one across ${size}-frame chunks at ${rate}×`, () => {
        // A loop whose seam and crossfade straddle chunk boundaries.
        const loop = { start: Math.round(1.3 * sr), end: Math.round(2.9 * sr) }
        const setup = (c: { send(command: Command): void }) => {
          c.send({ type: 'rate', rate })
          c.send({ type: 'loop', loop })
          c.send({ type: 'seek', position: sr })
          c.send({ type: 'play', countInBars: 0 })
        }
        const a = whole()
        const b = streamed(size)
        setup(a)
        setup(b)
        const expected = a.run(8)
        const actual = b.run(8)
        expect(b.of('loopWrap').length).toBeGreaterThanOrEqual(2)
        expect(b.of('loopWrap')).toEqual(a.of('loopWrap'))
        expect(actual).toEqual(expected)
      })
    }
  }

  it('waits for the chunks a start needs, then starts there on the same samples', () => {
    const b = streamed(4800, [])
    b.send({ type: 'play', countInBars: 0 })
    expect(peak(b.run(0.2))).toBe(0)
    expect(b.of('started')).toEqual([])
    expect(b.last()).toMatchObject({ transport: 'waiting', heard: 0 })

    b.load(range(0, 20))
    const from = b.frame
    const actual = b.run(1)
    expect(b.of('started')).toEqual([
      { type: 'started', frame: from, position: 0, downbeat: false },
    ])

    const a = whole()
    a.send({ type: 'play', countInBars: 0 })
    expect(actual).toEqual(a.run(1))
  })

  it('waits at a seek target whose chunks are missing and starts exactly on it', () => {
    const size = 4800
    const b = streamed(size, range(0, 30))
    b.send({ type: 'play', countInBars: 0 })
    b.run(0.5)
    b.send({ type: 'seek', position: 6 * sr })
    b.run(0.2)
    expect(b.last()).toMatchObject({ transport: 'waiting', heard: 6 * sr })
    const tail = b.run(0.1)
    expect(peak(tail)).toBe(0)

    b.load(range(b.chunkOf(6), b.chunkOf(8)))
    const from = b.frame
    const actual = b.run(1)
    expect(b.of('started').at(-1)).toEqual({
      type: 'started',
      frame: from,
      position: 6 * sr,
      downbeat: false,
    })
    // Heard positions run on from the target.
    const after = b.events.filter((e) => e.type === 'position' && e.frame > from + 0.5 * sr)[0]
    expect(after).toMatchObject({ transport: 'playing' })

    // A whole stem started at the target by a stopped seek: the same aligned start.
    const a = whole()
    a.send({ type: 'seek', position: 6 * sr })
    a.send({ type: 'play', countInBars: 0 })
    expect(actual).toEqual(a.run(1))
  })

  it('wraps a loop holding only its own chunks and the crossfade before its start', () => {
    const size = 4800
    // Loop start on a chunk boundary: the seam fades in the end of the chunk before it.
    const loop = { start: 25 * size, end: 40 * size + 1234 }
    const setup = (c: { send(command: Command): void }) => {
      c.send({ type: 'rate', rate: 0.75 })
      c.send({ type: 'loop', loop })
      c.send({ type: 'seek', position: loop.start })
      c.send({ type: 'play', countInBars: 0 })
    }
    const a = whole()
    const b = streamed(size, range(24, 40))
    setup(a)
    setup(b)
    const expected = a.run(8)
    expect(b.run(8)).toEqual(expected)
    expect(b.of('loopWrap').length).toBeGreaterThanOrEqual(3)

    // Without the chunk before the start, playback waits ahead of the seam instead of fading in
    // silence there.
    const c = streamed(size, range(25, 40))
    setup(c)
    c.run(8)
    expect(c.of('loopWrap')).toEqual([])
    expect(c.last()).toMatchObject({ transport: 'waiting' })
    const held = c.last()
    if (held?.type !== 'position') throw new Error('no report')
    expect(held.heard).toBeGreaterThan(loop.end - 0.5 * sr)
    expect(held.heard).toBeLessThan(loop.end)
    c.load([24])
    c.run(4)
    expect(c.of('loopWrap').length).toBeGreaterThanOrEqual(1)
  })

  it('fades out into a missing chunk, waits where it was heard and resumes there', () => {
    const size = 4800
    const b = streamed(size, range(0, 20)) // 2.1 s
    b.send({ type: 'play', countInBars: 0 })
    const out = b.run(3)
    const held = b.last()
    if (held?.type !== 'position') throw new Error('no report')
    expect(held.transport).toBe('waiting')
    expect(b.of('stopped')).toEqual([])
    // Silent after the fade, which ended before the missing frames could be heard.
    expect(peak(out, Math.round(2.4 * sr), out.length)).toBe(0)
    expect(held.heard).toBeGreaterThan(1.8 * sr)
    expect(held.heard).toBeLessThan(21 * size)
    // The last audible block ramps down instead of stopping dead.
    let last = 0
    for (let i = 0; i < out.length; i++) if (Math.abs(out[i] ?? 0) > 0) last = i
    expect(Math.abs(out[last] ?? 0)).toBeLessThan(0.01)

    b.load(range(21, 40))
    const from = b.frame
    b.run(0.5)
    expect(b.of('started').at(-1)).toMatchObject({ frame: from, position: held.heard })
  })

  it('is silent for a stem whose chunks were evicted, never stale', () => {
    const b = streamed(4800)
    b.send({ type: 'play', countInBars: 0 })
    b.run(0.5)
    b.evict(range(0, 104))
    b.send({ type: 'seek', position: 2 * sr })
    b.run(0.5)
    expect(b.last()).toMatchObject({ transport: 'waiting', heard: 2 * sr })
  })
})

describe('planChunks', () => {
  const base = {
    chunkFrames: 100,
    duration: 10_000,
    loop: null,
    pinned: null,
    crossfade: 8,
    exit: 100,
    ahead: 450,
    behind: 150,
    limit: 100,
  }

  it('holds the frames ahead of the playhead, then a little behind it', () => {
    expect(planChunks({ ...base, anchors: [1050] })).toEqual([10, 11, 12, 13, 14, 9])
  })

  it('follows a loop wrap to the loop start and the crossfade before it', () => {
    const plan = planChunks({ ...base, anchors: [1950], loop: { start: 500, end: 2000 } })
    expect(plan.slice(0, 6)).toEqual([19, 4, 5, 6, 7, 8])
    // Then the frames after the loop end, in case the loop is cleared there.
    expect(plan[6]).toBe(20)
  })

  it('puts a seek target first and keeps the pinned loop', () => {
    const plan = planChunks({
      ...base,
      anchors: [8000, 1000],
      pinned: { start: 3000, end: 3300 },
    })
    expect(plan.slice(0, 5)).toEqual([80, 81, 82, 83, 84])
    expect(plan).toContain(10)
    expect(plan).toEqual(expect.arrayContaining([29, 30, 31, 32]))
    expect(plan.indexOf(29)).toBeLessThan(plan.indexOf(79))
  })

  it('walks a loop from a fractional heard position (as at 0.7×) and ends', () => {
    // A fractional walk could be left with a remainder too small to move the position: the
    // practice screen froze after a count-in into a loop at 70 %.
    const at48k = { ...base, chunkFrames: 96_000, duration: 921_600, ahead: 384_000, exit: 48_000 }
    const loop = { start: 230_400, end: 460_800 }
    for (let i = 0; i < 1990; i++) {
      const heard = 230_400 + i * 115.3 + 0.37
      const plan = planChunks({ ...at48k, anchors: [heard], loop, behind: 96_000 })
      expect(plan.slice(0, 3).sort()).toEqual([2, 3, 4])
    }
  })

  it('stops at the end of the stems and at the limit', () => {
    expect(planChunks({ ...base, anchors: [9900] })).toEqual([99, 97, 98])
    expect(planChunks({ ...base, anchors: [0], limit: 2 })).toEqual([0, 1])
  })
})

describe('Streamer', () => {
  function setup(frames = 20 * sr) {
    const sent: Command[] = []
    const errors: string[] = []
    const requests: { stem: number; index: number; settle(pcm: Int16Array | null): void }[] = []
    const streamer = new Streamer(
      sr,
      (command) => sent.push(command),
      (m) => errors.push(m),
    )
    const source = (stem: number): StemSource => ({
      frames,
      chunkFrames: 2 * sr,
      chunk: (index) =>
        new Promise((resolve, reject) =>
          requests.push({
            stem,
            index,
            settle: (pcm) => (pcm ? resolve(pcm) : reject(new Error('decode'))),
          }),
        ),
    })
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
    return { streamer, sent, errors, requests, source, flush }
  }

  it('asks each stem for one chunk at a time, nearest first, and sends what arrives', async () => {
    const t = setup()
    t.streamer.add(0, t.source(0))
    t.streamer.add(1, t.source(1))
    expect(t.requests.map((r) => [r.stem, r.index])).toEqual([
      [0, 0],
      [1, 0],
    ])
    t.requests[0]?.settle(new Int16Array(2 * 2 * sr))
    await t.flush()
    expect(t.sent).toEqual([{ type: 'chunk', stem: 0, index: 0, pcm: expect.any(Int16Array) }])
    expect(t.requests.map((r) => [r.stem, r.index]).at(-1)).toEqual([0, 1])
  })

  it('asks for a seek target next and evicts what falls out of the window', async () => {
    const t = setup(60 * sr)
    t.streamer.add(0, t.source(0))
    for (let i = 0; i < 4; i++) {
      t.requests.at(-1)?.settle(new Int16Array(2 * 2 * sr))
      await t.flush()
    }
    // 8 s ahead of the start.
    expect(t.streamer.resident(0)).toEqual([0, 1, 2, 3])
    t.streamer.seek(40 * sr)
    expect(t.requests.at(-1)?.index).toBe(20)
    t.requests.at(-1)?.settle(new Int16Array(2 * 2 * sr))
    await t.flush()
    expect(t.streamer.resident(0)).toEqual([0, 1, 2, 3, 20])
    // Reported at the target: the old window goes.
    t.streamer.report(40 * sr)
    const evicted = t.sent.flatMap((c) => (c.type === 'evict' ? [c.index] : []))
    expect(evicted).toEqual([0, 1, 2, 3])
    expect(t.streamer.resident(0)).toEqual([20])
  })

  it('drops a chunk that arrives after it stopped being wanted', async () => {
    const t = setup(60 * sr)
    t.streamer.add(0, t.source(0))
    const first = t.requests[0]
    t.streamer.seek(40 * sr)
    t.streamer.report(40 * sr)
    first?.settle(new Int16Array(2 * 2 * sr))
    await t.flush()
    expect(t.sent.filter((c) => c.type === 'chunk')).toEqual([])
    expect(t.requests.at(-1)?.index).toBe(20)
  })

  it('retries a failed chunk, then sends silence and reports the error', async () => {
    const t = setup()
    t.streamer.add(0, t.source(0))
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(t.requests.at(-1)?.index).toBe(0)
      t.requests.at(-1)?.settle(null)
      await t.flush()
    }
    expect(t.errors).toEqual(['stem 0: chunk 0 failed to decode (Error: decode)'])
    const chunk = t.sent.find((c) => c.type === 'chunk')
    expect(chunk?.type === 'chunk' && chunk.pcm.every((v) => v === 0)).toBe(true)
  })
})
