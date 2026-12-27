import type { Analysis, CorrectionOp, LoopClip, PlayerState, SongDetail } from '@splitune/contracts'
import beats from '@splitune/contracts/fixtures/beats.json'
import chords from '@splitune/contracts/fixtures/chords.json'
import notes from '@splitune/contracts/fixtures/notes.guitar.json'
import presence from '@splitune/contracts/fixtures/presence.json'
import stems from '@splitune/contracts/fixtures/stems.json'
import summary from '@splitune/contracts/fixtures/summary.json'
import type { QueryClient } from '@tanstack/react-query'
import type { z } from 'zod'
import { orpc } from '@/lib/api'
import { type MeData, meQuery } from '@/lib/session'
import { statsQuery, workerStatusQuery } from '../library/queries'
import { analysis, detail, ME, STATS, WORKER_ONLINE } from '../story-fixtures'
import type { FetchAudio } from './practice-sound'

// Story data for the practice screen (Screens/Practice, Screens/Onboarding). Nothing reaches the
// network.

export type Kind =
  | 'beats'
  | 'stems'
  | 'chords'
  | 'notes.guitar'
  | 'summary'
  | 'notes.piano'
  | 'notes.bass'
  | 'notes.vocals'
  | 'notes.drums'
  | 'presence'
/** Every artefact of the guitar song. */
export const ALL: Kind[] = ['beats', 'stems', 'chords', 'notes.guitar', 'summary']
/** Every artefact of the song as a bass part. */
export const ALL_BASS: Kind[] = ['beats', 'stems', 'chords', 'notes.bass', 'summary']
const IDS: Kind[] = [...ALL, 'notes.piano', 'notes.bass', 'notes.vocals', 'notes.drums', 'presence']
export const artefactId = (kind: Kind) =>
  `00000000-0000-4000-9000-${String(IDS.indexOf(kind) + 1).padStart(12, '0')}`

export type Patch = {
  summary?: unknown
  chords?: unknown
  running?: boolean
  /** A running analysis whose stages last moved this many minutes ago (13 §4). */
  quietMinutes?: number
  /** The sweeper removed the stems' audio (15 §3). */
  stemsPurged?: boolean
  /** A stage that failed and fell back (27 §3.7.3 "Failed stage"). */
  failedStage?: string
  /** A URL import with its downloaded video (13 §6a); an empty clip, so nothing is fetched. */
  video?: boolean
  /** The learner's part, when not the fixture's guitar. */
  instrument?: 'piano' | 'bass' | 'vocals' | 'drums'
  /** The stems, when not the fixture's guitar ones. */
  stems?: unknown
  /** The part's notes, instead of the fixture's guitar riff (or piano part). */
  notes?: unknown
  /** The account, when not the Free one (a paid plan's entitlements). */
  me?: MeData
  /** The learner plays left-handed (Settings → Profile). */
  leftHanded?: boolean
  /** The view saved on the last visit (resume, 13 §5). */
  savedView?: 'tab' | 'chords_only'
  /** The whole saved state of the last visit, when more than one thing of it matters. */
  saved?: z.infer<typeof PlayerState>
  /** What each part was left on (29 §5): its view, tuning and fingering. */
  savedParts?: z.infer<typeof PlayerState>['parts']
  /** A newer analysis is running while this finished one is practised (29 §6). */
  finding?: boolean
  /** Documents by kind over the fixtures' (a song with several parts' notes). */
  docs?: Partial<Record<Kind, unknown>>
  /** A song-level analysis (29): no requested instrument, and these stages over the fixture's. */
  songLevel?: Record<
    string,
    { status: 'done' | 'skipped' | 'running' | 'pending'; error_code?: string }
  >
  /** The song has never been practised: nothing is saved in its player state, so a song with
   * several parts asks which one the learner plays before it opens (27 §3.7.8). */
  fresh?: boolean
  /** The whole analysis failed (27 §3.11 failure card). */
  analysisFailed?: boolean
  /** The processing machine is offline while the analysis waits (27 §3.7.3). */
  workerOffline?: boolean
  /** The song's saved clips; the first is the one left selected (resume, 13 §5). */
  clips?: StoryClip[]
  /** `v1.speed_trainer` switched off for this account (16 §5). */
  ladderFlagOff?: boolean
  /** Edits already saved on the server (Your edits, 27 §3.7.4), oldest first. */
  corrections?: { chords?: StoryOp[]; notes?: StoryOp[] }
}

export type StoryOp = z.infer<typeof CorrectionOp>

export type StoryClip = z.infer<typeof LoopClip>

