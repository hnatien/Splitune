import { Tab } from '@splitune/contracts'
import { describe, expect, it } from 'vitest'
import { buildTab, MUSIC_CORE_VERSION, TUNINGS } from '../src/index.ts'
import type { Notes } from '../src/types.ts'
import { loadAlphaTex } from './alphatab.ts'
import { denseGuitarPart, fixtures, makeBeats, makeChords, makeNotes } from './helpers.ts'

describe('buildTab', () => {
  it('produces a valid Tab contract from the fixtures with every correction applied', () => {
    const ops = fixtures.corrections()
    const result = buildTab(
      fixtures.notes(),
      fixtures.beats(),
      { notes: ops, beats: ops, chords: ops, beatsRev: 7 },
      { chords: fixtures.chords() },
    )
    expect(Tab.safeParse(result.tab).error).toBeUndefined()
    expect(result.tab).toMatchObject({
      artefact: 'tab.guitar',
      notes_ref: { artefact: 'notes.guitar', artefact_version: 1 },
      beats_ref: { artefact_version: 1, corrections_rev: 7 },
      level: 'as_transcribed',
      fingering_mode: 'easiest',
      music_core_version: MUSIC_CORE_VERSION,
    })
    const ids = result.tab.events.map((e) => e.note_id)
    expect(ids).toContain('u000001')
    expect(ids).not.toContain('n000027')
    expect(result.tab.events.find((e) => e.note_id === 'n000013')).toMatchObject({
      string: 3,
      fret: 2,
    })
    expect(result.skippedCorrections).toEqual({ notes: [], beats: [], chords: [] })
  })

  it('is the plain transcription when there are no corrections', () => {
    const notes = fixtures.notes()
    const result = buildTab(notes, fixtures.beats())
    expect(result.tab.events).toHaveLength(notes.notes.length)
    expect(result.effective.notes).toBe(notes)
    expect(result.tab.events.every((e) => e.string !== undefined)).toBe(true)
  })

  it('clips a note at the next onset on the same string', () => {
    const notes = makeNotes([
      { id: 'a', onset_s: 0.5, offset_s: 2.5, pitch_midi: 64 },
      { id: 'b', onset_s: 1, offset_s: 1.5, pitch_midi: 64 },
    ])
    const events = buildTab(notes, makeBeats()).tab.events
    expect(events.map((e) => [e.note_id, e.duration_ticks])).toEqual([
      ['a', 960],
      ['b', 960],
    ])
  })

  it('applies levels', () => {
    const notes = makeNotes([
      { onset_s: 0.5, pitch_midi: 64, confidence: 0.9 },
      { onset_s: 0.75, pitch_midi: 67, confidence: 0.9 },
      { onset_s: 1, pitch_midi: 69, confidence: 0.1 },
    ])
    expect(buildTab(notes, makeBeats(), {}, { level: 'chords_only' }).tab.events).toEqual([])
    expect(
      buildTab(notes, makeBeats(), {}, { level: 'simplified' }).tab.events.map((e) => e.note_id),
    ).toEqual(['n000000'])
    expect(() => buildTab(notes, makeBeats(), {}, { level: 'roots' })).toThrow(RangeError)
  })

  it('builds bass roots from chords on downbeats', () => {
    const notes = makeNotes([{ onset_s: 0.5, pitch_midi: 45 }], 'bass')
    const chords = makeChords([{ t0: 0.5, t1: 4.5, label: 'A:min' }])
    const tab = buildTab(notes, makeBeats(), {}, { chords, level: 'roots' }).tab
    expect(tab.events.map((e) => [e.note_id, e.bar, e.string, e.fret])).toEqual([
      // The root follows the transcribed register (A2), i.e. G string fret 2.
      ['root:c0000@0', 0, 1, 2],
      ['root:c0000@1', 1, 1, 2],
    ])
    expect(tab.tuning_midi).toEqual([43, 38, 33, 28])
  })

  it('flags unplayable notes and far-off-grid notes', () => {
    const notes = makeNotes([
      { id: 'low', onset_s: 0.5, pitch_midi: 30 },
      { id: 'late', onset_s: 1.622, pitch_midi: 60 }, // half a 1/16 (125 ms) past the beat's 1/2
    ])
    const result = buildTab(notes, makeBeats({ bpm: 60 }))
    expect(result.tab.events.find((e) => e.note_id === 'low')).toMatchObject({ unplayable: true })
    expect(result.warnings).toContain('unplayable_notes')
    expect(result.residualFlagged).toEqual(['late'])
  })

  it('never applies a tuning suggestion by itself, however sure it is', () => {
    const dropC = [62, 57, 53, 48, 43, 36]
    const notes: Notes = {
      ...makeNotes([{ id: 'e2', onset_s: 0.5, pitch_midi: 40 }]),
      tuning: {
        a4_cents: 0,
        a4_strength: 0.9,
        suggested: { name: 'drop_c', tuning_midi: dropC, confidence: 1 },
      },
    }
    const tab = buildTab(notes, makeBeats()).tab
    expect(tab.tuning_midi).toEqual(TUNINGS.guitar_standard)
    expect(tab.events[0]).toMatchObject({ string: 6, fret: 0 })
    expect(buildTab(notes, makeBeats(), {}, { tuningMidi: dropC }).tab.tuning_midi).toEqual(dropC)
  })

  it('keeps the octaves the bass was transcribed in', () => {
    // Low D and open E under a D chord, which the old octave rule moved up (2027-01-01).
    const notes = makeNotes(
      [26, 28, 40].map((pitch_midi, i) => ({ id: `b${i}`, onset_s: 0.5 + i, pitch_midi })),
      'bass',
    )
    const chords = makeChords([{ t0: 0, t1: 9, label: 'D:maj' }])
    const { tab, effective } = buildTab(
      notes,
      makeBeats(),
      {},
      { chords, tuningMidi: TUNINGS.bass4_drop_d },
    )
    expect(effective.notes.notes.map((n) => n.pitch_midi)).toEqual([26, 28, 40])
    expect(tab.events.map((e) => [e.string, e.fret]).slice(0, 2)).toEqual([
      [4, 0],
      [4, 2],
    ])
  })

  it('marks the largest bend of a note from a quarter tone up', () => {
    const notes = makeNotes([
      {
        id: 'bent',
        onset_s: 0.5,
        pitch_midi: 62,
        bend_cents: [
          [0, 0],
          [0.08, 120],
          [0.15, 196],
        ],
      },
      {
        id: 'wobble',
        onset_s: 1,
        pitch_midi: 62,
        bend_cents: [
          [0, 0],
          [0.1, 30],
        ],
      },
    ])
    const result = buildTab(notes, makeBeats())
    expect(result.tab.events.find((e) => e.note_id === 'bent')?.bend_cents).toBe(196)
    expect(result.tab.events.find((e) => e.note_id === 'wobble')?.bend_cents).toBeUndefined()
    expect(result.alphaTex).toContain('{b (0 4)}')
  })

  it('records swing bars', () => {
    const times = [0, 1, 2, 3].flatMap((b) => [0.5 + b * 0.5, 0.5 + b * 0.5 + 0.34])
    const notes = makeNotes(times.map((t) => ({ onset_s: t, pitch_midi: 60 })))
    // The song's feel, so the bars without notes swing too.
    expect(buildTab(notes, makeBeats()).tab.swing_bars).toEqual([-1, 0, 1, 2, 3])
    expect(buildTab(notes, makeBeats(), {}, { swingBars: [0] }).tab.swing_bars).toEqual([0])
  })

  it("follows the song's swing bars through beat fixes", () => {
    // Bars 0 and 1 swing, 2 and 3 are straight; one off-beat note in bars 1 and 2.
    const notes = makeNotes([
      { id: 'swung', onset_s: 0.5 + 5 * 0.5 + 0.3, pitch_midi: 60 },
      { id: 'even', onset_s: 0.5 + 9 * 0.5 + 0.28, pitch_midi: 60 },
    ])
    const ticks = (beats: Parameters<typeof buildTab>[2] = {}) =>
      buildTab(notes, makeBeats(), beats, { swingBars: [0, 1] }).tab.events.map((e) => e.tick)
    expect(ticks()).toEqual([640, 480])
    // One beat later, bar lines move but each stretch keeps its feel.
    expect(ticks({ beats: [{ op: 'shift_downbeat', by_beats: 1 }] })).toEqual([640, 480])
    // Twice the beats: the song's bars say nothing about these, so the part's own (too few) votes do.
    expect(ticks({ beats: [{ op: 'tempo_octave', factor: 'double' }] })).toEqual([240, 0])
  })

  it('writes a tab for a picked 5-string bass', () => {
    const five = [...TUNINGS.bass5_standard]
    const notes = makeNotes([{ id: 'b0', onset_s: 0.5, pitch_midi: 23 }], 'bass')
    const picked = buildTab(notes, makeBeats(), {}, { tuningMidi: five })
    expect(picked.tab.events[0]).toMatchObject({ string: 5, fret: 0 })
    expect(picked.tab.events[0]?.unplayable).toBeUndefined()
    expect(loadAlphaTex(picked.alphaTex).score.tracks[0]?.staves[0]?.stringTuning.tunings).toEqual(
      five,
    )
  })

  it('rejects instruments without tab', () => {
    const notes = { ...makeNotes([]), instrument: 'piano' as const, artefact: 'notes.piano' }
    expect(() => buildTab(notes, makeBeats())).toThrow(RangeError)
  })

  it('handles the dense synthetic part', () => {
    const part = denseGuitarPart()
    const result = buildTab(part.notes, part.beats, {}, { chords: part.chords })
    expect(Tab.safeParse(result.tab).error).toBeUndefined()
    expect(result.tab.events).toHaveLength(part.notes.notes.length)
  })
})
