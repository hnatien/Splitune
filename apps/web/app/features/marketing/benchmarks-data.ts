// The figures of the Benchmarks page (27 §3.2), each as its report gives it (0–1, a mean over the
// recordings of a test set). Everything the page shows is derived from this file, so a headline
// and the row under it can never disagree. To update: run the part's report under
// `services/ml/eval/`, copy the held-out figures here, and move `MEASURED` on.
//
// Every figure is held out: the half of a test set that no threshold, shift or confidence table
// was fitted on (`report` in p2b and p2v, `test` in p2p and p2d, the non-fit ids of p2g), on the
// input an analysis feeds the stage (the separated stem; the recording itself for a solo piano).
// `before` is the chain that ran until the December 2026 accuracy pass, on the same recordings.

/** The day of the newest figure here (the guitar report). */
export const MEASURED = new Date(Date.UTC(2026, 11, 18))

/** The day of the accuracy pass that last changed bass and vocals (docs/progress-log.md). */
export const PASS = new Date(Date.UTC(2026, 11, 17))

/** What a score is out of. */
export const SCALE = 100

/** How near its reference a note must start to count (mir_eval `onset_tolerance`, in ms). */
export const ONSET_MS = 50

/** How much later the pop songs' labels are read (p2v.py `ST500_LEAD_S`, in ms). */
export const POP_LABEL_SHIFT_MS = 50

export const PARTS = ['guitar', 'bass', 'piano', 'drums', 'vocals'] as const
export type Part = (typeof PARTS)[number]

export type TestSet = {
  id: string
  /** Held-out recordings scored. */
  recordings: number
  /** Note F1: onset within 50 ms and the pitch (or the drum) right. */
  f1: number
  /** Of the notes written, the share that are right. */
  precision: number
  /** Of the notes played, the share that are found. */
  recall: number
  /** The same score for the chain before the last change, where there was one. */
  before?: number
}

export const TEST_SETS = {
  // results/p2g/2026-12-18-guitar-fl.md, "Held out", stem.hard, chain `gfl` against `s27`.
  guitar: [
    { id: 'guitarset', recordings: 33, f1: 0.888, precision: 0.904, recall: 0.878, before: 0.867 },
    { id: 'idmt', recordings: 20, f1: 0.811, precision: 0.824, recall: 0.822, before: 0.749 },
    { id: 'techs', recordings: 24, f1: 0.6, precision: 0.714, recall: 0.582, before: 0.503 },
  ],
  // results/p2b/2026-12-17-candidates.md, "Held out", real-electric · stem, chain `kong` against
  // `shipped`; results/p2/2026-12-17.csv, bass, stem, `kong` against `basic_pitch`. The upright
  // tier (0.908) is the model's own training recordings and is left out.
  bass: [
    { id: 'slakh', recordings: 19, f1: 0.953, precision: 0.961, recall: 0.948, before: 0.811 },
    { id: 'electric', recordings: 9, f1: 0.803, precision: 0.89, recall: 0.737, before: 0.631 },
  ],
  // results/p2p/2026-12-17-acc-baseline.csv, chain `final`, condition `chosen`, split `test`.
  // (The report's own table averages both splits: 0.931, 0.960, 0.957, 0.877, 0.869.)
  piano: [
    { id: 'real_band', recordings: 4, f1: 0.9694, precision: 0.9784, recall: 0.9607 },
    { id: 'real_solo', recordings: 6, f1: 0.9563, precision: 0.9709, recall: 0.9429 },
    { id: 'pop_solo', recordings: 6, f1: 0.9348, precision: 0.9447, recall: 0.9278 },
    { id: 'pop_band', recordings: 8, f1: 0.8972, precision: 0.9374, recall: 0.8707 },
    { id: 'legacy', recordings: 16, f1: 0.8588, precision: 0.9271, recall: 0.8398 },
  ],
  // results/p2d/2026-12-17-acc-baseline.csv, chain `shipped`, condition `chosen`, split `test`.
  drums: [
    { id: 'solo', recordings: 2, f1: 0.956, precision: 0.9298, recall: 0.9843 },
    { id: 'machine', recordings: 2, f1: 0.9232, precision: 0.8996, recall: 0.9497 },
    { id: 'mdb', recordings: 4, f1: 0.8055, precision: 0.8211, recall: 0.7963 },
    { id: 'rendered', recordings: 9, f1: 0.7782, precision: 0.8496, recall: 0.736 },
    { id: 'enst', recordings: 4, f1: 0.7741, precision: 0.7785, recall: 0.7743 },
  ],
  // results/p2v/2026-12-17-pitch-rule-final.csv, chain `final-sw` (what a song-level analysis
  // runs), condition `stem`: COnP, the onset and the pitch both right. `before` is the same
  // chain without the pitch rule (results/p2v/2026-12-17-remeasure.md).
  vocals: [
    { id: 'pop', recordings: 31, f1: 0.643, precision: 0.6228, recall: 0.6679, before: 0.641 },
    { id: 'solo', recordings: 20, f1: 0.6066, precision: 0.6747, recall: 0.5543, before: 0.587 },
  ],
} as const satisfies Record<Part, readonly TestSet[]>