/** A saved clip on the fixture's grid (4/4, bar n from 0.5 + 2.4 n s; bars are 1-based here). */
export function storyClip(
  n: number,
  name: string | null,
  from: number,
  to: number,
  patch: Partial<StoryClip> = {},
): StoryClip {
  return {
    id: `00000000-0000-4000-a000-${String(n).padStart(12, '0')}`,
    song_id: SONG_ID,
    name,
    start_bar: from - 1,
    start_beat: 1,
    end_bar: to - 1,
    end_beat: 4,
    start_s: 0.5 + 2.4 * (from - 1),
    end_s: 0.5 + 2.4 * to,
    rest_between: 'none',
    count_in_bars: 1,
    trainer: null,
    best_clean_tempo_pct: null,
    created_at: '2026-10-22T10:00:00Z',
    ...patch,
  }
}

/** The ladder's defaults (12 §5) as a stored trainer, at a place on it. */
export function storyLadder(
  patch: Partial<NonNullable<StoryClip['trainer']>> = {},
): NonNullable<StoryClip['trainer']> {
  return {
    start_pct: 70,
    end_pct: 100,
    step_pct: 5,
    plays_per_step: 3,
    count_in_each_pass: true,
    drop_after_misses: 2,
    on_goal: 'keep',
    ...patch,
  }
}

