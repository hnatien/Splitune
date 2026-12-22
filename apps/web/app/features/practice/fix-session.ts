import type { Chords, Notes } from '@splitune/music-core'
import { useEffect, useMemo, useRef } from 'react'
import { create } from 'zustand'
import { m } from '@/lib/i18n'
import { chordText } from '@/ui/chord-chip'
import { whereText } from './fix-labels'
import type { FixSearch } from './fix-page'
import {
  type ChordAnswer,
  chordAnswers,
  type NoteAnswer,
  noteAnswers,
  type Place,
} from './model/answers'
import { dismissRejected, useCorrections } from './model/corrections'
import {
  deleteNote,
  type Edit,
  markCorrect,
  placeNote,
  reopening,
  replaceAll,
  setChord,
  setNoteEnd,
  splitChord,
} from './model/edits'
import type { Hear } from './model/fix-listen'
import { buildQueue, type Spot, spotAfter, spotFor, stepSpot } from './model/fix-queue'
import { wrongOneIn } from './model/frequency'
import type { PracticeGrid } from './model/grid'
import { type ChordModel, chordsInBar, type NoteModel } from './model/view-model'
import { type PracticeValue, usePractice } from './practice-context'
import { type EditorTarget, usePracticeUi } from './practice-store'

// The Fix page's one question at a time (12 §4, 27 §3.8): what is asked about, the answers to
// choose from, and what choosing one does. A decision is one step of the edit history; which
// decisions stand is read from that history, so Undo, Revert and a refused edit all put a spot
// back without anything here being told.

/** The answer the learner makes themself. */
export interface Draft {
  chord?: { label: string; bass?: string | undefined; name: string } | undefined
  /** The typed chord starts on a later beat; what is written stays before it. */
  later?: boolean
  place?: Place | undefined
  end?: number | undefined
}

/** What the learner has chosen and heard for one question; a new question starts afresh. */
interface Answering {
  key: string
  chosen: string
  draft: Draft
  everywhere: boolean
  heard: boolean
}

interface Decision {
  /** Its step in the edit history (corrections.ts `group`). */
  group: string
  /** The spots it settled; none for a change to something that wasn't unsure. */
  spots: string[]
  kept: boolean
}

export type FixDialog = 'edits' | 'beat'

interface FixState {
  answering: Answering
  decisions: Decision[]
  skipped: string[]
  /** The last thing done, in words, while it can be undone. */
  last: { group: string; text: string; undone?: boolean } | null
  /** An edit the server refused was taken back. */
  refused: boolean
  finished: boolean
  dialog: FixDialog | null
  hear: Hear
  /** Only the part, or the whole song; null leaves it to the question (fix-listen.ts). */
  alone: boolean | null
}

const fresh = (key: string): Answering => ({
  key,
  chosen: 'now',
  draft: {},
  everywhere: false,
  heard: false,
})

const INITIAL: FixState = {
  answering: fresh(''),
  decisions: [],
  skipped: [],
  last: null,
  refused: false,
  finished: false,
  dialog: null,
  hear: 'both',
  alone: null,
}

export const useFix = create<FixState>()(() => INITIAL)

type Segment = Chords['segments'][number]
type NoteEntry = Notes['notes'][number]

interface Where {
  key: string
  bar: number
  endBar: number
  /** The spot it is, when it is one. */
  spot: Spot | undefined
  /** "Wrong about 1 time in n"; null when there is nothing to say. */
  oneIn: number | null
}

export type Subject = Where &
  (
    | {
        kind: 'chord'
        chord: ChordModel
        segment: Segment
        answers: ChordAnswer[]
        /** Every other chord with the same name: how many "Also change" would change. */
        others: number
        /** Where a chord typed for a later beat starts; none when it is one beat long. */
        later: { t: number; beat: number } | undefined
      }
    | {
        kind: 'note'
        note: NoteModel
        effective: NoteEntry | undefined
        place: Place | undefined
        answers: NoteAnswer[]
        otherPlaces: Place[]
        octave: boolean
        /** Its place among the unsure notes of a shaky bar being checked one by one. */
        nth: { n: number; of: number } | undefined
      }
    | { kind: 'bar'; notes: NoteModel[] }
    | { kind: 'choose'; chords: ChordModel[]; notes: NoteModel[] }
  )

