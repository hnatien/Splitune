import { PauseIcon, PlayIcon, Volume2Icon, VolumeXIcon } from 'lucide-react'
import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { useDemoClock, useFrame } from './demo-clock'
import {
  A0,
  blackFaces,
  blackOutline,
  blackReflection,
  blackShadow,
  C8,
  CASE,
  KEYS,
  keyOf,
  lane,
  type PianoKey,
  paintOrder,
  ROWS,
  VIEW,
  whiteFace,
  whiteReflection,
  whiteTop,
} from './piano-geometry'
import { createPianoVoice, type PianoVoice } from './piano-voice'
import { BAR_S, barAt, barStart, LOOP, PIANO_NOTES } from './riff'

// The picture at the foot of Home's hero (27 §3.1): a grand piano's keyboard from the player's
// seat, across the whole page, that plays the example riff. It is drawn, not photographed: 88 keys, the felt behind them, the lacquer fallboard with the keys mirrored in it
// and the rail in front, projected into one SVG (piano-geometry.ts) and lit from above on a black
// stage. The server renders it at rest, so it is there before any script runs.
//
// The page's clock (demo-clock.tsx) plays the riff's piano part: its notes fall down the fallboard
// in the two hands' colours and the keys they land on go down. A key is a lever on a pivot behind
// the fallboard, so a held key's front drops furthest: a white key behind the rail, a black key
// down between the white keys until only its cap shows. Keys go down fast and come back slower,
// written straight to the paths once a frame; nothing re-renders.
//
// It sounds (piano-voice.ts) only once the visitor has switched the sound on, and the switch and
// the pause sit beside it (WCAG 1.4.2, 2.2.2). To assistive tech it is one image.

const WHITES = paintOrder(KEYS.filter((key) => !key.black))
const BLACKS = paintOrder(KEYS.filter((key) => key.black))

const LOOP_S = LOOP.t1 - LOOP.t0
/** The riff's piano part inside the loop, with where each note falls. */
const RIFF = PIANO_NOTES.filter((note) => note.t0 >= LOOP.t0 - 1e-6 && note.t0 < LOOP.t1 - 1e-6)
  .map((note) => ({ note, key: keyOf(note.pitch) }))
  .flatMap(({ note, key }) => (key ? [{ ...note, span: lane(key) }] : []))
/** How fast a note falls, in picture units a second: a bar and a quarter is in view. */
const FALL = 76
/** How far ahead of its beat a riff note is handed to the audio clock, in seconds. */
const AHEAD_S = 0.14

/** Seconds for a key to go most of the way down, and back up. */
const DOWN_S = 0.02
const UP_S = 0.055

/** The hands, as the riff's colours are numbered on a key. */
const HAND = ['', 'left', 'right'] as const

type Part = 'top' | 'face' | 'dim' | 'tint' | 'front' | 'side' | 'sheen'
type Parts = Partial<Record<Part, SVGPathElement>>

function paint(parts: Parts, key: PianoKey, held: number, tinted: boolean) {
  if (key.black) {
    const faces = blackFaces(key, held)
    parts.top?.setAttribute('d', faces.top)
    parts.front?.setAttribute('d', faces.front)
    parts.side?.setAttribute('d', faces.side)
    parts.sheen?.setAttribute('d', faces.sheen)
    parts.tint?.setAttribute('d', faces.top)
  } else {
    const top = whiteTop(key, held)
    parts.top?.setAttribute('d', top)
    parts.dim?.setAttribute('d', top)
    parts.tint?.setAttribute('d', top)
    parts.face?.setAttribute('d', whiteFace(key, held))
    // A held key sits in the shadow of its neighbours.
    parts.dim?.style.setProperty('opacity', (held * 0.24).toFixed(3))
  }
  parts.tint?.style.setProperty('opacity', tinted ? held.toFixed(3) : '0')
}

function Stops({ stops }: { stops: [offset: number, className: string, opacity?: number][] }) {
  return stops.map(([offset, className, opacity]) => (
    <stop key={offset} offset={offset} className={className} stopOpacity={opacity} />
  ))
}

