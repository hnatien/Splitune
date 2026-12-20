import {
  DRUM_LANES,
  DrumGrid,
  type DrumGridTheme,
  type DrumLane,
  FretboardDiagram,
  type FretPosition,
  type FretWindow,
  fitReadPx,
  GuitarRoll,
  groupAfter,
  KeyboardDiagram,
  keyboardKeys,
  labelPx,
  MelodyRoll,
  type MelodyRollTheme,
  noteGroups,
  PianoRoll,
  STRUM_S,
  soundingNotes,
} from '@splitune/notation'
import { readColor } from '@splitune/ui-tokens'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  readGuitarRollTheme,
  readPianoRollTheme,
  readScoreTheme,
  useTokens,
} from '../practice/score-theme'
import type { Part } from './benchmarks-data'
import { useDemoClock, useFrame } from './demo-clock'
import {
  BAR_S,
  BASS_NOTES,
  barAt,
  barStart,
  DRUM_HITS,
  GUITAR_NOTES,
  LOOP,
  PIANO_NOTES,
  PIANO_RANGE,
  TIMELINE,
  TUNING,
  VOCAL_KEY,
  VOCAL_NOTES,
  VOCAL_PHRASES,
} from './riff'

// The example riff in practice's own Notes views, run by the page's clock instead of the audio:
// guitar and bass as lanes moving onto a neck, piano as notes falling onto a keyboard, drums as
// the grid with a lane per drum, vocals as the melody roll with its phrases. They are
// the components the practice screen draws with (so the landing page shows the product, not a
// drawing of it), sized by the box they are given and coloured from the tokens in effect. Each is
// one picture with one text alternative; nothing in it takes the pointer. Loaded on its own, so
// the canvases stay out of the page's first load.

export type LivePartName = 'guitar' | 'bass' | 'piano'

/** A picture's box: its element (for the tokens in effect there) and its size. */
function useBox() {
  const host = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<HTMLElement | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const element = host.current
    if (!element) return
    setBox(element)
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry?.contentRect.width ?? 0, height: entry?.contentRect.height ?? 0 }),
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { host, box, ...size }
}

// The neck shows the first three frets, which hold the whole riff (riff.ts), not the five or more
// the practice screen frames: in a picture this small that keeps the fret digits in the finger
// dots at 11 px or more (26 §6.2). Its width is a share of the picture's, and never narrower than
// those digits need on a phone.
const WINDOW: FretWindow = { lo: 1, hi: 3 }
const NECK = { share: 0.34, min: 196, max: 400 }
// A picture narrower than this has room for half a bar of lanes beside the neck, not a whole one.
const PHONE_PX = 520
// A fret digit's share of the gap between two eighths, so neighbouring chips keep apart.
const EIGHTH_FIT = 0.6
const readGuitar = (element: HTMLElement) => readGuitarRollTheme(element, false)
const readBass = (element: HTMLElement) => readGuitarRollTheme(element, true)

// Landing acknowledgements: at most three a second (26 §10 flash safety).
const FLASH_GAP_S = 1 / 3

interface Neck {
  sounding: FretPosition[]
  next: FretPosition[]
  landing: number
  jumped: boolean
}

