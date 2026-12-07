import type { FretNote, RollNote } from '@splitune/notation'

// The example riff every public picture shows and plays: 4/4 at 100 BPM, Am–F–C–G round and
// round, with bars 5–8 looped. One set of notes feeds the guitar and bass lanes, the falling piano
// notes and the drawn tab, as times in seconds on one timeline, so every picture on a page agrees
// on what is sounding. The transcription's doubts are all in bar 8: its chord, two guitar notes,
// one bass note and one piano note.

export type Level = 'high' | 'medium' | 'low'

export const BPM = 100
export const BAR_S = (60 / BPM) * 4
const EIGHTH_S = BAR_S / 8
/** Bars written out: the loop, a lead-in and enough after it for a view that looks ahead. */
const BARS = 12
export const LOOP_BARS = { from: 5, to: 8 } as const
const UNSURE_BAR = 8

/** When a bar (1-based) starts. */
export const barStart = (bar: number) => (bar - 1) * BAR_S
/** The bar (1-based) that holds a time. */
export const barAt = (t: number) => Math.floor(t / BAR_S + 1e-9) + 1

export const LOOP = { t0: barStart(LOOP_BARS.from), t1: barStart(LOOP_BARS.to + 1) } as const

const CHORDS = ['Am', 'F', 'C', 'G'] as const
const cycle = (bar: number) => (((bar - 1) % 4) + 4) % 4
export const chordOf = (bar: number) => CHORDS[cycle(bar)] as string
export const chordUnsure = (bar: number) => bar === UNSURE_BAR

// Guitar, a bar per chord: [eighth 0–7, string (1 = high e), fret].
const GUITAR: readonly (readonly [number, number, number])[][] = [
  [
    [0, 5, 0],
    [1, 3, 2],
    [2, 2, 1],
    [3, 3, 2],
    [4, 4, 2],
    [5, 3, 2],
    [6, 2, 1],
    [7, 1, 0],
  ],
  [
    [0, 4, 3],
    [1, 3, 2],
    [2, 2, 1],
    [3, 3, 2],
    [4, 1, 1],
    [5, 3, 2],
    [6, 2, 1],
    [7, 3, 2],
  ],
  [
    [0, 5, 3],
    [1, 4, 2],
    [2, 3, 0],
    [3, 2, 1],
    [4, 1, 0],
    [5, 2, 1],
    [6, 3, 0],
    [7, 4, 2],
  ],
  [
    [0, 6, 3],
    [1, 5, 2],
    [2, 4, 0],
    [3, 3, 0],
    [4, 1, 3],
    [5, 2, 0],
    [6, 3, 0],
    [7, 4, 0],
  ],
]
const GUITAR_UNSURE: Record<number, Level> = { 1: 'medium', 4: 'low' }

/** A bar of the guitar part as the tab writes it: [eighth, string, fret, confidence]. */
export function guitarBar(bar: number): (readonly [number, number, number, Level])[] {
  return (GUITAR[cycle(bar)] ?? []).map(([eighth, string, fret]) => [
    eighth,
    string,
    fret,
    bar === UNSURE_BAR ? (GUITAR_UNSURE[eighth] ?? 'high') : 'high',
  ])
}

// Bass, strings G (1) to E (4): the root in eighths with its fifth on the seventh, as
// [root string, root fret, fifth string, fifth fret] per chord. Like the guitar part it stays
// within the first three frets, which is all the pictures' necks show (live-part.tsx).
const BASS = [
  [3, 0, 2, 2],
  [4, 1, 3, 3],
  [3, 3, 1, 0],
  [4, 3, 2, 0],
] as const
const BASS_FIFTH_EIGHTH = 6

// Piano (MIDI): the left hand holds the root then the fifth, the right hand breaks the chord in
// eighths, low–middle–high–middle.
const PIANO = [
  { left: [45, 52], right: [57, 60, 64] },
  { left: [41, 48], right: [57, 60, 65] },
  { left: [48, 43], right: [55, 60, 64] },
  { left: [43, 50], right: [55, 59, 62] },
] as const
const BROKEN = [0, 1, 2, 1, 0, 1, 2, 1] as const
const PIANO_UNSURE_EIGHTH = 6
/**
 * The keys the piano pictures show: F2 to G4, which holds both hands in sixteen white keys, few
 * enough that the L and R on a pressed key stay 11 px or more in a phone-wide picture (26 §6.2).
 */
export const PIANO_RANGE = { from: 41, to: 67 } as const

export const TUNING = {
  guitar: ['e', 'B', 'G', 'D', 'A', 'E'],
  bass: ['G', 'D', 'A', 'E'],
} as const

const allBars = Array.from({ length: BARS }, (_, i) => i + 1)

/** Bar lines with their numbers, the beats between them, and where each chord starts. */
export const TIMELINE = {
  bars: allBars.map((bar) => ({ t: barStart(bar), label: String(bar) })),
  starts: allBars.map(barStart),
  beats: allBars.flatMap((bar) => [1, 2, 3].map((beat) => barStart(bar) + (beat * BAR_S) / 4)),
  chords: allBars.map((bar) => ({ t: barStart(bar), name: chordOf(bar), low: chordUnsure(bar) })),
}

/** The guitar part on the timeline; each note rings for a quarter. */
export const GUITAR_NOTES: FretNote[] = allBars.flatMap((bar) =>
  guitarBar(bar).map(([eighth, string, fret, band]) => {
    const t0 = barStart(bar) + eighth * EIGHTH_S
    return { id: `g${bar}.${eighth}`, string, fret, t0, t1: t0 + 2 * EIGHTH_S, band }
  }),
)

/** The bass part on the timeline. */
export const BASS_NOTES: FretNote[] = allBars.flatMap((bar) => {
  const [string, fret, fifthString, fifthFret] = BASS[cycle(bar)] ?? BASS[0]
  return Array.from({ length: 8 }, (_, eighth) => {
    const fifth = eighth === BASS_FIFTH_EIGHTH
    const t0 = barStart(bar) + eighth * EIGHTH_S
    return {
      id: `b${bar}.${eighth}`,
      string: fifth ? fifthString : string,
      fret: fifth ? fifthFret : fret,
      t0,
      t1: t0 + 0.9 * EIGHTH_S,
      band: fifth && bar === UNSURE_BAR ? ('low' as const) : ('high' as const),
    }
  })
})

/** Both hands of the piano part on the timeline, by onset. */
export const PIANO_NOTES: RollNote[] = allBars
  .flatMap((bar) => {
    const { left, right } = PIANO[cycle(bar)] ?? PIANO[0]
    const start = barStart(bar)
    return [
      ...left.map((pitch, half) => ({
        id: `l${bar}.${half}`,
        pitch,
        hand: 'left' as const,
        t0: start + half * 4 * EIGHTH_S,
        t1: start + (half + 1) * 4 * EIGHTH_S - 0.04,
        band: 'high' as const,
      })),
      ...BROKEN.map((tone, eighth) => ({
        id: `r${bar}.${eighth}`,
        pitch: right[tone] ?? right[0],
        hand: 'right' as const,
        t0: start + eighth * EIGHTH_S,
        t1: start + (eighth + 1) * EIGHTH_S - 0.03,
        band:
          bar === UNSURE_BAR && eighth === PIANO_UNSURE_EIGHTH
            ? ('low' as const)
            : ('high' as const),
      })),
    ]
  })
  .sort((a, b) => a.t0 - b.t0)
