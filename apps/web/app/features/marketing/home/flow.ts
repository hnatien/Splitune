import { between, during, fade, mix, out, place, type Shape, set, shape, stringPath } from './scene'

// Home's motion card (27 §3.1): a song is dropped in, analysed, and the guitar part opens as tab.
// Every frame is a function of the time alone, so it can be paused, tested and printed anywhere.

export interface FlowLabels {
  add: string
  drop: string
  song: string
  length: string
  parts: Record<Part, string>
  steps: readonly [string, string, string, string]
  yours: string
  speed: string
}

const PARTS = ['vocals', 'guitar', 'piano', 'bass', 'drums'] as const
type Part = (typeof PARTS)[number]
const COLOUR: Record<Part, string> = {
  vocals: 'var(--stem-vocals)',
  guitar: 'var(--stem-guitar)',
  piano: 'var(--stem-keys)',
  bass: 'var(--stem-bass)',
  drums: 'var(--stem-drums)',
}
const INK = 'var(--foreground)'
const SOFT = 'var(--muted-foreground)'
const GROUND = 'var(--background)'

/** A note: its start and length in sixteenths and its row in the lane, 0 (top) to 1. */
interface Note {
  t: number
  d: number
  row: number
}
type Triple = readonly [number, number, number]
const line = (notes: readonly Triple[]): Note[] => notes.map(([t, row, d]) => ({ t, d, row }))

/** The guitar's four bars: start, string (1 = high e), fret, length. */
const RIFF = (
  [
    [0, 6, 0, 3],
    [3, 5, 2, 3],
    [6, 4, 2, 2],
    [8, 3, 0, 3],
    [11, 4, 2, 3],
    [14, 4, 0, 2],
    [16, 5, 3, 3],
    [19, 4, 2, 3],
    [22, 3, 0, 2],
    [24, 2, 1, 3],
    [27, 3, 0, 3],
    [30, 4, 2, 2],
    [32, 6, 3, 3],
    [35, 4, 0, 3],
    [38, 3, 0, 2],
    [40, 2, 0, 3],
    [43, 3, 0, 3],
    [46, 5, 2, 2],
    [48, 4, 0, 3],
    [51, 3, 2, 3],
    [54, 2, 3, 3],
    [57, 2, 1, 3],
    [60, 3, 0, 4],
  ] as const
).map(([t, string, fret, d]) => ({ t, d, row: (string - 1) / 5, fret }))

const BARS = [0, 1, 2, 3]
const NOTES: Record<Part, Note[]> = {
  guitar: RIFF,
  vocals: line([
    [0, 0.2, 6],
    [6, 0.6, 2],
    [8, 1, 7],
    [18, 1, 2],
    [20, 0.6, 2],
    [22, 0.2, 2],
    [24, 0, 7],
    [32, 0.2, 8],
    [40, 0.6, 4],
    [44, 1, 4],
    [48, 0.6, 12],
  ]),
  piano: (
    [
      [0.1, 0.55, 1],
      [0, 0.55, 1],
      [0.1, 0.55, 1],
      [0.25, 0.7, 1],
    ] as const
  ).flatMap((chord, bar) =>
    (
      [
        [0, 8],
        [10, 5],
      ] as const
    ).flatMap(([at, d]) => chord.map((row) => ({ t: bar * 16 + at, d, row }))),
  ),
  bass: line([
    [0, 1, 5],
    [6, 1, 2],
    [8, 1, 4],
    [12, 0.7, 2],
    [14, 0.4, 2],
    [16, 0.4, 5],
    [22, 0.4, 2],
    [24, 0.4, 3],
    [28, 0.6, 4],
    [32, 1, 5],
    [38, 1, 2],
    [40, 0.7, 4],
    [44, 0.3, 4],
    [48, 0, 5],
    [54, 0, 2],
    [56, 0.3, 3],
    [60, 0.6, 4],
  ]),
  drums: BARS.flatMap((bar) => [
    ...[0, 2, 4, 6, 8, 10, 12, 14].map((at) => ({ t: bar * 16 + at, d: 1.1, row: 0 })),
    ...[4, 12].map((at) => ({ t: bar * 16 + at, d: 1.1, row: 0.5 })),
    ...[0, 7, 10].map((at) => ({ t: bar * 16 + at, d: 1.1, row: 1 })),
  ]),
}
const CHORDS = ['Em', 'C', 'G', 'D']
const STRINGS = ['e', 'B', 'G', 'D', 'A', 'E']

