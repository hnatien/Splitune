import { PauseIcon, PlayIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { SONG_S, STEMS, type Stem } from './band'
import { GLIDE_MS, glide, reducedNow, useSeen } from './motion'
import { type Levels, prepareSounds, useBandPlayer } from './player'
import {
  APART,
  between,
  type Lanes,
  lanesFor,
  type Preset,
  type Slices,
  slicesOf,
  stemPath,
  wholePath,
} from './split-picture'

// Home's first picture and the page's one long movement (27 §3.1): a line crosses a song, ahead of
// it one waveform, behind it five instruments; then the visitor's part steps forward. It runs once,
// silently, when the picture is on screen, takes under five seconds and rests on the answer. From
// then on it is an instrument: a lane chooses the part, the presets are the app's own mixes, and
// Play sounds the riff the waveforms were measured from. Any of them ends the movement at once.
//
// The strokes are written straight to the paths, a frame at a time and only while something moves.
// The names travel with their lanes by a transform. Reduced motion starts at the end.

const NAMES: Record<Stem, () => string> = {
  vocals: () => m['instrument.vocals'](),
  guitar: () => m['instrument.guitar'](),
  bass: () => m['instrument.bass'](),
  keys: () => m['instrument.piano'](),
  drums: () => m['instrument.drums'](),
}

const INK: Record<Stem, string> = {
  vocals: 'stroke-stem-vocals',
  guitar: 'stroke-stem-guitar',
  bass: 'stroke-stem-bass',
  keys: 'stroke-stem-keys',
  drums: 'stroke-stem-drums',
}

/** The song whole for a moment, the crossing, the five at rest, then the step forward. */
const HOLD_MS = 700
const CROSS_MS = 2900
const REST_MS = 350

/** The app's own balance (12 §7): your part 6 dB up and the others 6 dB down, or yours muted. */
function levelsFor(part: Stem, preset: Preset): Levels {
  const level = (stem: Stem) =>
    preset === 'original'
      ? 0.8
      : preset === 'minus-one'
        ? stem === part
          ? 0
          : 0.8
        : stem === part
          ? 1.3
          : 0.33
  return Object.fromEntries(STEMS.map((stem) => [stem, level(stem)])) as Record<Stem, number>
}

/**
 * The waveform at each width, its strokes always about as far apart: the four bars closely on a
 * desktop, the four more loosely on a tablet, and the first two on a phone, which then plays those.
 */
const SIZES = [
  { slices: slicesOf(1), shownAt: 'max-lg:hidden' },
  { slices: slicesOf(2), shownAt: 'max-sm:hidden lg:hidden' },
  { slices: slicesOf(2, 0.5), shownAt: 'sm:hidden' },
]
const isShown = (svg: Element) => getComputedStyle(svg).display !== 'none'
const EVEN = lanesFor(null, 'original')
const FIRST: Part = 'guitar'
type Part = Stem

function Waves({ slices, className }: { slices: Slices; className: string }) {
  return (
    <svg
      aria-hidden
      data-slot="split-waves"
      viewBox={`0 0 ${slices.count} 100`}
      preserveAspectRatio="none"
      className={cn(
        'absolute inset-0 size-full overflow-visible fill-none stroke-[3px] [&_path]:[stroke-linecap:round]',
        className,
      )}
    >
      <path
        data-stem="mix"
        d={wholePath(slices, 0)}
        vectorEffect="non-scaling-stroke"
        className="stroke-stem-mix"
      />
      {STEMS.map((stem) => (
        <path key={stem} data-stem={stem} vectorEffect="non-scaling-stroke" className={INK[stem]} />
      ))}
    </svg>
  )
}

/** Writes one moment of the picture: the line at `line`, and the lanes it is parting into. */
function paint(host: HTMLElement, line: number, lanes: Lanes) {
  for (const [i, svg] of host.querySelectorAll('[data-slot=split-waves]').entries()) {
    const slices = SIZES[i]?.slices
    if (!slices || !isShown(svg)) continue
    svg.querySelector('[data-stem=mix]')?.setAttribute('d', wholePath(slices, line))
    for (const stem of STEMS) {
      const path = svg.querySelector<SVGPathElement>(`[data-stem=${stem}]`)
      path?.setAttribute('d', stemPath(slices, stem, line, lanes[stem]))
      path?.style.setProperty('opacity', lanes[stem].opacity.toFixed(3))
    }
  }
}

function place(line: HTMLElement | null, share: number | undefined) {
  if (!line) return
  line.style.opacity = share === undefined ? '0' : '1'
  if (share !== undefined) line.style.transform = `translateX(${(share * 100).toFixed(3)}%)`
}

export function SongSplit() {
  const group = useId()
  const host = useRef<HTMLDivElement>(null)
  const waves = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLSpanElement>(null)
  const seen = useSeen(host, 0.35)
  const [names, setNames] = useState(false)
  const [part, setPart] = useState<Part | null>(null)
  const [preset, setPreset] = useState<Preset>('part-loud')
  const player = useBandPlayer()
  /** Where the picture is: the line, and the lanes as last drawn. */
  const now = useRef({ line: 0, lanes: EVEN })

  const settled = part !== null

  /** To the end of the movement, at once. */
  const settle = useCallback((chosen: Part = FIRST) => {
    setNames(true)
    setPart((old) => old ?? chosen)
  }, [])

  // The crossing.
  useEffect(() => {
    if (settled) return
    if (reducedNow()) {
      settle()
      return
    }
    if (!seen) return
    let frame = 0
    let start: number | undefined
    const tick = (time: number) => {
      start ??= time
      const elapsed = time - start - HOLD_MS
      const crossed = Math.min(1, Math.max(0, elapsed / CROSS_MS))
      // The pace is even, but for a soft start and a softer stop.
      const eased = crossed < 0.5 ? 2 * crossed ** 2 : 1 - 2 * (1 - crossed) ** 2
      const at = (0.45 * crossed + 0.55 * eased) * APART
      if (elapsed > 0) {
        setNames(true)
        now.current.line = at
        if (waves.current) paint(waves.current, at, now.current.lanes)
        place(line.current, at <= 1 ? at : undefined)
      }
      if (elapsed < CROSS_MS + REST_MS) frame = requestAnimationFrame(tick)
      else setPart(FIRST)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [seen, settled, settle])

  // Scrolled away from part-way, it is finished by the time it is seen again.
  useEffect(() => {
    if (!seen && names) settle()
  }, [seen, names, settle])

  // The lanes make room for the chosen part, from wherever they are.
  useEffect(() => {
    if (!settled) return
    const from = { line: now.current.line, lanes: now.current.lanes }
    const to = lanesFor(part, preset)
    const still = reducedNow()
    let frame = 0
    let start: number | undefined
    const draw = (share: number) => {
      now.current = {
        line: from.line + (APART - from.line) * share,
        lanes: share === 1 ? to : between(from.lanes, to, share),
      }
      if (waves.current) paint(waves.current, now.current.line, now.current.lanes)
    }
    const tick = (time: number) => {
      start ??= time
      const elapsed = time - start
      draw(glide(elapsed))
      if (elapsed < GLIDE_MS) frame = requestAnimationFrame(tick)
    }
    place(line.current, undefined)
    if (still) draw(1)
    else frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [part, preset, settled])

  // A new width can show the other set of slices: draw it where the picture is.
  useEffect(() => {
    const element = waves.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => paint(element, now.current.line, now.current.lanes))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // While it sounds, the line is the playhead.
  const { state, stop, place: heard } = player
  const take = useRef(SONG_S)
  useEffect(() => {
    if (state !== 'playing') return
    let frame = 0
    const tick = () => {
      const at = heard()
      place(line.current, at && at.at / take.current)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      place(line.current, undefined)
    }
  }, [state, heard])

  // Nothing sounds where its Pause cannot be seen.
  useEffect(() => {
    if (!seen) stop()
  }, [seen, stop])

  const yours = part ?? FIRST
  const lanes = lanesFor(part, preset)

  const choose = (next: Part) => {
    settle(next)
    setPart(next)
    const mix = preset === 'original' ? 'part-loud' : preset
    setPreset(mix)
    player.mix(levelsFor(next, mix))
  }
  const listen = (next: Preset) => {
    settle()
    setPreset(next)
    player.mix(levelsFor(yours, next))
  }
  const toggle = () => {
    settle()
    if (state !== 'idle') stop()
    else {
      const svgs = waves.current?.querySelectorAll('[data-slot=split-waves]') ?? []
      take.current = SONG_S * (SIZES[[...svgs].findIndex(isShown)]?.slices.shown ?? 1)
      player.play({
        from: 0,
        to: take.current,
        levels: levelsFor(yours, preset),
        speed: () => 1,
      })
    }
  }
  const ready = () => void prepareSounds().catch(() => undefined)

  const gloss = {
    'part-loud': m['practice.preset_gloss_part_loud']({ part: NAMES[yours]() }),
    'minus-one': m['practice.preset_gloss_minus_one'](),
    original: m['practice.preset_gloss_original'](),
  }[preset]

  return (
    <div ref={host} data-slot="song-split" data-settled={settled || undefined}>
      <fieldset
        onFocus={() => settle()}
        className="@container-size relative h-[clamp(19rem,40svh,26rem)] sm:h-[clamp(20rem,44svh,26rem)] sm:[@media(max-height:52rem)]:h-[clamp(17.5rem,42svh,22rem)] min-w-0"
      >
        <legend className="sr-only">{m['home.parts_choose']()}</legend>
        <span
          aria-hidden
          className={cn(
            'absolute top-1/2 left-0 -translate-y-1/2 text-label transition-opacity duration-(--duration-slow) ease-standard sm:text-title',
            names && 'opacity-0',
          )}
        >
          {m['home.split_song']()}
        </span>
        <div
          ref={waves}
          className="pointer-events-none absolute inset-y-0 right-0 left-18 max-sm:-right-5 sm:left-32"
        >
          {SIZES.map(({ slices, shownAt }) => (
            <Waves key={shownAt} slices={slices} className={shownAt} />
          ))}
          {/* The line rides the right edge of a box that starts a width to the left, so at the end of
              the song the box lies over the picture and never widens the page. */}
          <span
            ref={line}
            aria-hidden
            data-slot="split-line"
            className="absolute inset-y-0 right-full w-full opacity-0"
          >
            <span className="absolute inset-y-0 -right-px w-0.5 rounded-full bg-signal" />
          </span>
        </div>
        {STEMS.map((stem, i) => {
          const chosen = stem === part
          return (
            <label
              key={stem}
              style={
                {
                  '--y': lanes[stem].y,
                  transitionDelay: settled ? undefined : `calc(var(--stagger) * ${i * 2})`,
                } as React.CSSProperties
              }
              className={cn(
                'group/lane absolute inset-x-0 top-0 flex h-[13.5cqh] translate-y-[calc(var(--y)*1cqh-50%)] cursor-pointer items-center transition-[translate,opacity] duration-(--duration-glide) ease-glide',
                !names && 'opacity-0',
              )}
            >
              <input
                type="radio"
                name={group}
                value={stem}
                checked={chosen}
                onChange={() => choose(stem)}
                className="peer sr-only"
              />
              <span
                className={cn(
                  '-mx-2 flex flex-col rounded-media px-2 py-1 text-label transition-colors duration-(--duration-fast) group-hover/lane:text-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring sm:text-title',
                  chosen ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                {NAMES[stem]()}
                {chosen && (
                  <span className="text-caption font-normal text-muted-foreground max-sm:sr-only">
                    {m['mixer.your_part']()}
                  </span>
                )}
              </span>
            </label>
          )
        })}
      </fieldset>
      <div className="mt-8 flex flex-wrap items-center gap-y-4 sm:mt-10 sm:[@media(max-height:52rem)]:mt-6">
        <Button
          variant="outline"
          onClick={toggle}
          onPointerEnter={ready}
          onFocus={ready}
          className="mr-4 -ml-(--pad) min-w-26 sm:mr-[calc(1.75rem-var(--pad))]"
        >
          {state === 'idle' ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
          {state === 'idle' ? m['practice.play']() : m['practice.pause']()}
        </Button>
        <ToggleGroup
          indicator
          aria-label={m['home.split_mix']()}
          value={[preset]}
          onValueChange={(next) => next[0] && listen(next[0] as Preset)}
        >
          <ToggleGroupItem value="original">{m['mixer.preset_original']()}</ToggleGroupItem>
          <ToggleGroupItem value="part-loud">{m['mixer.preset_part_loud_short']()}</ToggleGroupItem>
          <ToggleGroupItem value="minus-one">{m['mixer.preset_minus_one']()}</ToggleGroupItem>
        </ToggleGroup>
        <p aria-live="polite" className="text-body text-muted-foreground max-sm:basis-full sm:ml-5">
          {gloss}
        </p>
        <p className="text-body-sm text-faint-foreground max-lg:hidden lg:ml-auto">
          {m['home.split_note']()}
        </p>
      </div>
    </div>
  )
}
