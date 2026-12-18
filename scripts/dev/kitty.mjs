// The mark as a picture in the kitty graphics protocol, for the terminals that speak it instead of
// Sixel (Ghostty, kitty) or beside it (WezTerm, Konsole). Unlike Sixel it carries real transparency,
// so the edge blends with whatever the terminal's background is, and the terminal scales the
// picture to the cells it is given. scripts/dev.mjs prefers it to Sixel when both are on offer.
import { deflateSync } from 'node:zlib'
import { LEVELS, markCoverage } from './sixel.mjs'

const ESC = '\x1b'
// The protocol's limit on the payload of one escape sequence.
const CHUNK = 4096
// Cells are small on a low-density screen and the terminal scales down well, so the picture is
// made at twice the cell size it reports, and at this size per cell when it reports none.
const SCALE = 2
const DEFAULT_CELL = { width: 16, height: 32 }
// The one picture this dashboard shows: sending it again replaces it rather than stacking a copy.
const ID = 1

// Removes the picture and frees it. q=2: no reply, which would arrive as keys.
export const KITTY_DELETE = `${ESC}_Ga=d,d=I,i=${ID},q=2${ESC}\\`

// The mark in the terminal's ink over `cols` × `rows` cells, drawn where the cursor is.
export function markKitty({ cols, rows, cell = DEFAULT_CELL, foreground }) {
  const scale = cell === DEFAULT_CELL ? 1 : SCALE
  const width = cols * cell.width * scale
  const height = rows * cell.height * scale
  const coverage = markCoverage(width, height)
  const pixels = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4
      pixels[at] = foreground[0]
      pixels[at + 1] = foreground[1]
      pixels[at + 2] = foreground[2]
      pixels[at + 3] = Math.round((coverage[y][x] / LEVELS) * 255)
    }
  }
  const data = deflateSync(pixels).toString('base64')
  // f=32: RGBA; o=z: deflated; c, r: the cells to fill; C=1: leave the cursor where it is.
  const keys = `a=T,f=32,o=z,s=${width},v=${height},i=${ID},p=1,c=${cols},r=${rows},C=1,q=2`
  let out = ''
  for (let i = 0; i < data.length; i += CHUNK) {
    const more = i + CHUNK < data.length ? 1 : 0
    out += `${ESC}_G${i === 0 ? `${keys},` : ''}m=${more};${data.slice(i, i + CHUNK)}${ESC}\\`
  }
  return out
}