function LiveFrets({ bass, label }: { bass: boolean; label: string }) {
  const { now, reduced } = useDemoClock()
  const { host, box, width, height } = useBox()
  const theme = useTokens(box, bass ? readBass : readGuitar)
  const notes = bass ? BASS_NOTES : GUITAR_NOTES
  const names = bass ? TUNING.bass : TUNING.guitar
  const groups = useMemo(() => noteGroups(notes), [notes])
  const longest = useMemo(() => notes.reduce((max, n) => Math.max(max, n.t1 - n.t0), 0), [notes])

  // What the neck shows, from the clock once a frame; state changes only when it does.
  const [neck, setNeck] = useState<Neck>(() => ({
    sounding: [],
    next: [],
    landing: 0,
    jumped: false,
  }))
  const seen = useRef({
    key: '',
    last: Number.NaN,
    landing: 0,
    landedAt: Number.NEGATIVE_INFINITY,
    group: Number.NEGATIVE_INFINITY,
  })
  useFrame(host, () => {
    const t = now()
    const memo = seen.current
    const jumped = Number.isFinite(memo.last) && Math.abs(t - memo.last) > 0.25
    memo.last = t
    const ringing = soundingNotes(notes, t, longest)
    const coming = groupAfter(groups, t, LOOP)
    const newest = ringing.reduce((max, n) => Math.max(max, n.t0), Number.NEGATIVE_INFINITY)
    if (Math.abs(newest - memo.group) > 0.05) {
      memo.group = newest
      const spaced = Math.abs(newest - memo.landedAt) >= FLASH_GAP_S
      if (Number.isFinite(newest) && t - newest < 0.1 && spaced) {
        memo.landing++
        memo.landedAt = newest
      }
    }
    const sounding = ringing.map((n) => ({
      string: n.string,
      fret: n.fret,
      landed: n.t0 > newest - STRUM_S,
    }))
    const next = (coming?.notes ?? []).map((n) => ({ string: n.string, fret: n.fret }))
    const key = [
      sounding.map((p) => `${p.string}:${p.fret}`).join(),
      next.map((p) => `${p.string}:${p.fret}`).join(),
      memo.landing,
    ].join('|')
    if (key === memo.key) return
    memo.key = key
    setNeck({ sounding, next, landing: memo.landing, jumped })
  })

  const neckWidth = Math.round(Math.min(NECK.max, Math.max(NECK.min, width * NECK.share)))
  // Seconds across the lanes, and under reduced motion the page they turn by.
  const span = width < PHONE_PX ? BAR_S / 2 : BAR_S
  // Fret digits at the reading size unless the picture is too short for it, or its lanes too
  // narrow: on a phone a chip wider than the gap between two eighths runs into the next one.
  const eighthPx = (Math.max(0, width - neckWidth) / span) * (BAR_S / 8)
  const fit = Math.max(12, Math.min(fitReadPx(height, names.length), eighthPx * EIGHTH_FIT))
  const sized = theme && {
    ...theme,
    tabPx: Math.min(theme.tabPx, fit),
    barNumberPx: Math.min(theme.barNumberPx, labelPx(Math.min(theme.tabPx, fit))),
  }
  return (
    <div ref={host} role="img" aria-label={label} className="flex min-h-0 w-full flex-1">
      <div aria-hidden className="contents">
        {sized && height > 0 && (
          <FretboardDiagram
            className="shrink-0"
            names={names}
            window={WINDOW}
            width={neckWidth}
            height={height}
            readPx={sized.tabPx}
            numberPx={sized.barNumberPx}
            sounding={neck.sounding}
            next={neck.next}
            instant={neck.jumped}
            landing={reduced ? undefined : neck.landing}
            accent={bass ? 'var(--fret-bass)' : 'var(--fret-guitar)'}
            label={label}
          />
        )}
        {sized && (
          <GuitarRoll
            className="min-h-0 min-w-0 flex-1 mask-r-from-80%"
            notes={notes}
            strings={names.length}
            clock={now}
            span={span}
            bars={TIMELINE.bars}
            beats={TIMELINE.beats}
            chords={TIMELINE.chords}
            markers={[]}
            loop={LOOP}
            page={reduced ? (t) => Math.floor(t / span + 1e-6) * span : undefined}
            showUncertainty
            theme={sized}
          />
        )}
      </div>
    </div>
  )
}

// The keyboard's height in px, a share of its width, and never more than a share of the picture.
const KEYS_PX = { min: 52, max: 104, share: 0.12, ofHeight: 0.36 }
// White keys between 1.2 and 4.8 times as long as they are wide.
const KEY_LENGTH = { min: 12, max: 48 }
// The falling notes look two bars ahead, past the loop's end, where the loop's start comes round
// again. So the roll gets the loop three times over on its own timeline and plays the middle
// copy: what is coming is always the loop, and the turn back to bar 5 moves nothing.
const LOOP_S = LOOP.t1 - LOOP.t0
const TURNS = [0, 1, 2]
const inLoop = (t: number) => t >= LOOP.t0 - 1e-6 && t < LOOP.t1 - 1e-6
const ROLL = {
  notes: TURNS.flatMap((turn) =>
    PIANO_NOTES.filter((n) => inLoop(n.t0)).map((n) => ({
      ...n,
      id: `${n.id}.${turn}`,
      t0: n.t0 + turn * LOOP_S,
      t1: n.t1 + turn * LOOP_S,
    })),
  ),
  bars: TURNS.flatMap((turn) =>
    TIMELINE.bars.filter((b) => inLoop(b.t)).map((b) => ({ ...b, t: b.t + turn * LOOP_S })),
  ),
  beats: TURNS.flatMap((turn) => TIMELINE.beats.filter(inLoop).map((t) => t + turn * LOOP_S)),
}
const PIANO_LONGEST = ROLL.notes.reduce((max, n) => Math.max(max, n.t1 - n.t0), 0)
const KEY_UNITS = keyboardKeys(PIANO_RANGE.from, PIANO_RANGE.to).width + 1

