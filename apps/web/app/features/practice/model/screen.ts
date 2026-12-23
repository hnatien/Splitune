import { type Instrument, instrumentProfile } from '@splitune/contracts'
import type { z } from 'zod'
import { isPhone, type PracticeLayout } from '../layout'

// What the practice screen shows (12 §2–3, 27 §3.7). Pure, so every combination is a table test.

export interface Layers {
  beats: boolean
  stems: boolean
  chords: boolean
  tab: boolean
  /** Piano's falling notes (its notation layer: piano has no tab). */
  roll: boolean
  /** The vocal melody and its phrases (vocals' notation layer, step 18c). */
  melody: boolean
  /** Drum hits: the drum grid and staff (drums' notation layer, step 25). */
  drums: boolean
}

/** The view chosen in the status bar; 'tab' is the instrument's first notation. */
export type ChosenView = 'tab' | 'notes' | 'staff' | 'chords'

export interface ScreenInput {
  instrument: z.infer<typeof Instrument>
  layers: Layers
  view: ChosenView | null
  /** "Show tab anyway": the notation over a chords-only recommendation. */
  forceTab: boolean
  /** summary.recommended_view for the learner's part is chords_only (05). */
  chordsOnly: boolean
  layout: PracticeLayout
}

/** What the paper renders: the tab, one of the instrument's notations, a chord sheet or chart, or
 * the placeholder over the analysis status. */
export type Paper =
  | 'tab'
  | 'guitar-notes'
  | 'bar-sheet'
  | 'piano-notes'
  | 'piano-staff'
  | 'piano-chart'
  | 'drum-grid'
  | 'drum-staff'
  | 'melody'
  | 'placeholder'

export type ViewLabel = 'tab' | 'notes' | 'staff' | 'chords' | 'chart' | 'grid' | 'melody'

export interface SwitchItem {
  value: ChosenView
  label: ViewLabel
}

export interface Screen {
  /** As the view switch reads it: chords (the sheet, or the glance view) or the notation. */
  shown: 'tab' | 'chords'
  /** Phone portrait on chords: the glance view takes the whole paper. */
  glance: boolean
  paper: Paper
  /** Phone landscape with guitar's Notes chosen: the Notes carry the chord the strip would. */
  compactNotes: boolean
  /** The strip over the paper, only when it has something in it: the chords, the phrases or the
   * options at its end (which phones leave out). */
  strip: boolean
  /** The level control at the strip's end, with guitar's capo and the tab's tuning and fingering. */
  scoreTools: { capo: boolean; tuning: boolean } | null
  /** Piano options at the strip's end: all of them with the chords, only the hands without. */
  pianoOptions: 'all' | 'hands' | null
  legend: boolean
  viewSwitch: { items: SwitchItem[]; selected: ChosenView } | null
  /** The chords-only banner: `held` while the recommendation holds the notation back ("Show …
   * anyway"; `notes` when the notation is notes rather than a tab), `unsure` when there are no
   * chords to fall back on and the notation shows under a plain notice. */
  banner:
    | { kind: 'held'; title: 'piano' | 'vocals' | 'reason'; notes: boolean }
    | { kind: 'unsure' }
    | null
  /** view_changed's name for the instrument's first notation. */
  notationEvent: 'tab' | 'notes'
}

/** Whether the instrument's notation layer exists: its tab, roll, melody or hits. */
export const hasNotation = (layers: Layers) =>
  layers.tab || layers.roll || layers.melody || layers.drums

