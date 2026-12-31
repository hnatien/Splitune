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
 * A chapter arrives as it is scrolled to (auth/reveal.tsx): each block that is still waiting is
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
