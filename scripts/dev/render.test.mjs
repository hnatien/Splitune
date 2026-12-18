import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vitest'
import { MARK, renderMark } from './logo.mjs'
import {
  createTheme,
  formatDuration,
  matchesView,
  parseLogLine,
  parseProgress,
  redrawsBar,
  renderFrame,
  row,
  visibleLogs,
} from './render.mjs'

const now = 1_000_000

function makeState(overrides = {}) {
  return {
    services: [
      { id: 'stack', label: 'stack', kind: 'task', status: 'ready', detail: 'postgres :5432' },
      {
        id: 'web',
        label: 'web',
        status: 'ready',
        detail: 'http://localhost:3000/',
        startedAt: now - 65_000,
      },
      { id: 'node-worker', label: 'node-worker', status: 'starting', startedAt: now },
      { id: 'ml-worker', label: 'ml-worker', status: 'failed', exitCode: 1 },
    ],
    logs: Array.from({ length: 40 }, (_, i) => ({
      service: i % 2 ? 'web' : 'ml-worker',
      level: 'info',
      text: `line ${i}`,
    })),
    focus: null,
    scroll: 0,
    tick: 0,
    now,
    filter: '',
    filtering: false,
    errorsOnly: false,
    help: false,
    quitting: false,
    mode: 'local dev',
    branch: 'dev',
    cwd: '~/Projects/Splitune',
    ...overrides,
  }
}

const plain = (lines) => lines.map((line) => stripVTControlCharacters(line))

describe('renderMark', () => {
  it('draws the split disc in quadrant blocks, twice as wide as it is tall', () => {
    expect(MARK).toEqual([' ▗▄████▄▖ ', ' ▀▀▀█████▙', '███▙▄▀▜███', '▜█████▄▄▄ ', ' ▝▀████▀▘ '])
  })

  it.each([3, 4, 5, 6, 8])('is its own half-turn at %i rows', (rows) => {
    const turned = {
      '▘': '▗',
      '▗': '▘',
      '▝': '▖',
      '▖': '▝',
      '▀': '▄',
      '▄': '▀',
      '▌': '▐',
      '▐': '▌',
      '▛': '▟',
      '▟': '▛',
      '▜': '▙',
      '▙': '▜',
    }
    const mark = renderMark(rows)
    const halfTurn = mark
      .map((line) =>
        Array.from(line, (char) => turned[char] ?? char)
          .reverse()
          .join(''),
      )
      .reverse()
    expect(halfTurn).toEqual(mark)
    for (const line of mark) expect(line).toHaveLength(rows * 2)
  })

  it('keeps the gap open between the halves', () => {
    // Both rows that the gap crosses hold cells that are not full blocks, all the way across.
    expect(MARK[2]).toMatch(/[^█ ]{2,}/)
    expect(MARK.join('')).not.toMatch(/^[█ ]+$/)
  })
})

describe('row', () => {
  const theme = createTheme(1)

  it('pads to the width', () => {
    expect(row([['ab', theme.plain]], 5)).toBe('ab   ')
  })

  it('truncates with an ellipsis across segments', () => {
    expect(
      row(
        [
          ['abc', theme.plain],
          ['defgh', theme.plain],
        ],
        6,
      ),
    ).toBe('abcde…')
  })

  it('keeps styling inside the visible width', () => {
    const coloured = createTheme(24)
    const out = row([['abcdef', coloured.red]], 4)
    expect(stripVTControlCharacters(out)).toBe('abc…')
  })
})

describe('createTheme', () => {
  it('adds no colour at depth 1 but keeps emphasis', () => {
    const theme = createTheme(1)
    expect(theme.red('x')).toBe('x')
    expect(theme.bold('x')).toBe('\x1b[1mx\x1b[22m')
  })

  it("colours status with the terminal theme's own 16 colours at any depth", () => {
    for (const depth of [4, 8, 24]) {
      const theme = createTheme(depth)
      expect(theme.green('x')).toBe('\x1b[32mx\x1b[39m')
      expect(theme.red('x')).toBe('\x1b[31mx\x1b[39m')
    }
  })
})

describe('formatDuration', () => {
  it.each([
    [0, '0s'],
    [59_999, '59s'],
    [65_000, '1m 05s'],
    [3_725_000, '1h 02m'],
    [-5, '0s'],
  ])('%i ms → %s', (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected)
  })
})

