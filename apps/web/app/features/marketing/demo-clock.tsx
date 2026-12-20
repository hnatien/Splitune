import { PauseIcon, PlayIcon } from 'lucide-react'
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useDisplay } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { barAt, barStart, LOOP } from './riff'

// The public pages' one clock. Every moving picture on a page (the live part, the tab's playhead,
// the beat, the stems' sweep) reads the same position on the example riff's timeline, so they
// agree on the bar, pause together and slow down together. It runs silently round the loop
// (bars 5–8) from the moment the page is interactive; under reduced motion it starts paused, and
// once started the pictures step a bar at a time instead of gliding (26 §10). Anything that
// moves has a pause beside it (WCAG 2.2.2), and a picture off screen stops drawing.

const LENGTH = LOOP.t1 - LOOP.t0
const wrap = (t: number) => LOOP.t0 + ((((t - LOOP.t0) % LENGTH) + LENGTH) % LENGTH)

export interface DemoClock {
  /** The position in seconds on the riff's timeline, always inside the loop. */
  now: () => number
  playing: boolean
  /** Percent of the original tempo. */
  speed: number
  /** Motion is reduced: pictures step by the bar. */
  reduced: boolean
  toggle: () => void
  setSpeed: (speed: number) => void
}

const Context = createContext<DemoClock | null>(null)

export function useDemoClock(): DemoClock {
  const clock = useContext(Context)
  if (!clock) throw new Error('useDemoClock needs a DemoClockProvider above it')
  return clock
}

/**
 * `at` is where the riff starts (seconds); `autoplay` false keeps it there until Play is pressed
 * (stories and tests that need a still picture). `initialSpeed` is the speed it opens at, in percent.
 */
export function DemoClockProvider({
  children,
  at = LOOP.t0,
  autoplay = true,
  initialSpeed = 100,
}: {
  children: ReactNode
  at?: number
  autoplay?: boolean
  initialSpeed?: number
}) {
  const motion = useDisplay((s) => s.motion)
  const systemReduce = useMediaQuery('(prefers-reduced-motion: reduce)', false)
  const reduced = motion === 'reduce' || (motion === 'system' && systemReduce)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeedState] = useState(initialSpeed)
  // Where the riff was (`at`) when its rate last changed (`since`, performance.now); rate 0 = paused.
  const anchor = useRef({ at: wrap(at), since: 0, rate: 0 })

  const now = useCallback(() => {
    const { at, since, rate } = anchor.current
    return rate === 0 ? at : wrap(at + ((performance.now() - since) / 1000) * rate)
  }, [])
  const run = useCallback(
    (rate: number) => {
      anchor.current = { at: now(), since: performance.now(), rate }
    },
    [now],
  )

  // The first start, once the page is interactive; never when motion is reduced.
  useEffect(() => {
    if (!autoplay) return
    const root = document.documentElement
    const reduce =
      root.getAttribute('data-motion') === 'reduce' ||
      (!root.hasAttribute('data-motion') &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    if (reduce) return
    run(initialSpeed / 100)
    setPlaying(true)
  }, [autoplay, run, initialSpeed])

  const clock = useMemo<DemoClock>(
    () => ({
      now,
      playing,
      speed,
      reduced,
      toggle: () => {
        run(playing ? 0 : speed / 100)
        setPlaying(!playing)
      },
      setSpeed: (next) => {
        if (playing) run(next / 100)
        setSpeedState(next)
      },
    }),
    [now, run, playing, speed, reduced],
  )
  return <Context.Provider value={clock}>{children}</Context.Provider>
}

/** Whether `host` is on screen (true where IntersectionObserver is missing). */
export function useOnScreen(host: RefObject<Element | null>): boolean {
  const [onScreen, setOnScreen] = useState(false)
  useEffect(() => {
    const element = host.current
    if (!element) return
    if (typeof IntersectionObserver === 'undefined') {
      setOnScreen(true)
      return
    }
    const observer = new IntersectionObserver(([entry]) =>
      setOnScreen(entry?.isIntersecting ?? true),
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [host])
  return onScreen
}

/**
 * Calls `draw` with the clock's position once a frame while `host` is on screen. Under reduced
 * motion the position is the start of the bar it is in, so a picture steps instead of gliding.
 */
export function useFrame(host: RefObject<Element | null>, draw: (t: number) => void) {
  const { now, reduced } = useDemoClock()
  const onScreen = useOnScreen(host)
  const latest = useRef(draw)
  latest.current = draw
  useEffect(() => {
    if (!onScreen) return
    let frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const t = now()
      latest.current(reduced ? barStart(barAt(t)) : t)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [now, reduced, onScreen])
}

/** The clock's position as a value that re-renders only when `read`'s answer changes. */
export function useClockValue<T extends string | number>(
  host: RefObject<Element | null>,
  read: (t: number) => T,
): T {
  const { now } = useDemoClock()
  const [value, setValue] = useState(() => read(now()))
  useFrame(host, (t) => {
    const next = read(t)
    setValue((previous) => (previous === next ? previous : next))
  })
  return value
}

/** How far through the loop a time is, 0–1. */
export const loopShare = (t: number) => (t - LOOP.t0) / LENGTH

/**
 * A playhead across its positioned parent: a 2 px line at `share(t)` of the width (0–1), hidden
 * while the answer is outside it.
 */
export function Sweep({
  share = loopShare,
  className,
}: {
  share?: (t: number) => number
  className?: string
}) {
  const line = useRef<HTMLSpanElement>(null)
  useFrame(line, (t) => {
    const element = line.current
    if (!element) return
    const at = share(t)
    const shown = at >= 0 && at <= 1
    element.style.transform = `translateX(${(shown ? at : 0) * 100}%)`
    element.style.visibility = shown ? '' : 'hidden'
  })
  // The line rides the right edge of a box as wide as the parent that starts a width to its left,
  // so moving it is a transform (26 §10) and the box never adds to the page's width.
  return (
    <span
      ref={line}
      aria-hidden
      data-slot="sweep"
      className="pointer-events-none absolute inset-y-0 right-full w-full"
    >
      <span
        className={cn(
          'absolute inset-y-0 right-0 w-0.5 translate-x-1/2 rounded-full bg-score-playhead',
          className,
        )}
      />
    </span>
  )
}

/**
 * Pause or play every moving picture on the page: the control that sits beside one. `labelled`
 * says what it does in words beside the icon, where it stands alone on a picture's foot.
 */
export function MotionToggle({
  labelled = false,
  className,
}: {
  labelled?: boolean
  className?: string
}) {
  const { playing, toggle } = useDemoClock()
  const label = playing ? m['home.demo_pause']() : m['home.demo_play']()
  const icon = playing ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />
  if (labelled)
    return (
      <Button variant="quiet" size="sm" onClick={toggle} className={className}>
        {icon}
        {label}
      </Button>
    )
  return (
    <Button
      variant="quiet"
      size="icon-sm"
      aria-label={label}
      onClick={toggle}
      className={className}
    >
      {icon}
    </Button>
  )
}
