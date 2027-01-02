import { expect, it } from 'vitest'
import { APP_VERSION } from '@/lib/version'
import { releases } from './changelog-content'

it('opens on the version the app shows, so no release goes out without its notes', () => {
  expect(releases()[0]?.version).toBe(APP_VERSION)
})

it('runs from the newest release to the oldest', () => {
  const dates = releases().map((release) => release.date)
  expect(dates).toEqual([...dates].sort().reverse())
})
