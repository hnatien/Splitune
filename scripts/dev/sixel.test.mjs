import { describe, expect, it } from 'vitest'
import { markCoverage, markSixel, parseReplies, QUERIES } from './sixel.mjs'

const FULL = 16

describe('parseReplies', () => {
  // Windows Terminal 1.25, with a key typed while it answered.
  const windowsTerminal =
    '\x1b]10;rgb:cccc/cccc/cccc\x1b\\\x1b]11;rgb:0c0c/0c0c/0c0c\x1b\\q\x1b[6;20;10t\x1b[?61;4;6;7;14;21;22;23;24;28;32;42;52c'

  it('reads Sixel support, the cell size and both default colours', () => {
    expect(parseReplies(windowsTerminal)).toEqual({
      answered: true,
      sixel: true,
      kitty: false,
      cell: { width: 10, height: 20 },
      foreground: [204, 204, 204],
      background: [12, 12, 12],
    })
  })

  it('reads colours of any hex width, ended by BEL', () => {
    const replies = parseReplies('\x1b]10;rgb:f/8/0\x07\x1b]11;rgb:ff/80/00\x07\x1b[?62;4c')
    expect(replies.foreground).toEqual([255, 136, 0])
    expect(replies.background).toEqual([255, 128, 0])
  })

  it('finds no Sixel in a terminal that only lists other attributes', () => {
    expect(parseReplies('\x1b[?64;14;22c')).toEqual({
      answered: true,
      sixel: false,
      kitty: false,
      cell: undefined,
      foreground: undefined,
      background: undefined,
    })
  })

  it('does not take attribute 14 or 42 for 4', () => {
    expect(parseReplies('\x1b[?61;14;42c').sixel).toBe(false)
  })

  it('is unanswered until the device attributes arrive, and ignores a zero cell size', () => {
    expect(parseReplies('').answered).toBe(false)
    expect(parseReplies('\x1b]10;rgb:cccc/cccc/cccc\x1b\\\x1b[6;0;0t')).toMatchObject({
      answered: false,
      cell: undefined,
    })
  })

  it('finds the kitty graphics protocol in a terminal that answers its probe, as Ghostty does', () => {
    const ghostty =
      '\x1b]10;rgb:ffff/ffff/ffff\x1b\\\x1b]11;rgb:2828/2c2c/3434\x1b\\\x1b[6;34;16t\x1b_Gi=31;OK\x1b\\\x1b[?62;22c'
    expect(parseReplies(ghostty)).toEqual({
      answered: true,
      sixel: false,
      kitty: true,
      cell: { width: 16, height: 34 },
      foreground: [255, 255, 255],
      background: [40, 44, 52],
    })
  })

  it('takes a refused probe for no support', () => {
    expect(parseReplies('\x1b_Gi=31;ENOTSUPPORTED:nope\x1b\\\x1b[?62c').kitty).toBe(false)
  })

  it('asks for the device attributes last, since that reply ends the wait', () => {
    expect(QUERIES.endsWith('\x1b[c')).toBe(true)
  })
})

describe('markCoverage', () => {
  const coverage = markCoverage(100, 100)
  const at = (x, y) => coverage[y][x]

  it('fills the disc and leaves the corners and the cut empty', () => {
    expect(at(50, 10)).toBe(FULL)
    expect(at(50, 90)).toBe(FULL)
    expect(at(2, 2)).toBe(0)
    expect(at(97, 97)).toBe(0)
    // The cut passes through the centre.
    expect(at(50, 50)).toBe(0)
  })

  it('is its own half-turn, like the two halves of the mark', () => {
    for (let y = 0; y < 100; y++)
      for (let x = 0; x < 100; x++) expect(at(99 - x, 99 - y)).toBe(at(x, y))
  })

  it('softens the edge with partly covered pixels', () => {
    const partial = coverage.flatMap((line) => [...line]).filter((v) => v > 0 && v < FULL)
    expect(partial.length).toBeGreaterThan(100)
  })

  it('centres the disc in a wider box', () => {
    const wide = markCoverage(120, 100)
    expect(wide[50].slice(0, 10).every((v) => v === 0)).toBe(true)
    expect(wide[50].slice(110).every((v) => v === 0)).toBe(true)
    expect(wide[10][60]).toBe(FULL)
  })
})

describe('markSixel', () => {
  const sixel = markSixel({
    width: 100,
    height: 100,
    foreground: [204, 204, 204],
    background: [12, 12, 12],
  })

  it('is one Sixel image with a transparent ground and the size it was asked for', () => {
    expect(sixel.startsWith('\x1bP0;1;0q"1;1;100;100#1;2;')).toBe(true)
    expect(sixel.endsWith('\x1b\\')).toBe(true)
    expect(sixel.slice(2, -2)).not.toContain('\x1b')
  })

  it('defines full coverage as the foreground colour, in percent', () => {
    expect(sixel).toContain('#16;2;80;80;80')
  })

  it('draws 17 bands of six pixel rows', () => {
    const data = sixel.slice(sixel.indexOf('#16;2;80;80;80') + 14, -2)
    expect(data.split('-')).toHaveLength(17)
  })

  it('carries only Sixel data characters', () => {
    const data = sixel.slice(sixel.indexOf('#16;2;80;80;80') + 14, -2)
    expect(data).toMatch(/^[?-~#$!\-0-9]+$/)
  })
})
