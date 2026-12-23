import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  applyBeatCorrections,
  applyChordCorrections,
  applyCorrections,
  applyNoteCorrections,
  applySectionCorrections,
  TAKEN_BACK,
} from '../src/index.ts'
import type { Sections } from '../src/types.ts'
import { fixture, fixtures, makeNotes } from './helpers.ts'

describe('applyCorrections', () => {
  it('is the identity for an empty op list (property)', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            onset_s: fc.double({ min: 0, max: 100, noNaN: true }),
            pitch_midi: fc.integer({ min: 21, max: 108 }),
          }),
        ),
        (raw) => {
          const notes = makeNotes(raw)
          expect(applyCorrections(notes, [])).toBe(notes)
          expect(applyCorrections(notes, [])).toStrictEqual(makeNotes(raw))
        },
      ),
    )
    for (const artefact of [fixtures.beats(), fixtures.chords(), fixture<Sections>('sections')]) {
      expect(applyCorrections(artefact, [])).toBe(artefact)
    }
  })

  it('applies note ops in order and pins fingerings', () => {
    const ops = fixtures.corrections()
    const { value, pins, skipped } = applyNoteCorrections(fixtures.notes(), ops)
    const ids = value.notes.map((n) => n.id)
    expect(ids).not.toContain('n000027')
    expect(ids).toContain('u000001')
    expect(value.notes.find((n) => n.id === 'n000013')).toMatchObject({
      pitch_midi: 57,
      confidence: 1,
    })
    expect(pins.get('n000013')).toEqual({ string: 3, fret: 2 })
    expect(skipped).toEqual([])
  })

  it('reports ops whose target no longer exists instead of failing', () => {
    const { skipped } = applyNoteCorrections(fixtures.notes(), [
      { op: 'delete_note', note_id: 'n000001' },
      { op: 'set_note', note_id: 'n000001', patch: { pitch_midi: 40 } },
      {
        op: 'add_note',
        note: { id: 'n000002', onset_s: 1, offset_s: 2, pitch_midi: 50, stem_id: 'guitar' },
      },
    ])
    expect(skipped).toEqual([1, 2])
  })

  it('keeps offset ≥ onset when a patch moves the onset past it', () => {
    const notes = makeNotes([{ id: 'a', onset_s: 1, offset_s: 1.2 }])
    const { value } = applyNoteCorrections(notes, [
      { op: 'set_note', note_id: 'a', patch: { onset_s: 2 } },
    ])
    expect(value.notes[0]).toMatchObject({ onset_s: 2, offset_s: 2 })
  })

  it('sets and splits chords', () => {
    const { value, skipped } = applyChordCorrections(fixtures.chords(), fixtures.corrections())
    const set = value.segments.find((s) => s.id === 'c0004')
    expect(set).toMatchObject({ label: 'G:maj', bass: 'B', confidence: 1 })
    const split = value.segments.filter((s) => s.id.startsWith('c0003'))
    expect(split.map((s) => [s.id, s.label])).toEqual([
      ['c0003', expect.any(String)],
      ['c0003.1', 'E:min'],
    ])
    expect(split[0]?.t1).toBe(12.5)
    expect(split[1]?.t0).toBe(12.5)
    expect(skipped).toEqual([])
  })

  it('ignores a split outside the segment', () => {
    const chords = fixtures.chords()
    const first = chords.segments[0]
    const { skipped } = applyChordCorrections(chords, [
      {
        op: 'split_chord',
        segment_id: first?.id ?? '',
        at_s: (first?.t1 ?? 0) + 1,
        label: 'C:maj',
      },
    ])
    expect(skipped).toEqual([0])
  })

  it('applies beat ops (nudge) and section labels', () => {
    const beats = applyBeatCorrections(fixtures.beats(), [
      { op: 'nudge_beat', beat_id: 'b0005', delta_s: -0.012 },
    ])
    expect(beats.value.beats.find((b) => b.id === 'b0005')?.t).toBeCloseTo(3.488)
    const sections = applySectionCorrections(fixture<Sections>('sections'), fixtures.corrections())
    expect(sections.value.segments.find((s) => s.id === 's0002')?.label).toBe('outro')
  })

  it('an undone tempo or downbeat fix gives the first beat grid back', () => {
    const beats = fixtures.beats()
    const half = { op: 'tempo_octave', factor: 'half' } as const
    const double = { op: 'tempo_octave', factor: 'double' } as const
    const shift = (by_beats: number) => ({ op: 'shift_downbeat', by_beats }) as const
    for (const ops of [
      [half, double],
      [double, half],
      [shift(1), shift(-1)],
      [half, shift(1), double, shift(-1)],
    ])
      expect(applyBeatCorrections(beats, ops).value).toStrictEqual(beats)
    // Only the pair goes: the first "half" is still wanted here, and so is the nudge.
    const nudge = { op: 'nudge_beat', beat_id: 'b0004', delta_s: 0.01 } as const
    expect(applyBeatCorrections(beats, [half, double, half, nudge]).value).toStrictEqual(
      applyBeatCorrections(beats, [half, nudge]).value,
    )
  })

  it('gives every beat its own id when the tempo is doubled twice', () => {
    const double = { op: 'tempo_octave', factor: 'double' } as const
    const { value } = applyBeatCorrections(fixtures.beats(), [double, double])
    expect(new Set(value.beats.map((b) => b.id)).size).toBe(value.beats.length)
  })

  it('drops the pin, the bend and the string cue of a pitch that was changed', () => {
    const cues = {
      bend_cents: [[0.1, 180]] as [number, number][],
      string_probs: [0, 0.1, 0.8, 0.1, 0, 0],
    }
    const plain = makeNotes([{ id: 'a', onset_s: 1, offset_s: 2, pitch_midi: 57 }])
    const notes = { ...plain, notes: plain.notes.map((n) => ({ ...n, ...cues })) }
    const set = (patch: { pitch_midi?: number; string?: number; fret?: number }) =>
      ({ op: 'set_note', note_id: 'a', patch }) as const
    const after = (...ops: ReturnType<typeof set>[]) => {
      const { value, pins } = applyNoteCorrections(notes, ops)
      return { note: value.notes[0], pin: pins.get('a') }
    }
    const moved = after(set({ string: 4, fret: 7 }))
    expect(moved.pin).toEqual({ string: 4, fret: 7 })
    expect(moved.note).toMatchObject(cues)
    const changed = after(set({ string: 4, fret: 7 }), set({ pitch_midi: 59 }))
    expect(changed.pin).toBeUndefined()
    expect(changed.note).not.toHaveProperty('bend_cents')
    expect(changed.note).not.toHaveProperty('string_probs')
    // Undo puts the transcribed pitch back, with what was heard about it and without the pin.
    const undone = after(set({ pitch_midi: 59, string: 4, fret: 9 }), set({ pitch_midi: 57 }))
    expect(undone.pin).toBeUndefined()
    expect(undone.note).toMatchObject({ pitch_midi: 57, ...cues })
  })

  it('mark_correct and report_wrong change nothing that is shown', () => {
    const notes = fixtures.notes()
    const { value } = applyNoteCorrections(notes, [
      { op: 'mark_correct', entity_id: 'n000001' },
      { op: 'report_wrong', entity_id: 'n000002' },
    ])
    expect(value.notes).toStrictEqual(notes.notes)
  })

  it('a confirmed chord is sure, so its name on the tab loses its "?" (doc 12 §4)', () => {
    const chords = fixtures.chords()
    const id = chords.segments[0]?.id ?? ''
    const unsure = {
      ...chords,
      segments: chords.segments.map((s) => (s.id === id ? { ...s, confidence: 0.3 } : s)),
    }
    const confidence = (ops: Parameters<typeof applyChordCorrections>[1]) =>
      applyChordCorrections(unsure, ops).value.segments[0]?.confidence
    const confirm = { op: 'mark_correct', entity_id: id } as const
    expect(confidence([confirm])).toBe(1)
    expect(confidence([confirm, { op: 'report_wrong', entity_id: id, comment: TAKEN_BACK }])).toBe(
      0.3,
    )
  })

  it('a decision taken back leaves a chord or note as unsure as it was transcribed', () => {
    const chords = fixtures.chords()
    const segment = chords.segments[1]
    if (!segment) throw new Error('no chord')
    const back = (id: string) =>
      ({ op: 'report_wrong', entity_id: id, comment: TAKEN_BACK }) as const
    expect(
      applyChordCorrections(chords, [
        { op: 'set_chord', segment_id: segment.id, label: 'D:min' },
        { op: 'set_chord', segment_id: segment.id, label: segment.label },
        back(segment.id),
      ]).value.segments[1],
    ).toMatchObject({ label: segment.label, confidence: segment.confidence })
    const notes = fixtures.notes()
    const note = notes.notes[3]
    if (!note) throw new Error('no note')
    const { value } = applyNoteCorrections(notes, [
      { op: 'set_note', note_id: note.id, patch: { pitch_midi: note.pitch_midi + 1 } },
      { op: 'set_note', note_id: note.id, patch: { pitch_midi: note.pitch_midi } },
      back(note.id),
    ])
    expect(value.notes[3]).toStrictEqual(note)
  })
})
