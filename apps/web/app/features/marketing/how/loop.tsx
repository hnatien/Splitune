import { RotateCcwIcon } from 'lucide-react'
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
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { useDemoClock } from '../demo-clock'
import { type Track, toKeyframes } from './track'

// How it works' figures in motion (27 §3.2): each plays by itself on its own clock. The scroll
// never sets how far one has got; it only waits while its figure is off the screen, and goes on
// from where it was. The page's clock (demo-clock.tsx) holds them all: its Pause stands under the
// title's picture and in the last step's practice controls. Under reduced motion every figure
// stays on its finished picture.
//
// A track starts and ends on its finished picture; but a figure is not first seen at its end.
// Once the page's clock runs, it waits at `opens`, where its story begins, so it arrives on
// screen there and plays forwards from it. A step's figure plays `once` (the way claude.com's
// scenes do): its story runs to the finished picture and rests there, and `Replay` tells it
// again. Only the title's tape goes round and round, as a looping film does.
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

/** How long a `once` story waits at its start after it comes on screen: its stage's arrival. */
const LEAD_MS = 700

type Register = (element: Element, track: Track) => () => void
const LoopContext = createContext<Register | null>(null)
/** Tells a `once` story again from its start; null where there is nothing to replay. */
const ReplayContext = createContext<(() => void) | null>(null)

/**
 * Runs the `Move`s inside it round a loop of `seconds`, while it is on screen and not paused, the
 * first time from `opens` (seconds). With `once` it stops when it reaches the end, on its finished
 * picture, until a `Replay` inside it is pressed.
 */
export function Loop({
  seconds,
  opens = 0,
  once = false,
  className,
  children,
}: {
  seconds: number
  opens?: number
  once?: boolean
  className?: string | undefined
  children: React.ReactNode
}) {
  const host = useRef<HTMLDivElement>(null)
  const tracks = useRef(new Map<Element, Track>())
  const animations = useRef<Animation[]>([])
  const cued = useRef(false)
  const { playing } = useDemoClock()
  // A `once` story that has been told, and how many times it has been asked for again.
  const [done, setDone] = useState(false)
  const [turn, setTurn] = useState(0)
  const running = useInView(host) && playing && !done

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

  // Goes on from where the loop was when it last waited (or was last asked for again: `turn`).
  useEffect(() => {
    if (!running) return
    const at = animations.current[0]?.currentTime
    const from = typeof at === 'number' ? at : 0
    // A story that has not begun waits a beat at its start, so its stage has arrived on the page
    // (reveal.tsx) before anything in it moves; told again, it starts at once.
    const lead = once && turn === 0 && from === opens * 1000 ? LEAD_MS : 0
    const start = performance.now() + lead
    const length = seconds * 1000
    let frame = 0
    const tick = (now: number) => {
      // A frame's time can come from just before the start.
      const elapsed = from + Math.max(0, now - start)
      if (once && elapsed >= length) {
        // The end of the track is its finished picture, which is also where it starts.
        for (const animation of animations.current) animation.currentTime = 0
        setDone(true)
        return
      }
      frame = requestAnimationFrame(tick)
      for (const animation of animations.current) animation.currentTime = elapsed % length
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [running, seconds, opens, once, turn])

  const replay = useCallback(() => {
    for (const animation of animations.current) animation.currentTime = opens * 1000
    setDone(false)
    setTurn((n) => n + 1)
  }, [opens])

  return (
    <div
      ref={host}
      data-slot="loop"
      data-running={running}
      data-done={once ? done : undefined}
      className={className}
    >
      <LoopContext.Provider value={register}>
        <ReplayContext.Provider value={once && playing ? replay : null}>
          {children}
        </ReplayContext.Provider>
      </LoopContext.Provider>
    </div>
  )
}

/**
 * Tells the figure's story again. It is there whenever the story can play (a `once` loop, the
 * page's clock running), so it never leaves from under the focus; with motion reduced or the
 * page paused there is nothing to replay, and it is not drawn.
 */
export function Replay({ className }: { className?: string }) {
  const replay = useContext(ReplayContext)
  if (!replay) return null
  return (
    <Button variant="quiet" size="sm" onClick={replay} className={className}>
      <RotateCcwIcon aria-hidden />
      {m['how.replay']()}
    </Button>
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
