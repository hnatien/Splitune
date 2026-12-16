import { Radio as RadioPrimitive } from '@base-ui/react/radio'
import { RadioGroup as RadioGroupPrimitive } from '@base-ui/react/radio-group'
import type { Instrument, Level } from '@splitune/contracts'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowRightIcon,
  CheckIcon,
  DrumIcon,
  GuitarIcon,
  LinkIcon,
  MicIcon,
  Music2Icon,
  PianoIcon,
  UploadIcon,
} from 'lucide-react'
import type * as React from 'react'
import { useId, useState } from 'react'
import type { z } from 'zod'
import { client } from '@/lib/api'
import { usePracticeDefaults } from '@/lib/display-store'
import { formatDuration, formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { BassIcon } from '@/ui/icons/bass'
import { Skeleton } from '@/ui/skeleton'
import { InlineError } from '@/ui/status-message'
import { FocusShell } from '../shell/focus-shell'
import { answersOf, examplePractice, startingSpeed } from './defaults'
import { type ExampleSong, exampleFor, examplesFor, examplesQuery } from './examples'
import { exampleMeta, partOf, useStepViewed } from './song-parts'
import { SongSplit } from './song-split'

// Onboarding /start (27 §3.3, 13 §1): one page, then the song, laid out like a product's
// configure page. The questions sit on the left as large, calm choices (what you play as tiles,
// how long as one segmented control whose ink pill glides to the answer); the song they lead to
// stays in view on the right as a card on the dark stage, the song coming apart into its parts
// with yours lit, and what practice will open on (part, bars, speed) in large numbers. The one
// primary action floats at the bottom in a glass capsule that always says what it will do, so a
// visitor who keeps the defaults is one tap from the practice screen and one more (Play) from
// hearing their part. The reading distance is not asked: practice's display options change it.
// A song of one's own (file, link or recording) goes through Add song, after creating an account
// when signed out. The answers and the song live in the URL (Back and reload keep them).

type InstrumentName = z.infer<typeof Instrument>
type LevelName = z.infer<typeof Level>

export interface StartSearch {
  instrument?: InstrumentName | undefined
  level?: LevelName | undefined
  /** The example chosen by hand; otherwise the one suggested for the answers. */
  song?: string | undefined
}

const INSTRUMENTS: {
  value: InstrumentName
  icon: React.ReactNode
  label: () => string
  unavailable?: boolean
}[] = [
  { value: 'guitar', icon: <GuitarIcon />, label: () => m['instrument.guitar']() },
  { value: 'bass', icon: <BassIcon />, label: () => m['instrument.bass']() },
  { value: 'piano', icon: <PianoIcon />, label: () => m['instrument.piano'](), unavailable: true },
  { value: 'drums', icon: <DrumIcon />, label: () => m['instrument.drums'](), unavailable: true },
  { value: 'other', icon: <Music2Icon />, label: () => m['instrument.other']() },
]

const LEVELS: { value: LevelName; label: () => string; hint: () => string }[] = [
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

type Source = 'file' | 'link' | 'record'

const SOURCES: {
  value: Source
  icon: React.ReactNode
  title: () => string
  short: () => string
  hint: () => string
}[] = [
  {
    value: 'file',
    icon: <UploadIcon aria-hidden />,
    title: () => m['start.own_file'](),
    short: () => m['start.own_file_short'](),
    hint: () => m['start.own_file_hint'](),
  },
  {
    value: 'link',
    icon: <LinkIcon aria-hidden />,
    title: () => m['start.own_link'](),
    short: () => m['start.own_link_short'](),
    hint: () => m['start.own_link_hint'](),
  },
  {
    value: 'record',
    icon: <MicIcon aria-hidden />,
    title: () => m['start.record'](),
    short: () => m['start.own_record_short'](),
    hint: () => m['start.own_record_hint'](),
  },
]

/** "bars 3–6": the loop as the learner reads it (1-based). */
const barsOf = (example: ExampleSong) => `${example.loop.start_bar + 1}–${example.loop.end_bar + 1}`

export function OnboardingPage({
  search,
  signedIn,
  go,
}: {
  search: StartSearch
  signedIn: boolean
  /** Replaces the answers in the URL. */
  go: (search: StartSearch) => void
}) {
  const answers = answersOf(search)
  // The funnel starts once, with the answers the visitor arrived with.
  const [arrived] = useState(() => ({
    instrument: search.instrument ?? null,
    level: search.level ?? null,
  }))
  useStepViewed('instrument', arrived)
  const examples = useQuery(examplesQuery)
  const items = examplesFor(examples.data?.items ?? [], answers.instrument)
  const suggested = exampleFor(items, answers.instrument, answers.level)
  const chosen = items.find((e) => e.id === search.song) ?? suggested
  const songs = suggested ? [suggested, ...items.filter((e) => e !== suggested)] : items
  const start = useStart({ signedIn, ...answers })
  const instrumentId = useId()
  const levelId = useId()
  const songsId = useId()
  const ownId = useId()

  return (
    // The page is exactly the screen: nothing scrolls. The questions, the song and the action are
    // all in view at once, and the song's picture takes whatever height is left over. Only if a
    // screen is too short for even that (a phone on its side) does the middle scroll, above the
    // action, never the page.
    <FocusShell exit={!signedIn} fill>
      <div className="mx-auto flex min-h-0 w-full max-w-onboarding flex-1 flex-col">
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-8">
          <div className="flex h-full flex-col gap-[clamp(0.75rem,2dvh,1.5rem)] py-3 sm:py-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:grid-rows-[auto_1fr] lg:gap-x-12 lg:gap-y-[clamp(0.75rem,2.2dvh,2rem)] lg:py-[clamp(1rem,3dvh,2.5rem)] xl:gap-x-20">
            <div className="flex shrink-0 flex-col gap-[clamp(0.75rem,2.2dvh,2rem)] lg:col-start-1 lg:row-start-1">
              <header className="flex max-w-[44rem] flex-col gap-2 sm:gap-3">
                <h1 className="animate-rise-in text-display text-balance sm:text-statement">
                  {m['start.title']()}
                </h1>
                <p
                  className="animate-rise-in text-intro text-pretty text-muted-foreground max-sm:text-body [@media(max-height:48rem)]:hidden"
                  style={{ animationDelay: 'calc(var(--stagger) * 2)' }}
                >
                  {m['start.hint']()}
                </p>
              </header>
              <div
                className="animate-rise-in flex flex-col gap-[clamp(0.75rem,2.2dvh,2rem)]"
                style={{ animationDelay: 'calc(var(--stagger) * 4)' }}
              >
                <Question
                  id={instrumentId}
                  kicker={m['start.instrument_kicker']()}
                  title={m['start.instrument_title']()}
                >
                  <InstrumentTiles
                    labelledBy={instrumentId}
                    value={answers.instrument}
                    onChange={(value) => go({ ...search, instrument: value, song: undefined })}
                  />
                </Question>
                <Question
                  id={levelId}
                  kicker={m['start.level_kicker']()}
                  title={m['start.level_title']()}
                >
                  <LevelControl
                    labelledBy={levelId}
                    value={answers.level}
                    onChange={(value) => go({ ...search, level: value, song: undefined })}
                  />
                </Question>
              </div>
            </div>

            <section
              aria-labelledby={songsId}
              className="animate-rise-in flex min-h-0 flex-1 flex-col gap-2 sm:gap-3 lg:col-start-2 lg:row-span-2 lg:row-start-1"
              style={{ animationDelay: 'calc(var(--stagger) * 6)' }}
            >
              <QuestionHeading
                id={songsId}
                kicker={m['start.song_kicker']()}
                title={m['start.song_title']()}
              />
              {examples.isPending ? (
                <div className="flex min-h-0 flex-1 flex-col gap-2" aria-busy="true">
                  <Skeleton className="min-h-40 flex-1 rounded-tile" />
                  <Skeleton className="h-11 rounded-panel lg:h-14" />
                </div>
              ) : examples.isError ? (
                <InlineError
                  title={m['start.examples_failed']()}
                  description={m['start.examples_failed_body']()}
                  actions={
                    <Button onClick={() => void examples.refetch()}>{m['common.retry']()}</Button>
                  }
                />
              ) : songs.length === 0 || !chosen ? (
                <InlineError tone="info" title={m['start.coming']()} />
              ) : (
                <>
                  <SongCard example={chosen} level={answers.level} />
                  <SongPicker
                    labelledBy={songsId}
                    songs={songs}
                    suggested={suggested}
                    value={chosen.id}
                    onChange={(value) => go({ ...search, song: value })}
                  />
                </>
              )}
              {start.failed && <InlineError title={m['system.error']()} />}
            </section>

            <OwnSong
              id={ownId}
              signedIn={signedIn}
              className="shrink-0 lg:col-start-1 lg:row-start-2 lg:self-end"
            />
          </div>
        </div>
        {chosen && (
          <StartBar
            example={chosen}
            level={answers.level}
            starting={start.pending}
            onStart={() => start.run(chosen)}
          />
        )}
      </div>
    </FocusShell>
  )
}

/**
 * "Instrument. What do you play?": the label in ink, the question after it in grey. On a phone the
 * question alone, in ink.
 */
function QuestionHeading({ id, kicker, title }: { id: string; kicker: string; title: string }) {
  return (
    <h2 className="text-title text-balance sm:text-heading">
      <span className="text-foreground max-sm:hidden">{kicker}</span>{' '}
      {/* The question alone names its group, so the kicker isn't read twice. */}
      <span id={id} className="text-muted-foreground max-sm:text-foreground">
        {title}
      </span>
    </h2>
  )
}

function Question({
  id,
  kicker,
  title,
  children,
}: {
  id: string
  kicker: string
  title: string
  children: React.ReactNode
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2 sm:gap-3 lg:gap-4">
      <QuestionHeading id={id} kicker={kicker} title={title} />
      {children}
    </section>
  )
}

/**
 * What you play, as tiles: a large icon over the name. The chosen tile has the 1.5 px ink edge and
 * a check in its corner; an instrument that isn't ready yet stays listed, says so, and can't be
 * chosen. Arrow keys move through them (one radio group).
 */
function InstrumentTiles({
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
      className="grid grid-cols-5 gap-1.5 sm:gap-2.5"
    >
      {INSTRUMENTS.map((instrument) => (
        <RadioPrimitive.Root
          key={instrument.value}
          value={instrument.value}
          disabled={instrument.unavailable}
          data-slot="instrument-tile"
          className="group/tile relative flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-panel bg-panel px-0.5 py-2 text-center sm:min-h-[clamp(4.5rem,9dvh,6.5rem)] sm:gap-2 sm:px-2 inset-ring inset-ring-border transition-[background-color,box-shadow,transform] duration-(--duration-fast) ease-standard select-none hover:bg-hover active:scale-[0.97] data-checked:bg-raised data-checked:inset-ring-[1.5px] data-checked:inset-ring-selected data-disabled:cursor-not-allowed data-disabled:bg-transparent data-disabled:text-faint-foreground data-disabled:inset-ring-transparent data-disabled:outline-1 data-disabled:-outline-offset-1 data-disabled:outline-edge data-disabled:outline-dashed data-disabled:hover:bg-transparent data-disabled:active:scale-100"
        >
          <span className="text-muted-foreground transition-[color,transform] duration-(--duration-base) ease-standard group-data-checked/tile:scale-110 group-data-checked/tile:text-foreground group-data-disabled/tile:text-faint-foreground [&_svg]:size-6 [&_svg]:stroke-[1.6] sm:[&_svg]:size-7">
            {instrument.icon}
          </span>
          <span className="text-caption leading-tight tracking-tight hyphens-auto sm:text-label sm:tracking-normal">
            {instrument.label()}
          </span>
          {instrument.unavailable && (
            <>
              <span aria-hidden className="-mt-1 text-caption max-sm:hidden">
                {m['start.instrument_soon']()}
              </span>
              <span className="sr-only">{m['start.instrument_coming']()}</span>
            </>
          )}
          <span
            aria-hidden
            className="absolute top-1.5 right-1.5 flex size-4 scale-50 sm:top-2 sm:right-2 sm:size-5 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 transition-[opacity,transform] duration-(--duration-slow) ease-glide group-data-checked/tile:scale-100 group-data-checked/tile:opacity-100"
          >
            <CheckIcon className="size-3" strokeWidth={3} />
          </span>
        </RadioPrimitive.Root>
      ))}
    </RadioGroupPrimitive>
  )
}

/**
 * How long you've played, as one segmented control: three equal segments on a sunken track and
 * an ink pill that glides (no bounce) to the answer. What the answer means sits under it and
 * changes with it.
 */
function LevelControl({
  labelledBy,
  value,
  onChange,
}: {
  labelledBy: string
  value: LevelName
  onChange: (value: LevelName) => void
}) {
  const index = Math.max(
    0,
    LEVELS.findIndex((level) => level.value === value),
  )
  const current = LEVELS[index]
  return (
    <div className="flex flex-col gap-2 sm:gap-3">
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
            className="flex min-h-11 cursor-pointer items-center justify-center rounded-full px-1.5 text-center text-label-sm text-muted-foreground sm:min-h-12 sm:px-2 sm:text-label transition-colors duration-(--duration-base) ease-standard select-none hover:text-foreground data-checked:text-primary-foreground"
          >
            {level.label()}
            <span className="sr-only">, {level.hint()}</span>
          </RadioPrimitive.Root>
        ))}
      </RadioGroupPrimitive>
      <p
        key={current?.value}
        aria-hidden
        className="animate-rise-in px-1 text-body text-pretty text-muted-foreground max-sm:hidden"
      >
        {current?.hint()}
      </p>
    </div>
  )
}

