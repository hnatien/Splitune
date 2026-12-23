import { MinusIcon, PauseIcon, PlayIcon, PlusIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { TransportButton } from '@/ui/transport-button'
import { SITE } from '../page-kit'
import { BAR_S, BPM } from '../riff'
import { barTime, STEMS, type Stem } from './band'
import { GLIDE_MS, glide, reducedNow, usePlayOnce, useSeen } from './motion'
import { PEAKS } from './peaks'
import { decodePeaks } from './peaks-code'
import { type Levels, prepareSounds, useBandPlayer } from './player'

// The hard bar, slowed down (27 §3.1): the speed as the largest thing on the page, over the bar it
// slows. Once, as it is scrolled to, the loop's edges close round the bar and the speed falls. A
// slower bar takes longer, so it is drawn wider: the same notes with more time between them. Play
// goes round it and steps the speed up after each pass, as the app's ladder does after clean ones;
// minus and plus take it over.

const HARD = { bar: 8, index: 3 } as const
const START = 60
const FULL = 100
const LEAST = 50
/** A press, and a pass of the ladder at its bigger step. */
const PRESS = 5
const CLIMB = 10
const climb = (pass: number) => Math.min(FULL, START + CLIMB * pass)

/** The bars either side, so the bar is always in the middle of the song. */
const AROUND = [-2, -1, 0, 1, 2] as const
const LEVELS = decodePeaks(PEAKS.guitar)
const SLICES = LEVELS.length / 4
const barPath = (index: number) =>
  LEVELS.slice(index * SLICES, (index + 1) * SLICES)
    .map((level, i) => {
      const half = Math.round(level * 4600) / 100
      return `M${i + 0.5} ${50 - half}V${50 + half + 0.01}`
    })
    .join('')

/** The learner's part over the quiet band, as it is practised. */
const LEVEL = Object.fromEntries(
  STEMS.map((stem) => [stem, stem === 'guitar' ? 1.3 : 0.26]),
) as Record<Stem, number> satisfies Levels

/** The number on its way from one speed to the next, on the page's glide. */
function useGliding(target: number, still: boolean) {
  const [shown, setShown] = useState(target)
  const latest = useRef(target)
  useEffect(() => {
    const from = latest.current
    if (from === target) return
    if (still || reducedNow()) {
      latest.current = target
      setShown(target)
      return
    }
    let frame = 0
    let start: number | undefined
    const tick = (time: number) => {
      start ??= time
      latest.current = Math.round(from + (target - from) * glide(time - start))
      setShown(latest.current)
      if (time - start < GLIDE_MS) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, still])
  return shown
}

export function Practise() {
  const host = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLSpanElement>(null)
  const seen = useSeen(host, 0.2)
  const play = usePlayOnce(host, 0.5)
  /** The loop closes first; the speed falls once it has. */
  const [slowed, setSlowed] = useState(true)
  const [speed, setSpeed] = useState(START)
  const [pass, setPass] = useState(0)
  const [climbing, setClimbing] = useState(true)
  const player = useBandPlayer()
  const { state, stop, place } = player
  const own = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (play === 'done') setSlowed(true)
    if (play === 'wait') setSlowed(false)
    if (play !== 'go') return
    const timer = setTimeout(() => setSlowed(true), GLIDE_MS * 1.4)
    return () => clearTimeout(timer)
  }, [play])

  const closed = play !== 'wait'
  const now = slowed ? speed : FULL
  const shown = useGliding(now, play === 'wait')

  // The playhead, and the pass it is on.
  useEffect(() => {
    if (state !== 'playing') return
    let frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const at = place()
      if (!at || !head.current) return
      const share = (at.at - barTime(HARD.index)) / BAR_S
      head.current.style.opacity = '1'
      head.current.style.transform = `translateX(${(share * 100).toFixed(3)}%)`
      setPass(at.pass)
      if (own.current === undefined) setSpeed(climb(at.pass))
    }
    frame = requestAnimationFrame(tick)
    const line = head.current
    return () => {
      cancelAnimationFrame(frame)
      if (line) line.style.opacity = '0'
    }
  }, [state, place])

  useEffect(() => {
    if (!seen) stop()
  }, [seen, stop])

  const toggle = () => {
    setSlowed(true)
    if (state !== 'idle') return stop()
    // At the top there is nothing left to climb: it starts again from the bottom.
    if (speed === FULL && climbing) setSpeed(START)
    own.current = climbing ? undefined : speed
    setPass(0)
    player.play({
      from: barTime(HARD.index),
      to: barTime(HARD.index) + BAR_S,
      levels: LEVEL,
      speed: (nth) => (own.current ?? climb(nth)) / 100,
    })
  }
  const press = (by: number) => {
    const next = Math.min(FULL, Math.max(LEAST, speed + by))
    setSlowed(true)
    setClimbing(false)
    own.current = next
    setSpeed(next)
    player.retime(() => next / 100)
  }
  const ready = () => void prepareSounds().catch(() => undefined)

  /** How wide the bar is: its width at full speed over the speed. */
  const stretch = FULL / now

  return (
    <section aria-labelledby="practise" className="overflow-x-clip py-20 sm:py-28 lg:py-32">
      <div className={cn(SITE, 'flex flex-col items-center gap-5 text-center')}>
        <h2 id="practise" className="text-chapter text-balance">
          {m['home.practise_title']()}
        </h2>
        <p className="max-w-[46ch] text-lead text-balance text-muted-foreground">
          {m['home.practise_body']()}
        </p>
      </div>
      {/* Minus and plus stand either side of the number; on a phone, either side of Play, where a
          thumb is. */}
      <div
        ref={host}
        data-slot="practise"
        data-play={play}
        className="mt-10 grid grid-cols-[1fr_auto_1fr] items-center sm:mt-14"
      >
        <TransportButton
          className="mr-4 justify-self-end max-sm:row-start-4 sm:mr-10"
          tone="box"
          icon={<MinusIcon aria-hidden />}
          label={m['shortcuts.slower']()}
          showLabel={false}
          disabled={now <= LEAST}
          onClick={() => press(-PRESS)}
        />
        <p className="max-sm:col-span-full max-sm:row-start-1 max-sm:justify-self-center">
          <span className="sr-only">{`${m['practice.speed']()}: ${now} %`}</span>
          {/* As wide as its widest value, so nothing beside it moves. */}
          <span
            aria-hidden
            data-slot="speed"
            className="inline-block min-w-[3.3ch] whitespace-nowrap text-center text-figure tabular-nums"
          >
            {shown}
            <span className="ml-[0.16em] text-[0.3em] tracking-normal text-muted-foreground">
              %
            </span>
          </span>
        </p>
        <TransportButton
          tone="box"
          icon={<PlusIcon aria-hidden />}
          label={m['shortcuts.faster']()}
          showLabel={false}
          disabled={now >= FULL}
          onClick={() => press(PRESS)}
          className="ml-4 justify-self-start max-sm:row-start-4 max-sm:col-start-3 sm:ml-10"
        />
        <div
          role="img"
          aria-label={m['home.practise_alt']()}
          className="relative col-span-full mt-10 h-32 [--bar:9.5rem] sm:mt-14 sm:h-40 sm:[--bar:22rem] lg:[--bar:30rem]"
        >
          {/* One box a bar wide in the middle of the page, stretched by the speed: everything
              that belongs to the song is placed in it. */}
          <div
            style={{ transform: `translateX(-50%) scaleX(${stretch})` }}
            className="absolute inset-y-0 left-1/2 w-(--bar) transition-transform duration-(--duration-glide) ease-glide"
          >
            {AROUND.map((offset) => {
              const mine = offset === 0
              return (
                <svg
                  key={offset}
                  aria-hidden
                  viewBox={`0 0 ${SLICES} 100`}
                  preserveAspectRatio="none"
                  style={{ left: `${offset * 100}%` }}
                  className={cn(
                    'absolute inset-y-0 h-full w-full overflow-visible fill-none stroke-[2px] [stroke-linecap:round] transition-opacity duration-(--duration-glide) ease-standard sm:stroke-[3px]',
                    mine || !closed ? 'opacity-100' : 'opacity-20',
                  )}
                >
                  <path
                    d={barPath((HARD.index + offset + 8) % 4)}
                    vectorEffect="non-scaling-stroke"
                    className="stroke-stem-guitar"
                  />
                </svg>
              )
            })}
            <span ref={head} className="absolute inset-y-0 right-full w-full opacity-0">
              <span
                style={{ transform: `scaleX(${1 / stretch})` }}
                className="absolute -inset-y-3 -right-px w-0.5 rounded-full bg-signal"
              />
            </span>
          </div>
          {(['start', 'end'] as const).map((edge) => (
            <LoopEdge key={edge} edge={edge} stretch={stretch} closed={closed} />
          ))}
        </div>
        <p
          className={cn(
            'col-span-full my-7 text-center text-label text-muted-foreground tabular-nums transition-opacity duration-(--duration-slow) ease-standard sm:mt-8 sm:mb-0',
            !closed && 'opacity-0',
          )}
        >
          {m['practice.loop_bracket_one']({
            bar: String(HARD.bar),
            pass: String(pass + 1),
            speed: `${now} %`,
          })}
          <span className="max-sm:hidden">{` · ${Math.round((BPM * now) / 100)} BPM`}</span>
        </p>
        <Button
          variant="outline"
          onClick={toggle}
          onPointerEnter={ready}
          onFocus={ready}
          className="col-start-2 min-w-26 justify-self-center max-sm:row-start-4 sm:mt-6"
        >
          {state === 'idle' ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
          {state === 'idle' ? m['practice.play']() : m['practice.pause']()}
        </Button>
      </div>
    </section>
  )
}

/** One edge of the loop, drawn as the song map draws it: a line with a square handle at its top. */
function LoopEdge({
  edge,
  stretch,
  closed,
}: {
  edge: 'start' | 'end'
  stretch: number
  closed: boolean
}) {
  const side = edge === 'start' ? -1 : 1
  // Open, the loop is five bars wide, its edges beyond a desktop's sides.
  const bars = closed ? 0.5 * stretch : 2.4
  return (
    <span
      aria-hidden
      data-slot="loop-edge"
      style={{ transform: `translateX(calc(var(--bar) * ${side * bars} - 50%))` }}
      className="absolute -inset-y-3 left-1/2 w-0.5 rounded-full bg-signal transition-transform duration-(--duration-glide) ease-glide"
    >
      <span className="absolute -top-1 left-1/2 size-3 -translate-x-1/2 rounded-[0.1875rem] bg-signal" />
    </span>
  )
}
