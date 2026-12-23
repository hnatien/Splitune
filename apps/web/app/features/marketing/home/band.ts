import {
  BAR_S,
  BASS_NOTES,
  barStart,
  DRUM_HITS,
  GUITAR_NOTES,
  LOOP,
  PIANO_NOTES,
  VOCAL_NOTES,
} from '../riff'

// The riff's four looped bars (riff.ts) as a band plays them: the notes Home draws, plays and
// measures its waveforms from, so what is seen is what sounds (27 §3.1).

/** In the app's mixer order. */
export const STEMS = ['vocals', 'guitar', 'bass', 'keys', 'drums'] as const
export type Stem = (typeof STEMS)[number]

/** One sound: a drum by its General MIDI key, anything else by its pitch. */
export interface Tone {
  stem: Stem
  midi: number
}

export interface BandNote extends Tone {
  /** Seconds from the first of the four bars, at the riff's own tempo. */
  at: number
  /** Seconds until it is let go. */
  hold: number
  /** 0–1. */
  level: number
}

export const SONG_S = LOOP.t1 - LOOP.t0
/** When one of the four bars (0–3) starts. */
export const barTime = (index: number) => barStart(index + 1)

/** How a note let go dies away, in seconds. */
export const DAMP_S = 0.06

const OPEN_GUITAR = [64, 59, 55, 50, 45, 40]
const OPEN_BASS = [43, 38, 33, 28]

/** How loud each part sits in the mix. */
const BALANCE: Record<Stem, number> = {
  vocals: 0.4,
  guitar: 0.62,
  bass: 0.6,
  keys: 0.3,
  drums: 0.62,
}

/** A player leans on the beat: the bar's first eighth most, then the third beat, then the others. */
const accent = (at: number) => {
  const eighth = Math.round(((at % BAR_S) / BAR_S) * 8) % 8
  return eighth === 0 ? 1 : eighth === 4 ? 0.9 : eighth % 2 === 0 ? 0.8 : 0.68
}

const inLoop = ({ t0 }: { t0: number }) => t0 >= LOOP.t0 - 1e-6 && t0 < LOOP.t1 - 1e-6

const note = (stem: Stem, midi: number, t0: number, hold: number, level = 1): BandNote => {
  const at = t0 - LOOP.t0
  return { stem, midi, at, hold, level: BALANCE[stem] * level * accent(at) }
}

const DRUM_LEVEL: Record<number, number> = { 36: 1.1, 38: 0.9, 42: 0.4, 49: 0.5 }

export const BAND: readonly BandNote[] = [
  // A singer leans into the high notes, not the beat.
  ...VOCAL_NOTES.filter(inLoop).map((n) => ({
    ...note('vocals', n.pitch, n.t0, n.t1 - n.t0),
    level: BALANCE.vocals * (0.5 + (n.pitch - 60) / 24),
  })),
  ...GUITAR_NOTES.filter(inLoop).map((n) =>
    note('guitar', (OPEN_GUITAR[n.string - 1] ?? 40) + n.fret, n.t0, (n.t1 - n.t0) * 1.6),
  ),
  ...BASS_NOTES.filter(inLoop).map((n) =>
    note('bass', (OPEN_BASS[n.string - 1] ?? 28) + n.fret, n.t0, n.t1 - n.t0),
  ),
  ...PIANO_NOTES.filter(inLoop).map((n) => note('keys', n.pitch, n.t0, n.t1 - n.t0)),
  ...DRUM_HITS.filter(inLoop).map((n) =>
    note('drums', n.gmNote, n.t0, 2, DRUM_LEVEL[n.gmNote] ?? 0.9),
  ),
].sort((a, b) => a.at - b.at)

export const toneKey = ({ stem, midi }: Tone) => `${stem}:${midi}`

/** Every different sound the band needs, the first heard first. */
export const TONES: readonly Tone[] = [
  ...new Map(BAND.map(({ stem, midi }) => [toneKey({ stem, midi }), { stem, midi }])).values(),
]
