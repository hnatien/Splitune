import { Link } from '@tanstack/react-router'
import { CheckIcon, ChevronDownIcon, CircleCheckIcon, PlayIcon, SquareIcon } from 'lucide-react'
import type * as React from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { type InstrumentName, instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import { Button, buttonVariants } from '@/ui/button'
import { CircleCheckDrawIcon } from '@/ui/icons/check-draw'
import { Progress } from '@/ui/progress'
import { type Stage, StageList } from '@/ui/stage-list'
import { ProgressRing } from '@/ui/status'
import { WorkerStatus } from '@/ui/worker-status'
import { INSTRUMENT_ICON } from '../library/instrument-icon'
import { type CoverSong, SongCover } from '../library/song-cover'
import { isMerged, type LaneState, type Span } from './model/arrival'

// A song arrives (27 §3.7.3, §3.7.8, 29 §6): the song's route from the moment it is added until
// the learner is practising their part. One screen in two modes, so what was watched while
// waiting is what is chosen from.
//
// Analysing: the song (its cover, grey until it can be played, its title and the facts found so
// far), the step being worked on in words with the time left over the one ink bar, and the lanes.
// The song starts as one ink line. When separation starts the line comes apart into a lane per
// instrument, each in its stem's colour; a lane then draws where its instrument plays (hollow
// while it is being written down, filled when it is ready), and a part the song doesn't have says
// so. Nothing here can be played: no transport, notation or audio.
//
// Choosing: the same lanes are the parts, as radio rows. Each says what it opens on and how sure
// the notes are, and can be heard on its own first; the learner's instrument is chosen already,
// and the page's one ink pill names what it starts ("Practise guitar").
//
// Motion marks changes only: a page opened part-way shows what is already there without
// replaying it. Every duration is a token, so reduced motion makes each change instant and
// stills the lines (styles.css, "A song arrives").

export interface ArrivalLane {
  instrument: InstrumentName
  state: LaneState
  /** Where the instrument plays, as shares of the song; empty until its stem is known. */
  spans: Span[]
  /** The same in words ("Plays through most of the song"), for the lane's picture. */
  plays?: string | undefined
}

export interface ArrivalChoice {
  instrument: InstrumentName
  /** What the part opens on ("Tab and chords", "Chords only"). */
  reads: string
  /** "About 1 in 10 notes unsure"; left out when there is nothing to say. */
  unsure?: string | undefined
  /** The learner's own instrument. */
  yours: boolean
  /** Its stem can be heard on its own. */
  canListen: boolean
}

export interface ArrivalStep {
  /** The step working now ("Separating the instruments"). */
  label: string
  /** What it does ("Every instrument on its own"). */
  detail?: string | undefined
  /** "about 3–5 min left"; left out when no honest estimate exists. */
  eta?: string | undefined
  /** Overall progress, 0–100. */
  progress: number
}

export interface ArrivalChoosing {
  choices: ArrivalChoice[]
  /** "No piano or drums in this song" */
  absent?: string | undefined
  selected: InstrumentName | undefined
  onSelect: (instrument: InstrumentName) => void
  onStart: () => void
  /** The part being heard and how far into the song it is (0–1). */
  listening: { instrument: InstrumentName; at: number } | null
  onListen: (instrument: InstrumentName) => void
  /** The last part asked for couldn't be played. */
  listenFailed?: boolean
}

export interface ArrivalScreenProps {
  title: string
  cover: CoverSong
  /** The artist, the length, the tempo, the metre and the key, each as it becomes known. */
  facts: { id: string; text: string }[]
  lanes: ArrivalLane[]
  /** The analysis has started listening to the song (it is past downloading and decoding). */
  heard: boolean
  /** While the analysis runs. */
  step?: ArrivalStep | undefined
  /** Every step, for "Show every step". */
  stages: Stage[]
  /** The processing machine is offline: the song is queued. */
  offline?: boolean
  /** Once the analysis has finished: the parts to choose from. */
  choosing?: ArrivalChoosing | undefined
  /** Anything that needs the learner first (an upload to resume, a failed upload). */
  children?: React.ReactNode
}

// A lane is its stem: the colour is the one the mixer gives that stem (26 §4.4), never the only
// cue (the name stands beside it).
const STEM: Record<InstrumentName, string> = {
  guitar: 'text-stem-guitar',
  bass: 'text-stem-bass',
  piano: 'text-stem-keys',
  drums: 'text-stem-drums',
  vocals: 'text-stem-vocals',
  other: 'text-stem-other',
}

const NEW = Symbol('new')

/**
 * Whether a value has changed since the screen first rendered, by key. Only changes animate: what
 * was there when the page opened is simply there. A key first met after the screen mounted counts
 * as a change (it arrived while the learner was watching).
 */
function useChanges() {
  const first = useRef(new Map<string, unknown>())
  const live = useRef(false)
  useEffect(() => {
    live.current = true
  }, [])
  return (key: string, value: unknown) => {
    const seen = first.current
    if (!seen.has(key)) seen.set(key, live.current ? NEW : value)
    return seen.get(key) !== value
  }
}

export function ArrivalScreen({
  title,
  cover,
  facts,
  lanes,
  heard,
  step,
  stages,
  offline = false,
  choosing,
  children,
}: ArrivalScreenProps) {
  const changed = useChanges()
  const headingId = useId()
  const stepsId = useId()
  const group = useId()
  const [stepsOpen, setStepsOpen] = useState(false)
  const merged = !choosing && isMerged(lanes)
  // Nothing to say beside a lane yet: the lines run the whole width until a part is being
  // written down, is ready, or turns out not to be in the song.
  const quiet =
    !choosing &&
    lanes.every(
      (lane) => lane.state === 'merged' || lane.state === 'separating' || lane.state === 'found',
    )
  // A song that is never taken apart (Lite) stays one line.
  const rows: (ArrivalLane | null)[] = lanes.length > 0 ? lanes : [null]
  const middle = (rows.length - 1) / 2
  const choices = new Map(choosing?.choices.map((choice) => [choice.instrument, choice]))
  const heading = choosing ? m['practice.arrival_choose']() : (step?.label ?? '')
  const aside = choosing ? m['practice.arrival_choose_hint']() : step?.eta
  const selected = choosing?.selected
  const firstShown = rows.findIndex((lane) => !choosing || (lane && choices.has(lane.instrument)))
  return (
    <form
      aria-labelledby="waiting-title"
      data-slot={choosing ? 'part-picker' : 'waiting-screen'}
      className="mx-auto flex w-full max-w-240 flex-col gap-7 px-4 pt-6 pb-10 sm:gap-9 sm:px-8 sm:pt-[min(9vh,--spacing(20))]"
      onSubmit={(event) => {
        event.preventDefault()
        if (selected) choosing?.onStart()
      }}
    >
      <header className="flex items-center gap-4 sm:gap-7">
        <SongCover song={cover} sharp waiting={!choosing} className="size-20 shrink-0 sm:size-32" />
        <div className="flex min-w-0 flex-col gap-1.5 sm:gap-2.5">
          <h1 id="waiting-title" className="text-display text-balance sm:text-hero">
            {title}
          </h1>
          {facts.length > 0 && (
            <p
              data-slot="song-facts"
              className="flex flex-wrap gap-y-0.5 text-body text-muted-foreground tabular-nums sm:text-lead [&>span+span]:before:mx-2 [&>span+span]:before:text-faint-foreground [&>span+span]:before:content-['·']"
            >
              {facts.map((fact) => (
                <span
                  key={fact.id}
                  className={cn(
                    'inline-block',
                    changed(`fact:${fact.id}`, true) && 'animate-rise-in',
                  )}
                >
                  {fact.text}
                </span>
              ))}
            </p>
          )}
        </div>
      </header>

      {children}
      {offline && <WorkerStatus online={false} text={m['analysis.queued_offline']()} />}

      <div className="flex flex-col gap-5">
        {(heading || aside) && (
          <div className="flex flex-col">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id={headingId} className="text-heading">
                <span
                  key={heading}
                  className={cn('inline-block', changed('heading', heading) && 'animate-rise-in')}
                >
                  {heading}
                </span>
              </h2>
              {aside && <p className="text-body text-muted-foreground tabular-nums">{aside}</p>}
            </div>
            <div
              aria-hidden={choosing ? true : undefined}
              className={cn(
                'grid transition-[grid-template-rows,opacity] duration-(--duration-slower) ease-standard',
                choosing || !step ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]',
              )}
            >
              <div className="min-h-0 overflow-hidden">
                {step && !choosing && (
                  <Progress
                    value={step.progress}
                    aria-labelledby={headingId}
                    getAriaValueText={() => step.label}
                    className="pt-3"
                  />
                )}
                <p className="min-h-6.5 pt-2 text-body-sm text-muted-foreground">
                  {choosing ? '' : step?.detail}
                </p>
              </div>
            </div>
          </div>
        )}

        <div
          {...(choosing
            ? { role: 'radiogroup', 'aria-labelledby': headingId }
            : { role: 'list', 'aria-hidden': merged || undefined })}
          data-slot="lanes"
          data-merged={merged || undefined}
          data-quiet={quiet || undefined}
          className="flex flex-col"
        >
          {rows.map((lane, index) => {
            const choice = lane ? choices.get(lane.instrument) : undefined
            const gone = Boolean(choosing) && !choice
            return (
              <div
                key={lane?.instrument ?? 'song'}
                data-gone={gone || undefined}
                className={cn(
                  'grid transition-[grid-template-rows,margin-top,opacity] duration-(--duration-slower) ease-standard',
                  gone ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]',
                  choosing && !gone && index !== firstShown && 'mt-2',
                )}
              >
                <LaneRow
                  lane={lane}
                  index={index}
                  shift={middle - index}
                  merged={merged}
                  heard={heard && !offline}
                  paused={offline}
                  gone={gone}
                  choice={choice}
                  choosing={choosing}
                  group={group}
                  changed={changed}
                />
              </div>
            )
          })}
        </div>

        {choosing ? (
          <div
            key="choose"
            className={cn(
              'flex flex-wrap items-center gap-x-4 gap-y-3',
              changed('foot', 'choose') && 'animate-rise-in',
            )}
          >
            <p role="status" className="text-body-sm text-muted-foreground">
              {choosing.listenFailed ? m['practice.arrival_listen_failed']() : choosing.absent}
            </p>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={!selected}
              className="ml-auto max-sm:w-full"
            >
              {m['practice.arrival_start']({
                part: selected ? instrumentLabel(selected).toLowerCase() : '',
              })}
            </Button>
          </div>
        ) : (
          <div key="wait" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="text-body-sm text-muted-foreground">{m['practice.waiting_leave']()}</p>
              <span className="ml-auto flex flex-wrap items-center gap-1.5">
                {stages.length > 0 && (
                  <Button
                    type="button"
                    variant="quiet"
                    size="sm"
                    aria-expanded={stepsOpen}
                    aria-controls={stepsId}
                    onClick={() => setStepsOpen((open) => !open)}
                  >
                    {stepsOpen
                      ? m['practice.arrival_steps_hide']()
                      : m['practice.arrival_steps_show']()}
                    <ChevronDownIcon
                      aria-hidden
                      className={cn(
                        'transition-transform duration-(--duration-base) ease-standard',
                        stepsOpen && 'rotate-180',
                      )}
                    />
                  </Button>
                )}
                <Link to="/library" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                  {m['practice.back_to_library']()}
                </Link>
              </span>
            </div>
            <div id={stepsId} hidden={!stepsOpen} className="max-w-140 animate-rise-in">
              {stepsOpen && <StageList stages={stages} />}
            </div>
          </div>
        )}
      </div>
    </form>
  )
}