// A piano song on the same 8 bars (4/4, bar n from 0.5 + 2.4 n s): E♭ major as the chord model
// labels it, with sharps (D#:maj7), so the chart's key spelling shows. An N.C. bar, a change on
// beat 3 (an unsure A#:7) and a slash-free run of E♭maj7 over two bars.
const BAR = (n: number, beat = 0) => Math.round((0.5 + n * 2.4 + beat * 0.6) * 10) / 10
const PIANO_SEGMENTS: [string, number, number, number][] = [
  ['N', 0, BAR(1), 0.9],
  ['D#:maj7', BAR(1), BAR(2), 0.9],
  ['G#:maj7', BAR(2), BAR(2, 2), 0.88],
  ['A#:7', BAR(2, 2), BAR(3), 0.2],
  ['D#:maj7', BAR(3), BAR(5), 0.92],
  ['G#:min7', BAR(5), BAR(5, 2), 0.6],
  ['B:maj7', BAR(5, 2), BAR(6), 0.8],
  ['F:min7', BAR(6), BAR(7), 0.9],
  ['G#:maj', BAR(7), 20.5, 0.9],
]
// The piano part over those chords, as notes.piano. The unsure B♭7 half bar is low confidence,
// the G♯m7 one medium.
type PianoBeat = [bar: number, beat: number, beats: number, pitches: number[], confidence?: number]
const PIANO_PART: PianoBeat[] = [
  [0, 0, 1, [67]],
  [0, 1, 1, [70]],
  [0, 2, 1, [75]],
  [0, 3, 1, [74]],
  [1, 0, 2, [39, 55, 58, 62]],
  [1, 2, 2, [46, 55, 58, 62]],
  [2, 0, 2, [44, 56, 60, 63]],
  [2, 2, 2, [46, 56, 58, 62], 0.3],
  [3, 0, 2, [39, 55, 58, 62]],
  [3, 2, 1, [46, 70]],
  [3, 3, 1, [72]],
  [4, 0, 4, [39, 55, 58, 62]],
  [5, 0, 2, [44, 59, 63, 66], 0.55],
  [5, 2, 2, [47, 58, 63, 66]],
  [6, 0, 2, [41, 56, 60, 63]],
  [6, 2, 2, [48, 56, 60, 63]],
  [7, 0, 4, [44, 56, 60, 63]],
]
export const PIANO_NOTES = {
  ...notes,
  artefact: 'notes.piano',
  instrument: 'piano',
  models: [{ ...notes.models[0], model_id: 'transkun/2.0', version: '2.0.1' }],
  params: { calibration: { bands: { high: 0.7, medium: 0.4 } } },
  notes: PIANO_PART.flatMap(([bar, beat, beats, pitches, confidence = 0.92], i) =>
    pitches.map((pitch_midi, k) => ({
      id: `p${String(i * 8 + k).padStart(6, '0')}`,
      onset_s: BAR(bar, beat),
      offset_s: BAR(bar, beat + beats) - 0.05,
      pitch_midi,
      velocity: 72,
      confidence,
      confidence_raw: 1,
      stem_id: 'piano',
    })),
  ),
  // The sustain pedal (step 24): down just after each chord bar's downbeat, lifted at the next.
  sustain: [1, 2, 3, 5, 6, 7].map((bar) => ({
    on_s: BAR(bar) + 0.1,
    off_s: BAR(bar + 1),
  })),
}
// A hundred stops for piano's wait mode (21 V5), a sixteenth apart (notes are drawn on the sixteenth grid): single notes, and a triad on
// every fourth. No two neighbours share a key, so each stop needs its own keys.
export const WAIT_STOPS: number[][] = Array.from({ length: 100 }, (_, i) =>
  i % 4 === 0 ? [48 + (i % 12), 52 + (i % 12), 55 + (i % 12)] : [62 + ((i * 7) % 24)],
)
export const PIANO_WAIT_NOTES = {
  ...PIANO_NOTES,
  sustain: [],
  notes: WAIT_STOPS.flatMap((pitches, i) =>
    pitches.map((pitch_midi, k) => ({
      id: `w${String(i * 8 + k).padStart(6, '0')}`,
      onset_s: Math.round((0.5 + i * 0.15) * 1000) / 1000,
      offset_s: Math.round((0.5 + i * 0.15 + 0.1) * 1000) / 1000,
      pitch_midi,
      velocity: 72,
      confidence: 0.92,
      confidence_raw: 1,
      stem_id: 'piano',
    })),
  ),
}
// Guitar and bass parts for Notes (step 18b) on the same grid, as notes.guitar / notes.bass.
type Part = [bar: number, beat: number, beats: number, pitches: number[], confidence?: number]
const partNotes = (instrument: 'guitar' | 'bass', part: Part[], strum = 0) => ({
  ...notes,
  artefact: `notes.${instrument}`,
  instrument,
  notes: part.flatMap(([bar, beat, beats, pitches, confidence = 0.92], i) =>
    pitches.map((pitch_midi, k) => ({
      id: `${instrument[0]}${String(i * 8 + k).padStart(6, '0')}`,
      onset_s: Math.round((BAR(bar, beat) + k * strum) * 1000) / 1000,
      offset_s: BAR(bar, beat + beats) - 0.05,
      pitch_midi,
      velocity: 72,
      confidence,
      confidence_raw: 1,
      stem_id: instrument,
    })),
  ),
})
const AM = [45, 52, 57, 60, 64]
const FMAJ7 = [53, 57, 60, 64]
const C = [48, 52, 55, 60, 64]
const G = [43, 47, 50, 55, 59, 67]
export const GUITAR_STRUMS = partNotes(
  'guitar',
  [AM, AM, FMAJ7, FMAJ7, C, C, G, G].flatMap((shape, bar): Part[] => [
    [bar, 0, 2, shape, bar === 6 ? 0.3 : 0.92],
    [bar, 2, 2, shape, bar === 5 ? 0.55 : 0.92],
  ]),
  0.006,
)
export const GUITAR_SHIFTS = partNotes('guitar', [
  [0, 0, 1, [57]],
  [0, 1, 1, [60]],
  [0, 2, 1, [64]],
  [0, 3, 1, [62]],
  [1, 0, 4, [57, 60, 64]],
  [2, 0, 1, [76]],
  [2, 1, 1, [74]],
  [2, 2, 1, [72]],
  [2, 3, 1, [71]],
  [3, 0, 2, [76, 72], 0.55],
  [3, 2, 2, [74]],
  [4, 0, 1, [55]],
  [4, 1, 1, [57]],
  [4, 2, 2, [60, 64]],
  [5, 0, 4, [52, 55, 60]],
  [6, 0, 1, [67]],
  [6, 1, 1, [69], 0.3],
  [6, 2, 2, [71]],
  [7, 0, 4, [43, 47, 50, 55, 59, 67]],
])
// Fix (s38): the fixture's song with spots to fix. The G of bars 7–8 is an unsure chord whose
// second guess has another root (E minor, "about 1 in 3"), the F of bars 3–4 an unsure one whose
// second guess keeps the root (Fmaj7); with the fixture's own unsure note in bar 4 that is a queue
// of three, the note first.
const fixSegments = (
  changes: Record<string, { confidence: number; label?: string; top_k: [string, number][] }>,
) =>
  chords.segments.map((segment) => {
    const change = changes[segment.id]
    return change
      ? {
          ...segment,
          label: change.label ?? segment.label,
          confidence: change.confidence,
          top_k: [
            { label: change.label ?? segment.label, prob: 1 - change.confidence },
            ...change.top_k.map(([label, prob]) => ({ label, prob })),
          ],
        }
      : segment
  })
export const FIX_CHORDS = {
  ...chords,
  segments: fixSegments({
    c0002: {
      confidence: 0.38,
      top_k: [
        ['F:maj7', 0.24],
        ['A:min', 0.1],
      ],
    },
    c0004: {
      confidence: 0.33,
      top_k: [
        ['E:min', 0.33],
        ['G:7', 0.2],
      ],
    },
  }),
}
/** Long names (27 §3.7.4 stories): F♯m7♭5 and its neighbours in the rows. */
export const FIX_CHORDS_LONG = {
  ...chords,
  segments: fixSegments({
    c0004: {
      confidence: 0.3,
      label: 'F#:hdim7',
      top_k: [
        ['F#:min7', 0.3],
        ['A:min6', 0.2],
        ['D:maj9', 0.1],
      ],
    },
  }),
}
/** Nothing unsure: the fixture's one unsure note made sure. */
export const FIX_NOTES_SURE = {
  ...notes,
  notes: notes.notes.map((note) => (note.confidence < 0.4 ? { ...note, confidence: 0.9 } : note)),
}
/** The G of bars 3-4 again in bars 7-8, unsure there: Replace all in this song has a second G. */
export const FIX_CHORDS_REPEAT = {
  ...chords,
  segments: fixSegments({
    c0004: {
      confidence: 0.33,
      top_k: [
        ['E:min', 0.33],
        ['G:7', 0.2],
      ],
    },
  }).map((segment) => (segment.id === 'c0002' ? { ...segment, label: 'G:maj' } : segment)),
}
/** Bar 7 mostly unsure: one shaky-bar spot instead of a mark per note (26 §5). */
export const FIX_NOTES_SHAKY = {
  ...notes,
  notes: notes.notes.map((note, i) =>
    i >= 24 && i <= 26 ? { ...note, confidence: 0.2 + (i - 24) * 0.05 } : note,
  ),
}

