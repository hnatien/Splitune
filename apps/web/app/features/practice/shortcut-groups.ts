import { m } from '@/lib/i18n'
import { keyLabel } from './input-mapper'
import { type Action, LOOP_BARS, SPEED_KEYS } from './model/keymap'

// Every practice key by what it is for (12 §8): one list for the `?` overlay and for Settings →
// Keyboard & pedal, so a key is named and placed the same in both. `actions` can learn a pedal;
// `fixed` keys (the digits, a fine speed step) can't.

export type ShortcutRow = { label: string; keys: string[] }

export type ShortcutGroup = {
  id: 'play' | 'loop' | 'speed' | 'pass' | 'view' | 'fix' | 'vocals'
  title: () => string
  actions: readonly Action[]
  fixed: () => ShortcutRow[]
}

const none = () => []

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    id: 'play',
    title: () => m['shortcuts.group_play'](),
    actions: ['playPause', 'restart', 'next', 'fromTop', 'pedalLeft', 'pedalRight'],
    fixed: none,
  },
  {
    id: 'loop',
    title: () => m['shortcuts.group_loop'](),
    actions: ['toggleLoop', 'loopBack', 'loopForward', 'countIn', 'click'],
    fixed: () => [{ label: m['shortcuts.loop_bars'](), keys: LOOP_BARS.map(String) }],
  },
  {
    id: 'speed',
    title: () => m['shortcuts.group_speed'](),
    actions: ['slower', 'faster'],
    fixed: () => [
      { label: m['shortcuts.fine_speed'](), keys: ['Shift+,', 'Shift+.'].map(keyLabel) },
      { label: m['shortcuts.speed_keys'](), keys: Object.keys(SPEED_KEYS).map(keyLabel) },
    ],
  },
  {
    id: 'pass',
    title: () => m['shortcuts.group_pass'](),
    actions: ['clean', 'notYet'],
    fixed: none,
  },
  {
    id: 'view',
    title: () => m['shortcuts.group_view'](),
    actions: ['tools', 'view', 'nextPart', 'marks', 'mutePart'],
    fixed: none,
  },
  {
    id: 'fix',
    title: () => m['shortcuts.group_fix'](),
    actions: ['nextUnsure', 'previousUnsure', 'fixBar', 'acceptFix'],
    fixed: none,
  },
  {
    id: 'vocals',
    title: () => m['shortcuts.group_vocals'](),
    actions: ['previousPhrase', 'nextPhrase', 'cueNote'],
    fixed: none,
  },
]

/** The keys that are not practice's own; `list` names the `?` overlay from where the row stands. */
export const appShortcuts = (list: string): ShortcutRow[] => [
  {
    label: m['shortcuts.palette'](),
    keys: [m['nav.palette_key_mac'](), m['nav.palette_key']()],
  },
  { label: list, keys: ['?'] },
  { label: m['shortcuts.escape'](), keys: [keyLabel('Escape')] },
  {
    label: m['shortcuts.undo'](),
    keys: [m['shortcuts.key_undo_mac'](), m['shortcuts.key_undo']()],
  },
  {
    label: m['shortcuts.redo'](),
    keys: [m['shortcuts.key_redo_mac'](), m['shortcuts.key_redo']()],
  },
]

/** Found by the action's words or by a key's own name (`wanted` trimmed and in lower case). */
export const matchesShortcut = (row: ShortcutRow, wanted: string): boolean =>
  row.label.toLowerCase().includes(wanted) || row.keys.some((key) => key.toLowerCase() === wanted)
