// The Splitune mark for the terminal, from the paths of apps/web/public/icons/icon.svg, so the dev
// dashboard draws the real logo rather than a lookalike. A terminal that shows images gets it as
// one (scripts/dev/sixel.mjs), smooth like the web's; any other gets it in quadrant blocks (2×2
// solid sub-cells per character), which every terminal font has in its Block Elements.

// The mark's upper half in the icon's 28-unit viewBox (apps/web/app/ui/brand.tsx): two cubic
// Béziers along the gap, closed by the disc's edge. The lower half is it turned 180°.
const GAP = [
  [
    [2.33, 8.27],
    [7.11, 7.16],
    [9.87, 9.1],
    [14, 12.4],
  ],
  [
    [14, 12.4],
    [18.45, 15.96],
    [21.31, 17.93],
    [26.81, 16.22],
  ],
]
const CENTRE = 14
const RADIUS = 13
const SEGMENTS = 64
const SAMPLES = 6

// Indexed by the cell's filled quarters: 1 upper left, 2 upper right, 4 lower left, 8 lower right.
const QUADRANTS = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█'

function bezier([p0, p1, p2, p3], t) {
  const u = 1 - t
  return [0, 1].map(
    (i) => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i],
  )
}

function upperHalf() {
  const outline = GAP.flatMap((curve) =>
    Array.from({ length: SEGMENTS + 1 }, (_, i) => bezier(curve, i / SEGMENTS)),
  )
  const angle = ([x, y]) => Math.atan2(y - CENTRE, x - CENTRE)
  // Back over the top of the disc, from the gap's right end to its left end.
  const from = angle(GAP[1][3])
  const to = angle(GAP[0][0])
  for (let i = 1; i < SEGMENTS; i++) {
    const a = from + ((to - from) * i) / SEGMENTS
    outline.push([CENTRE + RADIUS * Math.cos(a), CENTRE + RADIUS * Math.sin(a)])
  }
  return outline
}

function within(outline, x, y) {
  let inside = false
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i]
    const [xj, yj] = outline[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

const OUTLINE = upperHalf()

// Whether a point of the icon's 28-unit viewBox is inside the mark: in the upper half, or in the
// lower one, which is the upper turned 180° about the centre.
export function inMark(x, y) {
  return within(OUTLINE, x, y) || within(OUTLINE, 2 * CENTRE - x, 2 * CENTRE - y)
}

// The viewBox square the disc fills, as [left, top, size].
export const MARK_BOX = [CENTRE - RADIUS, CENTRE - RADIUS, RADIUS * 2]

// The mark as `rows` strings of `2 × rows` characters: a terminal cell is about twice as tall as it
// is wide, so that is a square. A quarter is filled when at least half of it lies inside the mark.
export function renderMark(rows) {
  const cols = rows * 2
  const [origin, , size] = MARK_BOX
  const lines = []
  for (let row = 0; row < rows; row++) {
    let line = ''
    for (let col = 0; col < cols; col++) {
      let quarters = 0
      for (let qy = 0; qy < 2; qy++) {
        for (let qx = 0; qx < 2; qx++) {
          let hits = 0
          for (let sy = 0; sy < SAMPLES; sy++) {
            for (let sx = 0; sx < SAMPLES; sx++) {
              const x = origin + ((col + (qx + (sx + 0.5) / SAMPLES) / 2) / cols) * size
              const y = origin + ((row + (qy + (sy + 0.5) / SAMPLES) / 2) / rows) * size
              if (inMark(x, y)) hits++
            }
          }
          if (hits * 2 >= SAMPLES * SAMPLES) quarters |= 1 << (qy * 2 + qx)
        }
      }
      line += QUADRANTS[quarters]
    }
    lines.push(line)
  }
  return lines
}

// Five rows: the smallest size at which the gap stays open from edge to edge.
export const MARK = renderMark(5)

// Lowercase, as the web's wordmark sets it (apps/web/app/ui/brand.tsx).
export const NAME = 'splitune'
export const TAGLINE = 'Learn the songs you love, one loop at a time.'