// Bar 4 is a run of sixteenths high on the neck with double stops: 22 notes in 16 columns, too
// many for any row of a 375 px phone at the smallest digits (26 §6.3). One of them is unsure, so
// the Fix page opens on it. The other bars hold four quarter notes.
export const CROWDED_BAR = partNotes(
  'guitar',
  Array.from({ length: 8 }, (_, bar) => bar).flatMap((bar): Part[] =>
    bar === 3
      ? Array.from(
          { length: 16 },
          (_, step): Part => [
            bar,
            step / 4,
            0.25,
            step % 3 === 0 ? [71 + (step % 4), 76 + (step % 5)] : [76 + (step % 5)],
            step === 5 ? 0.2 : 0.92,
          ],
        )
      : Array.from({ length: 4 }, (_, beat): Part => [bar, beat, 1, [57 + beat * 2]]),
  ),
)

/** Fret digits alphaTab drew that run into a neighbour on their string: "12 over 14" pairs. Bar
 * numbers (printed with two trailing spaces) are not fret digits. */
export function touchingDigits(score: Element): string[] {
  const digits = [...score.querySelectorAll('text')]
    .filter((t) => /^\d+$/.test(t.textContent ?? ''))
    .map((t) => ({ text: t.textContent ?? '', box: t.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 0)
  const touching: string[] = []
  for (const [i, a] of digits.entries()) {
    for (const b of digits.slice(i + 1)) {
      const sameString = Math.abs(a.box.top + a.box.height / 2 - (b.box.top + b.box.height / 2)) < 3
      const overlap = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left)
      if (sameString && overlap > 0) touching.push(`${a.text} over ${b.text}`)
    }
  }
  return touching
}

/** The fixture's riff with its lowest notes on a low D: the analysis suggests drop D, on evidence
 * too weak to apply by itself (07 §6.1). */
export const DROP_D_NOTES = {
  ...notes,
  tuning: {
    a4_cents: 0,
    a4_strength: 0.9,
    suggested: { name: 'drop_d', tuning_midi: [64, 59, 55, 50, 45, 38], confidence: 0.4 },
  },
  notes: notes.notes.map((note, i) =>
    i % 8 === 0
      ? { ...note, pitch_midi: 38, offset_s: Math.max(note.offset_s, note.onset_s + 0.2) }
      : note,
  ),
}

export const BASS_LINE = partNotes(
  'bass',
  [33, 33, 29, 29, 36, 36, 31, 31].flatMap((root, bar): Part[] => [
    [bar, 0, 1, [root]],
    [bar, 1, 1, [root + 7], bar === 3 ? 0.5 : 0.92],
    [bar, 2, 1, [root + 12]],
    [bar, 3, 1, [root + 7]],
  ]),
)

// A sung line for vocals' Melody (step 18c) in the fixture's A minor, as notes.vocals: four phrases
// (A, B, A′, C), sung a little off the beat as voices are.
type Sung = [pitch: number, beats: number, confidence?: number]
const VOCAL_PHRASES: [bar: number, beat: number, Sung[]][] = [
  [
    0,
    1,
    [
      [64, 1],
      [67, 1],
      [69, 1],
      [67, 1],
      [64, 2],
    ],
  ],
  [
    2,
    1,
    [
      [72, 1],
      [71, 1],
      [69, 1],
      [67, 1],
      [69, 2],
    ],
  ],
  [
    4,
    1,
    [
      [64, 1],
      [67, 1, 0.55],
      [69, 1],
      [67, 1],
      [64, 2],
    ],
  ],
  [
    6,
    1,
    [
      [67, 1],
      [69, 1],
      [84, 1, 0.2],
      [74, 1],
      [72, 2],
    ],
  ],
]
const JITTER = [0.02, -0.015, 0.01, -0.02, 0.015, 0]
export const VOCAL_PHRASE_COUNT = VOCAL_PHRASES.length
export const VOCAL_LINE = {
  ...notes,
  artefact: 'notes.vocals',
  instrument: 'vocals',
  models: [{ ...notes.models[0], model_id: 'basic-pitch/0.4.0', version: '0.4.0' }],
  notes: VOCAL_PHRASES.flatMap(([bar, beat, sung], p) => {
    let at = beat
    return sung.map(([pitch_midi, beats, confidence = 0.9], k) => {
      const onset = BAR(bar, at) + (JITTER[(p + k) % JITTER.length] ?? 0)
      at += beats
      return {
        id: `v${String(p * 8 + k).padStart(6, '0')}`,
        onset_s: Math.round(onset * 1000) / 1000,
        offset_s: Math.round((onset + beats * 0.6 * 0.9) * 1000) / 1000,
        pitch_midi,
        velocity: 72,
        confidence,
        confidence_raw: 1,
        stem_id: 'vocals',
      }
    })
  }),
}
const CURVE_HOP = 0.01
const hzOf = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12)
/** The same line from the sung chain (step 23), with the voice as it was measured: each note
 * scooped into from below and held with a little vibrato, a glide into a note that starts where
 * the last one ended, the unsure notes voiced weakly, silence between. */
