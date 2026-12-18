// Draws the root README's banner, `.github/readme/banner-dark.svg` and `banner-light.svg`: the
// mark and wordmark, then a song's waveform passing through the mark and coming apart into four
// stem lanes, the guitar lit as "your part", with a playhead sweeping across them.
//
//   node scripts/readme-banner.mjs
//
// The SVGs are generated: change this script and run it, never edit them by hand. The README shows
// one or the other through <picture> and prefers-color-scheme, so each theme has its own file.
// GitHub shows the SVG as an image, so it can't load fonts: Figtree is embedded from
// apps/web/public/fonts. Colours are the DESIGN.md tokens (page, hairlines, ink and the stem
// colours of each theme), converted from oklch to hex for the viewers that lack oklch(). The
// playhead stops (and stays at 42 %) when the viewer asks for reduced motion.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, '.github/readme')
const FONT = readFileSync(join(ROOT, 'apps/web/public/fonts/Figtree.woff2')).toString('base64')

/** oklch() to an sRGB hex colour, clipped to the gamut. */
function oklch(L, C, h) {
  const a = C * Math.cos((h * Math.PI) / 180)
  const b = C * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
  const encode = (x) => {
    const c = Math.min(1, Math.max(0, x))
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
    return Math.round(v * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${linear.map(encode).join('')}`
}

// card = page, border = hairline, line = hairline-strong, mix = edge, dim = dimmed text,
// text = secondary text, ink = ink; the lanes use stem-guitar, -bass, -drums and -vocals.
const THEMES = {
  dark: {
    card: oklch(0.168, 0, 0),
    border: oklch(0.31, 0, 0),
    line: oklch(0.4, 0, 0),
    mix: oklch(0.545, 0, 0),
    dim: oklch(0.68, 0, 0),
    text: oklch(0.8, 0, 0),
    ink: oklch(0.955, 0, 0),
    guitar: oklch(0.605, 0.103, 193),
    bass: oklch(0.756, 0.145, 307),
    drums: oklch(0.87, 0.077, 225),
    vocals: oklch(0.712, 0.186, 350),
  },
  light: {
    card: oklch(0.968, 0, 0),
    border: oklch(0.92, 0, 0),
    line: oklch(0.83, 0, 0),
    mix: oklch(0.6, 0, 0),
    dim: oklch(0.52, 0, 0),
    text: oklch(0.4, 0, 0),
    ink: oklch(0.19, 0, 0),
    guitar: oklch(0.51, 0.087, 195),
    bass: oklch(0.546, 0.181, 303),
    drums: oklch(0.364, 0.052, 223),
    vocals: oklch(0.583, 0.205, 354),
  },
}

// The mark's upper half (apps/web/app/ui/brand.tsx); the lower half is it turned 180°.
const MARK =
  'M2.33 8.27C7.11 7.16 9.87 9.1 14 12.4C18.45 15.96 21.31 17.93 26.81 16.22A13 13 0 0 0 2.33 8.27Z'

const W = 1280
const H = 460
const STEP = 7 // bar pitch
const BAR = 4 // bar width

// Seeded, so every run draws the same waveforms and both themes match.
let seed = 7
const random = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

const MIX_BARS = 80
const mixValues = Array.from({ length: MIX_BARS }, (_, i) => {
  const envelope = 0.55 + 0.35 * Math.sin(i / 9) * Math.sin(i / 23 + 1)
  return envelope * (0.6 + 0.4 * random()) + (i % 8 === 0 ? 0.25 : 0)
})

// Each lane's shape says what the part sounds like: plucked notes that decay, steady eighths,
// kick and snare over hats, and sung phrases with rests.
const LANES = [
  { id: 'guitar', shape: (i) => 0.95 * Math.exp(-(i % 8) / 3.2) + 0.12 + 0.08 * random() },
  { id: 'bass', shape: (i) => 0.62 * Math.exp(-(i % 4) / 4) + 0.1 + 0.05 * random() },
  {
    id: 'drums',
    shape: (i) =>
      (i % 8 === 0 ? 1 : i % 8 === 4 ? 0.8 : i % 2 === 0 ? 0.3 : 0.12) + 0.05 * random(),
  },
  {
    id: 'vocals',
    shape: (i) => {
      const phrase = i % 32
      if (phrase >= 26) return 0.06
      return 0.25 + 0.5 * Math.sin((phrase / 26) * Math.PI) * (0.8 + 0.2 * random())
    },
  },
]
const laneValues = LANES.map((lane) => Array.from({ length: 70 }, (_, i) => lane.shape(i)))

/** A row of rounded bars from x0 to x1, centred on cy; value(i) is each bar's height, 0–1. */
function bars(x0, x1, cy, amplitude, value) {
  const out = []
  for (let x = x0, i = 0; x <= x1; x += STEP, i++) {
    const v = Math.max(0.06, Math.min(1, value(i)))
    const h = Math.max(BAR, v * amplitude * 2)
    const y = (cy - h / 2).toFixed(1)
    out.push(`<rect x="${x}" y="${y}" width="${BAR}" height="${h.toFixed(1)}" rx="2"/>`)
  }
  return out.join('')
}

const mark = (x, y, scale, fill) =>
  `<g transform="translate(${x} ${y}) scale(${scale})" fill="${fill}">
  <path d="${MARK}"/><path d="${MARK}" transform="rotate(180 14 14)"/>
</g>`

function banner(theme) {
  const t = THEMES[theme]
  const cy = 300 // centre line of the art band
  const mixX0 = 96
  const mixX1 = 470
  const splitX = 540
  const labelX = 650
  const laneX0 = 744
  const laneX1 = 1184
  const laneY = [210, 270, 330, 390]
  const sweep = laneX1 - laneX0

  const connectors = laneY
    .map((y, k) => {
      const stroke = k === 0 ? t.guitar : t.line
      const width = k === 0 ? 2 : 1.25
      const d = `M${splitX + 20} ${cy} C ${splitX + 70} ${cy}, ${labelX - 70} ${y}, ${labelX - 16} ${y}`
      return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`
    })
    .join('')

  const lanes = LANES.map((lane, k) => {
    const y = laneY[k]
    const yours = k === 0
    const row = bars(laneX0, laneX1, y, yours ? 24 : 20, (i) => laneValues[k][i])
    return (
      `<g fill="${t[lane.id]}" opacity="${yours ? 1 : 0.42}">${row}</g>` +
      `<text x="${labelX}" y="${y + 5}" class="lbl" fill="${yours ? t.ink : t.dim}">${lane.id}</text>`
    )
  }).join('')

  return `<!-- Generated by scripts/readme-banner.mjs. Change the script and run it; don't edit this file. -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">
<title id="t">splitune</title>
<desc id="d">A song's waveform passes through the Splitune mark and comes apart into four parts: guitar, bass, drums and vocals. The guitar is lit as your part.</desc>
<style>
@font-face{font-family:"Figtree";font-weight:300 900;src:url(data:font/woff2;base64,${FONT}) format("woff2")}
text{font-family:Figtree,"Segoe UI",Helvetica,Arial,sans-serif}
.word{font-size:64px;font-weight:500;letter-spacing:-1.3px}
.tag{font-size:21px;font-weight:400}
.lbl{font-size:17px;font-weight:500}
.cap{font-size:14px;font-weight:500;letter-spacing:1.6px}
.head{animation:sweep 6.4s linear infinite}
@keyframes sweep{from{transform:translateX(0)}to{transform:translateX(${sweep}px)}}
@media (prefers-reduced-motion:reduce){.head{animation:none;transform:translateX(${Math.round(sweep * 0.42)}px)}}
</style>
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="28" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>

${mark(W / 2 - 172, 52, 2.15, t.ink)}
<text x="${W / 2 - 104}" y="105" class="word" fill="${t.ink}">splitune</text>
<text x="${W / 2}" y="146" class="tag" fill="${t.text}" text-anchor="middle">Bring any song. Practise just your part.</text>

<text x="${mixX0}" y="226" class="cap" fill="${t.dim}">YOUR SONG</text>
<g fill="${t.mix}">${bars(mixX0, mixX1, cy, 52, (i) => mixValues[i % MIX_BARS])}</g>
<text x="${mixX0}" y="${cy + 92}" class="cap" fill="${t.dim}">FILE · LINK · RECORDING</text>

<path d="M${mixX1 + 14} ${cy} H ${splitX - 22}" stroke="${t.line}" stroke-width="1.25" stroke-linecap="round"/>
${mark(splitX - 20, cy - 20, 1.43, t.ink)}
${connectors}
${lanes}
<text x="${laneX1}" y="${laneY[0] - 30}" class="cap" fill="${t.guitar}" text-anchor="end">YOUR PART</text>

<g class="head">
  <line x1="${laneX0 - 4}" y1="${laneY[0] - 26}" x2="${laneX0 - 4}" y2="${laneY[3] + 26}" stroke="${t.ink}" stroke-width="2" stroke-linecap="round"/>
  <circle cx="${laneX0 - 4}" cy="${laneY[0] - 26}" r="4.5" fill="${t.ink}"/>
</g>
</svg>
`
}

mkdirSync(OUT, { recursive: true })
for (const theme of Object.keys(THEMES)) {
  writeFileSync(join(OUT, `banner-${theme}.svg`), banner(theme))
}
console.log(`Wrote banner-dark.svg and banner-light.svg to ${OUT}`)
