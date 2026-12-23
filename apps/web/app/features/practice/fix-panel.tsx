import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  SkipForwardIcon,
  SlidersHorizontalIcon,
  Undo2Icon,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { usePracticeDefaults } from '@/lib/display-store'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { chordText } from '@/ui/chord-chip'
import { Kbd } from '@/ui/kbd'
import { Popover, PopoverTrigger } from '@/ui/popover'
import { PopoverContent } from '@/ui/popover-content'
import { Slider } from '@/ui/slider'
import { SpeedControl } from '@/ui/speed-control'
import { Status } from '@/ui/status'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { SwitchRow } from '../common/switch-row'
import { Answers, answerIds } from './fix-answers'
import { whereLabel, whereText } from './fix-labels'
import type { FixPlayer } from './fix-player'
import { type FixSession, type Subject, useFix } from './fix-session'
import { useCorrections } from './model/corrections'
import { HEAR, type Hear } from './model/fix-listen'
import type { Spot } from './model/fix-queue'
import { oneIn } from './model/frequency'
import { PlayMark } from './play-mark'
import { usePractice } from './practice-context'

// The question under the music (27 §3.8), in the order it is worked through at every width: what
// is asked, Hear it, the answers, and the one button that settles it and goes on.

export function FixPanel({
  session,
  player,
  phone,
  side,
}: {
  session: FixSession
  player: FixPlayer
  phone: boolean
  /** Beside the music (a phone on its side) instead of under it. */
  side: boolean
}) {
  const { subject } = session
  return (
    <section
      aria-labelledby="fix-question"
      data-slot="fix-panel"
      data-side={side || undefined}
      className={cn(
        'relative flex min-h-0 shrink-0 flex-col bg-panel',
        side ? 'w-1/2 border-l border-border' : 'max-h-[calc(100dvh-14rem)] border-t border-border',
      )}
    >
      <ProgressLine session={session} />
      <div className="mx-auto flex w-full max-w-[90rem] shrink-0 items-center gap-2 px-2 sm:px-4 lg:px-7">
        <SpotsButton session={session} />
        <LastDone session={session} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          key={subject?.key}
          data-slot="fix-body"
          className="mx-auto grid w-full max-w-[90rem] gap-x-12 gap-y-4 px-4 pt-1 pb-4 in-data-side:gap-y-2 in-data-side:pt-0 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-(--duration-base) motion-safe:ease-enter sm:px-6 lg:min-h-52 lg:grid-cols-[22rem_minmax(0,1fr)] lg:px-9"
        >
          <div className="flex min-w-0 flex-col gap-4 in-data-side:gap-2">
            <Question subject={subject} />
            <HearRow player={player} phone={phone || side} subject={subject} session={session} />
          </div>
          <div className="min-w-0 lg:pt-1">
            <Answers session={session} shapes={!phone && !side} />
          </div>
        </div>
      </div>
      <Foot session={session} phone={phone || side} />
    </section>
  )
}

/** How much of the queue is checked: the hairline over the question fills with ink. */
function ProgressLine({ session }: { session: FixSession }) {
  const { done, open } = session
  const total = done.spots + open.length
  if (total === 0) return null
  return (
    <div
      role="progressbar"
      aria-label={m['fix.progress']()}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done.spots}
      aria-valuetext={m['fix.progress_text']({ done: String(done.spots), total: String(total) })}
      className="absolute inset-x-0 -top-px h-0.5"
    >
      <div
        className="h-full origin-left bg-foreground transition-transform duration-(--duration-slow) ease-standard"
        style={{ transform: `scaleX(${done.spots / total})` }}
      />
    </div>
  )
}

const KIND: Record<Spot['kind'], () => string> = {
  chord: () => m['fix.kind_chord'](),
  note: () => m['fix.kind_note'](),
  bar: () => m['fix.kind_bar'](),
}