/** The gradients: how the light falls on each material, in picture units from top to bottom. */
function Materials() {
  const down = (id: string, from: number, to: number, stops: React.ReactNode) => (
    <linearGradient key={id} id={id} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={from} y2={to}>
      {stops}
    </linearGradient>
  )
  return (
    <defs>
      {down(
        'piano-lacquer',
        0,
        ROWS.land,
        <Stops
          stops={[
            [0, '[stop-color:var(--stage)]'],
            [0.4, '[stop-color:var(--stage)]'],
            [0.62, '[stop-color:var(--gray-3)]'],
            [0.74, '[stop-color:var(--gray-1)]'],
            [1, '[stop-color:var(--gray-3)]'],
          ]}
        />,
      )}
      {down(
        'piano-mirror',
        ROWS.land * 0.52,
        ROWS.land,
        <Stops
          stops={[
            [0, '[stop-color:var(--stage)]', 1],
            [1, '[stop-color:var(--stage)]', 0.35],
          ]}
        />,
      )}
      {down(
        'piano-veil',
        0,
        ROWS.land * 0.62,
        <Stops
          stops={[
            [0, '[stop-color:var(--stage)]', 1],
            [0.45, '[stop-color:var(--stage)]', 1],
            [1, '[stop-color:var(--stage)]', 0],
          ]}
        />,
      )}
      {down(
        'piano-felt',
        ROWS.land,
        ROWS.back + 4,
        <Stops
          stops={[
            [0, '[stop-color:var(--piano-felt)]'],
            [0.7, '[stop-color:var(--piano-felt)]'],
            [1, '[stop-color:var(--stage)]'],
          ]}
        />,
      )}
      {down(
        'piano-ivory',
        ROWS.back,
        ROWS.front,
        <Stops
          stops={[
            [0, '[stop-color:var(--gray-8)]'],
            [0.1, '[stop-color:var(--gray-10)]'],
            [0.5, '[stop-color:var(--gray-11)]'],
            [0.82, '[stop-color:var(--key-white)]'],
            [1, '[stop-color:var(--gray-12)]'],
          ]}
        />,
      )}
      {down(
        'piano-face',
        ROWS.front,
        ROWS.slip,
        <Stops
          stops={[
            [0, '[stop-color:var(--gray-11)]'],
            [0.12, '[stop-color:var(--gray-10)]'],
            [1, '[stop-color:var(--gray-8)]'],
          ]}
        />,
      )}
      {down(
        'piano-ebony',
        ROWS.back - 20,
        ROWS.front - 60,
        <Stops
          stops={[
            [0, '[stop-color:var(--stage)]'],
            [0.55, '[stop-color:var(--gray-2)]'],
            [1, '[stop-color:var(--gray-4)]'],
          ]}
        />,
      )}
      {down(
        'piano-ebony-front',
        ROWS.front - 75,
        ROWS.front - 48,
        <Stops
          stops={[
            [0, '[stop-color:var(--gray-5)]'],
            [0.2, '[stop-color:var(--gray-3)]'],
            [1, '[stop-color:var(--gray-1)]'],
          ]}
        />,
      )}
      {down(
        'piano-slip',
        ROWS.slip,
        VIEW.height,
        <Stops
          stops={[
            [0, '[stop-color:var(--gray-5)]'],
            [0.18, '[stop-color:var(--gray-2)]'],
            [1, '[stop-color:var(--stage)]'],
          ]}
        />,
      )}
      {(['left', 'right'] as const).map((hand) =>
        down(
          `piano-tint-${hand}`,
          ROWS.back,
          ROWS.front,
          <Stops
            stops={[
              [
                0,
                hand === 'left' ? '[stop-color:var(--key-left)]' : '[stop-color:var(--key-right)]',
                0.85,
              ],
              [
                1,
                hand === 'left' ? '[stop-color:var(--key-left)]' : '[stop-color:var(--key-right)]',
                0.3,
              ],
            ]}
          />,
        ),
      )}
      <clipPath id="piano-fall">
        <rect x={0} y={0} width={VIEW.width} height={ROWS.land} />
      </clipPath>
      {BLACKS.map((key) => (
        <clipPath key={key.midi} id={`piano-black-${key.midi}`}>
          <path d={blackOutline(key)} />
        </clipPath>
      ))}
    </defs>
  )
}

