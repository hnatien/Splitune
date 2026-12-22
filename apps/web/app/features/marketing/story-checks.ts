import { expect, waitFor, within } from 'storybook/test'

// Shared by the public pages' stories (marketing, auth, billing, system, their shells): the
// widths a public screen is checked at (1024 is where the bar shows its links, 320 the narrowest a
// page must reflow at, WCAG 1.4.10), and the checks of the s47 direction that hold on all of them.

export const VIEWPORTS = {
  desktop1440: {
    name: 'Desktop 1440',
    styles: { width: '1440px', height: '900px' },
    type: 'desktop',
  },
  laptop1024: {
    name: 'Laptop 1024',
    styles: { width: '1024px', height: '768px' },
    type: 'desktop',
  },
  tablet768: { name: 'Tablet 768', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
  phone375: { name: 'Phone 375', styles: { width: '375px', height: '812px' }, type: 'mobile' },
  phone320: { name: 'Phone 320', styles: { width: '320px', height: '640px' }, type: 'mobile' },
}

export const DESKTOP = { viewport: { value: 'desktop1440', isRotated: false } }
export const LAPTOP = { viewport: { value: 'laptop1024', isRotated: false } }
export const TABLET = { viewport: { value: 'tablet768', isRotated: false } }
export const PHONE = { viewport: { value: 'phone375', isRotated: false } }
export const NARROW = { viewport: { value: 'phone320', isRotated: false } }
export const DAYLIGHT = { appearance: 'light' }
export const STILL = { motion: 'reduce' }

/** Nothing on the page scrolls sideways. */
export async function noSidewaysScroll(canvasElement: HTMLElement) {
  const root = canvasElement.ownerDocument.documentElement
  await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
}

/** On screen now: rendered, not transparent, and bigger than a visually hidden 1 px box. */
const shown = (element: Element) => {
  const { width, height } = element.getBoundingClientRect()
  return (
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    width > 1 &&
    height > 1
  )
}

/**
 * The filled ink controls a visitor can use: one per view (26 §4.5). Pictures of the app (an
 * element with role="img") are left out, since their Play is part of what they show.
 */
export function filledControls(root: ParentNode): Element[] {
  // The skip link is filled too, but sits above the page until it has focus.
  return [...root.querySelectorAll('a.bg-primary, button.bg-primary')].filter(
    (element) =>
      shown(element) && !element.closest('[role=img]') && element.getAttribute('href') !== '#main',
  )
}

/**
 * The public pages' one action (26 §1.2 principle 2, public pages): the bar holds the site's
 * way in as its one filled control, and the page's own filled controls all offer one action, which
 * the page may repeat (the hero and the close). Returns the page's filled controls.
 */
export async function expectOneAction(canvasElement: HTMLElement, name: string, href?: string) {
  const banner = canvasElement.querySelector('header') as HTMLElement
  await expect(filledControls(banner)).toHaveLength(1)
  const main = canvasElement.querySelector('main') as HTMLElement
  const page = filledControls(main)
  await expect(page.length).toBeGreaterThan(0)
  for (const control of page) {
    await expect(control).toHaveAccessibleName(name)
    if (href) await expect(control).toHaveAttribute('href', href)
  }
  const outside = filledControls(canvasElement).filter(
    (control) => !banner.contains(control) && !main.contains(control),
  )
  await expect(outside).toHaveLength(0)
  return page
}

/**
 * Every word drawn in a visible picture of the tab renders at 11 px or more (26 §6.2): the SVG's
 * text is scaled by the width it is drawn at, so a picture that narrows must show fewer bars.
 */
export async function expectReadablePictures(root: ParentNode) {
  const svgs = [...root.querySelectorAll('[role=img] svg[viewBox]')].filter(
    (svg): svg is SVGSVGElement => svg instanceof SVGSVGElement && shown(svg),
  )
  let checked = 0
  for (const svg of svgs) {
    const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width
    for (const text of svg.querySelectorAll('text')) {
      const size = Number.parseFloat(getComputedStyle(text).fontSize) * scale
      await expect(size).toBeGreaterThanOrEqual(11)
      checked += 1
    }
  }
  await expect(checked).toBeGreaterThan(0)
}

/**
 * Whatever is entering has entered; what loops forever is left alone. A browser that stopped drawing
 * never finishes an animation, so the wait is capped well past the longest entrance (about 1.5 s) and
 * what has not finished fails here, not at the test's 40 s limit.
 */
export async function entrancesDone(animations: Animation[]) {
  const entering = animations.filter(
    (animation) => animation.effect?.getTiming().iterations !== Number.POSITIVE_INFINITY,
  )
  await Promise.race([
    Promise.all(entering.map((animation) => animation.finished)),
    new Promise((resolve) => setTimeout(resolve, 3_000)),
  ])
  const stuck = entering.filter(
    ({ playState }) => playState === 'running' || playState === 'paused',
  )
  await expect(stuck.length, 'entrances not finished after 3 s').toBe(0)
}

/**
 * A chapter arrives as it is scrolled to (reveal.tsx): each block that is still waiting is
 * scrolled to and has arrived before the page is checked. Nothing waits under reduced motion.
 */
export async function arrive(canvasElement: HTMLElement) {
  for (const block of canvasElement.querySelectorAll<HTMLElement>('[data-reveal]')) {
    block.scrollIntoView({ block: 'center' })
    // Longer than the 1 s default: WebKit in the Linux image draws the 1440 px page slowly.
    await waitFor(() => expect(block).toHaveAttribute('data-reveal', 'in'), { timeout: 5_000 })
    await entrancesDone(block.getAnimations())
  }
}

/** A width between the two a page is checked at in full: all of it is there and fits. */
export async function fits({ canvasElement }: { canvasElement: HTMLElement }) {
  await within(canvasElement).findByRole('heading', { level: 1 })
  await arrive(canvasElement)
  await noSidewaysScroll(canvasElement)
}

/** Every fret number of the tab drawn in markup (how/tab.tsx) is type at 14 px or more. */
export async function expectReadableTab(root: ParentNode) {
  const digits = [...root.querySelectorAll('.font-reading')].filter((digit) =>
    digit.checkVisibility(),
  )
  await expect(digits.length).toBeGreaterThan(0)
  for (const digit of digits) {
    await expect(Number.parseFloat(getComputedStyle(digit).fontSize)).toBeGreaterThanOrEqual(14)
  }
}

/** How it works' loops (how/loop.tsx), in the order they stand on the page. */
export const loopsIn = (root: ParentNode) => [
  ...root.querySelectorAll<HTMLElement>('[data-slot=loop]'),
]
const movesOf = (loop: HTMLElement) =>
  loop.getAnimations({ subtree: true }).filter((animation) => {
    const { iterations } = animation.effect?.getTiming() ?? {}
    return iterations === Number.POSITIVE_INFINITY
  })

/** Holds a loop at `second`, so its picture can be read. */
export function loopAt(loop: HTMLElement, second: number) {
  for (const animation of movesOf(loop)) {
    animation.pause()
    animation.currentTime = second * 1000
  }
}

/**
 * A loop is made of transforms and opacity on the page's own time, never the scroll's; all of it
 * takes the same time; and it ends on the picture it starts with, so its restart is not seen.
 * (`travels` is for a tape, which ends one whole period along instead.)
 */
export async function expectSeamless(loop: HTMLElement, { travels = false } = {}) {
  const moves = movesOf(loop)
  await expect(moves.length).toBeGreaterThan(0)
  const lengths = new Set(moves.map((animation) => animation.effect?.getTiming().duration))
  await expect(lengths.size).toBe(1)
  for (const animation of moves) {
    await expect(animation.timeline).toBe(loop.ownerDocument.timeline)
    const frames = (animation.effect as KeyframeEffect).getKeyframes()
    const pose = ({ opacity, transform }: Keyframe = {}) => [opacity, transform]
    for (const frame of frames) {
      const moved = Object.keys(frame).filter(
        (key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key),
      )
      for (const property of moved) await expect(['opacity', 'transform']).toContain(property)
    }
    if (!travels) await expect(pose(frames.at(-1))).toEqual(pose(frames[0]))
  }
}

/** The words a figure shows now: there, and not faded out by anything they are in. */
export const wordsIn = (figure: HTMLElement, words: string) =>
  [...figure.querySelectorAll('span, p')].some(
    (element) => element.textContent === words && shown(element) && opacityOf(element) > 0.5,
  )
const opacityOf = (element: Element | null): number =>
  element ? Number(getComputedStyle(element).opacity) * opacityOf(element.parentElement) : 1
