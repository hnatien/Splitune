import { useEffect, useRef, useState } from 'react'
import type { MusicInput, MusicOutput } from './music'
import type { MusicRequest, MusicResponse } from './music.worker'

// The effective music from the Worker (07, 12 §4), recomputed when an input it depends on
// changes (artefact versions, corrections, capo, tuning, level, fingering) and memoised by that key.

let worker: Worker | undefined
let next = 0
const waiting = new Map<number, (response: MusicResponse) => void>()

function post(input: MusicInput): Promise<MusicResponse> {
  worker ??= (() => {
    const created = new Worker(new URL('./music.worker.ts', import.meta.url), { type: 'module' })
    created.onmessage = (event: MessageEvent<MusicResponse>) => {
      waiting.get(event.data.id)?.(event.data)
      waiting.delete(event.data.id)
    }
    // A Worker that could not load or died answers nobody: whoever waits hears of it, and the next
    // request starts a new one.
    created.onerror = (event) => {
      event.preventDefault()
      created.terminate()
      if (worker === created) worker = undefined
      for (const [id, answer] of waiting) {
        waiting.delete(id)
        answer({ id, ok: false, message: event.message || 'worker failed' })
      }
    }
    return created
  })()
  const id = ++next
  return new Promise((resolve) => {
    waiting.set(id, resolve)
    worker?.postMessage({ id, input } satisfies MusicRequest)
  })
}

// The last few answers by key: music prepared for the part being switched to (29 §6) is the very
// object the screen reads after the switch, and going back to a part asks the Worker nothing. An
// answer stands for the documents it was computed from, not only for their ids in the key.
const KEPT = 4
type Kept = Pick<MusicInput, 'beats' | 'chords' | 'notes'> & { answer: Promise<MusicResponse> }
const answers = new Map<string, Kept>()

/** The Worker's answer, or the kept one for the same key and documents. */
export function compute(key: string, input: MusicInput): Promise<MusicResponse> {
  const known = answers.get(key)
  if (
    known &&
    known.beats === input.beats &&
    known.chords === input.chords &&
    known.notes === input.notes
  ) {
    return known.answer
  }
  const answer = post(input)
  answers.delete(key)
  answers.set(key, { beats: input.beats, chords: input.chords, notes: input.notes, answer })
  const oldest = answers.keys().next().value
  if (answers.size > KEPT && oldest !== undefined) answers.delete(oldest)
  void answer.then((response) => {
    if (!response.ok && answers.get(key)?.answer === answer) answers.delete(key)
  })
  return answer
}

export interface MusicState {
  music: MusicOutput | undefined
  /** Worker compute time of the latest result (ms). */
  computeMs: number | undefined
  /** Time from the change to the result (ms): capo/level budget is 300 ms with the render. */
  requestedAt: number | undefined
  failed: boolean
  /** The key of the latest request answered (the result, or its failure). */
  key: string | undefined
  /** The key `music` was made from: an older one after a failure. */
  madeFrom: string | undefined
}

export function useMusic(input: MusicInput | undefined, key: string): MusicState {
  const [state, setState] = useState<MusicState>({
    music: undefined,
    computeMs: undefined,
    requestedAt: undefined,
    failed: false,
    key: undefined,
    madeFrom: undefined,
  })
  const latest = useRef(0)
  const inputRef = useRef(input)
  inputRef.current = input
  useEffect(() => {
    const current = inputRef.current
    if (!current || key === '') return
    const request = ++latest.current
    const requestedAt = performance.now()
    void compute(key, current).then((response) => {
      if (request !== latest.current) return
      setState(
        response.ok
          ? {
              music: response.output,
              computeMs: response.ms,
              requestedAt,
              failed: false,
              key,
              madeFrom: key,
            }
          : (previous) => ({ ...previous, failed: true, key }),
      )
    })
  }, [key])
  return state
}
