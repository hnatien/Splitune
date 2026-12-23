import { describe, expect, it } from 'vitest'
import { sourceKey } from './source-url.ts'

describe('sourceKey', () => {
  it('is one key for every shape of a YouTube link', () => {
    const keys = [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1&t=42s',
      'https://youtube.com/watch?v=dQw4w9WgXcQ',
      'http://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ',
      'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ?si=abc',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    ].map(sourceKey)
    expect(new Set(keys)).toEqual(new Set(['youtube:dQw4w9WgXcQ']))
  })

  it('ignores tracking parameters, "www.", the order and a trailing slash elsewhere', () => {
    expect(sourceKey('https://www.example.com/a/?b=2&utm_source=x&a=1#t')).toBe(
      sourceKey('http://example.com/a?a=1&b=2'),
    )
  })

  it('keeps apart what may be another recording', () => {
    expect(sourceKey('https://example.com/a?track=1')).not.toBe(
      sourceKey('https://example.com/a?track=2'),
    )
    expect(sourceKey('https://example.com/a')).not.toBe(sourceKey('https://example.com/A'))
    // Not a video: a channel or a playlist page.
    expect(sourceKey('https://www.youtube.com/watch?list=PL1')).not.toMatch(/^youtube:/)
  })
})
