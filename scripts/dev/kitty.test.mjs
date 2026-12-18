import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { KITTY_DELETE, markKitty } from './kitty.mjs'

// The escape sequences of a picture, as [keys, payload] pairs.
function chunks(text) {
  return text
    .split('\x1b\\')
    .slice(0, -1)
    .map((part) => {
      const body = part.slice('\x1b_G'.length)
      return [body.slice(0, body.indexOf(';')), body.slice(body.indexOf(';') + 1)]
    })
}

describe('markKitty', () => {
  const cell = { width: 8, height: 16 }
  const picture = markKitty({ cols: 10, rows: 5, cell, foreground: [200, 100, 50] })
  const parts = chunks(picture)
  const pixels = inflateSync(Buffer.from(parts.map(([, data]) => data).join(''), 'base64'))
  const at = (x, y) => [...pixels.subarray((y * 160 + x) * 4, (y * 160 + x) * 4 + 4)]

  it("is nothing but graphics sequences, each within the protocol's payload limit", () => {
    expect(parts.map(([keys, data]) => `\x1b_G${keys};${data}\x1b\\`).join('')).toBe(picture)
    for (const [, data] of parts) expect(data.length).toBeLessThanOrEqual(4096)
  })

  it('sends a deflated RGBA picture at twice the cell size, for the cells it is given, silently', () => {
    expect(parts[0][0]).toBe(
      `a=T,f=32,o=z,s=160,v=160,i=1,p=1,c=10,r=5,C=1,q=2,m=${parts.length > 1 ? 1 : 0}`,
    )
    expect(pixels).toHaveLength(160 * 160 * 4)
  })

  it('marks every sequence but the last as having more to come', () => {
    expect(parts.slice(1).map(([keys]) => keys)).toEqual(
      parts.slice(1).map((_, i) => (i === parts.length - 2 ? 'm=0' : 'm=1')),
    )
  })

  it('is the ink where the mark is and clear where it is not', () => {
    expect(at(80, 16)).toEqual([200, 100, 50, 255])
    expect(at(2, 2)[3]).toBe(0)
    // The cut passes through the centre.
    expect(at(80, 80)[3]).toBe(0)
  })

  it('softens the edge with partly clear pixels', () => {
    let partial = 0
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 0 && pixels[i] < 255) partial++
    expect(partial).toBeGreaterThan(100)
  })

  it('still draws for a terminal that told no cell size', () => {
    const [[keys]] = chunks(markKitty({ cols: 10, rows: 5, foreground: [0, 0, 0] }))
    expect(keys).toContain('s=160,v=160')
    expect(keys).toContain('c=10,r=5')
  })
})

describe('KITTY_DELETE', () => {
  it('removes the same picture without asking for a reply', () => {
    expect(KITTY_DELETE).toBe('\x1b_Ga=d,d=I,i=1,q=2\x1b\\')
  })
})