function LiveKeys({ label }: { label: string }) {
  const { now, reduced } = useDemoClock()
  const { host, box, width, height } = useBox()
  const theme = useTokens(box, readPianoRollTheme)
  const clock = useCallback(() => now() + LOOP_S, [now])

  const [hands, setHands] = useState<{ left: number[]; right: number[] }>({ left: [], right: [] })
  const seen = useRef('')
  useFrame(host, () => {
    const ringing = soundingNotes(ROLL.notes, clock(), PIANO_LONGEST)
    const key = ringing.map((n) => n.id).join()
    if (key === seen.current) return
    seen.current = key
    const pitches = (hand: 'left' | 'right') =>
      ringing
        .filter((n) => n.hand === hand)
        .map((n) => n.pitch)
        .sort((a, b) => a - b)
    setHands({ left: pitches('left'), right: pitches('right') })
  })

  const keysPx = Math.min(
    KEYS_PX.max,
    Math.max(KEYS_PX.min, width * KEYS_PX.share),
    height * KEYS_PX.ofHeight,
  )
  const keyLength =
    width > 0
      ? Math.min(KEY_LENGTH.max, Math.max(KEY_LENGTH.min, (keysPx * KEY_UNITS) / width))
      : KEY_LENGTH.max
  return (
    <div ref={host} role="img" aria-label={label} className="flex min-h-0 w-full flex-1 flex-col">
      <div aria-hidden className="contents">
        {theme && (
          <PianoRoll
            className="min-h-0 w-full flex-1 mask-t-from-75%"
            notes={ROLL.notes}
            from={PIANO_RANGE.from}
            to={PIANO_RANGE.to}
            clock={clock}
            span={2 * BAR_S}
            bars={ROLL.bars}
            beats={ROLL.beats}
            loop={null}
            page={reduced ? (t) => barStart(barAt(t)) : undefined}
            showUncertainty
            theme={theme}
            label={label}
          />
        )}
        <KeyboardDiagram
          className="h-auto w-full shrink-0"
          from={PIANO_RANGE.from}
          to={PIANO_RANGE.to}
          left={hands.left}
          right={hands.right}
          marks
          label={label}
          middleC="C4"
          height={keyLength}
        />
      </div>
    </div>
  )
}

// Two bars in view, as in practice's Melody view; under reduced motion they turn a bar at a time,
// as the falling notes do.
const TWO_BARS = 2 * BAR_S
// The drum grid sizes a hit by the seconds in view, so its picture shows a bar (on a phone, a
// little over half of one), not practice's two: the hits stay big enough to read a dashed tom by.
// Under reduced motion it shows the end of the bar, where bar 8's fill is.
const DRUM_SPAN = { wide: BAR_S, phone: 0.6 * BAR_S }
const byBar = (t: number) => barStart(barAt(t))

const DRUM_LABEL: Record<DrumLane, () => string> = {
  cymbals: () => m['practice.drum_cymbals'](),
  hihat: () => m['practice.drum_hihat'](),
  toms: () => m['practice.drum_toms'](),
  snare: () => m['practice.drum_snare'](),
  kick: () => m['practice.drum_kick'](),
}

// As practice's Grid view reads them (drum-notes.tsx).
function readDrumTheme(element: HTMLElement): DrumGridTheme {
  const style = getComputedStyle(element)
  return {
    family: style.fontFamily,
    barNumberPx: Number.parseFloat(style.fontSize) || 14,
    ink: readColor('--ink', element),
    paper: readColor('--paper', element),
    staff: readColor('--staff', element),
    playhead: readColor('--score-playhead', element),
    loopFill: readColor('--score-loop-fill', element),
    loopEdge: readColor('--score-loop-edge', element),
    barLabel: readColor('--faint-foreground', element),
    medium: readColor('--conf-medium-edge', element),
    low: readColor('--conf-low', element),
  }
}

// The grid draws its own timeline straight on, so it gets the loop three times over and plays the
// middle copy, as the falling notes do: past bar 8 comes bar 5 again, named 5, and the clock's
// turn back moves nothing.
const DRUM_ROLL = TURNS.flatMap((turn) =>
  DRUM_HITS.filter((h) => inLoop(h.t0)).map((h) => ({
    ...h,
    id: `${h.id}.${turn}`,
    t0: h.t0 + turn * LOOP_S,
  })),
)

