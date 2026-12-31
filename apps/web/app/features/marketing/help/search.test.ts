import { describe, expect, it } from 'vitest'
import { topics } from './answers'
import { search } from './search'

const all = topics(false).flatMap(({ answers }) => answers)
const first = (query: string) => search(all, query)[0]?.id

describe('search on Help', () => {
  it.each([
    ['bluetooth', 'sound-delay'],
    ['notes out of sync', 'sound-delay'],
    ['no sound', 'no-sound'],
    ["I can't hear anything", 'no-sound'],
    ['upload', 'upload-stops'],
    ['youtube', 'link-fails'],
    ['forgot password', 'password'],
    ['reset', 'password'],
    ['how do I loop', 'loop'],
    ['PDF', 'print'],
    ['offline', 'offline'],
    ['ipad', 'which-devices'],
    ['delete my account', 'your-data'],
    ['how much does it cost', 'charged'],
    ['still waiting', 'still-waiting'],
    ['lefty', 'left-handed'],
    ['wrong notes', 'wrong-note'],
  ])('finds the answer to “%s”', (query, id) => {
    expect(first(query)).toBe(id)
  })

  it('finds a word before it is finished', () => {
    expect(first('blue')).toBe('sound-delay')
  })

  it('finds nothing for nothing, or for what is not here', () => {
    expect(search(all, '  ')).toEqual([])
    expect(search(all, 'zither')).toEqual([])
    expect(search(all, 'bluetooth zither')).toEqual([])
  })

  it('gives every answer an address of its own', () => {
    const ids = topics(true).flatMap(({ id, answers }) => [id, ...answers.map((a) => a.id)])
    expect(new Set(ids).size).toBe(ids.length)
  })
})
