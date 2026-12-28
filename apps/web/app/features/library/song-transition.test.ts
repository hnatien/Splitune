import { describe, expect, it } from 'vitest'
import { navigationTypes, returningSong } from './song-transition'

const go = (from: string | undefined, to: string) =>
  navigationTypes({
    ...(from ? { fromLocation: { pathname: from } } : {}),
    toLocation: { pathname: to },
  })

describe('navigationTypes', () => {
  it('opens and closes a song between the library and Practice', () => {
    expect(go('/library', '/songs/abc/practice')).toEqual(['song-open'])
    expect(go('/songs/abc/practice', '/library')).toEqual(['song-close'])
    expect(returningSong()).toBe('abc')
  })

  it('runs none for a change of filter, and the plain cross-fade everywhere else', () => {
    expect(go('/library', '/library')).toBe(false)
    expect(go('/pricing', '/library')).toEqual([])
    expect(returningSong()).toBeNull()
    expect(go('/songs/abc/practice', '/settings')).toEqual([])
    expect(go(undefined, '/library')).toEqual([])
  })

  it('runs none into, inside or out of Settings, a dialog over the library', () => {
    expect(go('/library', '/settings/account')).toBe(false)
    expect(go('/settings/account', '/settings/usage')).toBe(false)
    expect(go('/settings/usage', '/library')).toBe(false)
    expect(returningSong()).toBeNull()
  })

  it('runs none between Practice and its Fix page, either way', () => {
    // Going back lands on Practice's cached match, committed twice: a second transition would
    // cut the first off (an unhandled "Transition was skipped" in the page).
    expect(go('/songs/abc/practice', '/songs/abc/edit')).toBe(false)
    expect(go('/songs/abc/edit', '/songs/abc/practice')).toBe(false)
    expect(returningSong()).toBeNull()
    expect(go('/songs/abc/edit', '/library')).toEqual([])
  })
})