export function resolveScreen(input: ScreenInput): Screen {
  const { instrument, layers, view, forceTab, chordsOnly, layout } = input
  const notation = hasNotation(layers)
  const shown = shownView(input)
  // Only where there are chords to glance at: Getting ready keeps the paper on every layout.
  const glance = layout === 'phone-portrait' && shown === 'chords' && layers.chords
  const compactNotes = layout === 'phone-landscape' && view === 'notes'
  // Notes rather than a tab: piano's roll, vocals' melody, drums' grid.
  const notes = layers.roll || layers.melody || layers.drums
  // Levels exist for the tab, the drum hits and the sung melody (only while the melody is on
  // screen: "As sung" says nothing over the chord sheet); the capo only fits guitar's chord shapes.
  const scoreTools =
    layers.tab || layers.drums || (layers.melody && shown === 'tab')
      ? { capo: instrument === 'guitar', tuning: layers.tab }
      : null
  const pianoOptions =
    instrumentProfile(instrument).score !== 'piano'
      ? null
      : layers.chords
        ? 'all'
        : layers.roll
          ? 'hands'
          : null
  // The phrases follow the melody while it is shown.
  const phrases = layers.melody && shown === 'tab'
  const paper = paperFor(input)
  // The tab prints its chord names over the staff, so it needs no strip above it; the other
  // papers keep theirs (the lanes, the chord sheet's Now and Next, piano's keyboard, the phrases).
  const chordStrip = layers.chords && paper !== 'tab'
  const tools = !isPhone(layout) && pianoOptions !== null
  return {
    shown,
    glance,
    paper,
    compactNotes,
    strip: !glance && !(compactNotes && shown === 'tab') && (chordStrip || phrases || tools),
    scoreTools,
    pianoOptions,
    legend: layers.chords || notation,
    viewSwitch: layers.chords && notation ? viewSwitch(layers, view, shown) : null,
    banner:
      !chordsOnly || !notation
        ? null
        : !layers.chords
          ? { kind: 'unsure' }
          : forceTab
            ? null
            : {
                kind: 'held',
                title: layers.roll ? 'piano' : layers.melody ? 'vocals' : 'reason',
                notes,
              },
    notationEvent: notes ? 'notes' : 'tab',
  }
}

// A chords-only recommendation holds the notation back only while there are chords to show
// instead and the learner hasn't asked for the notation anyway.
const held = ({ layers, forceTab, chordsOnly }: ScreenInput) =>
  chordsOnly && layers.chords && !forceTab

function shownView(input: ScreenInput) {
  const { layers, view } = input
  // The notation leads on every layout; a phone's glance view is the Chords choice there.
  const wanted = view ?? 'tab'
  if (wanted === 'chords' && layers.chords) return 'chords'
  return hasNotation(layers) && !held(input) ? 'tab' : 'chords'
}

// The paper's renderer does not depend on the layout: the glance view replaces it on phone
// portrait.
function paperFor(input: ScreenInput): Paper {
  const { instrument, layers, view } = input
  const notation = view !== 'chords' && !held(input)
  if (layers.tab && notation && view !== 'notes') return 'tab'
  if (!layers.chords && !hasNotation(layers)) return 'placeholder'
  // The notes instead of the chords: chosen, or the only layer there is.
  const notes = hasNotation(layers) && (notation || !layers.chords)
  const staff = view === 'staff'
  switch (instrumentProfile(instrument).score) {
    case 'drums':
      return notes ? (staff ? 'drum-staff' : 'drum-grid') : 'bar-sheet'
    case 'melody':
      return notes ? 'melody' : 'bar-sheet'
    case 'piano':
      return notes ? (staff ? 'piano-staff' : 'piano-notes') : 'piano-chart'
    default:
      return notes ? 'guitar-notes' : 'bar-sheet'
  }
}

// Tab / Notes / Chords; piano's Chart / Notes / Staff; drums' Grid / Staff / Chords; vocals'
// Melody / Chords.
function viewSwitch(
  layers: Layers,
  view: ChosenView | null,
  shown: 'tab' | 'chords',
): NonNullable<Screen['viewSwitch']> {
  const items: SwitchItem[] = layers.melody
    ? [
        { value: 'tab', label: 'melody' },
        { value: 'chords', label: 'chords' },
      ]
    : layers.drums
      ? [
          { value: 'tab', label: 'grid' },
          { value: 'staff', label: 'staff' },
          { value: 'chords', label: 'chords' },
        ]
      : layers.roll
        ? [
            { value: 'chords', label: 'chart' },
            { value: 'tab', label: 'notes' },
            { value: 'staff', label: 'staff' },
          ]
        : [
            { value: 'tab', label: 'tab' },
            ...(layers.tab ? [{ value: 'notes', label: 'notes' } as const] : []),
            { value: 'chords', label: 'chords' },
          ]
  // The second notation chosen over the first: piano's and drums' Staff, guitar's Notes.
  const second = layers.roll || layers.drums ? 'staff' : 'notes'
  return { items, selected: shown === 'tab' && view === second ? second : shown }
}