describe('parseLogLine', () => {
  it('reads a worker JSON line into level, message and fields', () => {
    const line = JSON.stringify({
      ts: '2026-10-22T10:36:36Z',
      level: 'warning',
      logger: 'splitune.worker',
      msg: 'job retried',
      job_id: 'j1',
      slots: { cpu0: ['decode'] },
    })
    expect(parseLogLine(line)).toEqual({
      level: 'warn',
      text: 'job retried  job_id=j1  slots=cpu0:decode',
      detail: [],
    })
  })

  it('cuts ids to 8 characters, shows seconds and drops the worker id', () => {
    const line = JSON.stringify({
      level: 'info',
      msg: 'stage done',
      worker_id: 'ml-host',
      job_id: '6f1c2a3b-1111-4222-8333-944445555666',
      stage: 'beats',
      wall_s: 12.345,
    })
    expect(parseLogLine(line).text).toBe('stage done  job_id=6f1c2a3b  stage=beats  wall=12.3s')
  })

  it('turns a Python traceback into where and what, on lines of their own', () => {
    const line = JSON.stringify({
      level: 'error',
      msg: 'stage crashed',
      exc_type: 'KeyError',
      exc: [
        'Traceback (most recent call last):',
        '  File "/repo/services/ml/packages/core/executor.py", line 792, in execute',
        '    run()',
        '  File "/repo/services/ml/.venv/lib/python3.12/site-packages/torch/nn.py", line 9, in run',
        '    x[k]',
        "KeyError: 'beats'",
      ].join('\n'),
    })
    expect(parseLogLine(line, { root: '/repo' })).toEqual({
      level: 'error',
      text: 'stage crashed',
      detail: ['at torch/nn.py:9 in run', "KeyError: 'beats'"],
    })
  })

  it('maps error levels', () => {
    expect(parseLogLine('{"level":"error","msg":"boom"}').level).toBe('error')
  })

  it('strips ANSI and control characters from plain lines', () => {
    expect(parseLogLine('\x1b[32m➜\x1b[39m  Local:\thttp://localhost:3000/\x07')).toEqual({
      level: 'info',
      text: '➜  Local:  http://localhost:3000/',
      detail: [],
    })
  })

  it('drops the report pnpm adds after a script fails', () => {
    expect(parseLogLine('[ELIFECYCLE] Command failed with exit code 1.')).toBeNull()
    expect(parseLogLine('Error: ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL')).toBeNull()
    expect(parseLogLine('  × "pnpm recursive run" failed in /repo/apps/web')).toBeNull()
  })

  it('shortens stack frames and drops Node internals', () => {
    const frame =
      '    at httpServerStart (file:///repo/node_modules/.pnpm/vite@8.3.4_esbuild@0.28.2/node_modules/vite/dist/node/chunks/node.js:14706:10)'
    expect(parseLogLine(frame, { root: '/repo' }).text).toBe(
      '    at httpServerStart (vite/dist/node/chunks/node.js:14706:10)',
    )
    expect(
      parseLogLine(
        '    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)',
      ),
    ).toBeNull()
  })

  it('names containers by service and drops the Vite clock', () => {
    expect(parseLogLine(' Container splitune-postgres-1 Running').text).toBe('postgres running')
    expect(parseLogLine('5:08:43 PM [vite] (client) Re-optimizing dependencies').text).toBe(
      '[vite] (client) Re-optimizing dependencies',
    )
  })

  it('flags plain lines that look like errors', () => {
    expect(parseLogLine('Traceback (most recent call last):').level).toBe('error')
  })

  it('redraws a tqdm bar with box-drawing glyphs instead of #', () => {
    const parsed = parseLogLine(' 90%|########  | 28/31 [00:32<00:03,  1.17s/it]')
    expect(parsed.progress).toEqual({
      label: undefined,
      percent: 90,
      done: '28',
      total: '31',
      elapsed: '0:32',
      remaining: '0:03',
      rate: '1.17s/it',
    })
    expect(parsed.text).toBe(`${'━'.repeat(21)}╸──   90%  28/31  0:32 · 0:03 left · 1.17s/it`)
    expect(parsed.text).not.toContain('#')
  })

  it('keeps a bar label, drops unknown times and the time left once finished', () => {
    expect(parseLogLine('Separating:   0%|          | 0/31 [00:00<?, ?it/s]').text).toBe(
      `Separating  ${'─'.repeat(24)}    0%  0/31  0:00`,
    )
    expect(parseLogLine('100%|##########| 31/31 [00:36<00:00,  1.16s/it]').text).toBe(
      `${'━'.repeat(24)}  100%  31/31  0:36 · 1.16s/it`,
    )
  })

  it('keeps a line that only looks like JSON', () => {
    expect(parseLogLine('{not json').text).toBe('{not json')
  })
})