function LiveDrums({ label }: { label: string }) {
  const { now, reduced } = useDemoClock()
  const { host, box, width } = useBox()
  const theme = useTokens(box, readDrumTheme)
  const clock = useCallback(() => now() + LOOP_S, [now])
  const span = width < PHONE_PX ? DRUM_SPAN.phone : DRUM_SPAN.wide
  return (
    <div ref={host} role="img" aria-label={label} className="flex min-h-0 w-full flex-1 gap-3">
      <ul
        aria-hidden
        className="flex shrink-0 flex-col text-read-label"
        style={{ paddingTop: (theme?.barNumberPx ?? 14) + 6 }}
      >
        {DRUM_LANES.map((lane) => (
          <li key={lane} className="flex flex-1 items-center justify-end">
            {DRUM_LABEL[lane]()}
          </li>
        ))}
      </ul>
      {/* The grid is a picture of its own in practice; here it is part of this one. */}
      <div aria-hidden className="contents">
        {theme && (
          <DrumGrid
            className="min-h-0 min-w-0 flex-1"
            hits={DRUM_ROLL}
            clock={clock}
            span={span}
            bars={ROLL.bars}
            beats={ROLL.beats}
            loop={null}
            page={reduced ? (t) => byBar(t) + BAR_S - span : undefined}
            showUncertainty
            theme={theme}
            label={label}
          />
        )}
      </div>
    </div>
  )
}

// As practice's Melody view reads them (vocal-melody.tsx).
function readMelodyTheme(element: HTMLElement): MelodyRollTheme {
  const score = readScoreTheme(element)
  return {
    family: score.family,
    readPx: score.tabPx,
    barNumberPx: score.barNumberPx,
    paper: readColor('--paper', element),
    ink: score.ink.high,
    staff: score.staff,
    playhead: readColor('--score-playhead', element),
    loopFill: readColor('--score-loop-fill', element),
    loopEdge: readColor('--score-loop-edge', element),
    barCurrent: readColor('--bar-current', element),
    medium: score.ink.medium,
    low: score.ink.low,
    accent: readColor('--melody-vocals', element),
  }
}

function LiveMelody({ label }: { label: string }) {
  const { now, reduced } = useDemoClock()
  const { host, box } = useBox()
  const theme = useTokens(box, readMelodyTheme)
  return (
    <div ref={host} role="img" aria-label={label} className="flex min-h-0 w-full flex-1">
      {theme && (
        <MelodyRoll
          className="min-h-0 min-w-0 flex-1"
          notes={VOCAL_NOTES}
          phrases={VOCAL_PHRASES}
          clock={now}
          span={TWO_BARS}
          bars={TIMELINE.bars}
          beats={TIMELINE.beats}
          chords={TIMELINE.chords}
          loop={LOOP}
          page={reduced ? byBar : undefined}
          scale={VOCAL_KEY.scale}
          pitchNames={VOCAL_KEY.names}
          labels="names"
          window="follow"
          showUncertainty
          theme={theme}
        />
      )}
    </div>
  )
}

const ALT: Record<Part, () => string> = {
  guitar: () => m['home.part_alt_guitar'](),
  bass: () => m['home.part_alt_bass'](),
  piano: () => m['home.part_alt_piano'](),
  drums: () => m['instruments.part_alt_drums'](),
  vocals: () => m['instruments.part_alt_vocals'](),
}

/** A part of the example riff, playing: fills the box it is given. */
export default function LivePart({ part, className }: { part: Part; className?: string }) {
  return (
    <div
      data-density="practice"
      data-distance="desk"
      data-slot="live-part"
      data-part={part}
      className={cn(
        'flex min-h-0 min-w-0 overflow-hidden bg-paper font-reading text-read-bar-number text-ink',
        className,
      )}
    >
      {part === 'piano' ? (
        <LiveKeys key="piano" label={ALT.piano()} />
      ) : part === 'drums' ? (
        <LiveDrums key="drums" label={ALT.drums()} />
      ) : part === 'vocals' ? (
        <LiveMelody key="vocals" label={ALT.vocals()} />
      ) : (
        <LiveFrets key={part} bass={part === 'bass'} label={ALT[part]()} />
      )}
    </div>
  )
}
