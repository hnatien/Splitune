// Pure rendering for the dev dashboard (scripts/dev.mjs): state in, terminal frame out. Status is
// never shown by colour alone: every state has its own glyph and word.
import { stripVTControlCharacters } from 'node:util'
import { MARK, NAME, TAGLINE } from './logo.mjs'

// A half disc turning: the mark's own shape, and legible in one cell.
export const SPINNER = ['◐', '◓', '◑', '◒']
// Frames (of FRAME_MS in scripts/dev.mjs) each spinner step stays up.
const SPINNER_HOLD = 2

// biome-ignore lint/suspicious/noControlCharactersInRegex: strips control characters from child output
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f]/g

export function sanitize(text) {
  return stripVTControlCharacters(text).replace(/\t/g, '  ').replace(CONTROL, '')
}

// colorDepth as reported by tty.WriteStream#getColorDepth: 1 means no colour (NO_COLOR, dumb
// terminals), where bold, dim and underline still carry emphasis. Like the app, the dashboard is
// ink on the terminal's own background: colour only ever says how a service or a line is doing,
// and only the 16 colours the user's terminal theme defines.
export function createTheme(colorDepth) {
  const sgr = (open, close) => (text) => (text ? `\x1b[${open}m${text}\x1b[${close}m` : text)
  const colour = (code) => (colorDepth > 1 ? sgr(code, 39) : (text) => text)
  return {
    green: colour(32),
    yellow: colour(33),
    red: colour(31),
    bold: sgr(1, 22),
    dim: sgr(2, 22),
    underline: sgr(4, 24),
    inverse: sgr(7, 27),
    plain: (text) => text,
  }
}

// Fits a row of [text, style] segments into exactly `width` columns: truncated with an ellipsis or
// padded with spaces. Every character used here is one column wide.
export function row(segments, width) {
  let out = ''
  let used = 0
  for (const [text, style] of segments) {
    const chars = Array.from(text)
    const room = width - used
    if (room <= 0) break
    if (chars.length > room) {
      out += style(`${chars.slice(0, room - 1).join('')}…`)
      used = width
      break
    }
    out += style(text)
    used += chars.length
  }
  return out + ' '.repeat(width - used)
}

export function formatDuration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
}

// Fields the dashboard already shows (service, level) or that only matter in production logs.
const LOG_FIELDS_SKIPPED = new Set([
  'ts',
  'at',
  'level',
  'logger',
  'service',
  'msg',
  'message',
  'worker_id',
  'exc',
  'exc_type',
])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// pnpm's own report after a script fails: the service row already says it exited.
const PNPM_NOISE = [
  /^\[?ELIFECYCLE\]?\s/,
  /ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL/,
  /"pnpm recursive run" failed/,
]
// Vite prefixes its messages with a wall-clock time.
const CLOCK_PREFIX = /^\d{1,2}:\d{2}:\d{2} [AP]M /