/** The instrument at rest. Its moving paths are found by their data-part and rewritten in place. */
function Instrument() {
  return (
    <>
      <Materials />
      <path d={CASE.fallboard} fill="url(#piano-lacquer)" />
      <g className="opacity-50">
        {WHITES.map((key) => (
          <path key={key.midi} d={whiteReflection(key)} className="fill-key-white" />
        ))}
        {BLACKS.map((key) => (
          <path key={key.midi} d={blackReflection(key)} className="fill-stage" />
        ))}
      </g>
      <rect
        x={0}
        y={ROWS.land * 0.52}
        width={VIEW.width}
        height={ROWS.land * 0.48}
        fill="url(#piano-mirror)"
      />
      <g clipPath="url(#piano-fall)">
        {RIFF.map((note) => (
          <rect
            key={note.id}
            data-note={note.id}
            x={note.span[0]}
            y={-VIEW.height}
            width={note.span[1]}
            height={Math.max(8, (note.t1 - note.t0) * FALL)}
            rx={5}
            strokeWidth={2}
            strokeDasharray={note.band === 'high' ? undefined : '5 4'}
            className={cn(
              note.hand === 'left' ? 'fill-key-left' : 'fill-key-right',
              // An unsure note is an outline, as the app's Notes view draws it.
              note.band !== 'high' &&
                (note.hand === 'left'
                  ? 'fill-transparent stroke-key-left'
                  : 'fill-transparent stroke-key-right'),
            )}
          />
        ))}
      </g>
      <rect x={0} y={0} width={VIEW.width} height={ROWS.land * 0.62} fill="url(#piano-veil)" />
      <path d={CASE.bed} className="fill-stage" />
      <path d={CASE.felt} fill="url(#piano-felt)" />
      {WHITES.map((key) => (
        <g key={key.midi} data-midi={key.midi}>
          <path d={whiteTop(key)} className="fill-border-strong" />
          <path data-part="face" d={whiteFace(key)} fill="url(#piano-face)" />
          <path data-part="top" d={whiteTop(key)} fill="url(#piano-ivory)" />
          <path data-part="dim" d={whiteTop(key)} className="fill-stage opacity-0" />
          <path data-part="tint" d={whiteTop(key)} className="opacity-0" />
        </g>
      ))}
      <g className="fill-stage">
        {BLACKS.map((key) => (
          <g key={key.midi}>
            <path d={blackShadow(key, 0.26)} className="opacity-10" />
            <path d={blackShadow(key, 0.13)} className="opacity-20" />
          </g>
        ))}
      </g>
      {BLACKS.map((key) => {
        const faces = blackFaces(key)
        return (
          <g key={key.midi} data-midi={key.midi} clipPath={`url(#piano-black-${key.midi})`}>
            <path data-part="side" d={faces.side} className="fill-background" />
            <path data-part="front" d={faces.front} fill="url(#piano-ebony-front)" />
            <path data-part="top" d={faces.top} fill="url(#piano-ebony)" />
            <path data-part="sheen" d={faces.sheen} className="fill-faint-foreground opacity-25" />
            <path data-part="tint" d={faces.top} className="opacity-0" />
          </g>
        )
      })}
      <path d={CASE.slipEdge} className="fill-border-strong" />
      <path d={CASE.slip} fill="url(#piano-slip)" />
      {CASE.cheeks.map((cheek) => (
        <g key={cheek.top}>
          <path d={cheek.side} className="fill-stage" />
          <path d={cheek.top} className="fill-panel" />
          <path d={cheek.front} fill="url(#piano-slip)" />
        </g>
      ))}
    </>
  )
}

/** How hard a riff note is struck: the left hand firmer, the right hand leaning on the beat. */
const riffVelocity = (note: (typeof RIFF)[number]) => {
  if (note.hand === 'left') return 0.62
  const eighth = Math.round(((note.t0 - barStart(barAt(note.t0))) / BAR_S) * 8)
  return eighth % 2 === 0 ? 0.54 : 0.45
}