/** The other ways to answer: a chord typed in, or a place on the neck and a length. */
export const OWN = 'own'

const endBarOf = (chord: ChordModel, grid: PracticeGrid) =>
  Math.max(chord.bar, grid.positionAt(Math.max(chord.t0, chord.t1 - 1e-3)).bar)

function subjectOf(
  target: NonNullable<EditorTarget>,
  queue: readonly Spot[],
  practice: PracticeValue,
): Subject | undefined {
  const { view, music, grid } = practice
  if (!view || !music || !grid) return undefined
  const chord = target.chordId ? view.chords.find((c) => c.id === target.chordId) : undefined
  const segment = chord && music.chords?.segments.find((s) => s.id === chord.id)
  if (chord && segment) {
    const raw = music.displayChords.find((c) => c.id === chord.id)?.confidence
    const middle =
      (Math.max(segment.t0, grid.barStart(chord.bar)) +
        Math.min(segment.t1, grid.barEnd(chord.bar))) /
      2
    const later = grid
      .beatsOf(chord.bar)
      .map((t, index) => ({ t, beat: index + 1 }))
      .filter(({ t }) => t > segment.t0 + 1e-3 && t < segment.t1 - 1e-3)
      .sort((a, b) => Math.abs(a.t - middle) - Math.abs(b.t - middle))[0]
    return {
      kind: 'chord',
      key: `chord:${chord.id}`,
      bar: chord.bar,
      endBar: endBarOf(chord, grid),
      spot: queue.find((s) => s.chordId === chord.id),
      oneIn: chord.confidence !== 'high' && raw !== undefined ? wrongOneIn(raw) : null,
      chord,
      segment,
      answers: chordAnswers(chord),
      others: replaceAll(music.chords?.segments ?? [], segment, segment).length,
      later,
    }
  }
  const note = target.noteId ? view.notes.find((n) => n.id === target.noteId) : undefined
  if (note) {
    const effective = music.tab?.notes.find((n) => n.id === note.id)
    const event = music.tab?.events.find((e) => e.note_id === note.id)
    const place =
      note.string !== undefined && note.fret !== undefined
        ? { string: note.string, fret: note.fret }
        : undefined
    const tuning = music.tab?.tuningMidi ?? []
    const octave = view.marks.get(note.id)?.octave !== undefined
    const unsure = view.unsureBars.has(note.bar)
      ? view.notes.filter((n) => n.bar === note.bar && n.confidence === 'low')
      : []
    const nth = unsure.findIndex((n) => n.id === note.id)
    return {
      kind: 'note',
      key: `note:${note.id}`,
      bar: note.bar,
      endBar: note.bar,
      spot: spotFor(queue, { bar: note.bar, noteId: note.id }),
      oneIn: note.confidence !== 'high' && effective ? wrongOneIn(effective.confidence) : null,
      note,
      effective,
      place,
      answers: place
        ? noteAnswers(
            // What is written, which an out-of-range note's own pitch is not (26 §5, 8va).
            { pitch: (tuning[place.string - 1] ?? note.pitch - place.fret) + place.fret, place },
            tuning,
            { octave },
          )
        : [{ id: 'now' }, { id: 'gone' }],
      otherPlaces: (event?.alt_fingerings ?? []).map(({ string, fret }) => ({ string, fret })),
      octave,
      nth: nth >= 0 && unsure.length > 1 ? { n: nth + 1, of: unsure.length } : undefined,
    }
  }
  const bar = Math.min(grid.lastBar, Math.max(grid.firstBar, target.bar))
  const endBar = Math.max(bar, Math.min(grid.lastBar, target.endBar ?? bar))
  const notes = view.notes
    .filter((n) => n.bar >= bar && n.bar <= endBar)
    .sort((a, b) => a.onset - b.onset || a.pitch - b.pitch)
  const spot = queue.find((s) => s.kind === 'bar' && s.startBar === bar)
  if (spot && !target.choose) {
    const unsure = notes.filter((n) => n.confidence === 'low')
    const ids = new Set(unsure.map((n) => n.id))
    return {
      kind: 'bar',
      key: spot.id,
      bar,
      endBar: bar,
      spot,
      oneIn: wrongOneIn(
        (music.tab?.notes ?? []).filter((n) => ids.has(n.id)).map((n) => n.confidence),
      ),
      notes: unsure,
    }
  }
  return {
    kind: 'choose',
    key: `choose:${bar}`,
    bar,
    endBar,
    spot: undefined,
    oneIn: null,
    chords: chordsInBar(view.chords, grid, bar),
    notes,
  }
}

