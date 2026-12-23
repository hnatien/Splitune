import type { RefObject } from 'react'
import { useEffect, useState } from 'react'

// What Home's drawn pictures move by (26 §10): --ease-glide and --duration-glide as numbers, for
// what a frame loop draws instead of CSS.

export const GLIDE_MS = 500
const RATE = (2 * Math.PI) / 350

/** The spring of --ease-glide: 0.35 s, no bounce. */
export const glide = (ms: number) =>
  ms >= GLIDE_MS ? 1 : 1 - (1 + RATE * ms) * Math.exp(-RATE * ms)

/** Whether the page keeps still, asked inside an effect (the head script sets the attribute). */
export const reducedNow = () => document.documentElement.getAttribute('data-motion') === 'reduce'

/** Whether `share` of `host` is on screen (true where IntersectionObserver is missing). */
export function useSeen(host: RefObject<Element | null>, share: number): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const element = host.current
    if (!element) return
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => setSeen((entry?.intersectionRatio ?? 1) >= share),
      { threshold: [0, share] },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [host, share])
  return seen
}

export type Play = 'done' | 'wait' | 'go'

/**
 * A picture that plays once, when `share` of it is on screen. It is `done` (its last frame) on the
 * server, without scripts, under reduced motion and when it was already on screen as the page
 * opened, so nothing a visitor can see is ever taken away; focus inside it ends it at once.
 */
export function usePlayOnce(host: RefObject<HTMLElement | null>, share: number): Play {
  const [play, setPlay] = useState<Play>('done')
  useEffect(() => {
    const element = host.current
    if (!element || typeof IntersectionObserver === 'undefined' || reducedNow()) return
    if (element.getBoundingClientRect().top < window.innerHeight * 0.8) return
    setPlay('wait')
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry || entry.intersectionRatio < share) return
        setPlay('go')
        observer.disconnect()
      },
      { threshold: share },
    )
    const finish = () => {
      setPlay('done')
      observer.disconnect()
    }
    observer.observe(element)
    element.addEventListener('focusin', finish, { once: true })
    return () => {
      observer.disconnect()
      element.removeEventListener('focusin', finish)
    }
  }, [host, share])
  return play
}
