import { describe, expect, it } from 'vitest'
import { type Track, toKeyframes } from './track'

describe('toKeyframes', () => {
  it('closes a loop on the picture it opens with', () => {
    const track: Track = [
      [0, { opacity: 1 }],
      [1, { opacity: 0 }],
    ]
    const frames = toKeyframes(track, 4)
    expect(frames.map(({ offset }) => offset)).toEqual([0, 0.25, 1])
    expect(frames.at(-1)).toMatchObject({ opacity: 1 })
  })

  it('leaves a track that already ends at the end of the loop as it is', () => {
    const track: Track = [
      [0, { transform: 'translateX(0)' }],
      [4, { transform: 'translateX(-100%)' }],
    ]
    const frames = toKeyframes(track, 4)
    expect(frames).toHaveLength(2)
    expect(frames.at(-1)).toMatchObject({ offset: 1, transform: 'translateX(-100%)' })
  })

  it('refuses a track that does not start at rest or runs out of order', () => {
    expect(() => toKeyframes([[1, { opacity: 1 }]], 4)).toThrow()
    const jumbled: Track = [
      [0, { opacity: 1 }],
      [3, { opacity: 0 }],
      [2, { opacity: 1 }],
    ]
    expect(() => toKeyframes(jumbled, 4)).toThrow()
    expect(() =>
      toKeyframes(
        [
          [0, { opacity: 1 }],
          [5, { opacity: 0 }],
        ],
        4,
      ),
    ).toThrow()
  })
})