const targetOf = (spot: Spot): NonNullable<EditorTarget> => ({
  kind: 'bar',
  bar: spot.startBar,
  endBar: spot.endBar,
  chordId: spot.chordId,
  noteId: spot.noteId,
})

const ask = (editor: EditorTarget) => {
  usePracticeUi.setState({ editor })
  useFix.setState({ finished: false })
}

export interface FixSession {
  subject: Subject | undefined
  /** The spots still unsure, the skipped ones among them. */
  open: Spot[]
  skipped: ReadonlySet<string>
  done: { kept: number; changed: number; spots: number }
  answering: Answering
  /** The main button: what it says, and whether the answer chosen can be given. */
  primary: { label: string; ready: boolean }
  choose: (id: string) => void
  setDraft: (draft: Draft) => void
  setEverywhere: (on: boolean) => void
  decide: (as?: string) => void
  skip: () => void
  step: (direction: 1 | -1) => void
  goTo: (spot: Spot) => void
  ask: (editor: NonNullable<EditorTarget>) => void
  tapBar: (bar: number) => void
  goThroughSkipped: () => void
  undo: () => void
  redo: () => void
}

/** The answer chosen for a chord, whichever way it was given. */
export function chosenChord(subject: Subject & { kind: 'chord' }, answering: Answering) {
  if (answering.chosen === OWN) return answering.draft.chord
  return subject.answers.find((a) => a.id === answering.chosen) ?? subject.answers[0]
}