/**
 * The chosen song: the picture of it coming apart, its name, and what practice opens on in large
 * numbers. A new song (another answer, another row) replays the picture.
 */
function SongCard({ example, level }: { example: ExampleSong; level: LevelName }) {
  const facts = [
    { label: m['start.fact_part'](), value: partOf(example) },
    { label: m['start.fact_bars'](), value: barsOf(example) },
    { label: m['start.fact_speed'](), value: formatPercent(startingSpeed(example, level)) },
  ]
  return (
    <article
      data-slot="song-card"
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-tile bg-panel inset-ring inset-ring-border"
    >
      {/* The picture takes the height the screen has left, within reason. */}
      <SongSplit
        key={example.id}
        example={example}
        className="min-h-24 flex-1 max-sm:rounded-tile sm:rounded-b-none lg:max-h-[24rem] max-lg:max-h-[22rem]"
      />
      {/* On a phone the chosen chip under the card and the action's line name the song. */}
      <div className="flex shrink-0 items-center justify-between gap-x-6 gap-y-[clamp(0.75rem,2dvh,1.25rem)] px-7 py-[clamp(0.875rem,2.2dvh,1.75rem)] max-sm:hidden lg:flex-col lg:items-stretch">
        <div key={example.id} className="animate-rise-in flex min-w-0 flex-col gap-1">
          <h3 className="text-heading text-balance lg:text-display">{example.title}</h3>
          <p className="text-body text-muted-foreground">
            {[example.artist, formatDuration(example.duration_s)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <dl className="grid shrink-0 grid-cols-3 gap-x-6 lg:gap-x-2 lg:border-t lg:border-border lg:pt-[clamp(0.75rem,2dvh,1.25rem)]">
          {facts.map((fact) => (
            <div key={fact.label} className="flex min-w-0 flex-col gap-1">
              <dt className="text-caption text-muted-foreground">{fact.label}</dt>
              <dd
                key={`${example.id}-${fact.value}`}
                className="animate-rise-in text-title text-pretty tabular-nums first-letter:uppercase"
              >
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </article>
  )
}

/** Every song offered for the answers, the suggestion first: one radio group, arrow keys move. */
function SongPicker({
  labelledBy,
  songs,
  suggested,
  value,
  onChange,
}: {
  labelledBy: string
  songs: ExampleSong[]
  suggested: ExampleSong | undefined
  value: string
  onChange: (value: string) => void
}) {
  return (
    <RadioGroupPrimitive
      aria-labelledby={labelledBy}
      value={value}
      onValueChange={(next) => onChange(next as string)}
      className="flex shrink-0 flex-wrap gap-1.5 lg:flex-col lg:flex-nowrap lg:gap-1"
    >
      {songs.map((example) => (
        <RadioPrimitive.Root
          key={example.id}
          value={example.id}
          data-slot="song-row"
          className="group/song flex min-h-11 cursor-pointer items-center gap-3 rounded-full px-4 text-left inset-ring inset-ring-border-strong lg:min-h-14 lg:w-full lg:rounded-panel lg:py-2.5 lg:not-data-checked:inset-ring-transparent transition-[background-color,box-shadow] duration-(--duration-fast) ease-standard hover:bg-hover data-checked:bg-panel data-checked:inset-ring-[1.5px] data-checked:inset-ring-selected"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-center gap-2 text-label-sm lg:text-label">
              {example.title}
              {example === suggested && (
                <span className="rounded-full px-2 py-0.5 text-caption text-muted-foreground inset-ring inset-ring-border-strong max-sm:sr-only">
                  {m['start.suggested']()}
                </span>
              )}
            </span>
            <span className="text-body-sm text-muted-foreground max-lg:sr-only">
              {exampleMeta(example)}
            </span>
          </span>
          <span
            aria-hidden
            className="flex size-6 shrink-0 items-center justify-center rounded-full inset-ring-[1.5px] max-lg:hidden inset-ring-edge transition-[background-color,box-shadow] duration-(--duration-base) ease-standard group-data-checked/song:bg-primary group-data-checked/song:text-primary-foreground group-data-checked/song:inset-ring-transparent"
          >
            <CheckIcon
              className="size-3.5 scale-50 opacity-0 transition-[opacity,transform] duration-(--duration-slow) ease-glide group-data-checked/song:scale-100 group-data-checked/song:opacity-100"
              strokeWidth={3}
            />
          </span>
        </RadioPrimitive.Root>
      ))}
    </RadioGroupPrimitive>
  )
}

/**
 * The one primary action, floating at the bottom of the screen in a glass capsule with what it
 * will do: the song, the part and the bars it loops at the starting speed (wrapping on phones,
 * never cut off). It rises in once, after the page.
 */
function StartBar({
  example,
  level,
  starting,
  onStart,
}: {
  example: ExampleSong
  level: LevelName
  starting: boolean
  onStart: () => void
}) {
  return (
    <div
      data-slot="start-bar"
      className="shrink-0 px-3 pt-1 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-2 sm:pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
    >
      <div className="start-bar-glass mx-auto flex w-full max-w-[44rem] items-center gap-3 rounded-tile py-2 pr-2 pl-4 sm:gap-4 sm:pl-6">
        <p
          key={example.id}
          className="animate-rise-in flex min-w-0 flex-1 flex-col text-body-sm text-muted-foreground"
        >
          <span className="text-label text-foreground sm:truncate">{example.title}</span>
          <span className="sm:truncate">
            {m['start.plan']({
              part: partOf(example),
              bars: barsOf(example),
              speed: formatPercent(startingSpeed(example, level)),
            })}
          </span>
        </p>
        <Button
          variant="primary"
          size="lg"
          loading={starting}
          onClick={onStart}
          className="max-sm:px-4 max-sm:text-label"
        >
          {m['start.start']()}
          <ArrowRightIcon
            aria-hidden
            className="transition-transform duration-(--duration-base) ease-standard group-hover/button:translate-x-0.5"
          />
        </Button>
      </div>
    </div>
  )
}

/**
 * Opens the chosen example in practice. A visitor practises it on the device with the guide
 * (?guide); a signed-in learner gets it as a song in their library first. Either way the starting
 * speed becomes this device's default for new songs too (13 §1).
 */
function useStart({
  signedIn,
  instrument,
  level,
}: {
  signedIn: boolean
  instrument: InstrumentName
  level: LevelName
}) {
  const navigate = useNavigate()
  const claim = useMutation({
    mutationFn: (example: ExampleSong) =>
      client.examples.claim({
        id: example.id,
        instrument,
        level,
        loops: [],
        sessions: [],
        attempts: [],
        corrections: [],
      }),
    onSuccess: ({ song_id }, example) =>
      navigate({
        to: '/songs/$songId/practice',
        params: { songId: song_id },
        search: examplePractice(example, instrument, level),
      }),
  })
  return {
    pending: claim.isPending,
    failed: claim.isError,
    run: (example: ExampleSong) => {
      usePracticeDefaults.getState().update({ speedPct: startingSpeed(example, level) })
      if (signedIn) {
        claim.mutate(example)
        return
      }
      void navigate({
        to: '/songs/$songId/practice',
        params: { songId: example.song.id },
        search: { ...examplePractice(example, instrument, level), guide: true },
      })
    },
  }
}

const OWN_PILL =
  'flex min-h-11 items-center gap-2 rounded-full px-3 text-label-sm text-foreground inset-ring inset-ring-border-strong transition-[background-color,box-shadow,transform] duration-(--duration-fast) ease-standard hover:bg-hover hover:inset-ring-edge active:scale-[0.97] sm:px-4 sm:text-label [&_svg]:size-4 [&_svg]:stroke-[1.8] max-sm:[&_svg]:hidden'

/** A pill: the source's mark and name ("File" on a phone, "Upload a file" from 640 px). */
function OwnSource({ source }: { source: (typeof SOURCES)[number] }) {
  return (
    <>
      {source.icon}
      <span aria-hidden className="sm:hidden">
        {source.short()}
      </span>
      <span className="max-sm:sr-only">{source.title()}</span>
      <span className="sr-only">, {source.hint()}</span>
    </>
  )
}

/**
 * A song of one's own: Add song on its file, link or record tab, where the part picker follows.
 * Songs are analysed on Splitune's workers and kept in an account, so a visitor creates one first.
 * One row of pills; on a phone the row's own label sits beside them.
 */
function OwnSong({
  id,
  signedIn,
  className,
}: {
  id: string
  signedIn: boolean
  className?: string
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'flex items-center justify-between gap-x-3 gap-y-2 lg:flex-col lg:items-start lg:justify-start lg:gap-3',
        className,
      )}
    >
      {/* Beside the pills until 1024 px, where only the label fits; the question joins it on wide screens. */}
      <h2 className="text-label-sm text-balance sm:text-title">
        <span className="text-foreground">{m['start.own_kicker']()}</span>{' '}
        <span id={id} className="text-muted-foreground max-lg:sr-only">
          {m['start.own_title']()}
        </span>
      </h2>
      <ul className="m-0 flex list-none gap-1.5 p-0 sm:flex-wrap sm:gap-2">
        {SOURCES.map((source) => (
          <li key={source.value} className="flex">
            {signedIn ? (
              <Link to="/library" search={{ add: source.value }} className={OWN_PILL}>
                <OwnSource source={source} />
              </Link>
            ) : (
              <Link
                to="/auth/sign-up"
                search={{ next: `/library?add=${source.value}` }}
                className={OWN_PILL}
              >
                <OwnSource source={source} />
              </Link>
            )}
          </li>
        ))}
      </ul>
      {!signedIn && (
        <p className="text-caption text-pretty text-muted-foreground max-lg:sr-only">
          {m['start.own_account']()}
        </p>
      )}
    </section>
  )
}
