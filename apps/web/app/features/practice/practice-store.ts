import { create } from 'zustand'
import type { FixListen } from './model/fix-listen'
import type { LoopSelection } from './model/loops'

// Practice screen UI state that isn't the player's (12 §2): loop selection in progress, which
// overlay is open, the tool drawer's tool, the editor target, the pass prompt and the PedalHud
// message. One practice screen (or Fix page) exists at a time; the provider resets this on mount.

/** The tool drawer's tools (27 §3.7.4), in order. Display is the Aa popover and Progress a dialog;
 * Fix is a page of its own (12 §1.1, §4). */
export const INSPECTOR_TABS = ['loop', 'mix'] as const
export type InspectorTab = (typeof INSPECTOR_TABS)[number]

const TAB_STORAGE_KEY = 'splitune.inspector-tab'

/** The tool this device used last (27 §3.7.1), Loop on a new device, where storage is blocked or
 * where the stored tool no longer is one (Progress, Display and Fix were tabs once). */
export function rememberedTab(): InspectorTab {
  try {
    const stored = localStorage.getItem(TAB_STORAGE_KEY)
    return (INSPECTOR_TABS as readonly string[]).includes(stored ?? '')
      ? (stored as InspectorTab)
      : 'loop'
  } catch {
    return 'loop'
  }
}

function rememberTab(tab: InspectorTab) {
  try {
    localStorage.setItem(TAB_STORAGE_KEY, tab)
  } catch {
    // Remembered for this page only.
  }
}

export type EditorTarget = {
  kind: 'bar'
  bar: number
  /** The last bar when the selection spans several (a chord held over bars). */
  endBar?: number | undefined
  chordId?: string | undefined
  noteId?: string | undefined
} | null

/** J / K (the next or previous unsure spot) or E (a bar), for Fix mode to act on. */
export type FixCommand = { kind: 'next' | 'previous' } | { kind: 'bar'; bar: number }

/** A way into Fix pressed on Practice (12 §4): the screen writes down where the learner is and
 * opens the Fix page on it. */
export type FixRequest = {
  editor?: NonNullable<EditorTarget> | undefined
  command?: FixCommand | undefined
  sequence: number
}

export interface PracticeUi {
  selection: LoopSelection
  /** What is selected in Fix: a bar with, when chosen, one of its chords or notes. */
  editor: EditorTarget
  /** This screen is the Fix page (27 §3.8): the panel is the inspector for what is selected and
   * the transport loops the selected bars. Never true on Practice, whose ways into Fix open the
   * page (`fixRequest`). */
  fixing: boolean
  /** The last way into Fix pressed on Practice, for the screen to act on. */
  fixRequest: FixRequest | null
  /** Done or Esc on the Fix page, counted, for the page to go back to Practice. */
  leaveRequest: number
  /** What the transport plays over the selected bars in Fix mode. */
  fixListen: FixListen
  /** The last J / K / E, kept until Fix mode (loaded on demand) has taken it. */
  fixCommand: (FixCommand & { sequence: number }) | null
  /** "Show original": the transcription without the learner's edits (12 §4). */
  showOriginal: boolean
  /** "Hear the chords" (12 §7): a soft synth plays the transcribed chords with the song. */
  hearChords: boolean
  shortcutsOpen: boolean
  /** The tool drawer's tool, and whether the drawer is open (27 §3.7.4; on the Fix page the
   * inspector's panel). */
  tab: InspectorTab
  inspectorOpen: boolean
  /** The Aa popover (Display) and the Progress dialog. */
  displayOpen: boolean
  progressOpen: boolean
  /** The tool drawer was open when Progress opened: it comes back when Progress closes. */
  progressFromDrawer: boolean
  /** The phone's Part and view sheet (27 §3.7.7). */
  partSheetOpen: boolean
  /** The transport's speed panel (opened by its readout or by S, on its typed field). */
  speedOpen: boolean
  /** The pass whose "Felt clean / Not yet" is being asked (0 = none). */
  promptPass: number
  hud: Hud
  /** The header's Tab / Notes / Chords choice (piano: Chart / Notes / Staff, its Notes the roll);
   * null is the layout's default (glance on phone portrait). */
  view: 'tab' | 'notes' | 'staff' | 'chords' | null
  /** "Show tab anyway" over a chords-only recommendation. */
  forceTab: boolean
  /** A URL import's video in its floating player (closed by default), and at its larger size. */
  videoOpen: boolean
  videoLarge: boolean
  /** Bar the count-in or metronome is on, for the visual beat counter. */
  beat: { index: number; accent: boolean; countIn: boolean } | null
  /** The screen can't be kept on here (no Wake Lock, or refused): the tip shows (24 §3). */
  screenMayLock: boolean
  /** A pedal has been pressed on this screen: the transport shows what its two sides do now. */
  pedalSeen: boolean
}