/** Figures beside a part's test sets, from the same reports. */
export const EXTRA = {
  guitar: {
    // "Tab F1, as played": the note on the string and fret the player used, in TEST_SETS' order.
    tab: [0.734, 0.421, 0.41],
    // "Other measurements": held-out reference bends found, of those in the references.
    bends: { found: 38, of: 52 },
  },
  piano: {
    // "calibration (chosen input, held-out notes)": precision of the notes in each band, which
    // are the marks the practice screen draws (26 §5).
    sure: 0.965,
    probably: 0.695,
    unsure: 0.405,
    // "Hands", splitHands over all 231 ASAP pieces: notes on the score's staff (its two staves,
    // not the player's hands; scores, not recordings).
    staff: 0.881,
    staffScores: 231,
  },
  drums: {
    // Mean F1 per class over the 21 held-out recordings (the recordings that have the class).
    pieces: [
      { id: 'kick', f1: 0.8802 },
      { id: 'snare', f1: 0.7839 },
      { id: 'hihat', f1: 0.7614 },
      { id: 'cymbals', f1: 0.5053 },
      { id: 'toms', f1: 0.3179 },
    ],
  },
  vocals: {
    // "Second annotator against the first", COnP over the 20 solo-singer excerpts.
    annotators: 0.733,
  },
} as const

/** A part's test sets, in the order the page lists them. */
export const setsOf = (part: Part): readonly TestSet[] => TEST_SETS[part]

/** A 0–1 figure as the page shows it: a whole number out of 100. */
export const score = (value: number) => Math.round(value * SCALE)

/**
 * A 0–1 figure to one decimal out of 100, for the figures a report gives at three decimals that
 * sit on the edge of two whole numbers (piano's 0.965, 0.695 and 0.405): nothing is rounded.
 */
export const tenths = (value: number) => (Math.round(value * SCALE * 10) / 10).toFixed(1)

/** The part whose test sets differ the most, and the part whose weakest set scores highest. */
export function extremes(): { widest: Part; steadiest: Part } {
  const spread = (part: Part) => range(part).high - range(part).low
  return {
    widest: PARTS.reduce((a, b) => (spread(b) > spread(a) ? b : a)),
    steadiest: PARTS.reduce((a, b) => (range(b).low > range(a).low ? b : a)),
  }
}

/** The lowest and highest score among a part's test sets. */
export function range(part: Part): { low: number; high: number } {
  const scores = setsOf(part).map((set) => score(set.f1))
  return { low: Math.min(...scores), high: Math.max(...scores) }
}

export const TOTAL_SETS = PARTS.reduce((sum, part) => sum + setsOf(part).length, 0)
export const TOTAL_RECORDINGS = PARTS.reduce(
  (sum, part) => sum + setsOf(part).reduce((n, set) => n + set.recordings, 0),
  0,
)
