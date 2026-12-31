import { describe, expect, it } from 'vitest'
import { buildFlow, FIRST_FRAME, flowLength, LAYOUTS, type LayoutName, STILL_FRAME } from './flow'
import { markup, type Shape } from './scene'

const LABELS = {
  add: 'Add a song',
  drop: 'Drop a song here',
  song: 'Paper <Boats>',
  length: '3:42',
  parts: { vocals: 'Vocals', guitar: 'Guitar', piano: 'Piano', bass: 'Bass', drums: 'Drums' },
  steps: ['Find the beat', 'Separate the parts', 'Write the notes', 'Name the chords'],
  yours: 'Your part · Guitar',
  speed: '70 % speed',
} as const
const NAMES = Object.keys(LAYOUTS) as LayoutName[]

/** The words on show at a frame, each as visible as everything it is in, down to `least`. */
function words(target: Shape, least = 0.5, above = 1): string[] {
  const seen = above * Number(target.attrs['opacity'] ?? 1)
  if (target.hidden || seen < least) return []
  return [
    ...(target.text ? [target.text] : []),
    ...target.kids.flatMap((kid) => words(kid, least, seen)),
  ]
}

describe('the motion card', () => {
  it.each(NAMES)('opens on a song beside the window it goes into (%s)', (name) => {
    const { root } = buildFlow(name, LABELS)
    expect(words(root)).toEqual(
      expect.arrayContaining(['Add a song', 'Drop a song here', 'Paper <Boats>', '3:42']),
    )
    // The server prints it: what is hidden is left out and the words are escaped.
    const html = markup(root)
    expect(html).toContain('Paper &lt;Boats>')
    expect(html).not.toContain('Name the chords')
    expect(html).not.toContain('NaN')
  })

  it.each(NAMES)('ends on the guitar part as tab, playing (%s)', (name) => {
    const { root, draw } = buildFlow(name, LABELS)
    draw(STILL_FRAME)
    const seen = words(root)
    expect(seen).toEqual(expect.arrayContaining(['Your part · Guitar', '70 % speed', 'Em', 'C']))
    expect(seen).toEqual(expect.arrayContaining(['e', 'B', 'G', 'D', 'A', 'E']))
    expect(seen).not.toContain('Add a song')
    expect(seen).not.toContain('Find the beat')
  })

  it.each(NAMES)('never shows an empty window (%s)', (name) => {
    const { root, draw } = buildFlow(name, LABELS)
    for (let t = FIRST_FRAME; t < flowLength(name); t += 0.05) {
      draw(t)
      expect(words(root, 0.2).length, `at ${t.toFixed(2)} s`).toBeGreaterThan(0)
    }
  })

  it.each(NAMES)('starts over on the frame it began with (%s)', (name) => {
    const { root, draw } = buildFlow(name, LABELS)
    const still = (html: string) => html.replace(/<path[^>]*art-light[^>]*>/g, '')
    draw(1)
    const first = still(markup(root))
    draw(flowLength(name) + 1)
    // The strings and the busy ring keep going; everything else is the same picture.
    const spin = (html: string) => html.replace(/rotate\([\d.]+\)/g, '')
    expect(spin(still(markup(root)))).toBe(spin(first))
  })
})