function LaneRow({
  lane,
  index,
  shift,
  merged,
  heard,
  paused,
  gone,
  choice,
  choosing,
  group,
  changed,
}: {
  /** null: the song itself, where there are no parts to show. */
  lane: ArrivalLane | null
  index: number
  /** How many lanes away the middle of the stack is: where this lane's line lies while merged. */
  shift: number
  merged: boolean
  heard: boolean
  /** Nothing is being worked on (the processing machine is off): no line moves. */
  paused: boolean
  gone: boolean
  choice: ArrivalChoice | undefined
  choosing: ArrivalChoosing | undefined
  group: string
  changed: (key: string, value: unknown) => boolean
}) {
  const nameId = useId()
  const aboutId = useId()
  const instrument = lane?.instrument
  const state: LaneState = lane?.state ?? 'merged'
  const Icon = instrument ? INSTRUMENT_ICON[instrument] : null
  const name = instrument ? instrumentLabel(instrument) : ''
  const pick = choosing && choice && instrument ? { choosing, choice, instrument } : undefined
  const checked = pick !== undefined && pick.choosing.selected === pick.instrument
  const listening =
    pick && pick.choosing.listening?.instrument === pick.instrument
      ? pick.choosing.listening
      : undefined
  const absent = state === 'absent'
  const settled = state === 'found' || state === 'writing' || state === 'ready'
  const marks = settled && lane !== null && lane.spans.length > 0
  // The line moves while the part is still inside the mix or being pulled out of it, and while a
  // part on its own has no picture of where it plays yet.
  const moving =
    state === 'merged'
      ? heard
      : state === 'separating' || ((state === 'found' || state === 'writing') && !marks)
  const waving = moving && !paused
  // A line that would be moving, or the song before anything is heard, is drawn still in its ink.
  const still = !waving && (moving || state === 'merged')
  const key = instrument ?? 'song'
  return (
    <div
      role={choosing ? undefined : 'listitem'}
      data-slot="lane"
      data-state={state}
      data-instrument={instrument}
      style={{ '--shift': shift, '--lane': index } as React.CSSProperties}
      className={cn(
        'lane relative grid min-h-(--lane-h) grid-cols-[1.25rem_minmax(0,1fr)_auto] content-center items-center gap-x-3 gap-y-0.5 rounded-field inset-ring inset-ring-transparent transition-[min-height,padding,box-shadow,background-color,grid-template-columns,column-gap] duration-(--duration-slower) ease-standard sm:gap-x-4',
        pick
          ? 'sm:grid-cols-[1.25rem_14rem_minmax(0,1fr)_9.5rem]'
          : 'sm:grid-cols-[1.25rem_7.5rem_minmax(0,1fr)_var(--lane-status)]',
        gone && 'min-h-0 overflow-hidden',
        pick &&
          'min-h-24 px-3 py-2 inset-ring-border-strong hover:bg-hover hover:inset-ring-edge has-checked:inset-ring-[1.5px] has-checked:inset-ring-selected has-[input:focus-visible]:outline-(length:--focus-width) has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ring has-[input:focus-visible]:outline-solid sm:min-h-18 sm:px-4',
      )}
    >
      {pick && (
        <input
          type="radio"
          name={group}
          value={pick.instrument}
          checked={checked}
          aria-labelledby={nameId}
          aria-describedby={aboutId}
          onChange={() => pick.choosing.onSelect(pick.instrument)}
          className="absolute inset-0 z-1 size-full cursor-pointer appearance-none rounded-field opacity-0"
        />
      )}
      {Icon && (
        <Icon
          aria-hidden
          className={cn(
            'lane-label size-5 stroke-[1.6]',
            absent
              ? 'text-faint-foreground'
              : checked || !pick
                ? 'text-foreground'
                : 'text-muted-foreground',
          )}
        />
      )}
      <span className="lane-label flex min-w-0 flex-col">
        <span className="flex min-w-0 items-baseline gap-2">
          <span
            id={nameId}
            className={cn(
              'truncate text-label transition-colors duration-(--duration-slow) ease-standard',
              absent && 'text-faint-foreground',
            )}
          >
            {name}
          </span>
          {pick?.choice.yours && (
            <span className="shrink-0 text-caption text-muted-foreground">
              {m['practice.arrival_yours']()}
            </span>
          )}
        </span>
        {pick && (
          <span id={aboutId} className="flex flex-col text-body-sm text-muted-foreground">
            <span>{pick.choice.reads}</span>
            {pick.choice.unsure && <span>{pick.choice.unsure}</span>}
          </span>
        )}
      </span>
      <span
        {...(lane?.plays && settled ? { role: 'img', 'aria-label': lane.plays } : {})}
        data-slot="lane-track"
        className={cn(
          'lane-track relative col-span-full row-start-2 block h-6 sm:col-span-1 sm:col-start-3 sm:row-start-1',
          merged || !instrument
            ? 'text-foreground'
            : absent
              ? 'text-faint-foreground'
              : STEM[instrument],
        )}
      >
        <span
          aria-hidden
          className={cn(
            'absolute inset-x-0 top-1/2',
            'transition-colors duration-(--duration-slower) ease-standard',
            absent
              ? 'border-t border-dashed border-border-strong'
              : still
                ? 'h-px bg-current'
                : 'h-px bg-border',
          )}
        />
        <LaneWave on={waving} />
        {marks && lane && (
          <span
            aria-hidden
            data-slot="lane-marks"
            className={cn('absolute inset-0', changed(`marks:${key}`, true) && 'lane-draw')}
          >
            {lane.spans.map((span) => (
              <span
                key={span.start}
                style={{
                  left: `${span.start * 100}%`,
                  width: `${(span.end - span.start) * 100}%`,
                }}
                className={cn(
                  'absolute top-1/2 h-2 min-w-1 -translate-y-1/2 rounded-full inset-ring inset-ring-current transition-colors duration-(--duration-slower) ease-standard',
                  state === 'ready' && 'bg-current',
                )}
              />
            ))}
          </span>
        )}
        {state === 'ready' && !marks && (
          <span
            aria-hidden
            className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-current"
          />
        )}
        {listening && (
          <span
            aria-hidden
            data-slot="lane-playhead"
            style={{ left: `${Math.min(1, Math.max(0, listening.at)) * 100}%` }}
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full bg-foreground transition-[left] duration-(--duration-slow) ease-standard"
          />
        )}
      </span>
      <span className="lane-label col-start-3 row-start-1 flex min-w-0 items-center justify-end gap-1.5 overflow-hidden text-body-sm whitespace-nowrap text-muted-foreground sm:col-start-4">
        {pick ? (
          <>
            {pick.choice.canListen && (
              <Button
                type="button"
                variant="quiet"
                size="sm"
                aria-pressed={listening !== undefined}
                aria-label={
                  listening
                    ? m['practice.arrival_stop_part']({ part: name.toLowerCase() })
                    : m['practice.arrival_listen_to']({ part: name.toLowerCase() })
                }
                className="relative z-1 max-sm:min-w-target max-sm:px-0"
                onClick={() => pick.choosing.onListen(pick.instrument)}
              >
                {listening ? (
                  <SquareIcon aria-hidden className="fill-current" />
                ) : (
                  <PlayIcon aria-hidden className="fill-current" />
                )}
                <span className="max-sm:sr-only">
                  {listening ? m['practice.arrival_stop']() : m['practice.arrival_listen']()}
                </span>
              </Button>
            )}
            <span className="grid size-5 shrink-0 place-items-center text-foreground">
              {checked && <CheckIcon aria-hidden className="size-4 animate-pop-in stroke-2" />}
            </span>
          </>
        ) : state === 'writing' ? (
          <>
            <span className="grid animate-spin place-items-center [animation-duration:1.6s]">
              <ProgressRing />
            </span>
            {m['practice.arrival_lane_writing']()}
          </>
        ) : state === 'ready' ? (
          <>
            {changed(`ready:${key}`, true) ? (
              <CircleCheckDrawIcon aria-hidden className="size-4 stroke-[1.8] text-success" />
            ) : (
              <CircleCheckIcon aria-hidden className="size-4 stroke-[1.8] text-success" />
            )}
            {m['practice.arrival_lane_ready']()}
          </>
        ) : absent ? (
          <span className="text-faint-foreground">{m['practice.arrival_lane_absent']()}</span>
        ) : null}
      </span>
    </div>
  )
}

/** The line as sound: one wavelength repeated across the lane, travelling. It lies flat (and
 * out of sight) while off, so turning it off settles the line. */
function LaneWave({ on }: { on: boolean }) {
  const id = useId()
  return (
    <span
      aria-hidden
      data-on={on || undefined}
      className="lane-wave absolute inset-0 overflow-hidden"
    >
      <svg className="absolute top-0 left-0 h-6 w-[calc(100%+80px)] max-w-none" role="presentation">
        <defs>
          <pattern id={id} width="80" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M0 12 Q20 3 40 12 T80 12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
          </pattern>
        </defs>
        <rect width="100%" height="24" fill={`url(#${id})`} />
      </svg>
    </span>
  )
}
