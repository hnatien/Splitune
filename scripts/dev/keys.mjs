// The dev dashboard's keys (scripts/dev.mjs): what each one does to the view. Pure, so it is tested
// without a terminal: the state changes here, and anything that touches processes or the screen
// goes back to the caller as an action.
import { visibleLogs } from './render.mjs'

// Raw-mode input: an arrow or paging key arrives as one escape sequence.
const KEYS = {
  previous: ['\x1b[D', 'h', '\x1b[Z'],
  next: ['\x1b[C', 'l', '\t'],
  up: ['\x1b[A', 'k'],
  down: ['\x1b[B', 'j'],
  pageUp: ['\x1b[5~'],
  pageDown: ['\x1b[6~', ' '],
  oldest: ['\x1b[H', '\x1b[1~', 'g'],
  newest: ['\x1b[F', '\x1b[4~', 'G'],
}
const ESC = '\x1b'
const CTRL_C = '\x03'
const CTRL_L = '\x0c'
const CTRL_U = '\x15'

// Typing a filter: the keys are text until Enter keeps the filter or Esc clears it.
function filterKey(state, key) {
  if (key === '\r' || key === '\n') {
    state.filtering = false
  } else if (key === ESC) {
    state.filtering = false
    state.filter = ''
  } else if (key === '\x7f' || key === '\b') {
    state.filter = Array.from(state.filter).slice(0, -1).join('')
  } else if (key === CTRL_U) {
    state.filter = ''
  } else if (!/\p{Cc}/u.test(key)) {
    state.filter += key
  } else {
    return
  }
  state.scroll = 0
}

// Applies one key to the dashboard state. Returns 'quit', 'restart' (the open tab's service, or
// everything on the all tab) or 'redraw' when the caller has something to do, else undefined.
export function applyKey(state, key) {
  const logHeight = Math.max(1, state.logHeight)
  // Tabs run all, then each service, wrapping at both ends.
  const tabs = [null, ...state.services.map((s) => s.id)]
  const open = (tab) => {
    state.focus = tab
    state.scroll = 0
    state.help = false
  }
  if (key === CTRL_C) return 'quit'
  if (state.filtering) {
    filterKey(state, key)
  } else if (key === 'q') {
    return 'quit'
  } else if (key === 'r') {
    return 'restart'
  } else if (key === CTRL_L) {
    return 'redraw'
  } else if (key === '?') {
    state.help = !state.help
  } else if (key === ESC) {
    // Esc backs out one thing at a time: the key list, then the filter.
    if (state.help) state.help = false
    else state.filter = ''
  } else if (KEYS.previous.includes(key) || KEYS.next.includes(key)) {
    const step = KEYS.previous.includes(key) ? -1 : 1
    open(tabs[(tabs.indexOf(state.focus) + step + tabs.length) % tabs.length])
  } else if (/^\d$/.test(key)) {
    if (Number(key) < tabs.length) open(tabs[Number(key)])
  } else if (key === '/') {
    state.filtering = true
    state.help = false
    state.scroll = 0
  } else if (key === 'e') {
    state.errorsOnly = !state.errorsOnly
    state.scroll = 0
  } else if (key === 'c') {
    // Clears what the open tab shows: one service's lines, or everyone's.
    state.logs = state.logs.filter((entry) => state.focus && entry.service !== state.focus)
    state.scroll = 0
  } else if (KEYS.up.includes(key)) {
    state.scroll = Math.min(state.scroll + 1, visibleLogs(state, logHeight).maxScroll)
  } else if (KEYS.down.includes(key)) {
    state.scroll = Math.max(0, state.scroll - 1)
  } else if (KEYS.pageUp.includes(key)) {
    state.scroll = Math.min(state.scroll + logHeight, visibleLogs(state, logHeight).maxScroll)
  } else if (KEYS.pageDown.includes(key)) {
    state.scroll = Math.max(0, state.scroll - logHeight)
  } else if (KEYS.oldest.includes(key)) {
    state.scroll = visibleLogs(state, logHeight).maxScroll
  } else if (KEYS.newest.includes(key)) {
    state.scroll = 0
  }
  return undefined
}
