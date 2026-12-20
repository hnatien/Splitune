import { Radio as RadioPrimitive } from '@base-ui/react/radio'
import { RadioGroup as RadioGroupPrimitive } from '@base-ui/react/radio-group'
import type { Instrument, Level } from '@splitune/contracts'
import { CheckIcon } from 'lucide-react'
import type { z } from 'zod'
import { formatDuration, formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { INSTRUMENT_ICON } from '../library/instrument-icon'
import { startingSpeed } from './defaults'
import type { ExampleSong } from './examples'
import { partOf } from './song-parts'

// The two answers behind an example song (27 §3.3, 13 §1): what you play and how long you've
// played. Splitune picks the one song that suits them; the learner never chooses a song.

type InstrumentName = z.infer<typeof Instrument>
type LevelName = z.infer<typeof Level>

// Every part can be chosen. An instrument without example songs of its own is offered the guitar
// ones, opened on their chords (examples.ts, defaults.ts), as "Something else" is.
const INSTRUMENTS: { value: InstrumentName; label: () => string }[] = [
  { value: 'guitar', label: () => m['instrument.guitar']() },
  { value: 'bass', label: () => m['instrument.bass']() },
  { value: 'piano', label: () => m['instrument.piano']() },
  { value: 'drums', label: () => m['instrument.drums']() },
  { value: 'vocals', label: () => m['instrument.vocals']() },
  { value: 'other', label: () => m['instrument.other']() },
]

export const LEVELS: { value: LevelName; label: () => string; hint: () => string }[] = [
  {
    value: 'just_started',
    label: () => m['settings.level_just_started'](),
    hint: () => m['start.level_just_started_hint'](),
  },
  {
    value: 'few_songs',
    label: () => m['settings.level_few_songs'](),
    hint: () => m['start.level_few_songs_hint'](),
  },
  {
    value: 'returning',
    label: () => m['settings.level_returning'](),
    hint: () => m['start.level_returning_hint'](),
  },
]

export const instrumentLabel = (value: InstrumentName) =>
  INSTRUMENTS.find((instrument) => instrument.value === value)?.label() ?? value
export const levelLabel = (value: LevelName) =>
  LEVELS.find((level) => level.value === value)?.label() ?? value

/**
 * What a level changes. An instrument that borrows the guitar songs gets their chords at every
 * level (13 §1), so only the speed changes: the hint says no more than that.
 */
export function levelHint(value: LevelName, borrowed: boolean): string {
  if (borrowed)
    return value === 'just_started'
      ? m['start.level_borrowed_slow_hint']()
      : m['start.level_borrowed_hint']()
  return LEVELS.find((level) => level.value === value)?.hint() ?? ''
}

/**
 * What you play, as tiles: an icon over the name, three to a row. The chosen tile has the 1.5 px
 * ink edge and a check in its corner (never the fill alone). Arrow keys move through them.
 */
export function InstrumentTiles({
  labelledBy,
  value,
  onChange,
}: {
  labelledBy: string
  value: InstrumentName
  onChange: (value: InstrumentName) => void
}) {
  return (
    <RadioGroupPrimitive
      aria-labelledby={labelledBy}
      value={value}
      onValueChange={(next) => onChange(next as InstrumentName)}
      className="grid grid-cols-3 gap-2"
    >
      {INSTRUMENTS.map((instrument) => {
        const Icon = INSTRUMENT_ICON[instrument.value]
        return (
          <RadioPrimitive.Root
            key={instrument.value}
            value={instrument.value}
            data-slot="instrument-tile"
            className="group/tile relative flex min-h-14 cursor-pointer flex-col [@media(max-height:46rem)]:min-h-12 items-center justify-center gap-1 rounded-panel bg-panel px-1 py-1.5 text-center inset-ring inset-ring-border transition-colors duration-(--duration-fast) ease-standard select-none hover:bg-hover data-checked:bg-raised data-checked:inset-ring-[1.5px] data-checked:inset-ring-selected"
          >
            <span className="text-muted-foreground transition-colors duration-(--duration-fast) ease-standard group-data-checked/tile:text-foreground [&_svg]:size-5 [&_svg]:stroke-[1.6]">
              <Icon aria-hidden />
            </span>
            <span className="text-caption leading-tight hyphens-auto sm:text-label-sm">
              {instrument.label()}
            </span>
            <span
              aria-hidden
              className="absolute top-1.5 right-1.5 flex size-4 scale-50 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 transition-[opacity,transform] duration-(--duration-base) ease-glide group-data-checked/tile:scale-100 group-data-checked/tile:opacity-100"
            >
              <CheckIcon className="size-3" strokeWidth={3} />
            </span>
          </RadioPrimitive.Root>
        )
      })}
    </RadioGroupPrimitive>
  )
}

/**
 * How long you've played: three equal segments on a sunken track and an ink pill that glides to
 * the answer. What the answer means sits under it, in words.
 */
export function LevelControl({
  labelledBy,
  value,
  onChange,
  borrowed = false,
}: {
  labelledBy: string
  value: LevelName
  onChange: (value: LevelName) => void
  /** The instrument borrows the guitar songs: the hints name only the speed. */
  borrowed?: boolean
}) {
  const index = Math.max(
    0,
    LEVELS.findIndex((level) => level.value === value),
  )
  const current = LEVELS[index]
  return (
    <div className="flex flex-col gap-2">
      <RadioGroupPrimitive
        aria-labelledby={labelledBy}
        value={value}
        onValueChange={(next) => onChange(next as LevelName)}
        className="relative isolate grid grid-cols-3 rounded-full bg-panel p-1 inset-ring inset-ring-border"
      >
        <span
          aria-hidden
          data-slot="level-thumb"
          className="absolute inset-y-1 left-1 -z-10 w-[calc((100%-0.5rem)/3)] rounded-full bg-primary transition-transform duration-(--duration-glide) ease-glide"
          style={{ transform: `translateX(${index * 100}%)` }}
        />
        {LEVELS.map((level) => (
          <RadioPrimitive.Root
            key={level.value}
            value={level.value}
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-full px-1.5 text-center text-label-sm text-muted-foreground transition-colors duration-(--duration-fast) ease-standard select-none hover:text-foreground data-checked:text-primary-foreground"
          >
            {level.label()}
            <span className="sr-only">, {levelHint(level.value, borrowed)}</span>
          </RadioPrimitive.Root>
        ))}
      </RadioGroupPrimitive>
      <p
        key={`${current?.value}-${borrowed}`}
        aria-hidden
        className="animate-rise-in px-1 text-body-sm text-pretty text-muted-foreground [@media(max-height:46rem)]:hidden"
      >
        {current && levelHint(current.value, borrowed)}
      </p>
    </div>
  )
}

/** "7–10": the loop as the learner reads it (1-based). */
const barsOf = (example: ExampleSong) => `${example.loop.start_bar + 1}–${example.loop.end_bar + 1}`

/**
 * The one song the answers pick (13 §1) and what practice opens on: its part, its loop and the
 * speed it starts at. Splitune chooses the song; the learner changes it only through the answers.
 */
export function SongFacts({
  example,
  level,
  borrowed = false,
  className,
}: {
  example: ExampleSong
  level: LevelName
  /** The learner's instrument has no examples of its own: a guitar song, on its chords. */
  borrowed?: boolean
  className?: string
}) {
  const facts = [
    {
      label: m['start.fact_part'](),
      value: borrowed ? m['start.part_guitar_chords']() : partOf(example),
    },
    { label: m['start.fact_bars'](), value: barsOf(example) },
    { label: m['start.fact_speed'](), value: formatPercent(startingSpeed(example, level)) },
  ]
  return (
    <div
      data-slot="song-facts"
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6',
        className,
      )}
    >
      <div key={example.id} className="animate-rise-in flex min-w-0 flex-col gap-0.5">
        <h2 className="text-title text-balance sm:text-heading">{example.title}</h2>
        <p className="text-body-sm text-muted-foreground">
          {[example.artist, formatDuration(example.duration_s)].filter(Boolean).join(' · ')}
        </p>
      </div>
      <dl className="grid shrink-0 grid-cols-3 gap-x-5">
        {facts.map((fact) => (
          <div key={fact.label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-caption text-muted-foreground">{fact.label}</dt>
            <dd
              key={`${example.id}-${fact.value}`}
              className="animate-rise-in text-label tabular-nums first-letter:uppercase"
            >
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
