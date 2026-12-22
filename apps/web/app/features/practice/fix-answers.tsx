import { Radio as RadioPrimitive } from '@base-ui/react/radio'
import { RadioGroup as RadioGroupPrimitive } from '@base-ui/react/radio-group'
import { PPQ, tickToTime, timeToTick } from '@splitune/music-core'
import { CheckIcon } from 'lucide-react'
import type * as React from 'react'
import { useId, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { Checkbox } from '@/ui/checkbox'
import { ChordSymbol, chordText } from '@/ui/chord-chip'
import { Input } from '@/ui/input'
import { Kbd } from '@/ui/kbd'
import { Label } from '@/ui/label'
import { NumberField } from '@/ui/number-field'
import { ChordShape } from './chord-shape'
import { type FixSession, OWN, type Subject } from './fix-session'
import type { NoteAnswerId, Place } from './model/answers'
import { parseChordInput } from './model/chord-input'
import { oneIn } from './model/frequency'
import { usePractice } from './practice-context'

// The answers (12 §4, 26 §12.2 AnswerTile): what the spot could be, one tile each. Choosing one
// is hearing it; nothing changes until the main button says so.

/** The answers' ids in the order they are shown (the digits follow it). */
export function answerIds(subject: Subject | undefined): string[] {
  if (subject?.kind === 'chord') return [...subject.answers.map((a) => a.id), OWN]
  if (subject?.kind === 'note') {
    return [...subject.answers.map((a) => a.id), ...(subject.place ? [OWN] : [])]
  }
  return []
}

export function Answers({ session, shapes }: { session: FixSession; shapes: boolean }) {
  const { subject } = session
  if (subject?.kind === 'chord') {
    return <ChordAnswers session={session} subject={subject} shapes={shapes} />
  }
  if (subject?.kind === 'note') return <NoteAnswers session={session} subject={subject} />
  if (subject?.kind === 'bar') return <BarAnswer session={session} subject={subject} />
  return subject ? <Choose session={session} subject={subject} /> : null
}

function Tiles({
  session,
  label,
  className,
  children,
}: {
  session: FixSession
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <RadioGroupPrimitive
      aria-label={label}
      data-slot="fix-answers"
      value={session.answering.chosen}
      onValueChange={(value) => session.choose(value as string)}
      className={cn(
        'grid grid-cols-2 gap-2 sm:not-in-data-side:auto-cols-fr sm:not-in-data-side:grid-flow-col sm:not-in-data-side:grid-cols-none',
        className,
      )}
    >
      {children}
    </RadioGroupPrimitive>
  )
}

function Tile({
  id,
  n,
  name,
  caption,
  spoken,
  art,
}: {
  id: string
  /** Its digit. */
  n: number
  name: React.ReactNode
  caption: string
  spoken: string
  art?: React.ReactNode
}) {
  return (
    <RadioPrimitive.Root
      value={id}
      aria-label={spoken}
      aria-keyshortcuts={String(n)}
      data-slot="answer-tile"
      className="group/tile relative flex min-h-16 min-w-0 cursor-pointer flex-col gap-0.5 rounded-field px-3.5 py-2.5 text-left in-data-side:min-h-target-practice in-data-side:py-1.5 inset-ring inset-ring-border-strong transition-[background-color,box-shadow] duration-(--duration-fast) ease-standard hover:bg-hover hover:inset-ring-edge data-checked:inset-ring-2 data-checked:inset-ring-selected"
    >
      <span className="min-w-0 pr-5 text-title text-balance break-words text-foreground">
        {name}
      </span>
      <span className="text-body-sm text-pretty text-muted-foreground tabular-nums">{caption}</span>
      {art}
      <span aria-hidden className="absolute top-2.5 right-2.5">
        <CheckIcon className="hidden size-4 group-data-checked/tile:block" />
        <Kbd className="group-data-checked/tile:hidden pointer-coarse:hidden">{n}</Kbd>
      </span>
    </RadioPrimitive.Root>
  )
}

function ChordAnswers({
  session,
  subject,
  shapes,
}: {
  session: FixSession
  subject: Subject & { kind: 'chord' }
  shapes: boolean
}) {
  const { data, music } = usePractice()
  const { answering } = session
  const guitar = data.instrument === 'guitar' && shapes
  const capo = music?.tab?.capo ?? 0
  const shape = (label: string, name: string) =>
    guitar && <ChordShape label={label} name={name} capo={capo} className="mt-1 h-20 self-center" />
  const own = answering.draft.chord
  const changing = answering.chosen !== 'now' && !(answering.chosen === OWN && !own)
  return (
    <div className="flex flex-col gap-2">
      <Tiles session={session} label={m['fix.answers_chord']()}>
        {subject.answers.map((answer, index) => {
          const caption =
            answer.prob === undefined
              ? m['fix.written_now']()
              : m['fix.about_one_in']({ n: String(oneIn(answer.prob)) })
          return (
            <Tile
              key={answer.id}
              id={answer.id}
              n={index + 1}
              name={<ChordSymbol name={answer.name} />}
              caption={caption}
              spoken={`${chordText(answer.name)}, ${caption}`}
              art={shape(answer.label, answer.name)}
            />
          )
        })}
        <Tile
          id={OWN}
          n={subject.answers.length + 1}
          name={own ? <ChordSymbol name={own.name} /> : m['fix.another_chord']()}
          caption={own ? m['fix.typed_by_you']() : m['fix.type_its_name']()}
          spoken={
            own ? `${chordText(own.name)}, ${m['fix.typed_by_you']()}` : m['fix.another_chord']()
          }
          art={own && shape(own.label, own.name)}
        />
      </Tiles>
      {answering.chosen === OWN && <OwnChord session={session} subject={subject} />}
      {changing && subject.others > 0 && !answering.draft.later && (
        <CheckRow
          checked={answering.everywhere}
          onChange={session.setEverywhere}
          label={
            subject.others === 1
              ? m['fix.also_one']({ name: chordText(subject.chord.name) })
              : m['fix.also_change']({
                  count: String(subject.others),
                  name: chordText(subject.chord.name),
                })
          }
        />
      )}
    </div>
  )
}

function CheckRow({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (on: boolean) => void
  label: string
}) {
  const id = useId()
  return (
    <div className="-ml-3 flex items-center">
      <Checkbox id={id} checked={checked} onCheckedChange={onChange} />
      <Label htmlFor={id} className="min-h-target py-3 text-body-sm">
        {label}
      </Label>
    </div>
  )
}

function OwnChord({
  session,
  subject,
}: {
  session: FixSession
  subject: Subject & { kind: 'chord' }
}) {
  const { answering } = session
  const { draft } = answering
  const [text, setText] = useState(draft.chord?.name ?? '')
  const [left, setLeft] = useState(false)
  const id = useId()
  const hint = useId()
  const invalid = left && text.trim() !== '' && !draft.chord
  return (
    <form
      data-slot="own-chord"
      className="flex flex-col gap-1.5 pt-1"
      onSubmit={(event) => {
        event.preventDefault()
        setLeft(true)
        if (session.primary.ready) session.decide()
      }}
    >
      <Label htmlFor={id}>{m['fix.chord_name']()}</Label>
      <Input
        id={id}
        value={text}
        autoFocus
        enterKeyHint="done"
        autoCapitalize="off"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={invalid || undefined}
        aria-describedby={hint}
        onBlur={() => setLeft(true)}
        onChange={(event) => {
          const typed = event.target.value
          setText(typed)
          setLeft(false)
          const parsed = parseChordInput(typed)
          session.setDraft({
            ...draft,
            chord: parsed ? { ...parsed, name: typed.trim() } : undefined,
          })
        }}
        className="max-w-xs"
      />
      <p
        id={hint}
        className={cn('text-body-sm', invalid ? 'text-destructive' : 'text-muted-foreground')}
      >
        {invalid ? m['editor.chord_invalid']() : m['fix.chord_name_hint']()}
      </p>
      {subject.later && (
        <CheckRow
          checked={draft.later === true}
          onChange={(later) => session.setDraft({ ...draft, later })}
          label={m['fix.only_from_beat']({
            beat: String(subject.later.beat),
            name: chordText(subject.chord.name),
          })}
        />
      )}
      {/* Enter gives the answer although the form holds a second field; the button is the page's. */}
      <button type="submit" hidden />
    </form>
  )
}

const NOTE_CAPTION: Record<NoteAnswerId, () => string> = {
  now: () => m['fix.written_now'](),
  lower: () => m['fix.a_little_lower'](),
  higher: () => m['fix.a_little_higher'](),
  'octave-down': () => m['fix.much_lower'](),
  'octave-up': () => m['fix.much_higher'](),
  gone: () => m['fix.take_it_out_hint'](),
}

function NoteAnswers({
  session,
  subject,
}: {
  session: FixSession
  subject: Subject & { kind: 'note' }
}) {
  const placeName = (place: Place) =>
    place.string === subject.place?.string
      ? m['fix.fret']({ fret: String(place.fret) })
      : m['fix.fret_on_string']({ fret: String(place.fret), string: String(place.string) })
  return (
    <div className="flex flex-col gap-2">
      <Tiles session={session} label={m['fix.answers_note']()}>
        {subject.answers.map((answer, index) => {
          const name =
            answer.id === 'gone'
              ? m['fix.no_note']()
              : answer.place
                ? placeName(answer.place)
                : m['fix.this_note']()
          const caption = NOTE_CAPTION[answer.id]()
          return (
            <Tile
              key={answer.id}
              id={answer.id}
              n={index + 1}
              name={name}
              caption={caption}
              spoken={`${name}, ${caption}`}
            />
          )
        })}
        {subject.place && (
          <Tile
            id={OWN}
            n={subject.answers.length + 1}
            name={m['fix.something_else']()}
            caption={m['fix.something_else_note']()}
            spoken={`${m['fix.something_else']()}, ${m['fix.something_else_note']()}`}
          />
        )}
      </Tiles>
      {session.answering.chosen === OWN && <OwnNote session={session} subject={subject} />}
    </div>
  )
}

function OwnNote({
  session,
  subject,
}: {
  session: FixSession
  subject: Subject & { kind: 'note' }
}) {
  const { grid, music } = usePractice()
  const { draft } = session.answering
  const place = draft.place ?? subject.place
  const tuning = music?.tab?.tuningMidi ?? []
  const { effective } = subject
  if (!place || !effective || !grid) return null
  const set = (next: Place) => session.setDraft({ ...draft, place: next })
  const end = draft.end ?? effective.offset_s
  const lengthen = (direction: 1 | -1) => {
    const tick = timeToTick(grid.grid, end) + (direction * PPQ) / 4
    const next = tickToTime(grid.grid, tick)
    if (next > effective.onset_s) session.setDraft({ ...draft, end: next })
  }
  const beats = (timeToTick(grid.grid, end) - timeToTick(grid.grid, effective.onset_s)) / PPQ
  const length = Math.round(beats * 4) / 4
  return (
    <div data-slot="own-note" className="flex flex-wrap items-start gap-x-5 gap-y-3 pt-1">
      <Field label={m['editor.string']()}>
        <NumberField
          value={place.string}
          min={1}
          max={tuning.length}
          step={1}
          inputLabel={m['editor.string']()}
          decrementLabel={m['editor.string_down']()}
          incrementLabel={m['editor.string_up']()}
          onValueChange={(string) => {
            if (string === null || string === place.string) return
            // The same note on another string; where that string can't play it, the fret stays.
            const sounding = (tuning[place.string - 1] ?? 0) + place.fret
            const fret = sounding - (tuning[string - 1] ?? 0)
            set({ string, fret: fret >= 0 && fret <= 24 ? fret : place.fret })
          }}
        />
      </Field>
      <Field label={m['editor.fret']()}>
        <NumberField
          value={place.fret}
          min={0}
          max={24}
          step={1}
          inputLabel={m['editor.fret']()}
          decrementLabel={m['editor.fret_down']()}
          incrementLabel={m['editor.fret_up']()}
          onValueChange={(fret) => fret !== null && fret !== place.fret && set({ ...place, fret })}
        />
      </Field>
      <Field label={m['editor.length']()}>
        <div className="flex items-center gap-1">
          <Button size="practice" onClick={() => lengthen(-1)}>
            {m['editor.shorter']()}
          </Button>
          <span aria-live="polite" className="min-w-16 text-center text-body-sm tabular-nums">
            {length === 1 ? m['fix.beat_long']() : m['fix.beats_long']({ beats: String(length) })}
          </span>
          <Button size="practice" onClick={() => lengthen(1)}>
            {m['editor.longer']()}
          </Button>
        </div>
      </Field>
      {subject.otherPlaces.length > 0 && (
        <Field label={m['fix.same_note_at']()}>
          <div className="flex flex-wrap gap-1">
            {subject.otherPlaces.map((other) => {
              const on = other.string === place.string && other.fret === place.fret
              return (
                <Button
                  key={`${other.string}-${other.fret}`}
                  size="practice"
                  variant={on ? 'selected' : 'outline'}
                  aria-pressed={on}
                  onClick={() => set(other)}
                >
                  {m['fix.fingering']({ string: String(other.string), fret: String(other.fret) })}
                </Button>
              )
            })}
          </div>
        </Field>
      )}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span aria-hidden className="text-label-sm text-muted-foreground">
        {label}
      </span>
      <div className="flex min-h-target-practice items-center">{children}</div>
    </div>
  )
}

/** A bar whose notes are mostly unsure: right as a whole (the main button), or note by note. */
function BarAnswer({
  session,
  subject,
}: {
  session: FixSession
  subject: Subject & { kind: 'bar' }
}) {
  const first = subject.notes[0]
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="max-w-prose text-body text-pretty text-muted-foreground">
        {m['fix.bar_help']()}
      </p>
      {first && (
        <Button
          size="practice"
          onClick={() => session.ask({ kind: 'bar', bar: first.bar, noteId: first.id })}
        >
          {m['fix.one_by_one']()}
        </Button>
      )}
    </div>
  )
}