/** How loud a part is at a step: each note rings and fades, so a waveform agrees with its notes. */
const FALL: Record<Part, number> = {
  guitar: 0.4,
  piano: 0.32,
  bass: 0.75,
  vocals: 1.6,
  drums: 0.64,
}
function loudness(part: Part, step: number) {
  let level = 0.05
  for (const note of NOTES[part]) {
    const since = step - note.t
    if (since < 0 || since > note.d + 1) continue
    level = Math.max(level, Math.exp(-since / (note.d * FALL[part])) * 0.95)
  }
  return level
}
const grain = (i: number) => {
  const x = Math.sin(i * 127.1 + 3.7) * 43758.5453
  return x - Math.floor(x)
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}
interface Layout {
  w: number
  h: number
  /** The "Add a song" window, and the one it grows into. */
  add: Box
  open: Box
  /** Sixteenths on show, and how often they play before the card starts over. */
  steps: number
  passes: number
  pad: number
  /** What stands left of the notes: a part's name, then a string's. */
  gutter: number
  /** The notes, from the open window's top and bottom. */
  top: number
  bottom: number
  /** Type sizes: titles, words, small words, chords, frets. */
  type: { title: number; word: number; small: number; chord: number; fret: number }
  fret: { w: number; h: number }
  cover: number
  /** The way the song comes in from, as a share of the card. */
  from: { x: number; y: number }
  /** Steps in one row, or two rows of two. */
  row: boolean
  touch: boolean
}

export const LAYOUTS = {
  phone: {
    w: 335,
    h: 500,
    add: { x: 28, y: 92, w: 279, h: 236 },
    open: { x: 14, y: 14, w: 307, h: 434 },
    steps: 24,
    passes: 2,
    pad: 16,
    gutter: 20,
    top: 112,
    bottom: 102,
    type: { title: 16, word: 14, small: 13, chord: 19, fret: 14 },
    fret: { w: 19, h: 23 },
    cover: 40,
    from: { x: 0.06, y: 0.76 },
    row: false,
    touch: true,
  },
  tablet: {
    w: 704,
    h: 568,
    add: { x: 152, y: 116, w: 400, h: 296 },
    open: { x: 36, y: 32, w: 632, h: 476 },
    steps: 32,
    passes: 2,
    pad: 28,
    gutter: 72,
    top: 126,
    bottom: 112,
    type: { title: 19, word: 16, small: 15, chord: 24, fret: 18 },
    fret: { w: 27, h: 31 },
    cover: 48,
    from: { x: 0.66, y: 0.8 },
    row: false,
    touch: false,
  },
  desktop: {
    w: 1312,
    h: 640,
    add: { x: 426, y: 128, w: 460, h: 330 },
    open: { x: 156, y: 48, w: 1000, h: 544 },
    steps: 64,
    passes: 1,
    pad: 36,
    gutter: 84,
    top: 136,
    bottom: 106,
    type: { title: 20, word: 17, small: 16, chord: 26, fret: 18 },
    fret: { w: 25, h: 33 },
    cover: 52,
    from: { x: 0.75, y: 0.72 },
    row: true,
    touch: false,
  },
} satisfies Record<string, Layout>
export type LayoutName = keyof typeof LAYOUTS

/** Where the story turns, in seconds. */
const PLAY = 10.7
const STEP = 0.1125
const TURNS = [3.6, 4.8, 6.3, 8, 9] as const
/** The first frame: the song is beside the window it is about to go into. */
export const FIRST_FRAME = 0.6
const playEnd = (layout: Layout) => PLAY + layout.steps * layout.passes * STEP
export const flowLength = (name: LayoutName) => playEnd(LAYOUTS[name]) + 2.1
/** The frame that says it all, for anyone who has asked for less motion. */
export const STILL_FRAME = PLAY + STEP * 20.5

