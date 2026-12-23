import { nudgeBeat, shiftDownbeat, tempoOctave } from '../grid/beatgrid.ts'
import type {
  Beats,
  ChordSegment,
  Chords,
  CorrectionOp,
  Note,
  Notes,
  SectionSegment,
  Sections,
} from '../types.ts'

// Effective view = artefact ⊕ ops applied in `rev` order (05-analysis-schema.md "Corrections
// overlay"). Ops for another artefact kind are ignored; ops whose target entity does not exist
// (deleted earlier, or from another artefact version) are reported in `skipped` by index.
// User-edited entities get confidence 1: the learner's correction is not uncertain.

export interface FretPin {
  string: number
  fret: number
}

export interface Applied<T> {
  value: T
  skipped: number[]
}

export interface AppliedNotes extends Applied<Notes> {
  pins: ReadonlyMap<string, FretPin>
}

/**
 * The comment of a `report_wrong` that takes a decision back (doc 12 §4). The overlay is
 * append-only and a corrected chord or note counts as sure, so the undo of a decision on an unsure
 * one puts the value back and then this: it is as unsure as it was transcribed.
 */
export const TAKEN_BACK = 'undo:mark_correct'

const NO_PINS: ReadonlyMap<string, FretPin> = new Map()

// The bend and the audio's string cue were measured for the transcribed pitch: they go when the
// learner changes it and come back with it.
function withPitchCues(note: Note, pitch: number, original: Note | undefined): Note {
  const { bend_cents: _bend, string_probs: _probs, ...rest } = note
  const out: Note = { ...rest, pitch_midi: pitch }
  if (pitch !== original?.pitch_midi) return out
  if (original.bend_cents !== undefined) out.bend_cents = original.bend_cents
  if (original.string_probs !== undefined) out.string_probs = original.string_probs
  return out
}

export function applyNoteCorrections(notes: Notes, ops: readonly CorrectionOp[]): AppliedNotes {
  if (ops.length === 0) return { value: notes, skipped: [], pins: NO_PINS }
  const byId = new Map<string, Note>(notes.notes.map((n) => [n.id, n]))
  const pins = new Map<string, FretPin>()
  const transcribed = (id: string) => notes.notes.find((n) => n.id === id)
  const skipped: number[] = []
  ops.forEach((op, index) => {
    switch (op.op) {
      case 'set_note': {
        const note = byId.get(op.note_id)
        if (note === undefined) {
          skipped.push(index)
          return
        }
        const { pitch_midi, onset_s, offset_s, string, fret } = op.patch
        if (pitch_midi !== undefined || onset_s !== undefined || offset_s !== undefined) {
          const onset = onset_s ?? note.onset_s
          byId.set(note.id, {
            ...(pitch_midi === undefined
              ? note
              : withPitchCues(note, pitch_midi, transcribed(op.note_id))),
            onset_s: onset,
            offset_s: Math.max(onset, offset_s ?? note.offset_s),
            confidence: 1,
          })
        }
        if (string !== undefined && fret !== undefined) pins.set(note.id, { string, fret })
        // A pin names the place of one pitch: a new pitch, or an undo that puts the old one back,
        // leaves the note without one.
        else if (pitch_midi !== undefined) pins.delete(note.id)
        return
      }
      case 'add_note': {
        if (byId.has(op.note.id)) {
          skipped.push(index)
          return
        }
        byId.set(op.note.id, {
          ...op.note,
          offset_s: Math.max(op.note.onset_s, op.note.offset_s),
          confidence: 1,
        })
        return
      }
      case 'delete_note': {
        if (!byId.delete(op.note_id)) skipped.push(index)
        pins.delete(op.note_id)
        return
      }
      case 'report_wrong': {
        if (op.comment !== TAKEN_BACK) return
        const note = byId.get(op.entity_id)
        const original = transcribed(op.entity_id)
        if (note && original) byId.set(note.id, { ...note, confidence: original.confidence })
        return
      }
      default:
        return
    }
  })
  return { value: { ...notes, notes: [...byId.values()] }, skipped, pins }
}

function uniqueId(base: string, taken: ReadonlySet<string>): string {
  let n = 1
  while (taken.has(`${base}.${n}`)) n++
  return `${base}.${n}`
}