describe('redrawsBar', () => {
  const bar = (line) => parseProgress(line)
  const running = bar(' 50%|#####     | 19/38 [00:03<00:03,  6.30it/s]')
  const finished = bar('100%|##########| 38/38 [00:06<00:00,  6.45it/s]')

  it('redraws an unfinished bar', () => {
    expect(redrawsBar(running, finished)).toBe(true)
  })

  it('treats the frame tqdm repeats on close as a redraw, even with a new rate', () => {
    expect(redrawsBar(finished, bar('100%|##########| 38/38 [00:06<00:00,  6.05it/s]'))).toBe(true)
  })

  it('starts a new line for the next bar once one has finished', () => {
    expect(redrawsBar(finished, bar('  0%|          | 0/24 [00:00<?, ?it/s]'))).toBe(false)
    expect(redrawsBar(finished, bar('100%|##########| 24/24 [00:29<00:00,  1.22s/it]'))).toBe(false)
  })

  it('needs a bar on both sides', () => {
    expect(redrawsBar(undefined, finished)).toBe(false)
    expect(redrawsBar(running, null)).toBe(false)
  })
})

describe('visibleLogs', () => {
  it('shows the tail and clamps scrolling to the oldest line', () => {
    const state = makeState({ scroll: 1000 })
    const { entries, scroll, maxScroll } = visibleLogs(state, 10)
    expect(maxScroll).toBe(30)
    expect(scroll).toBe(30)
    expect(entries.map((e) => e.text)).toEqual(Array.from({ length: 10 }, (_, i) => `line ${i}`))
  })

  it('filters to the open service', () => {
    const { entries } = visibleLogs(makeState({ focus: 'web' }), 100)
    expect(entries).toHaveLength(20)
    expect(entries.every((e) => e.service === 'web')).toBe(true)
  })

  it('filters by text without regard to case', () => {
    const { entries } = visibleLogs(makeState({ filter: 'LINE 3' }), 100)
    expect(entries.map((e) => e.text)).toEqual([
      'line 3',
      ...Array.from({ length: 10 }, (_, i) => `line 3${i}`),
    ])
  })

  it('keeps only warnings and errors when asked', () => {
    const state = makeState({ errorsOnly: true })
    state.logs[4].level = 'warn'
    state.logs[9].level = 'error'
    expect(visibleLogs(state, 100).entries.map((e) => e.text)).toEqual(['line 4', 'line 9'])
  })
})

describe('matchesView', () => {
  it('applies the tab, the level switch and the filter together', () => {
    const state = makeState({ focus: 'web', errorsOnly: true, filter: 'boom' })
    const entry = (overrides) => ({ service: 'web', level: 'error', text: 'Boom', ...overrides })
    expect(matchesView(state, entry())).toBe(true)
    expect(matchesView(state, entry({ service: 'ml-worker' }))).toBe(false)
    expect(matchesView(state, entry({ level: 'info' }))).toBe(false)
    expect(matchesView(state, entry({ text: 'fine' }))).toBe(false)
  })
})