/** A bar with nothing unsure asked about: which of its chords or notes is meant. */
function Choose({
  session,
  subject,
}: {
  session: FixSession
  subject: Subject & { kind: 'choose' }
}) {
  const { bar, chords, notes } = subject
  if (chords.length + notes.length === 0) {
    return <p className="text-body text-muted-foreground">{m['fix.nothing_written']()}</p>
  }
  return (
    <ul
      aria-label={m['fix.in_this_bar']()}
      data-slot="fix-choose"
      className="m-0 flex list-none flex-wrap gap-2 p-0"
    >
      {chords.map((chord) => (
        <li key={chord.id}>
          <Button
            size="practice"
            onClick={() => session.ask({ kind: 'bar', bar: chord.bar, chordId: chord.id })}
          >
            <span className="sr-only">{m['fix.the_chord']()} </span>
            <ChordSymbol name={chord.name} />
          </Button>
        </li>
      ))}
      {notes.map((note) => (
        <li key={note.id}>
          <Button
            size="practice"
            onClick={() => session.ask({ kind: 'bar', bar, noteId: note.id })}
          >
            {note.string !== undefined && note.fret !== undefined
              ? m['fix.fingering']({ string: String(note.string), fret: String(note.fret) })
              : m['fix.this_note']()}
          </Button>
        </li>
      ))}
    </ul>
  )
}
