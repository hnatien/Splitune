import {
  applyChordCorrections,
  applyNoteCorrections,
  type Beats,
  type Chords,
  type Note,
  type Notes,
} from '@splitune/music-core'
import { confirmedEntities, UNCONFIRM } from './confirmed'
import type { Op } from './corrections'

// Editor operations (27 §3.7.4) as correction ops with their inverses, computed from the effective
// view the edit started from. The overlay is append-only, so undo appends the inverse.

export interface Edit {
  kind: 'chords' | 'notes' | 'beats'
  op: Op
  inverse: Op | null
  /** Sent right after `op`, and right after `inverse`, as part of the same edit. */
  opThen?: Op
  inverseThen?: Op
}

type Segment = Chords['segments'][number]

export function setChord(segment: Segment, label: string): Edit {
  const inverse: Op = { op: 'set_chord', segment_id: segment.id, label: segment.label }
  if (segment.bass !== undefined) inverse.bass = segment.bass
  return { kind: 'chords', op: { op: 'set_chord', segment_id: segment.id, label }, inverse }
}

// music-core names the new tail `${id}.${n}` with the first free n (applyChordCorrections).
export function splitChord(
  segment: Segment,
  segments: readonly Segment[],
  atSeconds: number,
  label: string,
): Edit {
  const taken = new Set(segments.map((s) => s.id))
  let n = 1
  while (taken.has(`${segment.id}.${n}`)) n++
  return {
    kind: 'chords',
    op: { op: 'split_chord', segment_id: segment.id, at_s: atSeconds, label },
    // Not a merge, but it sounds and reads the same: the tail gets the original chord back.
    inverse: { op: 'set_chord', segment_id: `${segment.id}.${n}`, label: segment.label },
  }
}

export interface Placement {
  string: number
  fret: number
}

/** Moves a note to another fret (its pitch follows) or string (its pitch stays). */
export function placeNote(
  note: Note,
  from: Placement,
  to: Placement,
  tuningMidi: readonly number[],
): Edit | null {
  const open = tuningMidi[to.string - 1]
  if (open === undefined || to.fret < 0 || to.fret > 24) return null
  const pitch = open + to.fret
  if (pitch < 21 || pitch > 108) return null
  return {
    kind: 'notes',
    op: {
      op: 'set_note',
      note_id: note.id,
      patch: { pitch_midi: pitch, string: to.string, fret: to.fret },
    },
    inverse: {
      op: 'set_note',
      note_id: note.id,
      patch: { pitch_midi: note.pitch_midi, string: from.string, fret: from.fret },
    },
  }
}

export function setNoteEnd(note: Note, offsetSeconds: number): Edit | null {
  if (offsetSeconds <= note.onset_s) return null
  return {
    kind: 'notes',
    op: { op: 'set_note', note_id: note.id, patch: { offset_s: offsetSeconds } },
    inverse: { op: 'set_note', note_id: note.id, patch: { offset_s: note.offset_s } },
  }
}

export function deleteNote(note: Note): Edit {
  const { confidence: _c, confidence_raw: _r, low_band_energy: _e, ...rest } = note
  return {
    kind: 'notes',
    op: { op: 'delete_note', note_id: note.id },
    inverse: { op: 'add_note', note: rest },
  }
}

export { confirmedEntities, UNCONFIRM }

const takeBack = (entityId: string): Op => ({
  op: 'report_wrong',
  entity_id: entityId,
  comment: UNCONFIRM,
})

/** An edit of an unsure chord or note: undone, it is unsure again (a correction counts as sure). */
export const reopening = (edit: Edit, entityId: string): Edit => ({
  ...edit,
  inverseThen: takeBack(entityId),
})

export function markCorrect(kind: Edit['kind'], entityId: string): Edit {
  return {
    kind,
    op: { op: 'mark_correct', entity_id: entityId },
    inverse: takeBack(entityId),
  }
}

/**
 * "Replace all in this song" (12 §4): the same change for every other chord that had the label
 * (and bass) `from` had before it was changed, one op each so each can be reverted on its own.
 */
