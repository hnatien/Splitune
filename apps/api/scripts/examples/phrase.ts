import type { Beats, DrumHit, ExamplePhrase, Note } from '@splitune/contracts'
import type { z } from 'zod'
import type { SuggestedLoop } from './loop.ts'

// The phrase of an example as its card draws it (27 §3.3): the notes or hits that start inside the
// loop, placed by time and height as shares of the picture, so the page needs no other document.

const MAX_MARKS = 400
/** Drum pieces from the floor up, as a kit is read. */
const KIT: readonly z.infer<typeof DrumHit>['class5'][] = [
  'kick',
  'snare',
  'toms',
  'hihat',
  'cymbals',
]

type Phrase = z.infer<typeof ExamplePhrase>

const share = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 1e4) / 1e4

/** Where the loop starts and ends, in seconds. */
export function loopSpan(beats: z.infer<typeof Beats>, loop: SuggestedLoop) {
  const start = beats.beats.find((beat) => beat.bar_index === loop.start_bar)?.t
  if (start === undefined) throw new Error(`the song has no bar ${loop.start_bar + 1}`)
  if (!beats.beats.some((beat) => beat.bar_index === loop.end_bar)) {
    throw new Error(`the song has no bar ${loop.end_bar + 1}`)
  }
  const end = beats.beats.find((beat) => beat.bar_index === loop.end_bar + 1)?.t
  return { start, end: end ?? beats.duration_s }
}

export function phraseOf(
  beats: z.infer<typeof Beats>,
  loop: SuggestedLoop,
  part: { notes: z.infer<typeof Note>[] } | { hits: z.infer<typeof DrumHit>[] },
): Phrase {
  const { start, end } = loopSpan(beats, loop)
  const span = end - start
  const at = (t: number) => share((t - start) / span)
  const inside = (t: number) => t >= start - 0.05 && t < end - 0.05
  if ('hits' in part) {
    return part.hits
      .filter((hit) => inside(hit.onset_s))
      .slice(0, MAX_MARKS)
      .map((hit) => [at(hit.onset_s), 0, share(KIT.indexOf(hit.class5) / (KIT.length - 1))])
  }
  const notes = part.notes.filter((note) => inside(note.onset_s)).slice(0, MAX_MARKS)
  const pitches = notes.map((note) => note.pitch_midi)
  const low = Math.min(...pitches)
  const range = Math.max(...pitches) - low
  return notes.map((note) => {
    const from = at(note.onset_s)
    return [
      from,
      share(at(note.offset_s) - from),
      range === 0 ? 0.5 : share((note.pitch_midi - low) / range),
    ]
  })
}
