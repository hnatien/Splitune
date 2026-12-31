// Four bars of "Paper Boats", the invented song the public pages draw (27 §3.1–3.2). The motion
// card, How it works and Instruments read the same notes, so a waveform, its notes and its tab always agree.

export const PARTS = ['vocals', 'guitar', 'piano', 'bass', 'drums'] as const
export type Part = (typeof PARTS)[number]

/** A note: its start and length in sixteenths and its row in the lane, 0 (top) to 1. */
export interface Note {
  t: number
  d: number
  row: number
}
type Triple = readonly [number, number, number]
const line = (notes: readonly Triple[]): Note[] => notes.map(([t, row, d]) => ({ t, d, row }))

/** The guitar's four bars: start, string (1 = high e), fret, length. */
export const RIFF = (
  [
    [0, 6, 0, 3],
    [3, 5, 2, 3],
    [6, 4, 2, 2],
    [8, 3, 0, 3],
    [11, 4, 2, 3],
    [14, 4, 0, 2],
    [16, 5, 3, 3],
    [19, 4, 2, 3],
    [22, 3, 0, 2],
    [24, 2, 1, 3],
    [27, 3, 0, 3],
    [30, 4, 2, 2],
    [32, 6, 3, 3],
    [35, 4, 0, 3],
    [38, 3, 0, 2],
    [40, 2, 0, 3],
    [43, 3, 0, 3],
    [46, 5, 2, 2],
    [48, 4, 0, 3],
    [51, 3, 2, 3],
    [54, 2, 3, 3],
    [57, 2, 1, 3],
    [60, 3, 0, 4],
  ] as const
).map(([t, string, fret, d]) => ({ t, d, row: (string - 1) / 5, fret }))

const BARS = [0, 1, 2, 3]
export const NOTES: Record<Part, Note[]> = {
  guitar: RIFF,
  vocals: line([
    [0, 0.2, 6],
    [6, 0.6, 2],
    [8, 1, 7],
    [18, 1, 2],
    [20, 0.6, 2],
    [22, 0.2, 2],
    [24, 0, 7],
    [32, 0.2, 8],
    [40, 0.6, 4],
    [44, 1, 4],
    [48, 0.6, 12],
  ]),
  piano: (
    [
      [0.1, 0.55, 1],
      [0, 0.55, 1],
      [0.1, 0.55, 1],
      [0.25, 0.7, 1],
    ] as const
  ).flatMap((chord, bar) =>
    (
      [
        [0, 8],
        [10, 5],
      ] as const
    ).flatMap(([at, d]) => chord.map((row) => ({ t: bar * 16 + at, d, row }))),
  ),
  bass: line([
    [0, 1, 5],
    [6, 1, 2],
    [8, 1, 4],
    [12, 0.7, 2],
    [14, 0.4, 2],
    [16, 0.4, 5],
    [22, 0.4, 2],
    [24, 0.4, 3],
    [28, 0.6, 4],
    [32, 1, 5],
    [38, 1, 2],
    [40, 0.7, 4],
    [44, 0.3, 4],
    [48, 0, 5],
    [54, 0, 2],
    [56, 0.3, 3],
    [60, 0.6, 4],
  ]),
  drums: BARS.flatMap((bar) => [
    ...[0, 2, 4, 6, 8, 10, 12, 14].map((at) => ({ t: bar * 16 + at, d: 1.1, row: 0 })),
    ...[4, 12].map((at) => ({ t: bar * 16 + at, d: 1.1, row: 0.5 })),
    ...[0, 7, 10].map((at) => ({ t: bar * 16 + at, d: 1.1, row: 1 })),
  ]),
}

/** The bass line as tab: its notes above, each on a string (0 = G) and a fret. */
export const BASSLINE = (
  [
    [3, 0],
    [3, 0],
    [3, 0],
    [3, 3],
    [2, 2],
    [2, 3],
    [2, 3],
    [2, 3],
    [2, 2],
    [3, 3],
    [3, 3],
    [2, 2],
    [1, 0],
    [1, 0],
    [1, 0],
    [2, 4],
    [2, 0],
  ] as const
).map(([string, fret], i) => ({ ...(NOTES.bass[i] as Note), row: string / 3, fret }))
/** The sung line's pitches, in semitones above C4. */
export const TUNE = [11, 7, 4, 4, 7, 11, 12, 11, 7, 4, 7].map((pitch, i) => ({
  ...(NOTES.vocals[i] as Note),
  pitch,
}))
/** The piano's four bars: what each hand holds, in semitones above C4. */
export const HANDS = [
  { left: [-20, -8], right: [4, 7, 11] },
  { left: [-24, -12], right: [4, 7, 12] },
  { left: [-17, -5], right: [2, 7, 11] },
  { left: [-22, -10], right: [2, 6, 9] },
]
export const CHORDS = ['Em', 'C', 'G', 'D']
export const STRINGS = ['e', 'B', 'G', 'D', 'A', 'E']
export const BASS_STRINGS = ['G', 'D', 'A', 'E']

/** How loud a part is at a step: each note rings and fades, so a waveform agrees with its notes. */
const FALL: Record<Part, number> = {
  guitar: 0.4,
  piano: 0.32,
  bass: 0.75,
  vocals: 1.6,
  drums: 0.64,
}
export function loudness(part: Part, step: number) {
  let level = 0.05
  for (const note of NOTES[part]) {
    const since = step - note.t
    if (since < 0 || since > note.d + 1) continue
    level = Math.max(level, Math.exp(-since / (note.d * FALL[part])) * 0.95)
  }
  return level
}
export const grain = (i: number) => {
  const x = Math.sin(i * 127.1 + 3.7) * 43758.5453
  return x - Math.floor(x)
}