describe('renderFrame', () => {
  const frame = (overrides, cols = 120, rows = 40) =>
    plain(renderFrame(makeState(overrides), { cols, rows, theme: createTheme(1) }).lines)

  it.each([
    [120, 40],
    [80, 24],
    [60, 30],
    [100, 16],
    [20, 10],
  ])('fills exactly %i×%i', (cols, rows) => {
    for (const overrides of [{}, { help: true }, { filtering: true, filter: 'line' }]) {
      const { lines } = renderFrame(makeState(overrides), { cols, rows, theme: createTheme(24) })
      expect(lines).toHaveLength(rows)
      for (const line of plain(lines)) expect(line.length).toBeLessThanOrEqual(cols)
    }
  })

  it('shows the mark beside the name, tagline and checkout on a roomy terminal', () => {
    const lines = frame()
    MARK.forEach((art, i) => {
      expect(lines[i + 1].startsWith(`  ${art}`)).toBe(true)
    })
    expect(lines[2]).toContain('   splitune')
    expect(lines[3]).toContain('   Learn the songs you love, one loop at a time.')
    expect(lines[4]).toContain('   local dev · dev · ~/Projects/Splitune')
  })

  it('leaves the cells of the mark alone when the terminal draws it as a picture', () => {
    const state = makeState()
    const options = { cols: 120, rows: 40, theme: createTheme(1) }
    const drawn = renderFrame(state, options)
    const pictured = renderFrame(state, { ...options, image: true })
    expect(drawn.image).toBeUndefined()
    expect(pictured.image).toEqual({ top: 1, left: 2, rows: 5, cols: 10 })
    // Each row beside the picture is the block-drawn row without its first 12 cells.
    pictured.lines.forEach((line, i) => {
      const beside = i >= 1 && i <= 5
      expect(line).toBe(beside ? drawn.lines[i].slice(12) : drawn.lines[i])
    })
    expect(pictured.lines.join('\n')).not.toMatch(/[▀▄█]/)
  })

  it('has no picture to place when the header is one line', () => {
    const { image, lines } = renderFrame(makeState(), {
      cols: 120,
      rows: 16,
      theme: createTheme(1),
      image: true,
    })
    expect(image).toBeUndefined()
    expect(plain(lines)[0]).toMatch(/^ {2}splitune {2}local dev/)
  })

  it('draws no box around anything', () => {
    expect(frame().join('\n')).not.toMatch(/[╭╮╰╯│┌┐└┘]/)
  })

  it('falls back to one header line on a short or narrow terminal', () => {
    expect(frame({}, 120, 16)[0]).toMatch(/^ {2}splitune {2}local dev · dev · ~\/Projects/)
    expect(frame({}, 50, 40)[0]).toMatch(/^ {2}splitune {2}local dev · dev/)
  })

  it('names production workers in the header, in the warning colour', () => {
    const state = makeState({ mode: 'PRODUCTION workers', production: true })
    const { lines } = renderFrame(state, { cols: 120, rows: 16, theme: createTheme(24) })
    expect(plain(lines)[0]).toMatch(/^ {2}splitune {2}PRODUCTION workers · dev/)
    expect(lines[0]).toContain('\x1b[33mPRODUCTION workers\x1b[39m')
  })

  it('gives every status a glyph and a word, not only a colour', () => {
    const text = frame().join('\n')
    expect(text).toMatch(/● stack {8}up/)
    expect(text).toMatch(/● web {10}running {4}http:\/\/localhost:3000\/.* 1m 05s {2}$/m)
    expect(text).toMatch(/◐ node-worker {2}starting/)
    expect(text).toMatch(/✕ ml-worker {4}exited 1/)
  })

  it('says failed, not exited, for a service that never ran a process', () => {
    const state = makeState()
    state.services[3].exitCode = undefined
    const { lines } = renderFrame(state, { cols: 120, rows: 40, theme: createTheme(1) })
    expect(plain(lines).join('\n')).toMatch(/✕ ml-worker {4}failed {2}/)
  })

  it('keeps every detail clear of the uptime column', () => {
    const state = makeState()
    state.services[2].status = 'ready'
    state.services[2].detail = `worker started  slots=${'cpu0:decode '.repeat(20)}`
    state.services[3].detail = 'x'.repeat(200)
    const rows = plain(
      renderFrame(state, { cols: 120, rows: 40, theme: createTheme(1) }).lines,
    ).filter((line) => /^ {2}[●◐✕○] /.test(line))
    const column = rows[1].indexOf('1m 05s')
    for (const line of rows) {
      expect(line).toHaveLength(120)
      expect(line.slice(column - 2, column)).toBe('  ')
    }
    expect(rows[2]).toMatch(/… {6}0s {2}$/)
  })

  it('shows no uptime for the one-shot stack task', () => {
    const state = makeState()
    state.services[0].startedAt = now - 30_000
    const { lines } = renderFrame(state, { cols: 120, rows: 40, theme: createTheme(1) })
    expect(plain(lines).find((line) => line.includes('● stack'))).not.toContain('30s')
  })

  it('hides the uptime on a narrow terminal', () => {
    expect(frame({}, 64).join('\n')).not.toContain('1m 05s')
  })

  it('colours a progress bar only once it has finished', () => {
    const entry = (line) => ({ service: 'ml-worker', ...parseLogLine(line) })
    const state = makeState({
      logs: [
        entry(' 50%|#####     | 5/10 [00:05<00:05,  1.00s/it]'),
        entry('100%|##########| 10/10 [00:10<00:00,  1.00s/it]'),
      ],
    })
    const { lines } = renderFrame(state, { cols: 120, rows: 40, theme: createTheme(24) })
    const [running, finished] = lines.filter((line) => line.includes('━'))
    expect(running).toContain(`${'━'.repeat(12)}\x1b[2m`)
    expect(finished).toContain(`\x1b[32m${'━'.repeat(24)}\x1b[39m`)
  })

  it('reports the log height it drew', () => {
    const { lines, logHeight } = renderFrame(makeState({ logs: [] }), {
      cols: 120,
      rows: 40,
      theme: createTheme(1),
    })
    const rule = plain(lines).findIndex((line) => /^ {2}─+$/.test(line))
    // The rule, the log, a blank row, the footer.
    expect(rule + 1 + logHeight + 2).toBe(40)
  })

  it('says so when a view has nothing to show', () => {
    expect(frame({ logs: [] }).join('\n')).toContain('No output yet.')
    expect(frame({ logs: [], focus: 'web' }).join('\n')).toContain('No output from web yet.')
    expect(frame({ filter: 'nowhere' }).join('\n')).toContain('No lines match "nowhere".')
    expect(frame({ errorsOnly: true }).join('\n')).toContain('No warnings or errors.')
  })

  it('names what r restarts: everything on the all tab, else the open service', () => {
    expect(frame().at(-1)).toContain('←→ switch')
    expect(frame().at(-1)).toContain('r restart all')
    expect(frame({ focus: 'web' }).at(-1)).toContain('r restart web')
  })

  it('labels log tabs without number keys and says the log is following', () => {
    const tabs = frame().find((line) => line.includes('node-worker   ml-worker'))
    expect(tabs).toMatch(/^ {2}all {3}stack {3}web {3}node-worker {3}ml-worker .* following {2}$/)
  })

  it('underlines the open tab and marks a failed service in its tab', () => {
    const { lines } = renderFrame(makeState({ focus: 'web' }), {
      cols: 120,
      rows: 40,
      theme: createTheme(24),
    })
    const tabs = lines.find((line) => plain([line])[0].includes('node-worker   ml-worker'))
    expect(tabs).toContain('\x1b[4m\x1b[1mweb\x1b[22m\x1b[24m')
    expect(tabs).toContain('\x1b[31mml-worker\x1b[39m')
  })

  it('says what the log shows when it is not the newest lines', () => {
    const tabs = (overrides) =>
      frame(overrides).find((line) => line.includes('node-worker   ml-worker'))
    expect(tabs({ scroll: 3 })).toMatch(/paused · 3 newer {2}$/)
    expect(tabs({ filter: 'line 1', errorsOnly: true })).toMatch(
      /filter "line 1" · warnings and errors {2}$/,
    )
    expect(frame({ scroll: 3 }).at(-1)).toMatch(/^ {2}End follow · /)
  })

  it('underlines what the filter matched', () => {
    const { lines } = renderFrame(makeState({ filter: 'NE 39' }), {
      cols: 120,
      rows: 40,
      theme: createTheme(24),
    })
    expect(lines.join('\n')).toContain('li\x1b[4m\x1b[1mne 39\x1b[22m\x1b[24m')
  })

  it('shows the filter being typed in the footer, with how to leave it', () => {
    const footer = frame({ filtering: true, filter: 'vite' }).at(-1)
    expect(footer).toMatch(/^ {2}\/ vite {4}Enter keep · Esc clear/)
  })

  it('lists every key in place of the log, and drops the mark for it on a short terminal', () => {
    const tall = frame({ help: true })
    expect(tall[1]).toContain(MARK[0])
    const short = frame({ help: true }, 100, 26)
    expect(short[0]).toMatch(/^ {2}splitune/)
    for (const lines of [tall, short]) {
      const text = lines.join('\n')
      expect(text).toContain('filter lines by text')
      expect(text).toContain('stop everything and quit; again to force')
      expect(text).not.toContain('line 39')
      expect(lines.at(-1)).toMatch(/^ {2}\? close · q quit/)
    }
  })

  it('drops the least needed hints first on a narrow terminal, never quit or help', () => {
    const footer = frame({}, 44).at(-1)
    expect(footer).toMatch(/^ {2}←→ switch · \/ filter · \? help · q quit *$/)
    expect(frame({}, 20, 10).at(-1)).toMatch(/^ {2}\? help · q quit *$/)
  })

  it('tells the user how to force quit while stopping', () => {
    expect(frame({ quitting: true }).at(-1)).toContain('press q again to force quit')
  })
})