export function useFixSession(search: FixSearch): FixSession {
  const practice = usePractice()
  const { view, music, grid, musicCurrent, resumed } = practice
  const target = usePracticeUi((s) => s.editor)
  const state = useFix()
  const history = useCorrections((s) => s.undo)
  const rejected = useCorrections((s) => s.rejected)

  const standing = useMemo(() => {
    const groups = new Set(history.map((entry) => entry.group))
    return state.decisions.filter((d) => groups.has(d.group))
  }, [history, state.decisions])
  const queue = useMemo(
    () => (view && music && grid ? buildQueue(view, music, grid) : []),
    [view, music, grid],
  )
  // Until the Worker has answered, what was just settled is still in the music's queue.
  const open = useMemo(() => {
    if (musicCurrent) return queue
    const settled = new Set(standing.flatMap((d) => d.spots))
    return queue.filter((spot) => !settled.has(spot.id))
  }, [queue, musicCurrent, standing])
  const done = useMemo(() => {
    const unsure = new Set(open.map((spot) => spot.id))
    const settled = new Set<string>()
    let kept = 0
    let changed = 0
    for (const decision of standing) {
      const own = decision.spots.filter((id) => !unsure.has(id))
      if (decision.spots.length > 0 && own.length === 0) continue
      for (const id of own) settled.add(id)
      if (decision.kept) kept++
      else changed++
    }
    return { kept, changed, spots: settled.size }
  }, [open, standing])
  const skipped = useMemo(() => new Set(state.skipped), [state.skipped])

  // What the question was stays up while the music it is about is worked out again.
  const now = target && !state.finished ? subjectOf(target, queue, practice) : undefined
  const before = useRef<Subject>(undefined)
  const wanted = target?.noteId ?? target?.chordId
  const missing =
    wanted !== undefined && now?.kind === 'choose' && !musicCurrent && target?.choose !== true
  const subject = missing ? before.current : now
  useEffect(() => {
    before.current = subject
  })

  const key = subject?.key ?? ''
  const answering = state.answering.key === key ? state.answering : fresh(key)
  const answer = (patch: Partial<Answering>) =>
    useFix.setState({ answering: { ...answering, ...patch } })

  // Where the page opens (27 §3.8): what was tapped, the bar E was pressed in, else the spot J, K
  // or Fix asks for: the first or the last of the queue.
  const started = useRef(false)
  useEffect(() => {
    if (!resumed || !view || !grid || started.current) return
    started.current = true
    const { bar, end, note, chord, step } = search
    if (bar === undefined) {
      const first = step === 'previous' ? queue.at(-1) : queue[0]
      if (first) ask(targetOf(first))
      return
    }
    // Before the first downbeat the playhead is in no bar yet: E takes the first one.
    const at = Math.min(grid.lastBar, Math.max(grid.firstBar, bar - 1))
    const spot = note || chord ? undefined : spotFor(queue, { bar: at })
    ask(
      spot
        ? targetOf(spot)
        : {
            kind: 'bar',
            bar: at,
            ...(end !== undefined ? { endBar: end - 1 } : {}),
            ...(note ? { noteId: note } : {}),
            ...(chord ? { chordId: chord } : {}),
          },
    )
  }, [resumed, view, grid, queue, search])

  useEffect(() => () => useFix.setState(INITIAL), [])

  useEffect(() => {
    if (rejected === 0) return
    useFix.setState({ refused: true, last: null })
    dismissRejected()
  }, [rejected])

  /** On to the next spot that is neither settled nor skipped, or to the end. */
  const moveOn = (from: string | undefined, past: Iterable<string>) => {
    const next = spotAfter(open, from, new Set(past))
    if (next) ask(targetOf(next))
    else {
      usePracticeUi.setState({ editor: null })
      useFix.setState({ finished: true })
      practice.send({ type: 'PAUSE' })
    }
  }

  const decide = (as?: string) => {
    if (!subject || subject.kind === 'choose') return
    const plan = planOf(subject, as ? { ...answering, chosen: as } : answering, practice)
    if (!plan) return
    if (plan.edits.length === 0) {
      moveOn(subject.spot?.id, state.skipped)
      return
    }
    const group = practice.edit(plan.edits)
    if (group === null) return
    // Every spot these edits settle: the same chord elsewhere may have been one too.
    const touched = new Set(
      plan.edits.flatMap(({ op }) =>
        op.op === 'set_chord' || op.op === 'split_chord'
          ? [`chord:${op.segment_id}`]
          : op.op === 'mark_correct'
            ? [`chord:${op.entity_id}`, `note:${op.entity_id}`]
            : 'note_id' in op
              ? [`note:${op.note_id}`]
              : [],
      ),
    )
    const settled = open.filter((s) => touched.has(s.id)).map((s) => s.id)
    if (subject.kind === 'bar') settled.push(subject.key)
    useFix.setState((s) => ({
      decisions: [...s.decisions, { group, spots: settled, kept: plan.kept }],
      skipped: s.skipped.filter((id) => !settled.includes(id)),
      last: { group, text: plan.text },
      refused: false,
    }))
    // Checking a shaky bar one by one: its next unsure note, before the next spot.
    if (subject.kind === 'note' && subject.nth && view) {
      const rest = view.notes.filter(
        (n) => n.bar === subject.bar && n.confidence === 'low' && n.id !== subject.note.id,
      )
      const next = rest.find((n) => n.onset >= subject.note.onset) ?? rest[0]
      if (next) {
        ask({ kind: 'bar', bar: next.bar, noteId: next.id })
        return
      }
    }
    moveOn(subject.spot?.id, [...state.skipped, ...settled])
  }

  const skip = () => {
    if (!subject) return
    const id = subject.spot?.id
    const past = id && !skipped.has(id) ? [...state.skipped, id] : state.skipped
    useFix.setState({ skipped: past, last: null, refused: false })
    moveOn(id, past)
  }

  const step = (direction: 1 | -1) => {
    const next = stepSpot(open, subject?.spot?.id, direction)
    if (next) ask(targetOf(next))
  }

  const tapBar = (bar: number) => {
    const spot = spotFor(open, { bar })
    if (spot && spot.id !== subject?.spot?.id) ask(targetOf(spot))
    else ask({ kind: 'bar', bar, choose: true })
  }

  /** Undo and Redo show where they acted: the page asks about it again. */
  const travel = (which: 'undo' | 'redo') => {
    const entry = useCorrections.getState()[which].at(-1)
    if (!entry) return
    const { group } = entry
    const first = useCorrections.getState()[which].find((e) => e.group === group) ?? entry
    if (which === 'undo') practice.undo()
    else practice.redo()
    useFix.setState({ last: { group, text: '', undone: which === 'undo' }, refused: false })
    const { op } = first
    const bar = target?.bar ?? subject?.bar ?? 0
    const chordId =
      op.op === 'set_chord' || op.op === 'split_chord'
        ? op.segment_id
        : op.op === 'mark_correct' && view?.chords.some((c) => c.id === op.entity_id)
          ? op.entity_id
          : undefined
    const noteId =
      'note_id' in op ? op.note_id : op.op === 'mark_correct' && !chordId ? op.entity_id : undefined
    if (chordId || noteId) {
      const at =
        view?.chords.find((c) => c.id === chordId)?.bar ??
        view?.notes.find((n) => n.id === noteId)?.bar ??
        bar
      ask({ kind: 'bar', bar: at, chordId, noteId })
    } else if (state.finished && target === null && open[0]) ask(targetOf(open[0]))
  }

  return {
    subject,
    open,
    skipped,
    done,
    answering,
    primary: primaryOf(subject, answering, practice),
    choose: (id) => answer({ chosen: id }),
    setDraft: (draft) => answer({ chosen: OWN, draft }),
    setEverywhere: (everywhere) => answer({ everywhere }),
    decide,
    skip,
    step,
    goTo: (spot) => ask(targetOf(spot)),
    ask,
    tapBar,
    goThroughSkipped: () => {
      useFix.setState({ skipped: [], last: null })
      const first = open[0]
      if (first) ask(targetOf(first))
    },
    undo: () => travel('undo'),
    redo: () => travel('redo'),
  }
}