/** A shadow in plain shapes: a blur would be worked out again on every frame. */
function lifted(parent: Shape, radius: number, deep: number) {
  const shades = [8, 7, 6, 5, 4, 3, 2, 1].map((i) => ({
    // Closer together near the edge, so the shade thins out as it goes.
    grow: (i * i * deep) / 12,
    shape: shape('rect', { fill: 'var(--stage)', opacity: 0.017 }, parent),
  }))
  const face = shape('rect', { rx: radius, fill: GROUND }, parent)
  return (box: Box) => {
    for (const { grow, shape: shade } of shades)
      set(shade, {
        x: box.x - grow,
        y: box.y - grow + deep * 1.5,
        width: box.w + grow * 2,
        height: box.h + grow * 2,
        rx: radius + grow,
      })
    set(face, { x: box.x, y: box.y, width: box.w, height: box.h })
  }
}

export interface Flow {
  root: Shape
  draw: (time: number) => void
}

export function buildFlow(name: LayoutName, labels: FlowLabels): Flow {
  const layout: Layout = LAYOUTS[name]
  const { w: W, h: H, add: A, open: B, steps, pad, type } = layout
  const end = playEnd(layout)
  const length = flowLength(name)
  const root = shape('svg', {
    viewBox: `0 0 ${W} ${H}`,
    'aria-hidden': 'true',
    class: 'block w-full',
  })
  const words = (
    parent: Shape,
    x: number,
    y: number,
    size: number,
    text: string,
    attrs: Record<string, string | number> = {},
  ) => shape('text', { x, y, 'font-size': size, fill: INK, ...attrs }, parent, text)
  const clip = (id: string) => {
    const path = shape('clipPath', { id: `flow-${name}-${id}` }, shape('defs', {}, root))
    return shape('rect', { x: 0, y: 0, width: 0, height: H }, path)
  }
  const clipped = (id: string) => ({ 'clip-path': `url(#flow-${name}-${id})` })

  const strings = PARTS.map(() =>
    shape(
      'path',
      {
        fill: 'none',
        stroke: 'var(--art-light)',
        'stroke-width': W > 400 ? 3 : 2,
        opacity: 0.6,
      },
      root,
    ),
  )
  const box = lifted(root, W > 400 ? 20 : 16, W > 400 ? 6 : 4)
  const window = clip('window')
  const waveClip = clip('wave')
  const noteClip = clip('note')
  const inside = shape('g', clipped('window'), root)

  // The window a song is added in.
  const add = shape('g', {}, inside)
  const inset = W > 400 ? 20 : 16
  const head = type.title * 2.9
  const zone = { x: A.x + inset, y: A.y + head, w: A.w - inset * 2, h: A.h - head - inset }
  words(add, zone.x, A.y + head * 0.63, type.title, labels.add, { 'font-weight': 500 })
  const drop = shape(
    'rect',
    {
      x: zone.x,
      y: zone.y,
      width: zone.w,
      height: zone.h,
      rx: 12,
      'stroke-width': 1.5,
      'stroke-dasharray': '6 6',
    },
    add,
  )
  const hint = shape('g', {}, add)
  shape(
    'path',
    {
      d: 'M0 -15V9M-9 0 0 9 9 0M-15 18H15',
      fill: 'none',
      stroke: INK,
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      transform: `translate(${W / 2} ${zone.y + zone.h / 2 - 22})`,
    },
    hint,
  )
  words(hint, W / 2, zone.y + zone.h / 2 + 28, type.word, labels.drop, {
    'text-anchor': 'middle',
    fill: SOFT,
  })

  // The analysis: one waveform, then five, then their notes.
  const x0 = B.x + pad + layout.gutter
  const x1 = B.x + B.w - pad
  const y0 = B.y + layout.top
  const y1 = B.y + B.h - layout.bottom
  const lane = (y1 - y0) / 5
  const X = (step: number) => x0 + ((x1 - x0) * step) / steps
  const middle = (i: number) => y0 + lane * (i + 0.5)
  const work = shape('g', {}, inside)
  const beats = Array.from({ length: steps / 4 + 1 }, (_, i) =>
    shape(
      'line',
      {
        x1: X(i * 4),
        x2: X(i * 4),
        y1: y0,
        y2: y1,
        stroke: i % 4 ? 'var(--border)' : 'var(--edge)',
        'stroke-width': 1.5,
      },
      work,
    ),
  )
  const waves = shape('g', clipped('wave'), work)
  const gap = W > 400 ? 7.5 : 5
  const wave = (level: (step: number) => number, tall: number, stroke: string) => {
    const count = Math.floor((x1 - x0) / gap)
    let d = ''
    for (let i = 0; i < count; i++) {
      const half = Math.max(1.2, level((i / count) * steps) * (0.55 + 0.45 * grain(i)) * tall)
      d += `M${(x0 + gap * (i + 0.5)).toFixed(1)} ${(-half).toFixed(1)}V${half.toFixed(1)}`
    }
    return shape(
      'path',
      { d, stroke, 'stroke-width': W > 400 ? 3.6 : 2.6, 'stroke-linecap': 'round' },
      waves,
    )
  }
  const whole = wave(
    (step) => PARTS.reduce((sum, part) => sum + loudness(part, step), 0) / 2.7,
    (y1 - y0) * 0.3,
    INK,
  )
  const split = PARTS.map((part) => wave((step) => loudness(part, step), lane * 0.42, COLOUR[part]))
  const thin = lane * 0.16
  const noteY = (i: number, row: number) => middle(i) - lane * 0.34 + row * (lane * 0.68 - thin)
  const written = shape('g', clipped('note'), work)
  PARTS.forEach((part, i) => {
    if (part === 'guitar') return
    for (const note of NOTES[part]) {
      if (note.t >= steps) continue
      const wide = part === 'drums' ? thin : Math.min(X(note.t + note.d), x1) - X(note.t) - 3
      shape(
        'rect',
        {
          x: X(note.t) + 1,
          y: noteY(i, note.row),
          width: Math.max(thin * 0.6, wide),
          height: thin,
          rx: thin / 2.4,
          fill: COLOUR[part],
        },
        written,
      )
    }
  })
  const names =
    layout.gutter > 40
      ? PARTS.map((part, i) =>
          words(work, B.x + pad, middle(i) + type.word * 0.35, type.word, labels.parts[part], {
            fill: SOFT,
          }),
        )
      : []
  const scan = shape(
    'rect',
    { y: y0 - 6, height: y1 - y0 + 12, width: 3, rx: 1.5, fill: INK },
    work,
  )

  // The guitar's lane opens into tab.
  const tab = shape('g', {}, inside)
  const top = y0 + layout.fret.h * 0.75
  const foot = y1 - layout.fret.h * 0.45
  // The parts' names have gone by then, so the tab takes their room.
  const left = B.x + pad + (W > 400 ? 26 : 18)
  const onTab = (step: number) => left + ((x1 - left) * step) / steps
  const stringY = (row: number) => mix(top, foot, row)
  const staff = STRINGS.map((letter, i) => ({
    line: shape(
      'line',
      {
        x1: left,
        x2: x1,
        y1: stringY(i / 5),
        y2: stringY(i / 5),
        stroke: 'var(--edge)',
        'stroke-width': 1.2,
      },
      tab,
    ),
    letter: words(tab, B.x + pad, stringY(i / 5) + type.small * 0.35, type.small, letter, {
      fill: SOFT,
    }),
  }))
  const guitar = shape('g', clipped('note'), tab)
  const frets = RIFF.filter((note) => note.t < steps).map((note) => ({
    note,
    tail: shape('rect', { fill: COLOUR.guitar }, guitar),
    pill: shape('rect', {}, guitar),
    digit: words(guitar, 0, 0, type.fret, String(note.fret), {
      'text-anchor': 'middle',
      'font-weight': 600,
      fill: 'var(--tile-foreground)',
    }),
  }))
  const playhead = shape(
    'rect',
    { width: 2.5, rx: 1.25, y: y0 - 6, height: y1 - y0 + 12, fill: INK },
    tab,
  )
  const chords = CHORDS.slice(0, Math.ceil(steps / 16)).map((chord) =>
    words(tab, 0, 0, type.chord, chord, { 'font-weight': 500 }),
  )

  // What it is doing, then the player that takes its place.
  const list = shape('g', {}, inside)
  const listY = B.y + B.h - (layout.row ? 48 : W > 400 ? 70 : 64)
  const doing = labels.steps.map((label, i) => {
    const column = layout.row ? i : i % 2
    const x = B.x + pad + 10 + (column * (B.w - pad * 2)) / (layout.row ? 4 : 2)
    const item = shape(
      'g',
      { transform: `translate(${x} ${listY + (!layout.row && i > 1 ? 32 : 0)})` },
      list,
    )
    const ring = { r: 9, fill: 'none', 'stroke-width': 2 }
    shape('circle', { ...ring, stroke: 'var(--border-strong)' }, item)
    const arc = shape(
      'circle',
      { ...ring, stroke: INK, 'stroke-dasharray': '16 60', 'stroke-linecap': 'round' },
      item,
    )
    const done = shape('g', {}, item)
    shape('circle', { r: 10, fill: INK }, done)
    shape(
      'path',
      {
        d: 'M-4 0 -1 3.2 4.5 -3.2',
        fill: 'none',
        stroke: GROUND,
        'stroke-width': 2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      done,
    )
    return { arc, done, label: words(item, 19, type.small * 0.35, type.small, label) }
  })
  const player = shape('g', {}, inside)
  const playerY = B.y + B.h - (W > 400 ? 52 : 48)
  const button = W > 400 ? 22 : 20
  const buttonX = B.x + pad + button
  shape('circle', { cx: buttonX, cy: playerY, r: button, fill: INK }, player)
  shape(
    'path',
    {
      d: `M${buttonX - 5} ${playerY - 7}v14M${buttonX + 5} ${playerY - 7}v14`,
      stroke: GROUND,
      'stroke-width': 4,
      'stroke-linecap': 'round',
    },
    player,
  )
  const track = {
    x1: buttonX + button + 18,
    x2: x1 - labels.speed.length * type.small * 0.52 - 18,
    y1: playerY,
    y2: playerY,
    'stroke-width': 5,
    'stroke-linecap': 'round',
  }
  shape('line', { ...track, stroke: 'var(--border)' }, player)
  const played = shape('line', { ...track, stroke: INK }, player)
  words(player, x1, playerY + type.small * 0.35, type.small, labels.speed, {
    'text-anchor': 'end',
    'font-weight': 500,
  })
  const yours = words(tab, x1, B.y + pad + layout.cover * 0.5, type.small, labels.yours, {
    'text-anchor': 'end',
    'font-weight': 500,
  })

  // The song: carried in, then the window's title.
  const song = shape('g', {}, root)
  const card = shape('g', {}, song)
  const cover = layout.cover
  const cardWidth = cover + 24 + type.title * 6.1
  lifted(card, 14, 3)({ x: -12, y: -12, w: cardWidth, h: cover + 24 })
  const art = shape('svg', { width: cover, height: cover, viewBox: '0 0 52 52' }, song)
  shape('rect', { width: 52, height: 52, rx: 9, fill: 'var(--art-sky-deep)' }, art)
  shape('circle', { cx: 37, cy: 16, r: 7, fill: 'var(--art-brass)' }, art)
  shape('path', { d: 'M11 31H41L34 41H18ZM25 28V13L14 28Z', fill: 'var(--art-light)' }, art)
  shape(
    'path',
    {
      d: 'M4 45q5.5 -4 11 0t11 0 11 0 11 0',
      fill: 'none',
      stroke: 'var(--art-teal-mid)',
      'stroke-width': 2.2,
    },
    art,
  )
  words(song, cover + 12, cover * 0.42, type.title, labels.song, { 'font-weight': 500 })
  words(song, cover + 12, cover * 0.88, type.small, labels.length, { fill: SOFT })
  const pointer = layout.touch
    ? shape(
        'circle',
        { r: 17, fill: INK, 'fill-opacity': 0.22, stroke: GROUND, 'stroke-width': 2 },
        root,
      )
    : shape(
        'path',
        {
          d: 'M0 0V21L5.4 16.2 9 24.5 13 22.7 9.5 14.7H16.8Z',
          fill: INK,
          stroke: GROUND,
          'stroke-width': 1.6,
          'stroke-linejoin': 'round',
        },
        root,
      )

  function draw(time: number) {
    const t = time % length
    strings.forEach((string, i) => {
      set(string, { d: stringPath(i, W, H, 0.24, time * 0.35) })
    })

    const grown = during(t, 2.5, 3.3) - during(t, end + 0.6, end + 1.35)
    const now = {
      x: mix(A.x, B.x, grown),
      y: mix(A.y, B.y, grown),
      w: mix(A.w, B.w, grown),
      h: mix(A.h, B.h, grown),
    }
    box(now)
    set(window, { x: now.x, y: now.y, width: now.w, height: now.h })
    const stays = 1 - during(t, end + 0.45, end + 0.85)

    fade(add, Math.max(1 - during(t, 2.45, 2.75), during(t, end + 0.55, end + 0.95)))
    fade(hint, Math.max(1 - during(t, 1.3, 1.6), during(t, end + 0.5, end + 0.55)))
    const over = between(t, 1.35, 1.65, 2.3, 2.6) > 0.5
    set(drop, {
      fill: over ? 'var(--hover)' : 'var(--panel)',
      stroke: over ? INK : 'var(--edge)',
    })

    // The song: its way in, the drop, its way up to the title.
    const flown = during(t, 0.75, 1.95)
    const landX = W / 2 - (cardWidth - 24) / 2
    const landY = zone.y + zone.h / 2 - cover / 2
    const flyX = mix(W * layout.from.x + 12, landX, flown)
    const flyY =
      mix(H * layout.from.y, landY, flown) - Math.sin(flown * Math.PI) * (W > 400 ? 36 : 14)
    const up = during(t, 2.5, 3.3)
    place(
      song,
      mix(flyX, B.x + pad, up),
      mix(flyY, B.y + pad * 0.8, up),
      1,
      mix(4, 0, during(t, 1.4, 2)),
    )
    fade(song, during(t, 0.1, 0.45) * stays)
    fade(card, 1 - during(t, 2.35, 2.7))
    const leaves = during(t, 2.05, 2.6)
    place(
      pointer,
      flyX + cardWidth * (layout.touch ? 0.8 : 0.62) + leaves * (layout.touch ? 0 : 60),
      flyY + cover * (layout.touch ? 0.9 : 0.72) + leaves * (layout.touch ? 0 : 46),
      layout.touch ? 1 + during(t, 2, 2.3) * 0.4 : 1,
    )
    fade(pointer, during(t, 0.1, 0.45) * (1 - during(t, 2.05, 2.45)))

    // The analysis.
    fade(work, during(t, 2.85, 3.05) * (1 - during(t, 9.2, 9.6)))
    beats.forEach((beat, i) => {
      const at = TURNS[0] + (i * 0.85) / beats.length
      fade(beat, during(t, at, at + 0.3, out))
    })
    const read = mix(x0 - 6, x1 + 4, during(t, 6.45, 7.8))
    const heard = mix(x0, x1 + 4, during(t, 2.9, 4, out))
    set(waveClip, { x: read, width: Math.max(0, heard - read) })
    set(noteClip, { width: t > 7.8 ? W : read })
    fade(scan, between(t, 6.35, 6.5, 7.75, 7.9))
    set(scan, { x: read - 1 })
    place(whole, 0, (y0 + y1) / 2)
    fade(whole, 1 - during(t, 4.95, 5.3))
    split.forEach((part, i) => {
      const apart = during(t, 4.95 + i * 0.05, 6.05 + i * 0.05)
      place(part, 0, mix((y0 + y1) / 2, middle(i), apart))
      fade(part, during(t, 4.9, 5.2))
    })
    names.forEach((label, i) => {
      fade(label, during(t, 5.75 + i * 0.06, 6.15 + i * 0.06))
    })

    // The tab.
    const step = (t - PLAY) / STEP
    const playing = between(t, PLAY - 0.2, PLAY, end, end + 0.2)
    const inPass = Math.min(step, steps * layout.passes - 0.01) % steps
    const at = Math.max(0, inPass)
    staff.forEach((string, i) => {
      const drawn = during(t, 9.35 + i * 0.05, 10.05 + i * 0.05, out)
      set(string.line, { x2: mix(left, x1, drawn) })
      fade(string.line, drawn * stays)
      fade(string.letter, during(t, 9.7, 10.1) * stays)
    })
    frets.forEach(({ note, tail, pill, digit }, i) => {
      const opened = during(t, 9.2 + i * 0.012, 10.1 + i * 0.012)
      const x = mix(X(note.t), onTab(note.t), opened) + 1
      const until = Math.min(note.t + note.d, steps)
      const long = mix(X(until) - X(note.t), onTab(until) - onTab(note.t), opened) - 3
      const y = mix(noteY(1, note.row) + thin / 2, stringY(note.row), opened)
      const tall = mix(thin, layout.fret.h, opened)
      const wide = mix(long, layout.fret.w, opened)
      const sounding = playing > 0.5 && at >= note.t && at < note.t + note.d
      const slim = mix(thin, thin * 0.5, opened)
      set(tail, { x, y: y - slim / 2, width: long, height: slim, rx: slim / 2 })
      fade(tail, mix(1, 0.4, opened))
      set(pill, {
        x,
        y: y - tall / 2,
        width: wide,
        height: tall,
        rx: mix(thin / 2.4, layout.fret.w * 0.34, opened),
        fill: sounding ? INK : COLOUR.guitar,
      })
      set(digit, {
        x: x + wide / 2,
        y: y + type.fret * 0.35,
        fill: sounding ? GROUND : 'var(--tile-foreground)',
      })
      fade(digit, during(t, 9.75, 10.1))
    })
    fade(guitar, during(t, 6.35, 6.45) * stays)
    chords.forEach((chord, i) => {
      const named = during(t, TURNS[3] + 0.1 + i * 0.16, TURNS[3] + 0.5 + i * 0.16, out)
      place(
        chord,
        mix(X(i * 16), onTab(i * 16), during(t, 9.2, 10.1)) + 2,
        y0 - (W > 400 ? 14 : 12) + (1 - named) * 10,
      )
      fade(chord, named * stays)
      set(chord, {
        fill: playing > 0.5 && Math.floor(at / 16) !== i ? 'var(--faint-foreground)' : INK,
      })
    })
    fade(playhead, playing)
    set(playhead, { x: onTab(at) - 1.25 })
    set(played, { x2: mix(Number(track.x1), Number(track.x2), at / steps) })
    const ready = during(t, 9.7, 10.1) * stays
    fade(player, ready)
    fade(yours, ready)

    fade(list, during(t, 3, 3.35) * (1 - during(t, 9.2, 9.5)))
    doing.forEach(({ arc, done, label }, i) => {
      const from = TURNS[i] ?? 0
      const to = TURNS[i + 1] ?? 0
      fade(arc, between(t, from, from + 0.15, to - 0.2, to))
      set(arc, { transform: `rotate(${((time * 260) % 360).toFixed(0)})` })
      const ticked = during(t, to - 0.2, to + 0.1, out)
      fade(done, ticked)
      place(done, 0, 0, 0.5 + ticked / 2)
      set(label, { fill: t >= from ? INK : 'var(--faint-foreground)' })
    })
  }
  draw(FIRST_FRAME)
  return { root, draw }
}
