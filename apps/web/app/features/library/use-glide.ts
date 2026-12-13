import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

const still = () => {
  const motion = document.documentElement.getAttribute('data-motion')
  return motion === null
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : motion === 'reduce'
}

const typed = () =>
  typeof document.startViewTransition === 'function' &&
  CSS.supports('selector(:active-view-transition-type(a))')

/**
 * `value` as the page shows it: when `key` changes the new value arrives inside a "library-reorder"
 * view transition, so every song travels to its new place instead of jumping there. While `key`
 * stays the same the value passes straight through. Reduced motion, a hidden page and browsers
 * without transition types get the change at once.
 */
export function useGlide<T>(value: T, key: string): T {
  const [shownKey, setShownKey] = useState(key)
  const settled = shownKey === key
  const onScreen = useRef(value)
  if (settled) onScreen.current = value
  useEffect(() => {
    if (settled) return
    const show = () => setShownKey(key)
    if (still() || document.hidden || !typed()) {
      show()
      return
    }
    const transition = document.startViewTransition({
      update: () => flushSync(show),
      types: ['library-reorder'],
    })
    // Interrupted by the next change: that one is what the learner wants to see.
    transition.finished.catch(() => undefined)
    transition.ready.catch(() => undefined)
  }, [settled, key])
  return settled ? value : onScreen.current
}