export const VOCAL_LINE_MEASURED = (() => {
  const frames = Math.ceil(notes.duration_s / CURVE_HOP)
  const hz = new Array<number>(frames).fill(0)
  const voicing = new Array<number>(frames).fill(0.02)
  for (const note of VOCAL_LINE.notes) {
    const from = Math.round(note.onset_s / CURVE_HOP)
    const to = Math.min(frames, Math.round((note.offset_s + 0.06) / CURVE_HOP))
    for (let i = from; i < to; i++) {
      const t = (i - from) * CURVE_HOP
      const scoop = -1.2 * Math.max(0, 1 - t / 0.08)
      const vibrato = t > 0.15 ? 0.25 * Math.sin(2 * Math.PI * 5.5 * (t - 0.15)) : 0
      hz[i] = Math.round(hzOf(note.pitch_midi + scoop + vibrato) * 10) / 10
      voicing[i] = note.confidence < 0.5 ? 0.4 : 0.92
    }
  }
  return {
    ...VOCAL_LINE,
    models: [
      { ...notes.models[0], model_id: 'rmvpe/rvc-20230718', version: 'rvc-20230718' },
      { ...notes.models[0], model_id: 'game-small/1.0.3-small', version: '1.0.3-small' },
    ],
    params: { ...notes.params, voicing_on: 0.5, voicing_off: 0.3 },
    f0: { hop_s: CURVE_HOP, hz, voicing_prob: voicing },
  }
})()

/** The vocal song's stems: a two-stem run, so the vocals and the song without them. */
export const VOCAL_STEMS = {
  ...stems,
  stems: stems.stems.flatMap((stem) =>
    stem.kind === 'isolated' && stem.instrument === 'guitar'
      ? [{ ...stem, stem_id: 'vocals', instrument: 'vocals' }]
      : stem.kind === 'mix_minus'
        ? [{ ...stem, stem_id: 'mix_minus_vocals' }]
        : [],
  ),
}

const GUITAR_STEM = stems.stems.find(
  (stem) => stem.stem_id === 'guitar',
) as (typeof stems.stems)[number]
const MIX_MINUS = stems.stems.find(
  (stem) => stem.kind === 'mix_minus',
) as (typeof stems.stems)[number]
const isolatedStem = (instrument: string, rough = false) => ({
  ...GUITAR_STEM,
  stem_id: instrument,
  instrument,
  files: GUITAR_STEM.files.map((file) => ({
    ...file,
    path: file.path.replace('guitar', instrument),
  })),
  quality_hint: rough ? 'rough' : 'good',
})
/** Every stem of a six-stem run for a guitarist (s40a), the piano marked rough. */
export const SIX_STEMS = {
  ...stems,
  stems: [
    ...['guitar', 'vocals', 'bass', 'drums'].map((instrument) => isolatedStem(instrument)),
    isolatedStem('piano', true),
    isolatedStem('other'),
    MIX_MINUS,
  ],
}
/** A guitarist's stems from before s40a, or a run with only the target: your part and the band. */
export const TWO_STEMS = { ...stems, stems: [GUITAR_STEM, MIX_MINUS] }
export const VOCAL_SUMMARY = {
  ...summary,
  per_instrument: [
    {
      instrument: 'vocals',
      note_confidence_mean: 0.82,
      fraction_low_conf: 0.05,
      recommended_view: 'f0',
      reasons: [],
    },
  ],
}

// How long each step usually takes, with the four other transcriptions a song-level run has: a
// time left is only said when every step still to run has one.
const SONG_STATS: typeof STATS = {
  stages: [
    ...STATS.stages,
    { stage: 'notes.bass', median_s: 4, runs: 20 },
    { stage: 'notes.piano', median_s: 6, runs: 20 },
    { stage: 'notes.drums', median_s: 3, runs: 20 },
    { stage: 'notes.vocals', median_s: 5, runs: 20 },
  ],
}