export function replaceAll(
  segments: readonly Segment[],
  from: Pick<Segment, 'id' | 'label' | 'bass'>,
  to: { label: string; bass?: string | undefined },
): Edit[] {
  return segments
    .filter((s) => s.id !== from.id && s.label === from.label && s.bass === from.bass)
    .map((segment) => {
      const edit = setChord(segment, to.label)
      if (to.bass !== undefined && edit.op.op === 'set_chord') edit.op.bass = to.bass
      return edit
    })
}

/** One-tap metronome fixes (12 §5, `practice.beat_off`). */
export function beatFix(fix: 'half' | 'double' | 'shift'): Edit {
  if (fix === 'shift') {
    return {
      kind: 'beats',
      op: { op: 'shift_downbeat', by_beats: 1 },
      inverse: { op: 'shift_downbeat', by_beats: -1 },
    }
  }
  return {
    kind: 'beats',
    op: { op: 'tempo_octave', factor: fix },
    inverse: { op: 'tempo_octave', factor: fix === 'half' ? 'double' : 'half' },
  }
}

/**
 * "Revert" in Your edits: `ops[index]` taken back as an edit of its own. A chord or note that was
 * never changed before it goes back to what was transcribed, so it is as unsure as it was then.
 */
export function revertEdit(
  kind: Edit['kind'],
  base: Chords | Notes | Beats,
  ops: readonly Op[],
  index: number,
): Edit | null {
  const op = ops[index]
  const inverse = revertOp(kind, base, ops, index)
  if (!op || !inverse) return null
  const id = op.op === 'set_chord' ? op.segment_id : 'note_id' in op ? op.note_id : undefined
  const changed = (other: Op) =>
    ('segment_id' in other && other.segment_id === id) ||
    ('note_id' in other && other.note_id === id)
  return {
    kind,
    op: inverse,
    inverse: op,
    ...(id !== undefined && !ops.slice(0, index).some(changed) ? { opThen: takeBack(id) } : {}),
  }
}

/**
 * The op that undoes `ops[index]` given the artefact it applies to (corrections history "Revert",
 * 27 §3.8): the state just before it is replayed from the base. Null when there is nothing to
 * undo (reports) or the target no longer exists.
 */
export function revertOp(
  kind: Edit['kind'],
  base: Chords | Notes | Beats,
  ops: readonly Op[],
  index: number,
): Op | null {
  const op = ops[index]
  if (!op) return null
  const before = ops.slice(0, index)
  switch (op.op) {
    case 'set_chord':
    case 'split_chord': {
      if (kind !== 'chords') return null
      const state = applyChordCorrections(base as Chords, before).value.segments
      const segment = state.find((s) => s.id === op.segment_id)
      if (!segment) return null
      return op.op === 'set_chord'
        ? setChord(segment, segment.label).op
        : splitChord(segment, state, op.at_s, op.label).inverse
    }
    case 'set_note': {
      if (kind !== 'notes') return null
      const applied = applyNoteCorrections(base as Notes, before)
      const note = applied.value.notes.find((n) => n.id === op.note_id)
      if (!note) return null
      const patch: Extract<Op, { op: 'set_note' }>['patch'] = {}
      if (op.patch.pitch_midi !== undefined) patch.pitch_midi = note.pitch_midi
      if (op.patch.onset_s !== undefined) patch.onset_s = note.onset_s
      if (op.patch.offset_s !== undefined) patch.offset_s = note.offset_s
      const pin = applied.pins.get(note.id)
      if (pin && op.patch.string !== undefined) {
        patch.string = pin.string
        patch.fret = pin.fret
      }
      return { op: 'set_note', note_id: note.id, patch }
    }
    case 'delete_note': {
      if (kind !== 'notes') return null
      const note = applyNoteCorrections(base as Notes, before).value.notes.find(
        (n) => n.id === op.note_id,
      )
      return note ? deleteNote(note).inverse : null
    }
    case 'add_note':
      return { op: 'delete_note', note_id: op.note.id }
    case 'shift_downbeat':
      return { op: 'shift_downbeat', by_beats: -op.by_beats }
    case 'tempo_octave':
      return { op: 'tempo_octave', factor: op.factor === 'double' ? 'half' : 'double' }
    case 'nudge_beat':
      return { op: 'nudge_beat', beat_id: op.beat_id, delta_s: -op.delta_s }
    case 'mark_correct':
      return confirmedEntities(ops).has(op.entity_id)
        ? markCorrect(kind, op.entity_id).inverse
        : null
    default:
      return null
  }
}