export function applyChordCorrections(
  chords: Chords,
  ops: readonly CorrectionOp[],
): Applied<Chords> {
  if (ops.length === 0) return { value: chords, skipped: [] }
  let segments: ChordSegment[] = [...chords.segments]
  const skipped: number[] = []
  ops.forEach((op, index) => {
    if (op.op === 'set_chord') {
      const i = segments.findIndex((s) => s.id === op.segment_id)
      const segment = segments[i]
      if (segment === undefined) {
        skipped.push(index)
        return
      }
      const { bass: _bass, ...rest } = segment
      const updated: ChordSegment = { ...rest, label: op.label, confidence: 1 }
      if (op.bass !== undefined) updated.bass = op.bass
      segments = segments.with(i, updated)
    } else if (op.op === 'split_chord') {
      const i = segments.findIndex((s) => s.id === op.segment_id)
      const segment = segments[i]
      if (segment === undefined || op.at_s <= segment.t0 || op.at_s >= segment.t1) {
        skipped.push(index)
        return
      }
      const { bass: _bass, ...rest } = segment
      const tail: ChordSegment = {
        ...rest,
        id: uniqueId(segment.id, new Set(segments.map((s) => s.id))),
        t0: op.at_s,
        label: op.label,
        confidence: 1,
        top_k: [],
      }
      segments = [
        ...segments.slice(0, i),
        { ...segment, t1: op.at_s },
        tail,
        ...segments.slice(i + 1),
      ]
    } else if (op.op === 'mark_correct') {
      // Confirmed, so its name loses the "?" that build-tab.ts prints for an unsure one (12 §4).
      segments = segments.map((s) => (s.id === op.entity_id ? { ...s, confidence: 1 } : s))
    } else if (op.op === 'report_wrong' && op.comment === TAKEN_BACK) {
      const transcribed = chords.segments.find((s) => s.id === op.entity_id)
      if (!transcribed) return
      segments = segments.map((s) =>
        s.id === op.entity_id ? { ...s, confidence: transcribed.confidence } : s,
      )
    }
  })
  return { value: { ...chords, segments }, skipped }
}

// Indices of beat ops that another op takes back. Undoing "tempo is half" appends "tempo is
// double"; running both would not give the first grid back (the dropped beats return as midpoints,
// under new ids), so the pair is left out instead. The same for a downbeat moved there and back.
function takenBack(ops: readonly CorrectionOp[]): Set<number> {
  const out = new Set<number>()
  ops.forEach((op, index) => {
    if (op.op !== 'tempo_octave' && op.op !== 'shift_downbeat') return
    const undoes = (earlier: CorrectionOp) =>
      op.op === 'tempo_octave'
        ? earlier.op === 'tempo_octave' && earlier.factor !== op.factor
        : earlier.op === 'shift_downbeat' && earlier.by_beats === -op.by_beats
    const pair = ops.findLastIndex((e, i) => i < index && !out.has(i) && undoes(e))
    if (pair < 0) return
    out.add(pair)
    out.add(index)
  })
  return out
}

export function applyBeatCorrections(beats: Beats, ops: readonly CorrectionOp[]): Applied<Beats> {
  if (ops.length === 0) return { value: beats, skipped: [] }
  let value = beats
  const skipped: number[] = []
  const undone = takenBack(ops)
  ops.forEach((op, index) => {
    if (undone.has(index)) return
    if (op.op === 'shift_downbeat') value = shiftDownbeat(value, op.by_beats)
    else if (op.op === 'tempo_octave') value = tempoOctave(value, op.factor)
    else if (op.op === 'nudge_beat') {
      const nudged = nudgeBeat(value, op.beat_id, op.delta_s)
      if (nudged === null) skipped.push(index)
      else value = nudged
    }
  })
  return { value, skipped }
}

export function applySectionCorrections(
  sections: Sections,
  ops: readonly CorrectionOp[],
): Applied<Sections> {
  if (ops.length === 0) return { value: sections, skipped: [] }
  let segments: SectionSegment[] = [...sections.segments]
  const skipped: number[] = []
  ops.forEach((op, index) => {
    if (op.op !== 'set_section') return
    const i = segments.findIndex((s) => s.id === op.segment_id)
    const segment = segments[i]
    if (segment === undefined) skipped.push(index)
    else segments = segments.with(i, { ...segment, label: op.label })
  })
  return { value: { ...sections, segments }, skipped }
}

type Correctable = Notes | Chords | Beats | Sections

// Generic entry point: dispatches on the artefact kind and returns the effective artefact.
export function applyCorrections<T extends Correctable>(
  artefact: T,
  ops: readonly CorrectionOp[],
): T
export function applyCorrections(artefact: Correctable, ops: readonly CorrectionOp[]): Correctable {
  if (artefact.artefact === 'beats') return applyBeatCorrections(artefact as Beats, ops).value
  if (artefact.artefact === 'chords') return applyChordCorrections(artefact as Chords, ops).value
  if (artefact.artefact === 'sections') {
    return applySectionCorrections(artefact as Sections, ops).value
  }
  return applyNoteCorrections(artefact as Notes, ops).value
}
