import {
  FileAudioIcon,
  LinkIcon,
  MicIcon,
  MinusIcon,
  PauseIcon,
  PlusIcon,
  RepeatIcon,
  UploadIcon,
} from 'lucide-react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { both, clamp, mix } from '../home/scene'
import { grain, loudness, PARTS, type Part, RIFF } from '../home/song'
import { HUE, Sleeve, Tab, together, wavePath } from './draw'

// The four steps' pictures on How it works (27 §3.2). Each is a drawing of the app or of what it
// makes of the song, one image to a screen reader, and still.

/** Step 1: the Add a song window with the song in it. */
export function AddWindow() {
  const ways = [
    { icon: UploadIcon, name: m['import.tab_file']() },
    { icon: LinkIcon, name: m['import.tab_link']() },
    { icon: MicIcon, name: m['import.tab_record']() },
  ]
  return (
    <div
      role="img"
      aria-label={m['how.add_alt']()}
      className="rounded-tile bg-plate-sand px-4 py-8 sm:px-12 sm:py-14 lg:px-16 lg:py-20"
    >
      <div className="mx-auto max-w-xl rounded-dialog bg-background p-4 shadow-(--elevation-popover) sm:p-7">
        <p className="text-heading">{m['import.title']()}</p>
        <div className="mt-5 inline-flex rounded-field bg-segment-track p-0.5">
          {ways.map(({ icon: Icon, name }, i) => (
            <span
              key={name}
              className={cn(
                'flex items-center gap-1 rounded-field px-2 py-1.5 text-label sm:gap-2 sm:px-4',
                i === 0 ? 'bg-segment' : 'text-muted-foreground',
              )}
            >
              <Icon className="size-4" />
              {name}
            </span>
          ))}
        </div>
        <div className="mt-6 flex items-center gap-3">
          <FileAudioIcon className="size-6 shrink-0" />
          <span className="min-w-0">
            <span className="block text-label">{m['how.add_file']()}</span>
            <span className="block text-body-sm text-muted-foreground">
              {m['home.flow_length']()}
            </span>
          </span>
        </div>
        <svg aria-hidden viewBox="0 0 520 72" className="mt-4 w-full">
          <path
            d={wavePath((step) => together(step % 64) * (0.55 + 0.45 * Math.sin(step / 46) ** 2), {
              x0: 0,
              x1: 520,
              y: 36,
              tall: 34,
              gap: 5,
              steps: 256,
            })}
            className="stroke-foreground"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </svg>
        <div className="mt-6 flex flex-col gap-2.5">
          {[
            { name: m['import.full_title'](), body: m['how.add_full']() },
            { name: m['import.lite_title'](), body: m['how.add_lite']() },
          ].map(({ name, body }, i) => (
            <div
              key={name}
              className={cn(
                'rounded-panel px-4 py-3',
                i === 0
                  ? 'inset-ring-2 inset-ring-foreground'
                  : 'inset-ring inset-ring-border-strong',
              )}
            >
              <p className="text-label">{name}</p>
              <p className="text-body-sm text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

const NAME: Record<Part, () => string> = {
  vocals: () => m['instrument.vocals'](),
  guitar: () => m['instrument.guitar'](),
  piano: () => m['instrument.piano'](),
  bass: () => m['instrument.bass'](),
  drums: () => m['instrument.drums'](),
}

/** One wave whose every stroke is five lengths on end, which draw apart into five waves. */
function parting({ w, h, gap, wide, end }: Record<'w' | 'h' | 'gap' | 'wide' | 'end', number>) {
  const count = Math.floor((w * end) / gap)
  return PARTS.map((part, i) => {
    let d = ''
    for (let k = 0; k <= count; k++) {
      const share = (k * gap) / w
      const apart = both(clamp((share - 0.2) / 0.34))
      const step = share * 64
      const rough = 0.55 + 0.45 * grain(k)
      const length = (Math.min(1, together(step)) * rough * h * 0.46) / 5
      const own = Math.max(wide * 0.3, loudness(part, step) * rough * h * 0.088)
      const y = mix(h / 2 + (i - 2) * length * 2, h * (0.1 + 0.2 * i), apart)
      // A little over its length, so the five meet without a seam.
      const half = mix(length + wide * 0.35, own, apart)
      d += `M${(k * gap).toFixed(1)} ${(y - half).toFixed(1)}v${(half * 2).toFixed(1)}`
    }
    return { part, d }
  })
}
const SPLITS = [
  { id: 'phone', shape: { w: 375, h: 430, gap: 5.6, wide: 3.2, end: 0.74 }, shown: 'sm:hidden' },
  {
    id: 'desktop',
    shape: { w: 1440, h: 560, gap: 9.6, wide: 5.4, end: 0.84 },
    shown: 'max-sm:hidden',
  },
]

/** Step 2: one waveform comes in at the screen's left and leaves it as five. */
export function Split() {
  return (
    <div role="img" aria-label={m['how.split_alt']()} className="relative">
      {SPLITS.map(({ id, shape, shown }) => (
        <svg
          aria-hidden
          key={id}
          viewBox={`0 0 ${shape.w} ${shape.h}`}
          className={cn('block w-full', shown)}
        >
          {parting(shape).map(({ part, d }) => (
            <g key={part}>
              {/* White while it is one song, its own colour once it is a part. */}
              <linearGradient
                id={`split-${id}-${part}`}
                gradientUnits="userSpaceOnUse"
                x1={shape.w * 0.21}
                x2={shape.w * 0.42}
                y1="0"
                y2="0"
                className="text-foreground"
              >
                <stop offset="0" stopColor="currentColor" />
                <stop offset="1" stopColor={`var(--stem-${part === 'piano' ? 'keys' : part})`} />
              </linearGradient>
              <path
                d={d}
                stroke={`url(#split-${id}-${part})`}
                strokeWidth={shape.wide}
                strokeLinecap="round"
              />
            </g>
          ))}
        </svg>
      ))}
      {PARTS.map((part, i) => (
        <span
          key={part}
          style={{ top: `${10 + 20 * i}%` }}
          className="absolute left-[77%] flex -translate-y-1/2 items-center gap-2 text-label sm:left-[86%] lg:text-heading"
        >
          <span className={cn('size-2.5 rounded-full', HUE[part].bg)} />
          {NAME[part]()}
        </span>
      ))}
    </div>
  )
}

interface Sheet {
  w: number
  h: number
  steps: number
  /** Room left of the music for each row's name; none on phones, where it stands above the row. */
  gutter: number
  rows: { wave: number; tall: number; notes: number; deep: number; tab: number; foot: number }
  fret: number
}
const SHEETS: { id: string; shown: string; sheet: Sheet }[] = [
  {
    id: 'phone',
    shown: 'sm:hidden',
    sheet: {
      w: 303,
      h: 520,
      steps: 16,
      gutter: 0,
      rows: { wave: 72, tall: 38, notes: 158, deep: 84, tab: 338, foot: 490 },
      fret: 14,
    },
  },
  {
    id: 'tablet',
    shown: 'max-sm:hidden xl:hidden',
    sheet: {
      w: 640,
      h: 560,
      steps: 24,
      gutter: 128,
      rows: { wave: 72, tall: 48, notes: 158, deep: 100, tab: 366, foot: 526 },
      fret: 17,
    },
  },
  {
    id: 'desktop',
    shown: 'max-xl:hidden',
    sheet: {
      w: 1152,
      h: 600,
      steps: 32,
      gutter: 184,
      rows: { wave: 76, tall: 58, notes: 178, deep: 108, tab: 384, foot: 560 },
      fret: 19,
    },
  },
]
const UNSURE = 11

/** Step 3: the same bars as sound, as notes and as tab, each note under where it is heard. */
export function Written() {
  return (
    <div
      role="img"
      aria-label={m['how.written_alt']()}
      className="rounded-tile bg-plate-teal p-3 sm:p-6 lg:p-10"
    >
      <div className="overflow-hidden rounded-dialog bg-background px-3 py-4 shadow-(--elevation-popover) sm:px-5 lg:px-8 lg:py-8">
        {SHEETS.map(({ id, shown, sheet }) => (
          <OneSheet key={id} {...sheet} className={shown} />
        ))}
      </div>
    </div>
  )
}

function OneSheet({ w, h, steps, gutter, rows, fret, className }: Sheet & { className: string }) {
  const x0 = gutter + 22
  const x1 = w - 8
  const x = (step: number) => x0 + ((x1 - x0) * step) / steps
  const notes = RIFF.filter((note) => note.t < steps)
  const bar = 13
  const names = [
    { name: m['how.row_hears'](), y: gutter ? rows.wave + 6 : 16 },
    { name: m['how.row_notes'](), y: gutter ? rows.notes + rows.deep / 2 + 6 : rows.notes - 14 },
    {
      name: m['how.row_reads'](),
      y: gutter ? (rows.tab + rows.foot) / 2 + 6 : rows.tab - 66,
    },
  ]
  return (
    <svg aria-hidden viewBox={`0 0 ${w} ${h}`} className={cn('block w-full', className)}>
      {names.map(({ name, y }) => (
        <text key={name} x="0" y={y} fontSize={gutter ? 17 : 14} className="fill-muted-foreground">
          {name}
        </text>
      ))}
      {/* Each note's way down: heard, written, read. */}
      {notes.map((note) => (
        <path
          key={note.t}
          d={`M${x(note.t) + 1} ${rows.wave + rows.tall * 0.4}V${rows.tab + (rows.foot - rows.tab) * note.row}`}
          className="stroke-border-strong"
          strokeWidth="1.2"
          strokeDasharray="2 5"
        />
      ))}
      <path
        d={wavePath((step) => loudness('guitar', step), {
          x0,
          x1,
          y: rows.wave,
          tall: rows.tall,
          gap: gutter ? 7 : 5,
          steps,
        })}
        className="stroke-stem-guitar"
        strokeWidth={gutter ? 3.6 : 2.8}
        strokeLinecap="round"
      />
      {notes.map((note) => (
        <rect
          key={note.t}
          x={x(note.t)}
          y={rows.notes + (rows.deep - bar) * note.row}
          width={x(Math.min(note.t + note.d, steps)) - x(note.t) - 4}
          height={bar}
          rx="5"
          strokeWidth="2"
          strokeDasharray="5 4"
          className={note.t === UNSURE ? 'fill-background stroke-unsure' : 'fill-stem-guitar'}
        />
      ))}
      <Tab x0={x0} x1={x1} y0={rows.tab} y1={rows.foot} steps={steps} size={fret} unsure={UNSURE} />
    </svg>
  )
}

const DESKS = [
  { id: 'phone', w: 287, steps: 16, fret: 14, h: 226, shown: 'sm:hidden' },
  { id: 'laptop', w: 440, steps: 24, fret: 15, h: 240, shown: 'max-lg:hidden xl:hidden' },
  { id: 'wide', w: 720, steps: 32, fret: 17, h: 262, shown: 'max-sm:hidden lg:max-xl:hidden' },
]

/** Step 4: the practice screen, two bars looping at 70 %. */
export function Desk() {
  return (
    <div
      role="img"
      aria-label={m['how.desk_alt']()}
      className="rounded-tile bg-plate-violet p-3 sm:p-8 lg:p-10 xl:p-12"
    >
      <div className="overflow-hidden rounded-dialog bg-background shadow-(--elevation-popover)">
        <div className="flex items-center gap-3 p-4 sm:px-6 sm:pt-6">
          <Sleeve className="size-11" />
          <span>
            <span className="block text-title">{m['home.flow_song']()}</span>
            <span className="block text-body-sm text-muted-foreground">
              {m['instrument.guitar']()}
            </span>
          </span>
        </div>
        <div className="px-3 pb-5 sm:px-6">
          {DESKS.map(({ id, w, steps, fret, h, shown }) => {
            const x0 = 24
            const end = x0 + (w - x0 - 6) * (16 / steps)
            return (
              <svg
                aria-hidden
                key={id}
                viewBox={`0 0 ${w} ${h}`}
                className={cn('block w-full', shown)}
              >
                <rect
                  x={x0 - 6}
                  y="14"
                  width={end - x0 + 2}
                  height={h - 18}
                  rx="10"
                  className="fill-hover"
                />
                <path
                  d={`M${x0 - 6} 36V24a10 10 0 0 1 10-10H${end - 14}a10 10 0 0 1 10 10V36`}
                  className="fill-none stroke-foreground"
                  strokeWidth="2.5"
                />
                <Tab x0={x0} x1={w - 6} y0={86} y1={h - 26} steps={steps} now={7} size={fret} />
                <path
                  d={`M${x0 + ((w - 6 - x0) * 7) / steps} 44V${h - 6}`}
                  className="stroke-foreground"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </svg>
            )
          })}
        </div>
        <div className="flex items-center justify-between gap-3 bg-raised px-4 py-4 sm:px-6">
          <span className="flex items-center gap-2 rounded-full px-3 py-2 text-label inset-ring-2 inset-ring-foreground sm:px-4">
            <RepeatIcon className="size-4" />
            {m['how.desk_loop']()}
          </span>
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground sm:size-14">
            <PauseIcon className="size-5 fill-current" />
          </span>
          <span className="flex items-center gap-2 text-title tabular-nums sm:gap-4 sm:text-heading">
            <MinusIcon className="size-4 text-muted-foreground max-sm:hidden" />
            {m['how.desk_speed']()}
            <PlusIcon className="size-4 text-muted-foreground max-sm:hidden" />
          </span>
        </div>
      </div>
    </div>
  )
}

/** A recording that is easy to hear apart, and one that isn't, as their waveforms look. */
export function Recording({ hard = false }: { hard?: boolean }) {
  const level = hard
    ? (step: number) => 0.86 + 0.14 * grain(Math.floor(step * 9))
    : (step: number) => Math.exp(-(step % 8) / 2.6)
  return (
    <svg aria-hidden viewBox="0 0 560 150" className="block w-full">
      <path
        d={wavePath(level, { x0: 0, x1: 560, y: 75, tall: 72, gap: hard ? 5 : 8, steps: 64 })}
        className="stroke-foreground"
        strokeWidth={hard ? 4 : 4.4}
        strokeLinecap="round"
      />
    </svg>
  )
}