/** The edits an answer makes and what they are called, or null when it isn't complete. No edits:
 * nothing was in doubt and nothing changes. */
function planOf(
  subject: Exclude<Subject, { kind: 'choose' }>,
  answering: Answering,
  { music, view }: PracticeValue,
): { edits: Edit[]; text: string; kept: boolean } | null {
  const where = whereText(subject.bar, subject.endBar)
  if (subject.kind === 'bar') {
    return {
      edits: subject.notes.map((note) => markCorrect('notes', note.id)),
      text: m['fix.kept_notes']({ count: String(subject.notes.length), where }),
      kept: true,
    }
  }
  if (subject.kind === 'chord') {
    const { chord, segment, later } = subject
    const segments = music?.chords?.segments ?? []
    const unsure = new Set(view?.chords.filter((c) => c.confidence === 'low').map((c) => c.id))
    const name = chordText(chord.name)
    if (answering.chosen === 'now') {
      return {
        edits: chord.confidence === 'high' ? [] : [markCorrect('chords', segment.id)],
        text: m['fix.kept']({ name, where }),
        kept: true,
      }
    }
    const to = chosenChord(subject, answering)
    if (!to) return null
    const toName = chordText(to.name)
    if (answering.chosen === OWN && answering.draft.later && later) {
      return {
        edits: [
          splitChord(segment, segments, later.t, to.label),
          // What is written stays before it, and is no longer in doubt.
          ...(chord.confidence === 'high' ? [] : [markCorrect('chords', segment.id)]),
        ],
        text: m['fix.changed_later']({ to: toName, beat: String(later.beat), where }),
        kept: false,
      }
    }
    const reopen = (edit: Edit): Edit =>
      edit.op.op === 'set_chord' && unsure.has(edit.op.segment_id)
        ? reopening(edit, edit.op.segment_id)
        : edit
    const own = setChord(segment, to.label)
    if (to.bass !== undefined && own.op.op === 'set_chord') own.op.bass = to.bass
    const others = answering.everywhere
      ? replaceAll(segments, segment, { label: to.label, bass: to.bass })
      : []
    const text = m['fix.changed']({ from: name, to: toName, where })
    return {
      edits: [own, ...others].map(reopen),
      text:
        others.length > 0
          ? m['fix.changed_more']({ from: name, to: toName, count: String(others.length + 1) })
          : text,
      kept: false,
    }
  }
  const { note, effective, place } = subject
  const low = note.confidence === 'low'
  const reopen = (edit: Edit) => (low ? reopening(edit, note.id) : edit)
  if (answering.chosen === 'now') {
    return {
      edits: note.confidence === 'high' ? [] : [markCorrect('notes', note.id)],
      text: m['fix.kept_note']({ where }),
      kept: true,
    }
  }
  if (!effective) return null
  if (answering.chosen === 'gone') {
    return {
      edits: [reopen(deleteNote(effective))],
      text: m['fix.took_out']({ where }),
      kept: false,
    }
  }
  const { draft } = answering
  const to =
    answering.chosen === OWN
      ? (draft.place ?? place)
      : subject.answers.find((a) => a.id === answering.chosen)?.place
  if (!place || !to) return null
  const edits: Edit[] = []
  if (to.string !== place.string || to.fret !== place.fret) {
    const moved = placeNote(effective, place, to, music?.tab?.tuningMidi ?? [])
    if (!moved) return null
    edits.push(reopen(moved))
  }
  if (answering.chosen === OWN && draft.end !== undefined) {
    const ended = setNoteEnd(effective, draft.end)
    if (ended) edits.push(reopen(ended))
  }
  if (edits.length === 0) return null
  return {
    edits,
    text:
      to.string === place.string && to.fret === place.fret
        ? m['fix.changed_length']({ where })
        : m['fix.moved_note']({ string: String(to.string), fret: String(to.fret), where }),
    kept: false,
  }
}