// A drum part on the same 8 bars, as notes.drums from a 5-class transcriber. Hi-hat, tom and
// cymbal pieces are guesses (`approximate`).
const drumHits = (swing: boolean) => {
  const rows: [gm: number, t: number, confidence?: number][] = []
  for (let bar = 0; bar < 8; bar++) {
    if (bar === 3 || bar === 7) {
      rows.push([36, BAR(bar)])
      for (let k = 0; k < 4; k++) rows.push([38, BAR(bar, k / 2)])
      for (let k = 0; k < 4; k++) rows.push([k < 2 ? 50 : 43, BAR(bar, 2 + k / 2)])
      continue
    }
    rows.push([36, BAR(bar)], [36, BAR(bar, 2)], [38, BAR(bar, 1)], [38, BAR(bar, 3)])
    const offbeat = swing && (bar === 4 || bar === 5) ? 2 / 3 : 1 / 2
    for (let beat = 0; beat < 4; beat++) {
      rows.push(bar === 2 ? [42, BAR(bar, beat), 0.55] : [42, BAR(bar, beat)])
      rows.push([42, Math.round((0.5 + bar * 2.4 + (beat + offbeat) * 0.6) * 1000) / 1000])
    }
  }
  rows.push(
    [49, BAR(0)],
    [38, BAR(5, 1) - 0.015],
    [38, BAR(6, 1.75), 0.25],
    [38, BAR(6, 3.75), 0.25],
  )
  rows.sort((a, b) => a[1] - b[1] || a[0] - b[0])
  const CLASS: Record<number, string> = {
    36: 'kick',
    38: 'snare',
    42: 'hihat',
    43: 'toms',
    50: 'toms',
    49: 'cymbals',
  }
  return rows.map(([gm, t, confidence = 0.93], i) => {
    const class5 = CLASS[gm] as string
    return {
      id: `d${String(i).padStart(6, '0')}`,
      onset_s: t,
      class5,
      gm_note: gm,
      approximate: class5 !== 'kick' && class5 !== 'snare',
      confidence,
      confidence_raw: confidence,
    }
  })
}
const { notes: _guitarNotes, ...header } = notes
const drumNotes = (swing: boolean) => ({
  ...header,
  artefact: 'notes.drums',
  instrument: 'drums',
  models: [
    { ...notes.models[0], model_id: 'adtof/frame_rnn_adtof_all', version: 'adtofAll_0-pt-85c192e' },
  ],
  params: { calibration: { bands: { high: 0.7, medium: 0.4 } } },
  hits: drumHits(swing),
})
export const DRUM_NOTES = drumNotes(false)
export const DRUM_NOTES_SWING = drumNotes(true)
/** The fixture's stems with the drums as the learner's part and its mix-minus. */
export const DRUM_STEMS = {
  ...stems,
  stems: stems.stems
    .filter((stem) => !(stem.kind === 'isolated' && stem.instrument === 'guitar'))
    .map((stem) => (stem.kind === 'mix_minus' ? { ...stem, stem_id: 'mix_minus_drums' } : stem)),
}
// A band song analysed once (29): every stem of one run with no mix-minus, and notes for guitar,
// bass and vocals; the analysis looked for piano and drums and did not find them.
export const BAND_STEMS = {
  ...stems,
  stems: ['guitar', 'bass', 'vocals', 'other'].map((instrument) => ({
    ...GUITAR_STEM,
    stem_id: instrument,
    instrument,
  })),
}
export const BAND_KINDS: Kind[] = [
  'beats',
  'stems',
  'chords',
  'notes.guitar',
  'notes.bass',
  'notes.vocals',
  'summary',
]
// Where each instrument of the band song plays (stem_post's presence): the guitar all through,
// the bass from the second bar with a rest, the voice in two phrases; no piano, no drums.
export const BAND_PRESENCE = {
  ...presence,
  instruments: [
    {
      instrument: 'guitar',
      present_prob: 0.97,
      activity: [{ t0: 0.4, t1: 19.8, energy_ratio: 0.58 }],
      bleed_suspected: false,
    },
    {
      instrument: 'bass',
      present_prob: 0.94,
      activity: [
        { t0: 2.6, t1: 9.4, energy_ratio: 0.4 },
        { t0: 11.2, t1: 19.6, energy_ratio: 0.42 },
      ],
      bleed_suspected: false,
    },
    {
      instrument: 'vocals',
      present_prob: 0.9,
      activity: [
        { t0: 5.1, t1: 8.9, energy_ratio: 0.3 },
        { t0: 13.4, t1: 17.2, energy_ratio: 0.33 },
      ],
      bleed_suspected: false,
    },
    { instrument: 'piano', present_prob: 0.05, activity: [], bleed_suspected: false },
    { instrument: 'drums', present_prob: 0.04, activity: [], bleed_suspected: false },
  ],
}
const bandPart = (instrument: string, view: string) => ({
  instrument,
  note_confidence_mean: 0.82,
  fraction_low_conf: 0.1,
  recommended_view: view,
  reasons: view === 'chords_only' ? ['low_confidence'] : [],
})
const PART_ABSENT = { status: 'skipped' as const, error_code: 'part_absent' }
/** The band song; `bass`: what the bass part opens on. */
export const band = (bass: 'tab' | 'chords_only' = 'tab'): Patch => ({
  summary: {
    ...summary,
    per_instrument: [bandPart('guitar', 'tab'), bandPart('bass', bass), bandPart('vocals', 'f0')],
  },
  stems: BAND_STEMS,
  docs: { 'notes.bass': BASS_LINE, 'notes.vocals': VOCAL_LINE },
  songLevel: {
    'notes.bass': { status: 'done' },
    'notes.vocals': { status: 'done' },
    'notes.piano': PART_ABSENT,
    'notes.drums': PART_ABSENT,
  },
})

