import { describe, expect, it } from 'vitest'
import { applyKey } from './keys.mjs'

function makeState(overrides = {}) {
  return {
    services: [{ id: 'stack' }, { id: 'web' }, { id: 'ml-worker' }],
    logs: Array.from({ length: 50 }, (_, i) => ({
      service: i % 2 ? 'web' : 'ml-worker',
      level: 'info',
      text: `line ${i}`,
    })),
    focus: null,
    scroll: 0,
    filter: '',
    filtering: false,
    errorsOnly: false,
    help: false,
    logHeight: 10,
    ...overrides,
  }
}

function press(state, ...keys) {
  return keys.map((key) => applyKey(state, key))
}

describe('applyKey', () => {
  it('walks the tabs in both directions, wrapping at the ends', () => {
    const state = makeState()
    press(state, '\x1b[C')
    expect(state.focus).toBe('stack')
    press(state, '\t', 'l')
    expect(state.focus).toBe('ml-worker')
    press(state, '\x1b[C')
    expect(state.focus).toBeNull()
    press(state, '\x1b[D')
    expect(state.focus).toBe('ml-worker')
    press(state, '\x1b[Z', 'h')
    expect(state.focus).toBe('stack')
  })

  it('opens a service by its place in the list, 0 for all, and ignores a digit past the end', () => {
    const state = makeState()
    press(state, '2')
    expect(state.focus).toBe('web')
    press(state, '9')
    expect(state.focus).toBe('web')
    press(state, '0')
    expect(state.focus).toBeNull()
  })

  it('follows the newest lines again after a tab change', () => {
    const state = makeState({ scroll: 7 })
    press(state, '1')
    expect(state.scroll).toBe(0)
  })

  it('scrolls by line and by page, stopping at the oldest and newest lines', () => {
    const state = makeState()
    press(state, '\x1b[A', 'k')
    expect(state.scroll).toBe(2)
    press(state, '\x1b[5~')
    expect(state.scroll).toBe(12)
    press(state, '\x1b[5~', '\x1b[5~', '\x1b[5~', '\x1b[5~')
    expect(state.scroll).toBe(40)
    press(state, '\x1b[6~', 'j')
    expect(state.scroll).toBe(29)
    press(state, 'G')
    expect(state.scroll).toBe(0)
    press(state, 'j')
    expect(state.scroll).toBe(0)
    press(state, 'g')
    expect(state.scroll).toBe(40)
    press(state, '\x1b[F')
    expect(state.scroll).toBe(0)
    press(state, '\x1b[H')
    expect(state.scroll).toBe(40)
  })

  it('types a filter, edits it, and keeps it on Enter', () => {
    const state = makeState({ scroll: 5 })
    press(state, '/', 'l', 'i', 'n', 'x', '\x7f', 'e', ' ', '4')
    expect(state).toMatchObject({ filtering: true, filter: 'line 4', scroll: 0, focus: null })
    press(state, '\r')
    expect(state).toMatchObject({ filtering: false, filter: 'line 4' })
  })

  it('takes pasted text into the filter but not control sequences', () => {
    const state = makeState()
    press(state, '/', 'job_id=6f1c', '\x1b[A', '\x1b[5~')
    expect(state.filter).toBe('job_id=6f1c')
    expect(state.scroll).toBe(0)
  })

  it('treats q, r and ? as text while a filter is typed', () => {
    const state = makeState()
    expect(press(state, '/', 'q', 'r', '?')).toEqual([undefined, undefined, undefined, undefined])
    expect(state).toMatchObject({ filter: 'qr?', help: false })
  })

  it('clears the filter with Esc, while typing or after', () => {
    const state = makeState()
    press(state, '/', 'a', '\x1b')
    expect(state).toMatchObject({ filtering: false, filter: '' })
    press(state, '/', 'a', '\r', '\x1b')
    expect(state).toMatchObject({ filtering: false, filter: '' })
  })

  it('empties a typed filter with Ctrl+U and stays in it', () => {
    const state = makeState()
    press(state, '/', 'a', 'b', '\x15')
    expect(state).toMatchObject({ filtering: true, filter: '' })
  })

  it('opens and closes the key list, and Esc closes it before it clears a filter', () => {
    const state = makeState({ filter: 'kept' })
    press(state, '?')
    expect(state.help).toBe(true)
    press(state, '\x1b')
    expect(state).toMatchObject({ help: false, filter: 'kept' })
    press(state, '?', '?')
    expect(state.help).toBe(false)
  })

  it('closes the key list when a tab is opened or a filter started', () => {
    const state = makeState({ help: true })
    press(state, '2')
    expect(state.help).toBe(false)
    state.help = true
    press(state, '/')
    expect(state).toMatchObject({ help: false, filtering: true })
  })

  it('switches warnings and errors only on and off', () => {
    const state = makeState({ scroll: 3 })
    press(state, 'e')
    expect(state).toMatchObject({ errorsOnly: true, scroll: 0 })
    press(state, 'e')
    expect(state.errorsOnly).toBe(false)
  })

  it("clears the open tab's lines and leaves the other services'", () => {
    const state = makeState({ focus: 'web', scroll: 4 })
    press(state, 'c')
    expect(state.logs).toHaveLength(25)
    expect(state.logs.every((entry) => entry.service === 'ml-worker')).toBe(true)
    expect(state.scroll).toBe(0)
    press(state, '0', 'c')
    expect(state.logs).toEqual([])
  })

  it('hands quit, restart and redraw back to the caller', () => {
    const state = makeState()
    expect(press(state, 'q', '\x03', 'r', '\x0c')).toEqual(['quit', 'quit', 'restart', 'redraw'])
  })

  it('quits on Ctrl+C even while a filter is typed', () => {
    const state = makeState({ filtering: true })
    expect(applyKey(state, '\x03')).toBe('quit')
  })

  it('ignores keys it does not know', () => {
    const state = makeState()
    const before = structuredClone(state)
    expect(press(state, 'z', '\x1b[24~', 'Q')).toEqual([undefined, undefined, undefined])
    expect(state).toEqual(before)
  })
})
