// A small SVG tree for Home's motion card (26 §10): the server prints its first frame as markup, the
// browser mounts the same tree and writes only the attributes that changed since the last frame.

type Value = string | number
export type Attrs = Record<string, Value>

export interface Shape {
  tag: string
  attrs: Record<string, string>
  kids: Shape[]
  text: string | undefined
  hidden: boolean
  element: SVGElement | undefined
}

const SVG = 'http://www.w3.org/2000/svg'
const print = (value: Value) =>
  typeof value === 'number' ? String(Math.round(value * 100) / 100) : value

export function shape(tag: string, attrs: Attrs = {}, parent?: Shape, text?: string): Shape {
  const made: Shape = { tag, attrs: {}, kids: [], text, hidden: false, element: undefined }
  for (const [name, value] of Object.entries(attrs)) made.attrs[name] = print(value)
  parent?.kids.push(made)
  return made
}

export function set(target: Shape, attrs: Attrs) {
  for (const [name, raw] of Object.entries(attrs)) {
    const value = print(raw)
    if (target.attrs[name] === value) continue
    target.attrs[name] = value
    target.element?.setAttribute(name, value)
  }
}

/** Opacity; a shape that can't be seen is not painted at all. */
export function fade(target: Shape, opacity: number) {
  const hidden = opacity < 0.004
  if (hidden !== target.hidden) {
    target.hidden = hidden
    if (hidden) target.element?.setAttribute('display', 'none')
    else target.element?.removeAttribute('display')
  }
  if (!hidden) set(target, { opacity })
}

export function place(target: Shape, x: number, y: number, scale = 1, turn = 0) {
  set(target, {
    transform: `translate(${print(x)} ${print(y)}) rotate(${print(turn)}) scale(${print(scale)})`,
  })
}

const plain = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

/** The tree as markup, without what is hidden. */
export function markup(target: Shape): string {
  if (target.hidden) return ''
  const attrs = Object.entries(target.attrs)
    .map(([name, value]) => ` ${name}="${plain(value)}"`)
    .join('')
  return `<${target.tag}${attrs}>${plain(target.text ?? '')}${target.kids.map(markup).join('')}</${target.tag}>`
}

/** The tree as elements; later `set`, `fade` and `place` calls write to them. */
export function mount(target: Shape): SVGElement {
  const element = document.createElementNS(SVG, target.tag)
  for (const [name, value] of Object.entries(target.attrs)) element.setAttribute(name, value)
  if (target.text !== undefined) element.textContent = target.text
  if (target.hidden) element.setAttribute('display', 'none')
  for (const kid of target.kids) element.append(mount(kid))
  target.element = element
  return element
}

export const clamp = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
export const mix = (a: number, b: number, k: number) => a + (b - a) * k
export const both = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2)
export const out = (x: number) => 1 - (1 - x) ** 4
/** How far through `from`…`to` the time is, eased. */
export const during = (t: number, from: number, to: number, ease = both) =>
  ease(clamp((t - from) / (to - from)))
/** Up over a…b, down over c…d. */
export const between = (t: number, a: number, b: number, c: number, d: number) =>
  during(t, a, b) * (1 - during(t, c, d))

/** The house drawing's one string: it leaves with the others and parts from them. */
export function stringPath(i: number, w: number, h: number, spread: number, phase: number) {
  let d = ''
  for (let k = 0; k <= 40; k++) {
    const share = k / 40
    const x = mix(-10, w + 10, share)
    const y =
      h / 2 +
      (i - 2) * h * spread * both(clamp(share * 1.15)) +
      Math.sin(share * 7 + i * 1.1 + phase) * h * 0.035 * (0.3 + share)
    d += `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
  }
  return d
}