/** A drum song whose hits passed the quality gate: the grid by default. */
export const DRUM_SUMMARY = {
  ...summary,
  per_instrument: [
    {
      instrument: 'drums',
      note_confidence_mean: 0.88,
      fraction_low_conf: 0.02,
      recommended_view: 'drum_grid',
      reasons: [],
    },
  ],
}

const pianoSummary = (view: 'roll' | 'chords_only') => ({
  ...summary,
  per_instrument: [
    {
      instrument: 'piano',
      note_confidence_mean: 0.85,
      fraction_low_conf: 0.12,
      recommended_view: view,
      reasons: view === 'roll' ? [] : ['quality_gate_failed'],
    },
  ],
})
/** A piano song whose notes passed the quality gate (the falling notes by default), or not. */
export const PIANO_SUMMARY = pianoSummary('roll')
export const PIANO_SUMMARY_BELOW_GATE = pianoSummary('chords_only')

export const DOCS: Partial<Record<Kind, unknown>> = {
  beats,
  stems,
  chords,
  'notes.guitar': notes,
  summary,
  'notes.piano': PIANO_NOTES,
  'notes.drums': DRUM_NOTES,
  presence: BAND_PRESENCE,
}

export const PIANO_CHORDS = {
  ...chords,
  key: { tonic: 'D#', mode: 'major', confidence: 0.74 },
  segments: PIANO_SEGMENTS.map(([label, t0, t1, confidence], i) => ({
    id: `p${String(i).padStart(4, '0')}`,
    confidence,
    t0,
    t1,
    label,
    top_k: [{ label, prob: confidence }],
    beat_aligned: true,
  })),
}