/** The PedalHud's line (27 §3.7.4): "{source} · {action}", and "Set it up" for the pedal hint. */
export interface Hud {
  message: string | null
  sequence: number
  /** What pressed it ("Key ,", "Pedal"); none for taps and the app's own notices. */
  source?: string | undefined
  /** "Pedal detected? Set it up": the HUD links to the pedal setup. */
  setUp?: boolean | undefined
}

export const INITIAL_UI: PracticeUi = {
  selection: { kind: 'none' },
  editor: null,
  fixing: false,
  fixRequest: null,
  leaveRequest: 0,
  fixListen: 'original',
  fixCommand: null,
  showOriginal: false,
  hearChords: false,
  shortcutsOpen: false,
  tab: 'loop',
  inspectorOpen: false,
  displayOpen: false,
  progressOpen: false,
  progressFromDrawer: false,
  partSheetOpen: false,
  speedOpen: false,
  promptPass: 0,
  hud: { message: null, sequence: 0 },
  view: null,
  forceTab: false,
  videoOpen: false,
  videoLarge: false,
  beat: null,
  screenMayLock: false,
  pedalSeen: false,
}

export const usePracticeUi = create<PracticeUi>()(() => INITIAL_UI)

// The key or pedal behind the action running now (set by the input mapper for its synchronous
// call), so every confirmation an action shows names what pressed it.
let pressedBy: string | undefined

export function showHud(
  message: string,
  options: { source?: string | undefined; setUp?: boolean } = {},
) {
  const source = options.source ?? pressedBy
  usePracticeUi.setState((state) => ({
    hud: { message, sequence: state.hud.sequence + 1, source, setUp: options.setUp },
  }))
}

/** Runs a key or pedal action so its HUD line reads "{source} · {action}" (27 §3.7.4). */
export function pressedWith(source: string, run: () => void) {
  pressedBy = source
  try {
    run()
  } finally {
    pressedBy = undefined
  }
}

/** Opens the tool drawer on a tool, remembered per device. The Fix page has no tools. */
export function openTab(tab: InspectorTab) {
  if (usePracticeUi.getState().fixing) return
  rememberTab(tab)
  usePracticeUi.setState({ tab, inspectorOpen: true, displayOpen: false })
}

/** Closes the drawer; on the Fix page the panel is the inspector, so that goes back. */
export function closePanel() {
  if (usePracticeUi.getState().fixing) leaveFix()
  else usePracticeUi.setState({ inspectorOpen: false })
}

/** Opens or closes the Aa popover (Display). */
export function setDisplayOpen(open: boolean) {
  usePracticeUi.setState({ displayOpen: open })
}

/** Opens the Progress dialog (from the Loop drawer and ⌘K). It takes the drawer's place rather
 * than opening over it (no layer opened from another, 12 §1.1); closing it brings the drawer back. */
export function openProgress() {
  usePracticeUi.setState((state) => ({
    progressOpen: true,
    progressFromDrawer: state.inspectorOpen && !state.fixing,
    inspectorOpen: state.fixing ? state.inspectorOpen : false,
    displayOpen: false,
  }))
}

export function closeProgress() {
  usePracticeUi.setState((state) => ({
    progressOpen: false,
    progressFromDrawer: false,
    inspectorOpen: state.inspectorOpen || state.progressFromDrawer,
  }))
}

/** The view switch's choice (27 §3.7.5): a notation over a chords-only recommendation is "Show
 * tab anyway"; choosing the chords takes that back. */
export function chooseView(view: NonNullable<PracticeUi['view']>) {
  usePracticeUi.setState(
    view === 'chords' ? { view: 'chords', forceTab: false } : { view, forceTab: true },
  )
}

const requestFix = (request: Omit<FixRequest, 'sequence'>) =>
  usePracticeUi.setState((state) => ({
    fixRequest: { ...request, sequence: (state.fixRequest?.sequence ?? 0) + 1 },
    editor: null,
  }))

/** Fix (⋯, the legend, a "?" or a chord tapped): on Practice, opens the Fix page on `editor` when
 * one is given; on the Fix page, selects it. */
export function enterFix(editor?: NonNullable<EditorTarget>) {
  if (!usePracticeUi.getState().fixing) {
    requestFix({ editor })
    return
  }
  // A phone's closed sheet opens again on what was asked for.
  usePracticeUi.setState(editor ? { editor, inspectorOpen: true } : { inspectorOpen: true })
}

/** J / K / E: on Practice, opens the Fix page with it; on the Fix page, does it there. */
export function fixCommand(command: FixCommand) {
  if (!usePracticeUi.getState().fixing) {
    requestFix({ command })
    return
  }
  usePracticeUi.setState((state) => ({
    fixCommand: { ...command, sequence: (state.fixCommand?.sequence ?? 0) + 1 },
    inspectorOpen: true,
  }))
}

/** Done or Esc on the Fix page: back to Practice as it was left (12 §4). On Practice (a part
 * switch) it only drops the selection. */
export function leaveFix() {
  usePracticeUi.setState((state) =>
    state.fixing ? { leaveRequest: state.leaveRequest + 1 } : { editor: null, showOriginal: false },
  )
}