/** What the main button will do, in words. */
function primaryOf(
  subject: Subject | undefined,
  answering: Answering,
  practice: PracticeValue,
): FixSession['primary'] {
  if (!subject || subject.kind === 'choose') return { label: '', ready: false }
  const plan = planOf(subject, answering, practice)
  const ready = plan !== null
  if (subject.kind === 'bar') {
    return { label: m['fix.keep_all']({ count: String(subject.notes.length) }), ready }
  }
  if (answering.chosen === 'now' && plan?.edits.length === 0) {
    return { label: m['fix.leave_it'](), ready }
  }
  if (subject.kind === 'chord') {
    if (answering.chosen === 'now') {
      return { label: m['fix.keep']({ name: chordText(subject.chord.name) }), ready }
    }
    const to = chosenChord(subject, answering)
    return {
      label: to ? m['fix.change_to']({ name: chordText(to.name) }) : m['fix.change_chord'](),
      ready,
    }
  }
  if (answering.chosen === 'now') return { label: m['fix.keep_note'](), ready }
  if (answering.chosen === 'gone') return { label: m['fix.take_out'](), ready }
  const to =
    answering.chosen === OWN
      ? answering.draft.place
      : subject.answers.find((a) => a.id === answering.chosen)?.place
  return {
    label: to ? m['fix.change_to_fret']({ fret: String(to.fret) }) : m['fix.change_note'](),
    ready,
  }
}
