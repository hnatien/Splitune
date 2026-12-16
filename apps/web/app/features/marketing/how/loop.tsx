import type * as React from 'react'
import {
  createContext,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useDemoClock } from '../demo-clock'
import { type Track, toKeyframes } from './track'

// How it works' loops (27 §3.2): each figure plays by itself, over and over, on its own clock. The
// scroll never sets how far a loop has got; a loop only waits while its figure is off the screen,
// and goes on from where it was. The figures carry no pause of their own (the owner's choice): the
// practice controls in the last step hold the page's clock (demo-clock.tsx), and every loop with
// it. Under reduced motion the loops stay on their finished pictures.
//
// A loop starts and ends on its finished picture, so its restart is not seen; but a figure is not
// first seen at its end. Once the page's clock runs, a loop waits at `opens`, where its story
// begins, so it arrives on screen there and plays forwards from it.
//
// The elements that move are `Move`s inside a `Loop`. Their animations are made together, run for
// the same time and are set to the same instant on every frame, so they cannot drift apart. They
// stay paused and a frame callback sets their time, rather than playing by themselves: Safari stops
// the animations it runs off the main thread while the page scrolls, and a loop must keep playing.

/** A figure starts once half of it is on screen and waits when less than a quarter is left. */
const START = 0.5
const WAIT = 0.25

function useInView(host: RefObject<Element | null>): boolean {
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const element = host.current
    if (!element) return
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const share = entries.at(-1)?.intersectionRatio ?? 0
        setInView((was) => (share >= START ? true : share < WAIT ? false : was))
      },
      { threshold: [0, WAIT, START] },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [host])
  return inView
}

type Register = (element: Element, track: Track) => () => void
const LoopContext = createContext<Register | null>(null)

/**
 * Runs the `Move`s inside it round a loop of `seconds`, while it is on screen and not paused, the
 * first time from `opens` (seconds).
 */
export function Loop({
  seconds,
  opens = 0,
  className,
  children,
}: {
  seconds: number
  opens?: number
  className?: string | undefined
  children: React.ReactNode
}) {
  const host = useRef<HTMLDivElement>(null)
  const tracks = useRef(new Map<Element, Track>())
  const animations = useRef<Animation[]>([])
  const cued = useRef(false)
  const { playing } = useDemoClock()
  const running = useInView(host) && playing

  const register = useCallback<Register>((element, track) => {
    tracks.current.set(element, track)
    return () => {
      tracks.current.delete(element)
    }
  }, [])

  // (The children's effects, which register them, run before this one.)
  useEffect(() => {
    animations.current = [...tracks.current].map(([element, track]) => {
      const animation = element.animate(toKeyframes(track, seconds), {
        duration: seconds * 1000,
        iterations: Number.POSITIVE_INFINITY,
      })
      animation.pause()
      if (cued.current) animation.currentTime = opens * 1000
      return animation
    })
    return () => {
      for (const animation of animations.current) animation.cancel()
      animations.current = []
    }
  }, [seconds, opens])

  // Waits at the story's start from the first moment the clock runs, before it is on screen. (Runs
  // before the effect below, which starts from wherever the loop is.)
  useEffect(() => {
    if (!playing || cued.current) return
    cued.current = true
    for (const animation of animations.current) animation.currentTime = opens * 1000
  }, [playing, opens])

  // Goes on from where the loop was when it last waited.
  useEffect(() => {
    if (!running) return
    const at = animations.current[0]?.currentTime
    const start = performance.now() - (typeof at === 'number' ? at : 0)
    const length = seconds * 1000
    let frame = 0
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      // A frame's time can come from just before the start.
      const time = Math.max(0, now - start) % length
      for (const animation of animations.current) animation.currentTime = time
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [running, seconds])

  return (
    <div ref={host} data-slot="loop" data-running={running} className={className}>
      <LoopContext.Provider value={register}>{children}</LoopContext.Provider>
    </div>
  )
}

/** An element that moves with the loop it is in. `track` must not change while it is mounted. */
export function Move({ track, ...props }: React.ComponentProps<'span'> & { track: Track }) {
  const element = useRef<HTMLSpanElement>(null)
  const register = useContext(LoopContext)
  const first = useRef(track)
  useEffect(() => {
    if (!element.current || !register) return
    return register(element.current, first.current)
  }, [register])
  return <span ref={element} {...props} />
}
