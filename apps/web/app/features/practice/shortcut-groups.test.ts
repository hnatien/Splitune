import { describe, expect, it } from 'vitest'
import { ACTIONS } from './model/keymap'
import { matchesShortcut, SHORTCUT_GROUPS } from './shortcut-groups'

describe('shortcut groups', () => {
  it('list every action once, so none is missing from the overlay or from Settings', () => {
    const listed = SHORTCUT_GROUPS.flatMap((group) => group.actions)
    expect([...listed].sort()).toEqual([...ACTIONS].sort())
  })

  it('find a row by its words or by a whole key, not by a letter inside a key name', () => {
    const row = { label: 'Play or pause', keys: ['Space', 'Enter'] }
    expect(matchesShortcut(row, 'pause')).toBe(true)
    expect(matchesShortcut(row, 'space')).toBe(true)
    expect(matchesShortcut(row, 'ente')).toBe(false)
  })
})
