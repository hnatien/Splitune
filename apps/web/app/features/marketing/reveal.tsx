import type * as React from 'react'
import { useEffect, useRef } from 'react'

// A block of a public page that arrives once, as it is scrolled to (27 §3.1): it rises as it
// fades in (styles.css, [data-reveal]). The server renders it plainly visible. Once the page is
// interactive, a block still below the screen is hidden until it is scrolled to; a block already
// on screen is left alone, so nothing that can be seen ever disappears, and a block that takes
// the focus is there at once, without the rise. Under reduced motion, and
// without IntersectionObserver, nothing is hidden at all.

/** How far into the screen a block is before it arrives, as a share of the screen's height. */
const INTO_VIEW = 0.12

export function Reveal({
  as,
  order = 0,
  style,
  children,
  ...props
}: React.HTMLAttributes<HTMLElement> & {
  as?: 'div' | 'li' | 'article'
  /** Its place among the blocks that arrive together: each waits a little longer. */
  order?: number
}) {
  const Tag = (as ?? 'div') as 'div'
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = host.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const root = document.documentElement
    const reduce =
      root.getAttribute('data-motion') === 'reduce' ||
      (!root.hasAttribute('data-motion') &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    if (reduce || element.getBoundingClientRect().top < window.innerHeight) return
    element.setAttribute('data-reveal', 'wait')
    const settle = (state: 'in' | null) => {
      if (state) element.setAttribute('data-reveal', state)
      else element.removeAttribute('data-reveal')
      observer.disconnect()
      element.removeEventListener('focusin', appear)
    }
    // Focus can reach a control in a block that a browser scrolled only to the screen's edge. A
    // focused control is never invisible (WCAG 2.4.7), so the block is simply there, at once.
    const appear = () => settle(null)
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && settle('in'), {
      rootMargin: `0px 0px -${INTO_VIEW * 100}% 0px`,
    })
    observer.observe(element)
    element.addEventListener('focusin', appear)
    return () => settle(null)
  }, [])

  return (
    <Tag
      ref={host}
      style={order ? ({ ...style, '--i': order } as React.CSSProperties) : style}
      {...props}
    >
      {children}
    </Tag>
  )
}