/** A bar of tab needs about 11 digit heights of width before rests and fret digits start to
 * touch: 264 px at the desk's 24 px digit, more at the stand's and the floor's reading sizes. */
const BAR_WIDTH_IN_DIGITS = 11
/** A note column needs 1.65 digit heights on average: the score gives short notes less than
 * their share, and two two-digit frets side by side must not touch. */
const COLUMN_WIDTH_IN_DIGITS = 1.65
/** The score's own side margins inside its pane. */
const SCORE_MARGIN_PX = 64

type NoteAt = { bar: number; beat: number; staff?: number }

/** Each bar's note columns: the beats that start a note, per staff. */
function columnCounts(noteMap: readonly NoteAt[]): number[] {
  const columns = new Map<number, Set<string>>()
  for (const note of noteMap) {
    const seen = columns.get(note.bar) ?? new Set<string>()
    seen.add(`${note.staff ?? 0}:${note.beat}`)
    columns.set(note.bar, seen)
  }
  return [...columns.values()].map((seen) => seen.size)
}

/**
 * How busy the song's bars are (27 §3.7.1): the note columns of a bar near the top of the range
 * (nine bars in ten have this many or fewer), so one crowded fill does not widen a whole song.
 */
export function denseColumns(noteMap: readonly NoteAt[]) {
  const counts = columnCounts(noteMap).sort((a, b) => a - b)
  return counts[Math.floor((counts.length - 1) * 0.9)] ?? 0
}

/** The note columns of the song's busiest bar: the one bar a row must still be able to hold. */
export function busiestColumns(noteMap: readonly NoteAt[]) {
  return Math.max(0, ...columnCounts(noteMap))
}

/**
 * Whether the busiest bar can share the page's rows (26 §6.3): it fits the pane at the smallest
 * digits the reading distance allows. When it does not, no row can hold it without its digits
 * running together, so the tab is drawn on one line at the reading size and scrolls sideways
 * rather than hide or shrink notes.
 */
export function fitsRow(paneWidth: number, columns: number, floorPx: number): boolean {
  return columns * COLUMN_WIDTH_IN_DIGITS * floorPx <= paneWidth - SCORE_MARGIN_PX
}

/**
 * Bars a system holds (27 §3.7.1): as many as fit legibly in the pane, one to four. It follows
 * the pane's width and how busy the bars are, not the device, so a docked panel, a tablet upright
 * on a stand, a larger reading size and a song of sixteenth notes all get fewer, wider bars
 * instead of digits that run together.
 */
export function barsPerSystem(paneWidth: number, digitPx: number, columns = 0): number {
  const bar = Math.max(BAR_WIDTH_IN_DIGITS, columns * COLUMN_WIDTH_IN_DIGITS)
  const fit = Math.floor((paneWidth - SCORE_MARGIN_PX) / (digitPx * bar))
  return Math.min(4, Math.max(1, fit))
}

/**
 * The digit size a pane can hold when even one busy bar is too wide for it (a phone at Music
 * stand or Floor, 26 §6.3): smaller, since digits that run together cannot be read from anywhere,
 * but never under the distance's floor (36 px at Music stand and Floor, 18 px otherwise).
 */
export function fitDigitPx(paneWidth: number, digitPx: number, columns: number, floorPx = 18) {
  if (columns === 0) return digitPx
  const room = (paneWidth - SCORE_MARGIN_PX) / (columns * COLUMN_WIDTH_IN_DIGITS)
  return room >= digitPx ? digitPx : Math.max(floorPx, Math.floor(room))
}
