// The mark as a Sixel image, for terminals that draw them (Windows Terminal 1.22+, iTerm2, WezTerm,
// foot, VS Code with images on): the same paths as the web's logo at the terminal's own pixel size,
// with soft edges, where character blocks can only approximate the cut. scripts/dev.mjs asks the
// terminal what it supports (the queries are here), draws the picture of kitty.mjs instead where
// the terminal knows that protocol, and falls back to the blocks of logo.mjs when neither is on
// offer or an answer is missing.
import { inMark, MARK_BOX } from './logo.mjs'

// Sub-samples per pixel side, and so the edge's steps of coverage from background to ink.
const SAMPLES = 4
export const LEVELS = SAMPLES * SAMPLES
const ESC = '\x1b'

// What the terminal said about itself, from its replies to the queries below, in any order and
// with anything else (keys typed meanwhile) around them. A field is undefined when the terminal
// did not answer for it.
export const QUERIES = [
  `${ESC}]10;?${ESC}\\`, // default foreground colour
  `${ESC}]11;?${ESC}\\`, // default background colour
  `${ESC}[16t`, // character cell size in pixels
  // A 1×1 picture the terminal is asked to check, not to keep: only one that knows the kitty
  // graphics protocol replies, naming the same id.
  `${ESC}_Gi=31,s=1,v=1,a=q,t=d,f=24;AAAA${ESC}\\`,
  `${ESC}[c`, // primary device attributes, which every terminal answers: sent last, it ends the wait
].join('')

// "rgb:cccc/cccc/cccc" channels come in 1 to 4 hex digits each.
function channel(hex) {
  return Math.round((Number.parseInt(hex, 16) / (16 ** hex.length - 1)) * 255)
}

export function parseReplies(text) {
  const colour = (code) => {
    const match = new RegExp(
      `${ESC}\\]${code};rgb:([0-9a-f]{1,4})/([0-9a-f]{1,4})/([0-9a-f]{1,4})`,
      'i',
    ).exec(text)
    return match ? match.slice(1).map(channel) : undefined
  }
  const attributes = new RegExp(`${ESC}\\[\\?([\\d;]*)c`).exec(text)
  const cell = new RegExp(`${ESC}\\[6;(\\d+);(\\d+)t`).exec(text)
  return {
    answered: Boolean(attributes),
    // Attribute 4 is Sixel graphics.
    sixel: attributes ? attributes[1].split(';').includes('4') : false,
    kitty: new RegExp(`${ESC}_Gi=31;OK`).test(text),
    cell:
      cell && Number(cell[1]) > 0 && Number(cell[2]) > 0
        ? { width: Number(cell[2]), height: Number(cell[1]) }
        : undefined,
    foreground: colour(10),
    background: colour(11),
  }
}

// How much of each pixel the mark covers, 0 to LEVELS, for a disc centred in width × height.
export function markCoverage(width, height) {
  const [left, top, box] = MARK_BOX
  const diameter = Math.min(width, height)
  const offsetX = (width - diameter) / 2
  const offsetY = (height - diameter) / 2
  return Array.from({ length: height }, (_, py) =>
    Uint8Array.from({ length: width }, (_, px) => {
      let hits = 0
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const x = left + ((px + (sx + 0.5) / SAMPLES - offsetX) / diameter) * box
          const y = top + ((py + (sy + 0.5) / SAMPLES - offsetY) / diameter) * box
          if (inMark(x, y)) hits++
        }
      }
      return hits
    }),
  )
}

// One sixel row of one colour, run-length encoded: "!<count><char>" for four or more in a row.
function encodeRun(sixels) {
  let out = ''
  for (let i = 0; i < sixels.length; ) {
    let run = 1
    while (i + run < sixels.length && sixels[i + run] === sixels[i]) run++
    const char = String.fromCharCode(63 + sixels[i])
    out += run > 3 ? `!${run}${char}` : char.repeat(run)
    i += run
  }
  return out
}

// The mark, width × height pixels, in the terminal's own ink on its own background. Uncovered
// pixels are left transparent; an edge pixel takes the mix its coverage calls for, so the edge is
// as soft as the web's.
export function markSixel({ width, height, foreground, background }) {
  const coverage = markCoverage(width, height)
  // Mixed in linear light, as a browser's antialiasing is not, but closer to how the edge looks.
  const mix = (level) =>
    foreground.map((ink, i) => {
      const t = level / LEVELS
      const value = Math.sqrt((1 - t) * background[i] ** 2 + t * ink ** 2)
      return Math.round((value / 255) * 100)
    })
  // P2 = 1: pixels no colour draws keep what is under them. Then the raster's size and one colour
  // register per coverage level, in percent.
  let out = `${ESC}P0;1;0q"1;1;${width};${height}`
  for (let level = 1; level <= LEVELS; level++) out += `#${level};2;${mix(level).join(';')}`
  // Six pixel rows to a band, each colour drawn across it in turn.
  for (let band = 0; band < height; band += 6) {
    const passes = []
    for (let level = 1; level <= LEVELS; level++) {
      const sixels = Array.from({ length: width }, (_, x) => {
        let bits = 0
        for (let i = 0; i < 6; i++) if (coverage[band + i]?.[x] === level) bits |= 1 << i
        return bits
      })
      if (sixels.some(Boolean)) passes.push(`#${level}${encodeRun(sixels)}`)
    }
    out += passes.join('$')
    if (band + 6 < height) out += '-'
  }
  return `${out}${ESC}\\`
}
