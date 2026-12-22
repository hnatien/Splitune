import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FixKeysInput } from './fix-keys'

// Driven without a renderer, as input-mapper.test.ts is.
let keydown: ((event: KeyboardEvent) => void) | undefined
vi.stubGlobal('window', {
  addEventListener: (_type: string, handler: (event: KeyboardEvent) => void) => {
    keydown = handler
  },
  removeEventListener: () => {},
})
vi.mock('react', () => ({
  useEffect: (effect: () => void) => effect(),
  useRef: (current: unknown) => ({ current }),
}))
const practice = { player: { speedPct: 70 }, setSpeed: vi.fn() }
vi.mock('./practice-context', () => ({ usePractice: () => practice }))
vi.mock('@/lib/display-store', () => ({
  usePracticeDefaults: { getState: () => ({ showUncertainty: true, update: vi.fn() }) },
}))
const keys = { learned: {} as Record<string, string>, singleKeys: true, learning: null }
vi.mock('./keys-store', () => ({ useKeys: { getState: () => keys } }))

const { useFixKeys } = await import('./fix-keys')

const press = (key: string, more: Partial<KeyboardEvent> = {}) => {
  const event = { key, preventDefault: vi.fn(), ...more } as unknown as KeyboardEvent
  keydown?.(event)
  return event
}

const player = { toggle: vi.fn(), again: vi.fn(), play: vi.fn() }
const leave = vi.fn()
const actions = {
  choose: vi.fn(),
  decide: vi.fn(),
  step: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
}
const open = (session: object = {}) =>
  useFixKeys({
    session: {
      subject: { kind: 'note' },
      answering: { heard: false },
      primary: { label: '', ready: true },
      ...actions,
      ...session,
    },
    player,
    answers: ['now', 'lower', 'higher', 'gone', 'own'],
    leave,
  } as unknown as FixKeysInput)

describe('the Fix page’s keys', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    keys.learned = {}
    keys.singleKeys = true
    open()
  })

  it('Space hears, digits choose, Y decides', () => {
    press(' ')
    expect(player.toggle).toHaveBeenCalledTimes(1)
    press('3')
    expect(actions.choose).toHaveBeenLastCalledWith('higher')
    press('y')
    expect(actions.decide).toHaveBeenCalledTimes(1)
  })

  it('a digit with no answer does nothing: it never sets a loop here', () => {
    press('8')
    expect(actions.choose).not.toHaveBeenCalled()
  })

  it('J and →, K and ← step through the spots', () => {
    press('j')
    press('ArrowRight')
    expect(actions.step.mock.calls).toEqual([[1], [1]])
    press('k')
    press('ArrowLeft')
    expect(actions.step.mock.calls.slice(2)).toEqual([[-1], [-1]])
  })

  it('a held Y settles one spot, not every one after it', () => {
    press('y', { repeat: true })
    expect(actions.decide).not.toHaveBeenCalled()
  })

  it('waits for an answer that is complete', () => {
    open({ primary: { label: '', ready: false } })
    press('y')
    expect(actions.decide).not.toHaveBeenCalled()
  })

  it('Delete chooses "No note here" for a note, and nothing for a chord', () => {
    press('Delete')
    expect(actions.choose).toHaveBeenLastCalledWith('gone')
    actions.choose.mockClear()
    open({ subject: { kind: 'chord' } })
    press('Backspace')
    expect(actions.choose).not.toHaveBeenCalled()
  })

  it('undoes, redoes and leaves', () => {
    press('z', { metaKey: true })
    expect(actions.undo).toHaveBeenCalledTimes(1)
    press('z', { ctrlKey: true, shiftKey: true })
    expect(actions.redo).toHaveBeenCalledTimes(1)
    press('Escape')
    expect(leave).toHaveBeenCalledTimes(1)
  })

  it('the pedal: left hears it again; right hears it, then gives the answer', () => {
    press('PageUp')
    expect(player.again).toHaveBeenCalledTimes(1)
    press('PageDown')
    expect(player.play).toHaveBeenCalledTimes(1)
    expect(actions.decide).not.toHaveBeenCalled()
    open({ answering: { heard: true } })
    press('PageDown')
    expect(actions.decide).toHaveBeenCalledTimes(1)
  })

  it('the right pedal goes back to Practice from the end', () => {
    open({ subject: undefined })
    press('PageDown')
    expect(leave).toHaveBeenCalledTimes(1)
  })

  it('works by pedal with single keys off', () => {
    keys.singleKeys = false
    press('y')
    press('2')
    expect(actions.decide).not.toHaveBeenCalled()
    expect(actions.choose).not.toHaveBeenCalled()
    press('PageDown')
    expect(player.play).toHaveBeenCalledTimes(1)
  })
})