/** "3 spots left", which opens the list of them, most costly first as the page asks. */
function SpotsButton({ session }: { session: FixSession }) {
  const { open: spots, skipped, subject } = session
  const [open, setOpen] = useState(false)
  const current = useRef<HTMLButtonElement>(null)
  const left =
    spots.length === 0
      ? m['fix.none_left']()
      : spots.length === 1
        ? m['fix.one_left']()
        : m['fix.spots_left']({ count: String(spots.length) })
  if (spots.length === 0) {
    return <p className="flex min-h-target-practice items-center px-2 text-label-sm">{left}</p>
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button variant="quiet" size="sm" className="shrink-0 px-2 tabular-nums sm:px-2" />}
      >
        {left}
        <ChevronDownIcon aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        aria-label={m['fix.spots_list']()}
        initialFocus={current}
        className="w-88 gap-0 p-2"
      >
        <ol className="m-0 flex max-h-[min(24rem,60dvh)] list-none flex-col overflow-y-auto p-0">
          {spots.map((spot) => (
            <li key={spot.id}>
              <button
                ref={spot.id === subject?.spot?.id ? current : undefined}
                type="button"
                aria-current={spot.id === subject?.spot?.id ? 'true' : undefined}
                onClick={() => {
                  setOpen(false)
                  session.goTo(spot)
                }}
                className="flex min-h-target-practice w-full items-center gap-3 rounded-field px-3 text-left text-body-sm tabular-nums inset-ring inset-ring-transparent hover:bg-hover focus-visible:-outline-offset-2 aria-current:inset-ring-[1.5px] aria-current:inset-ring-selected"
              >
                <span className="w-20 shrink-0 text-label-sm text-foreground">
                  {whereLabel(spot.startBar, spot.endBar)}
                </span>
                <span className="min-w-0 flex-1 truncate text-foreground">
                  {KIND[spot.kind]()}
                  {skipped.has(spot.id) && (
                    <span className="text-muted-foreground"> · {m['fix.skipped']()}</span>
                  )}
                </span>
                {spot.kind !== 'chord' && (
                  <span className="shrink-0 text-muted-foreground">
                    {m['fix.wrong_one_in']({ n: String(oneIn(spot.wrong)) })}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ol>
      </PopoverContent>
    </Popover>
  )
}

/** What was done last, always in the same place, with its Undo; where it waits when offline; and
 * an edit the server refused. */
function LastDone({ session }: { session: FixSession }) {
  const last = useFix((s) => s.last)
  const refused = useFix((s) => s.refused)
  const offline = useCorrections((s) => s.offline && s.pending.length > 0)
  if (refused) {
    return (
      <p role="alert" className="ml-auto min-w-0 px-2 text-right text-body-sm text-destructive">
        {m['fix.refused']()}
      </p>
    )
  }
  return (
    <div className="ml-auto flex min-w-0 items-center gap-1">
      <p
        role="status"
        data-slot="fix-last"
        className="flex min-w-0 flex-col items-end gap-x-3 px-2 text-right text-body-sm text-muted-foreground tabular-nums sm:flex-row sm:items-center"
      >
        {last && (
          <span
            className={cn('min-w-0', offline ? 'max-w-full truncate' : 'line-clamp-2 text-pretty')}
          >
            {!last.undone && (
              <CheckIcon aria-hidden className="mr-1.5 inline size-4 align-text-bottom" />
            )}
            {last.undone === undefined
              ? last.text
              : last.undone
                ? m['fix.undone']()
                : m['fix.redone']()}
          </span>
        )}
        {offline && (
          <Status kind="offline" className="shrink-0 text-body-sm">
            {m['fix.saved_device']()}
          </Status>
        )}
      </p>
      {last && !last.undone && (
        <Button
          variant="quiet"
          size="sm"
          className="shrink-0 px-2 text-foreground"
          onClick={session.undo}
        >
          <Undo2Icon aria-hidden />
          {m['editor.undo']()}
        </Button>
      )}
    </div>
  )
}

function questionOf(subject: Subject | undefined): { title: string; text: string } {
  if (!subject) return { title: '', text: '' }
  const where = whereText(subject.bar, subject.endBar)
  const n = subject.oneIn === null ? undefined : String(subject.oneIn)
  switch (subject.kind) {
    case 'chord': {
      const name = chordText(subject.chord.name)
      return subject.chord.confidence === 'high'
        ? { title: m['fix.q_change_chord'](), text: m['fix.wrote_chord']({ name, where }) }
        : {
            title: m['fix.q_chord'](),
            text: m['fix.wrote_chord_unsure']({ name, where }),
          }
    }
    case 'note': {
      const at = subject.nth
        ? m['fix.nth_note']({ n: String(subject.nth.n), of: String(subject.nth.of), where })
        : undefined
      const wrote = subject.place
        ? m['fix.wrote_note']({
            string: String(subject.place.string),
            fret: String(subject.place.fret),
            where,
          })
        : m['fix.wrote_a_note']({ where })
      if (subject.note.confidence === 'high')
        return { title: m['fix.q_change_note'](), text: wrote }
      return {
        title: subject.octave ? m['fix.q_octave']() : m['fix.q_note'](),
        text: [at, wrote, m['fix.wrong_like_this']({ n: n ?? '' })].filter(Boolean).join(' '),
      }
    }
    case 'bar':
      return {
        title: m['fix.q_bar'](),
        text: m['fix.wrote_bar']({
          count: String(subject.notes.length),
          where,
          n: n ?? '',
        }),
      }
    case 'choose':
      return { title: m['fix.q_choose']({ where }), text: m['fix.choose_help']() }
  }
}

function Question({ subject }: { subject: Subject | undefined }) {
  const { title, text } = questionOf(subject)
  return (
    <div aria-live="polite" className="flex flex-col gap-1">
      <h1 id="fix-question" className="text-heading text-balance">
        {title}
      </h1>
      <p className="max-w-prose text-body text-pretty text-muted-foreground tabular-nums in-data-side:text-body-sm">
        {text}
      </p>
    </div>
  )
}

const HEAR_LABEL: Record<Hear, () => string> = {
  recording: () => m['fix.hear_recording'](),
  both: () => m['fix.hear_both'](),
  answer: () => m['fix.hear_answer'](),
}

function HearRow({
  player,
  phone,
  session,
  subject,
}: {
  player: FixPlayer
  phone: boolean
  session: FixSession
  subject: Subject | undefined
}) {
  const { player: now } = usePractice()
  // One filled button at a time (26 §1.2): to hear it first, then to decide.
  const first = !session.answering.heard || subject?.kind === 'choose'
  if (player.failed) {
    return (
      <Status kind="attention" className="text-body-sm [&>span:last-child]:whitespace-normal">
        {m['fix.no_audio']()}
      </Status>
    )
  }
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Button
          size="play"
          variant={first ? 'primary' : 'outline'}
          data-slot="hear-it"
          className="shrink-0 pr-7 pl-5 in-data-side:h-target-practice in-data-side:min-h-target-practice max-sm:flex-1"
          shortcut={m['practice.key_space']()}
          disabled={!player.ready}
          onClick={player.toggle}
        >
          <PlayMark playing={player.playing} />
          {player.playing ? m['practice.pause']() : m['fix.hear_it']()}
        </Button>
        <Popover>
          <PopoverTrigger
            render={
              <Button variant="quiet" size="practice" className="min-w-0 px-3 tabular-nums" />
            }
          >
            <SlidersHorizontalIcon aria-hidden />
            <span className="max-sm:sr-only">{m['fix.sound']()}</span>
            <span aria-hidden={now.speedPct === 100} className="empty:hidden">
              {now.speedPct === 100 ? '' : formatPercent(now.speedPct)}
            </span>
          </PopoverTrigger>
          <SoundPanel phone={phone} aboutChord={subject?.kind === 'chord'} />
        </Popover>
      </div>
      {!phone && <HearChoice />}
    </div>
  )
}

function HearChoice() {
  const hear = useFix((s) => s.hear)
  return (
    <ToggleGroup
      aria-label={m['fix.what_plays']()}
      size="practice"
      indicator
      value={[hear]}
      onValueChange={(next) => {
        const picked = next[0] as Hear | undefined
        if (picked) useFix.setState({ hear: picked })
      }}
    >
      {HEAR.map((choice) => (
        <ToggleGroupItem key={choice} value={choice}>
          {HEAR_LABEL[choice]()}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

/** Speed and sound: how the spot is heard. It opens on demand; the page works without it. */
function SoundPanel({ phone, aboutChord }: { phone: boolean; aboutChord: boolean }) {
  const practice = usePractice()
  const { player, layers, data, grid } = practice
  const alone = useFix((s) => s.alone) ?? !aboutChord
  const volume = usePracticeDefaults((s) => s.volumePct)
  const update = usePracticeDefaults((s) => s.update)
  const part = instrumentLabel(data.instrument).toLowerCase()
  return (
    <PopoverContent side="top" align="start" aria-label={m['fix.sound']()} className="w-80 gap-4">
      {phone && (
        <div className="flex flex-col gap-1">
          <span aria-hidden className="text-label">
            {m['fix.what_plays']()}
          </span>
          <HearChoice />
        </div>
      )}
      <div className="flex items-center justify-between">
        <span aria-hidden className="text-label">
          {m['practice.speed']()}
        </span>
        <SpeedControl
          compact
          value={player.speedPct}
          onValueChange={practice.setSpeed}
          bpm={grid?.bpm}
          labels={{
            speed: m['practice.speed'](),
            decrease: m['shortcuts.slower'](),
            increase: m['shortcuts.faster'](),
          }}
          shortcuts={{ decrease: ',', increase: '.' }}
        />
      </div>
      {layers.stems && (
        <SwitchRow
          label={m['fix.only_part']({ part })}
          hint={m['fix.only_part_hint']()}
          checked={alone}
          onCheckedChange={(on) => useFix.setState({ alone: on })}
        />
      )}
      <div className="flex items-center gap-3">
        <span aria-hidden className="text-label">
          {m['practice.volume']()}
        </span>
        <Slider
          className="min-w-0 flex-1"
          value={volume}
          step={1}
          largeStep={10}
          thumbLabels={[m['practice.volume']()]}
          onValueChange={(next) =>
            update({ volumePct: Array.isArray(next) ? (next[0] ?? 0) : next })
          }
        />
      </div>
    </PopoverContent>
  )
}

function Foot({ session, phone }: { session: FixSession; phone: boolean }) {
  const { subject, open, primary, answering } = session
  const several = open.length > 1
  const choosing = subject?.kind === 'choose'
  return (
    <div
      className={cn(
        'mx-auto flex w-full max-w-[90rem] shrink-0 items-center gap-1 px-2 pt-2 pb-[max(env(safe-area-inset-bottom),--spacing(3))] sm:px-4 lg:px-6',
        // The answers scroll under it where the screen is short.
        phone && 'border-t border-border',
      )}
    >
      <Button
        variant="quiet"
        size={phone ? 'icon-practice' : 'practice'}
        shortcut="K"
        aria-label={m['fix.previous']()}
        disabled={!several}
        className={phone ? undefined : 'px-3'}
        onClick={() => session.step(-1)}
      >
        <ChevronLeftIcon aria-hidden />
        {!phone && m['fix.previous']()}
      </Button>
      {open.length > 0 && (
        <Button variant="quiet" size="practice" className="px-3" onClick={session.skip}>
          {choosing ? m['fix.next_spot']() : m['fix.skip']()}
          {!phone && <SkipForwardIcon aria-hidden />}
        </Button>
      )}
      {!phone && !choosing && <KeyHints answers={answerIds(subject).length} />}
      {!choosing && (
        <Button
          size="lg"
          variant={answering.heard && primary.ready ? 'primary' : 'outline'}
          shortcut="Y"
          data-fix-primary=""
          disabled={!primary.ready}
          className={cn(
            'min-h-target-practice min-w-0',
            phone ? 'flex-1 px-3' : 'ml-auto min-w-52',
          )}
          onClick={() => session.decide()}
        >
          <CheckIcon aria-hidden />
          <span className="truncate">{primary.label}</span>
        </Button>
      )}
    </div>
  )
}

/** The page's four keys, taught where they are used (a mouse and a keyboard only). */
function KeyHints({ answers }: { answers: number }) {
  const hints: [string, string][] = [
    [m['practice.key_space'](), m['fix.hint_hear']()],
    ...(answers > 0 ? [[`1–${answers}`, m['fix.hint_choose']()] as [string, string]] : []),
    ['Y', m['fix.hint_decide']()],
    ['J', m['fix.hint_next']()],
  ]
  return (
    <p
      aria-hidden
      className="mx-auto flex items-center gap-4 text-caption text-muted-foreground max-xl:hidden pointer-coarse:hidden"
    >
      {hints.map(([key, what]) => (
        <span key={key} className="flex items-center gap-1.5">
          <Kbd>{key}</Kbd>
          {what}
        </span>
      ))}
    </p>
  )
}