export function HeroPiano({ className }: { className?: string }) {
  const clock = useDemoClock()
  const host = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const [sound, setSound] = useState(false)

  // What the frame loop and the sound switch share; none of it is rendered.
  const live = useRef({
    sound: false,
    voice: null as PianoVoice | null,
    parts: [] as (Parts | undefined)[],
    notes: [] as (SVGRectElement | null)[],
    /** How far down each key is, 0–1. */
    held: new Float32Array(C8 - A0 + 1),
    /** The hand whose colour a key last took from the riff: 0 none, 1 left, 2 right. */
    hand: new Uint8Array(C8 - A0 + 1),
    /** The hand the riff holds each key with now. */
    riff: new Uint8Array(C8 - A0 + 1),
    /** When each riff note was last handed to the audio clock. */
    scheduled: new Float64Array(RIFF.length).fill(Number.NEGATIVE_INFINITY),
    last: 0,
  })

  useEffect(() => {
    const picture = svg.current
    const state = live.current
    if (!picture) return
    for (const group of picture.querySelectorAll<SVGGElement>('[data-midi]')) {
      const parts: Parts = {}
      for (const path of group.querySelectorAll<SVGPathElement>('[data-part]')) {
        parts[path.getAttribute('data-part') as Part] = path
      }
      state.parts[Number(group.getAttribute('data-midi')) - A0] = parts
    }
    state.notes = RIFF.map((note) =>
      picture.querySelector<SVGRectElement>(`[data-note="${note.id}"]`),
    )
    return () => {
      state.voice?.close()
      state.voice = null
    }
  }, [])

  const toggleSound = () => {
    const state = live.current
    state.sound = !state.sound
    setSound(state.sound)
    if (!state.sound) {
      state.voice?.silence()
    } else if (!state.voice) {
      state.voice = createPianoVoice()
      state.voice?.prepare([...new Set(RIFF.map((note) => note.pitch))])
    }
  }

  // A change of tempo or a pause takes back the notes already handed to the audio clock.
  const { playing, speed } = clock
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the clock's rate changes
  useEffect(() => {
    const state = live.current
    state.voice?.silence()
    state.scheduled.fill(Number.NEGATIVE_INFINITY)
  }, [playing, speed])

  useFrame(host, (t) => {
    const state = live.current
    const stamp = performance.now()
    const elapsed = Math.min(0.05, (stamp - state.last) / 1000)
    state.last = stamp
    const now = clock.now()

    RIFF.forEach((note, i) => {
      // Seconds until the note lands: negative while it sounds, and the loop comes round again.
      let ahead = (((note.t0 - t) % LOOP_S) + LOOP_S) % LOOP_S
      if (ahead > LOOP_S - (note.t1 - note.t0) - 0.05) ahead -= LOOP_S
      const height = Math.max(8, (note.t1 - note.t0) * FALL)
      const bottom = ROWS.land - ahead * FALL
      state.notes[i]?.setAttribute('y', (bottom > 0 ? bottom - height : -VIEW.height).toFixed(1))
    })

    const riff = state.riff.fill(0)
    for (const note of RIFF) {
      if (now >= note.t0 && now < note.t1) riff[note.pitch - A0] = note.hand === 'left' ? 1 : 2
    }
    for (const key of KEYS) {
      const index = key.midi - A0
      const parts = state.parts[index]
      if (!parts) continue
      const hand = riff[index] ?? 0
      if (hand && hand !== state.hand[index]) {
        state.hand[index] = hand
        parts.tint?.setAttribute('fill', `url(#piano-tint-${HAND[hand]})`)
      }
      const target = hand ? 1 : 0
      const before = state.held[index] ?? 0
      if (before === target) continue
      let held = target
      if (!clock.reduced) {
        held = before + (target - before) * (1 - Math.exp(-elapsed / (target ? DOWN_S : UP_S)))
        if (Math.abs(target - held) < 0.004) held = target
      }
      state.held[index] = held
      paint(parts, key, held, (state.hand[index] ?? 0) > 0)
    }

    const piano = state.sound && clock.playing ? state.voice : null
    if (!piano) return
    const rate = clock.speed / 100
    RIFF.forEach((note, i) => {
      const ahead = ((((note.t0 - now) % LOOP_S) + LOOP_S) % LOOP_S) / rate
      const at = piano.now() + ahead
      if (ahead > AHEAD_S || at - (state.scheduled[i] ?? 0) < 0.5) return
      state.scheduled[i] = at
      // The pedal is changed with the chord: a note rings to the end of its bar.
      const ring = (barStart(barAt(note.t0) + 1) - note.t0 - 0.04) / rate
      piano.strike(note.pitch, riffVelocity(note), at, ring)
    })
  })

  return (
    <div data-slot="hero-piano" className={cn('hero-piano relative flex flex-col', className)}>
      <div className="relative z-10 mx-auto -mb-11 flex w-full max-w-page items-center justify-end gap-3 px-4 sm:px-6 lg:px-8">
        <Button
          variant="quiet"
          size="icon"
          aria-label={clock.playing ? m['home.demo_pause']() : m['home.demo_play']()}
          onClick={clock.toggle}
          className="bg-raised/70 text-foreground backdrop-blur-md backdrop-saturate-150 hover:bg-pressed"
        >
          {clock.playing ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
        </Button>
        <Button
          variant="quiet"
          size="icon"
          aria-label={m['home.piano_sound']()}
          aria-pressed={sound}
          onClick={toggleSound}
          className="bg-raised/70 text-foreground backdrop-blur-md backdrop-saturate-150 hover:bg-pressed"
        >
          {sound ? <Volume2Icon aria-hidden /> : <VolumeXIcon aria-hidden />}
        </Button>
      </div>
      <div ref={host} className="min-h-0 flex-1">
        <svg
          ref={svg}
          role="img"
          aria-label={m['home.piano_label']()}
          viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
          preserveAspectRatio="xMidYMax slice"
          className="block size-full"
        >
          <Instrument />
        </svg>
      </div>
    </div>
  )
}