// Paths relative to the checkout, without the package-store or virtualenv prefix.
export function shortenPaths(text, root) {
  let out = text
    .replace(/file:\/\//g, '')
    .replace(/[^\s("']*\/node_modules\/\.pnpm\/[^/]+\/node_modules\//g, '')
    .replace(/[^\s("']*\/site-packages\//g, '')
  if (root) out = out.replaceAll(`${root}/`, '')
  return out
}

function formatValue(key, value) {
  if (typeof value === 'number' && key.endsWith('_s')) return `${Math.round(value * 10) / 10}s`
  if (typeof value === 'string') return UUID.test(value) ? value.slice(0, 8) : value
  if (Array.isArray(value)) return value.join(',')
  if (value && typeof value === 'object')
    return Object.entries(value)
      .map(([k, v]) => `${k}:${formatValue(k, v)}`)
      .join(' ')
  return String(value)
}

// A Python traceback becomes two lines: where it was raised and what was raised.
function tracebackDetail(exc, root) {
  const lines = exc.split('\n').filter((line) => line.trim())
  const frame = lines.findLast((line) => line.trim().startsWith('File "'))
  const where = frame?.match(/File "([^"]+)", line (\d+), in (\S+)/)
  const detail = where ? [`at ${shortenPaths(where[1], root)}:${where[2]} in ${where[3]}`] : []
  const raised = lines.at(-1)?.trim()
  if (raised) detail.push(shortenPaths(raised, root))
  return detail
}

// One child output line for display: `{ level, text, detail }`, or null for lines that only repeat
// what the service row shows. The workers log one JSON object per line; it becomes its message and
// remaining fields, with ids cut to 8 characters and durations in seconds.
export function parseLogLine(raw, { root } = {}) {
  const text = sanitize(raw).trimEnd()
  if (text.startsWith('{')) {
    try {
      const entry = JSON.parse(text)
      const message = entry.msg ?? entry.message
      if (typeof message === 'string') {
        const fields = Object.entries(entry)
          .filter(([key]) => !LOG_FIELDS_SKIPPED.has(key))
          .map(([key, value]) => `${key.replace(/_s$/, '')}=${formatValue(key, value)}`)
        return {
          level: levelOf(entry.level),
          text: sanitize([message, ...fields].join('  ')),
          detail:
            typeof entry.exc === 'string' ? tracebackDetail(entry.exc, root).map(sanitize) : [],
        }
      }
    } catch {
      // Not JSON after all: shown as plain text below.
    }
  }
  if (PNPM_NOISE.some((pattern) => pattern.test(text.trim()))) return null
  // docker compose: "Container splitune-postgres-1 Running" → "postgres running".
  const container = text.trim().match(/^Container splitune-(\S+?)-\d+\s+(\w+)$/)
  if (container)
    return { level: 'info', text: `${container[1]} ${container[2].toLowerCase()}`, detail: [] }
  // Node's own frames say nothing about our code.
  if (/^\s*at .*\(?node:internal\//.test(text)) return null
  const line = shortenPaths(text.replace(CLOCK_PREFIX, ''), root)
  const progress = parseProgress(line)
  if (progress) {
    return {
      level: 'info',
      text: progressSegments(progress, createTheme(1))
        .map(([segment]) => segment)
        .join(''),
      detail: [],
      progress,
    }
  }
  return {
    level: /\b(error|failed|exception|traceback)\b/i.test(line) ? 'error' : 'info',
    text: line,
    detail: [],
  }
}

// tqdm's default bar, e.g. "Separating:  90%|########  | 28/31 [00:32<00:03,  1.17s/it]". Each
// carriage-return redraw arrives as a line of its own.
const TQDM =
  /^(?:(.+?):\s*)?(\d{1,3})%\|[^|]*\|\s*(\S+)\/(\S+)\s+\[([^<\]]+)<([^,\]]+),\s*([^,\]]*)[^\]]*\]$/
const BAR_WIDTH = 24

// "00:32" → "0:32"; tqdm's "?" (not known yet) → undefined.
function clock(value) {
  const trimmed = value.trim()
  return trimmed.startsWith('?') ? undefined : trimmed.replace(/^0(\d)/, '$1')
}

export function parseProgress(text) {
  const match = TQDM.exec(text.trim())
  if (!match) return null
  const [, label, percent, done, total, elapsed, remaining, rate] = match
  return {
    label: label?.trim() || undefined,
    percent: Math.min(100, Number(percent)),
    done,
    total,
    elapsed: clock(elapsed),
    remaining: clock(remaining),
    rate: clock(rate),
  }
}

// Whether `next` redraws the bar `previous` rather than starting one of its own: an unfinished bar
// always is, and a finished one is when tqdm repeats its last frame on close, which recomputes the
// rate and elapsed time but not the count.
export function redrawsBar(previous, next) {
  if (!previous || !next) return false
  if (previous.percent < 100) return true
  return (
    next.percent === 100 &&
    next.label === previous.label &&
    next.done === previous.done &&
    next.total === previous.total
  )
}

// A thin bar in half-cell steps: heavy where done, light where left, so it reads without colour.
export function progressSegments(progress, theme) {
  const halves = Math.round((progress.percent / 100) * BAR_WIDTH * 2)
  const full = Math.floor(halves / 2)
  const filled = '━'.repeat(full) + (halves % 2 ? '╸' : '')
  const finished = progress.percent === 100
  const times = [
    progress.elapsed,
    finished ? undefined : progress.remaining && `${progress.remaining} left`,
    progress.rate,
  ].filter(Boolean)
  return [
    [progress.label ? `${progress.label}  ` : '', theme.plain],
    [filled, finished ? theme.green : theme.plain],
    ['─'.repeat(BAR_WIDTH - Array.from(filled).length), theme.dim],
    [`  ${String(progress.percent).padStart(3)}%`, theme.bold],
    [`  ${progress.done}/${progress.total}`, theme.plain],
    [times.length ? `  ${times.join(' · ')}` : '', theme.dim],
  ]
}

function levelOf(level) {
  if (level === 'error' || level === 'fatal' || level === 'critical') return 'error'
  if (level === 'warn' || level === 'warning') return 'warn'
  return 'info'
}

function statusCell(service, tick, theme) {
  const spinner = SPINNER[Math.floor(tick / SPINNER_HOLD) % SPINNER.length]
  switch (service.status) {
    case 'starting':
      return [spinner, theme.plain, 'starting', theme.plain]
    case 'stopping':
      return [spinner, theme.yellow, 'stopping', theme.yellow]
    case 'ready':
      return ['●', theme.green, service.kind === 'task' ? 'up' : 'running', theme.plain]
    case 'failed':
      // A service that never got as far as a process (Docker missing, ports taken) has no exit code.
      return [
        '✕',
        theme.red,
        service.exitCode == null ? 'failed' : `exited ${service.exitCode}`,
        theme.red,
      ]
    case 'stopped':
      return ['○', theme.dim, 'stopped', theme.dim]
    default:
      return ['○', theme.dim, 'waiting', theme.dim]
  }
}

// Everything starts two columns in; nothing is boxed, so the margin and the columns are the layout.
const MARGIN = '  '
// Where the mark sits in the frame when the header shows it: its first row and column, from 0.
const MARK_TOP = 1
const MARK_LEFT = MARGIN.length
const LABEL_WIDTH = 13
const STATUS_WIDTH = 11
// Below these the mark gives its rows to the log: the header is the name on one line.
const MARK_MIN_ROWS = 24
const MARK_MIN_COLS = 60
// With the key list open, which needs the rows the mark would take on anything shorter.
const MARK_MIN_ROWS_WITH_HELP = 32
// Below this width the uptime gives its room to the service's detail.
const UPTIME_MIN_WIDTH = 70
// Below this height the footer sits directly under the log.
const FOOTER_GAP_MIN_ROWS = 20

// Which run this is. Production is the one thing in the header that takes a colour.
function meta(state, theme) {
  const where = [state.branch, state.cwd].filter(Boolean).join(' · ')
  return [
    [state.mode ?? '', state.production ? (text) => theme.bold(theme.yellow(text)) : theme.dim],
    [where && state.mode ? ' · ' : '', theme.dim],
    [where, theme.dim],
  ]
}

// `image`: the terminal draws the mark as a picture (scripts/dev/sixel.mjs), so its rows start
// after the cells the picture fills and leave them alone.
function header(state, width, theme, withMark, image) {
  if (!withMark) {
    return [
      row(
        [[MARGIN, theme.plain], [NAME, theme.bold], ['  ', theme.plain], ...meta(state, theme)],
        width,
      ),
      '',
    ]
  }
  // The name, tagline and checkout sit beside the middle three rows of the mark.
  const beside = [[], [[NAME, theme.bold]], [[TAGLINE, theme.plain]], meta(state, theme), []]
  return [
    '',
    ...MARK.map((art, i) =>
      image
        ? row([['   ', theme.plain], ...beside[i]], width - MARK_LEFT - art.length)
        : row(
            [[MARGIN, theme.plain], [art, theme.plain], ['   ', theme.plain], ...beside[i]],
            width,
          ),
    ),
    '',
  ]
}

function uptime(service, state, width) {
  if (width < UPTIME_MIN_WIDTH) return ''
  const running =
    service.kind !== 'task' && (service.status === 'ready' || service.status === 'starting')
  return running && service.startedAt ? formatDuration(state.now - service.startedAt) : ''
}

function serviceRow(service, state, width, theme, rightWidth) {
  const [glyph, glyphStyle, word, wordStyle] = statusCell(service, state.tick, theme)
  const segments = [
    [MARGIN, theme.plain],
    [glyph, glyphStyle],
    [' ', theme.plain],
    [service.label.padEnd(LABEL_WIDTH), state.focus === service.id ? theme.bold : theme.plain],
    [word.padEnd(STATUS_WIDTH), wordStyle],
    [service.detail ?? '', service.status === 'ready' ? theme.plain : theme.dim],
  ]
  if (!rightWidth) return row(segments, width)
  // Every row truncates its detail at the same column, clear of the widest uptime.
  const gap = MARGIN.length
  const left = row(segments, Math.max(0, width - rightWidth - gap - MARGIN.length))
  const right = uptime(service, state, width).padStart(rightWidth)
  return `${left}${' '.repeat(gap)}${theme.dim(right)}${MARGIN}`
}

// What the log is showing when it is not simply the newest lines of the open tab.
function viewNote(state, scroll) {
  const parts = []
  if (state.filter) parts.push(`filter "${state.filter}"`)
  if (state.errorsOnly) parts.push('warnings and errors')
  if (scroll > 0) parts.push(`paused · ${scroll} newer`)
  return parts.join(' · ')
}

function tabsRow(state, width, theme, scroll) {
  const segments = [[MARGIN, theme.plain]]
  for (const tab of [{ id: null, label: 'all' }, ...state.services]) {
    const open = state.focus === tab.id
    let style = theme.dim
    if (open) style = (text) => theme.underline(theme.bold(text))
    else if (tab.status === 'failed') style = theme.red
    segments.push([tab.label, style], ['   ', theme.plain])
  }
  const used = segments.reduce((sum, [text]) => sum + text.length, 0)
  const note = viewNote(state, scroll)
  const text = note || 'following'
  // The note keeps to the right edge; without room for all of it, the tabs take the whole row.
  if (state.help || text.length > width - used - MARGIN.length) return row(segments, width)
  const left = row(segments, width - text.length - MARGIN.length)
  return `${left}${(note ? theme.plain : theme.dim)(text)}${MARGIN}`
}

// The filter's matches stand out in the lines it kept.
function highlight(text, filter, base, theme) {
  const haystack = text.toLowerCase()
  const needle = filter?.toLowerCase()
  if (!needle || haystack.length !== text.length) return [[text, base]]
  const found = (part) => theme.underline(theme.bold(base(part)))
  const segments = []
  let at = 0
  for (let hit = haystack.indexOf(needle); hit >= 0; hit = haystack.indexOf(needle, at)) {
    segments.push([text.slice(at, hit), base], [text.slice(hit, hit + needle.length), found])
    at = hit + needle.length
  }
  segments.push([text.slice(at), base])
  return segments
}

function logRow(entry, state, width, theme) {
  const glyph =
    entry.level === 'error'
      ? ['✕ ', theme.red]
      : entry.level === 'warn'
        ? ['▲ ', theme.yellow]
        : ['  ', theme.plain]
  // On the all tab each line says whose it is; a service's own tab has no need to.
  const label = state.focus ? [] : [[entry.service.padEnd(LABEL_WIDTH), theme.dim]]
  const text = entry.progress
    ? progressSegments(entry.progress, theme)
    : highlight(entry.text, state.filter, entry.level === 'error' ? theme.red : theme.plain, theme)
  return row([glyph, ...label, ...text], width)
}

function emptyLog(state) {
  if (state.filter) return `No lines match "${state.filter}".`
  if (state.errorsOnly) return 'No warnings or errors.'
  const service = state.services.find((s) => s.id === state.focus)
  return service ? `No output from ${service.label} yet.` : 'No output yet.'
}

const HELP = [
  ['←  →  Tab', 'switch between all and each service'],
  ['1 – 9   0', 'open a service by its place in the list; 0 is all'],
  ['↑  ↓  j  k', 'scroll a line'],
  ['PgUp  PgDn', 'scroll a page'],
  ['Home  g', 'oldest line'],
  ['End  G', 'newest line, and follow new ones again'],
  ['/', 'filter lines by text; Enter keeps it, Esc clears it'],
  ['e', 'only warnings and errors'],
  ['c', 'clear these lines'],
  ['r', 'restart the open service, or everything on all'],
  ['Ctrl+L', 'redraw'],
  ['q  Ctrl+C', 'stop everything and quit; again to force'],
]
const HELP_KEY_WIDTH = 14

function helpRows(width, theme) {
  return HELP.map(([keys, what]) =>
    row(
      [
        [MARGIN, theme.plain],
        [keys.padEnd(HELP_KEY_WIDTH), theme.bold],
        [what, theme.plain],
      ],
      width,
    ),
  )
}

// Hints as [key, action, rank]: when the row is too narrow the highest ranks go first, so quit and
// help are always there.
function hints(state, scroll) {
  if (state.help)
    return [
      ['?', 'close', 0],
      ['q', 'quit', 0],
    ]
  const open = state.services.find((s) => s.id === state.focus)
  return [
    ...(scroll > 0 ? [['End', 'follow', 1]] : []),
    ['←→', 'switch', 2],
    ['↑↓', 'scroll', 5],
    ['/', 'filter', 3],
    ...(state.filter ? [['Esc', 'clear filter', 3]] : []),
    ['r', `restart ${open?.label ?? 'all'}`, 4],
    ['?', 'help', 1],
    ['q', 'quit', 0],
  ]
}

const HINT_GAP = ' · '

function footer(state, width, theme, scroll) {
  if (state.quitting)
    return row([[`${MARGIN}stopping services · press q again to force quit`, theme.yellow]], width)
  if (state.filtering) {
    return row(
      [
        [`${MARGIN}/`, theme.bold],
        [' ', theme.plain],
        [state.filter ?? '', theme.plain],
        [' ', theme.inverse],
        ['   Enter', theme.bold],
        [' keep', theme.dim],
        [HINT_GAP, theme.dim],
        ['Esc', theme.bold],
        [' clear', theme.dim],
      ],
      width,
    )
  }
  const shown = hints(state, scroll)
  const length = () =>
    MARGIN.length +
    shown.reduce((sum, [key, action]) => sum + key.length + 1 + action.length, 0) +
    HINT_GAP.length * (shown.length - 1)
  while (length() > width && shown.some(([, , rank]) => rank > 0)) {
    const worst = Math.max(...shown.map(([, , rank]) => rank))
    shown.splice(
      shown.findLastIndex(([, , rank]) => rank === worst),
      1,
    )
  }
  const segments = [[MARGIN, theme.plain]]
  shown.forEach(([key, action], i) => {
    if (i > 0) segments.push([HINT_GAP, theme.dim])
    segments.push([key, theme.bold], [` ${action}`, theme.dim])
  })
  return row(segments, width)
}

// Whether a log line belongs in the open view: its tab, the warnings-and-errors switch, the filter.
export function matchesView(state, entry) {
  if (state.focus && entry.service !== state.focus) return false
  if (state.errorsOnly && entry.level === 'info') return false
  if (state.filter && !entry.text.toLowerCase().includes(state.filter.toLowerCase())) return false
  return true
}

// The visible log lines: the tail of the open view, `scroll` lines up.
export function visibleLogs(state, height) {
  const entries = state.logs.filter((entry) => matchesView(state, entry))
  const maxScroll = Math.max(0, entries.length - height)
  const scroll = Math.min(state.scroll, maxScroll)
  return {
    entries: entries.slice(entries.length - height - scroll, entries.length - scroll),
    scroll,
    maxScroll,
  }
}

// Returns the frame's lines and the log's height. With `image` (the terminal draws the mark as a
// picture) and the mark in view, also `image`: the cells the picture fills, which the lines of
// those rows do not cover, so they are written from its right edge on.
export function renderFrame(state, { cols, rows, theme, image = false }) {
  const width = Math.max(20, cols)
  // Keep at least a few log lines on short terminals: the mark goes first.
  const markRows = state.help ? MARK_MIN_ROWS_WITH_HELP : MARK_MIN_ROWS
  const withMark = rows >= markRows && width >= MARK_MIN_COLS
  const lines = header(state, width, theme, withMark, image)
  const rightWidth = Math.max(
    0,
    ...state.services.map((service) => uptime(service, state, width).length),
  )
  for (const service of state.services)
    lines.push(serviceRow(service, state, width, theme, rightWidth))
  lines.push('')

  const footerLines = rows >= FOOTER_GAP_MIN_ROWS ? 2 : 1
  const logHeight = Math.max(0, rows - lines.length - 2 - footerLines)
  const { entries, scroll } = visibleLogs(state, logHeight)
  lines.push(tabsRow(state, width, theme, scroll))
  lines.push(`${MARGIN}${theme.dim('─'.repeat(Math.max(0, width - MARGIN.length * 2)))}`)
  let body = entries.map((entry) => logRow(entry, state, width, theme))
  if (state.help) body = helpRows(width, theme)
  else if (body.length === 0) body = [row([[`${MARGIN}${emptyLog(state)}`, theme.dim]], width)]
  lines.push(...body.slice(0, logHeight))
  while (lines.length < rows - 1) lines.push('')
  lines.push(footer(state, width, theme, scroll))
  return {
    lines: lines.slice(0, rows),
    logHeight,
    image:
      image && withMark
        ? { top: MARK_TOP, left: MARK_LEFT, rows: MARK.length, cols: MARK[0].length }
        : undefined,
  }
}