export function seed(kinds: Kind[], patch: Patch = {}) {
  return (client: QueryClient) => {
    const base = analysis(
      1,
      patch.analysisFailed ? 'failed' : patch.running || patch.workerOffline ? 'running' : 'done',
    )
    // The fixture's stages are the guitar song's: another part has its own notes stage.
    const done = patch.instrument
      ? {
          ...base,
          requested_instrument: patch.instrument,
          stages: Object.fromEntries(
            Object.entries(base.stages).map(([stage, state]) => [
              stage === 'notes.guitar' ? `notes.${patch.instrument}` : stage,
              state,
            ]),
          ),
        }
      : base
    const failed = patch.failedStage
      ? {
          ...done,
          stages: {
            ...done.stages,
            [patch.failedStage]: {
              status: 'failed' as const,
              fallback_reason:
                patch.failedStage === 'separate'
                  ? 'stems_unavailable'
                  : `${patch.failedStage}_none`,
            },
          },
        }
      : done
    const whole = patch.songLevel
      ? { ...failed, requested_instrument: null, stages: { ...failed.stages, ...patch.songLevel } }
      : failed
    const since = new Date(Date.now() - (patch.quietMinutes ?? 0) * 60_000).toISOString()
    const quiet = patch.quietMinutes
      ? {
          created_at: since,
          stages: Object.fromEntries(
            Object.entries(whole.stages).map(([stage, state]) => [
              stage,
              {
                ...state,
                ...('started_at' in state ? { started_at: since } : {}),
                ...('finished_at' in state ? { finished_at: since } : {}),
              },
            ]),
          ),
        }
      : {}
    const run = patch.video
      ? { ...whole, stages: { ...whole.stages, url_import: { status: 'done' as const } } }
      : whole
    const entries = kinds.map((kind) => ({
      id: artefactId(kind),
      kind,
      version: 1,
      bytes: 100,
      sha256: '0'.repeat(64),
      created_at: '2026-10-22T10:00:00Z',
      purged_at: kind === 'stems' && patch.stemsPurged ? '2026-10-01T03:30:00Z' : null,
    }))
    const withArtefacts: z.infer<typeof Analysis> = { ...run, ...quiet, artefacts: entries }
    const song: z.infer<typeof SongDetail> = {
      ...detail(1, withArtefacts),
      ...(patch.video ? { source_kind: 'url' as const } : {}),
      ...(patch.instrument ? { instrument: patch.instrument } : {}),
      // A song that has been practised before, unless the story is about its first opening.
      player_state: patch.fresh ? {} : { position_s: 0 },
      ...(patch.savedView ? { player_state: { view: patch.savedView } } : {}),
      ...(patch.saved ? { player_state: patch.saved } : {}),
      ...(patch.savedParts ? { player_state: { parts: patch.savedParts } } : {}),
      ...(patch.clips?.[0] ? { player_state: { selected_loop_id: patch.clips[0].id } } : {}),
      duration_s: 20.5,
      artefacts: entries,
      ...(patch.finding
        ? { latest_analysis: analysis(2, 'running'), finished_analysis: withArtefacts }
        : {}),
    }
    if (patch.finding) {
      client.setQueryData(
        orpc.analyses.get.queryKey({ input: { id: analysis(2, 'running').id } }),
        analysis(2, 'running'),
      )
    }
    if (patch.video) {
      client.setQueryData(orpc.songs.mediaUrl.queryKey({ input: { id: song.id, kind: 'video' } }), {
        url: 'data:video/mp4,',
        expires_at: '2026-10-22T10:15:00Z',
      })
    }
    client.setQueryData(orpc.songs.get.queryKey({ input: { id: song.id } }), song)
    client.setQueryData(orpc.analyses.get.queryKey({ input: { id: run.id } }), withArtefacts)
    client.setQueryData(orpc.loops.list.queryKey({ input: { id: song.id } }), {
      items: patch.clips ?? [],
    })
    client.setQueryData(statsQuery.queryKey, SONG_STATS)
    client.setQueryData(
      workerStatusQuery.queryKey,
      patch.workerOffline ? { ...WORKER_ONLINE, online: false } : WORKER_ONLINE,
    )
    client.setQueryData(meQuery.queryKey, {
      ...(patch.me ?? ME),
      ...(patch.leftHanded ? { handedness: 'left' as const } : {}),
      ...(patch.ladderFlagOff ? { flags: { 'v1.speed_trainer': false } } : {}),
    })
    for (const kind of kinds) {
      const saved =
        kind === 'chords'
          ? patch.corrections?.chords
          : kind.startsWith('notes.')
            ? patch.corrections?.notes
            : undefined
      client.setQueryData(
        orpc.artefacts.listCorrections.queryKey({ input: { id: artefactId(kind) } }),
        {
          ops: (saved ?? []).map((op, i) => ({
            rev: i + 1,
            client_op_id: `00000000-0000-7000-8000-${String(i + 1).padStart(12, '0')}`,
            op,
            created_at: '2026-10-20T09:00:00Z',
          })),
        },
      )
      const doc = patch.docs?.[kind]
        ? patch.docs[kind]
        : kind === 'summary' && patch.summary
          ? patch.summary
          : kind === 'stems' && patch.stems
            ? patch.stems
            : kind === 'chords' && patch.chords
              ? patch.chords
              : kind.startsWith('notes.') && patch.notes
                ? patch.notes
                : DOCS[kind]
      if (doc) client.setQueryData(['artefact-doc', artefactId(kind)], doc)
    }
  }
}

// 20.5 s of a quiet plucked 220 Hz tone as a WAV, for every stem and the song's own audio.
export function toneWav(): ArrayBuffer {
  const rate = 22_050
  const frames = Math.round(20.5 * rate)
  const buffer = new ArrayBuffer(44 + frames * 2)
  const view = new DataView(buffer)
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i))
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + frames * 2, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, frames * 2, true)
  for (let i = 0; i < frames; i++) {
    const t = i / rate
    const sample = 0.3 * Math.exp(-3 * ((t + 0.1) % 0.6)) * Math.sin(2 * Math.PI * 220 * t)
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true)
  }
  return buffer
}

export const tone: FetchAudio = async () => toneWav()

export const SONG_ID = detail(1, null).id

// A coarse-pointer layout as its feature queries report it (26 §7): the story runner has no touch
// emulation, so the queries are answered as that device would. Tablet landscape by default.
export const coarse = (answers: Record<string, boolean> = {}) => {
  const matchMedia = window.matchMedia
  const device: Record<string, boolean> = {
    '(pointer: coarse)': true,
    '(max-width: 640px)': false,
    '(max-height: 640px)': false,
    '(orientation: landscape)': true,
    ...answers,
  }
  window.matchMedia = (query) => {
    const matches = device[query]
    if (matches === undefined) return matchMedia.call(window, query)
    return {
      matches,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }
  }
  return () => {
    window.matchMedia = matchMedia
  }
}
