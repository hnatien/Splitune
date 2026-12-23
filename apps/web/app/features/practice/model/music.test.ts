import beats from '@splitune/contracts/fixtures/beats.json'
import chords from '@splitune/contracts/fixtures/chords.json'
import drums from '@splitune/contracts/fixtures/notes.drums.json'
import notes from '@splitune/contracts/fixtures/notes.guitar.json'
import {
  type Beats,
  buildTab,
  type Chords,
  type DrumNotes,
  type Notes,
  TUNINGS,
} from '@splitune/music-core'
import { describe, expect, it } from 'vitest'
import { practiceGrid } from './grid'
import { computeMusic, type MusicInput } from './music'
import { buildViewModel } from './view-model'

const input = (patch: Partial<MusicInput> = {}): MusicInput => ({
  beats: beats as Beats,
  chords: chords as Chords,
  notes: notes as Notes,
  ops: { beats: [], chords: [], notes: [] },
  beatsRev: 0,
  options: { capo: 0, level: 'as_transcribed', fingeringMode: 'easiest' },
  ...patch,
})

describe('effective music', () => {
  it('builds the tab and display chords', () => {
    const out = computeMusic(input())
    expect(out.tab?.noteMap.length).toBeGreaterThan(0)
    expect(out.tab?.alphaTex).toContain('\\staff {tabs}')
    expect(out.displayChords.map((c) => c.label)).toContain('A:min')
    // Chord names ride above the bars of the tab.
    expect(out.tab?.alphaTex).toMatch(/ch "Am\??"/)
  })

  it('applies chord and note corrections as overlays', () => {
    const out = computeMusic(
      input({
        ops: {
          beats: [],
          chords: [{ op: 'set_chord', segment_id: 'c0002', label: 'D:min' }],
          notes: [{ op: 'delete_note', note_id: 'n000000' }],
        },
      }),
    )
    expect(out.chords?.segments.find((s) => s.id === 'c0002')?.label).toBe('D:min')
    expect(out.tab?.notes.some((n) => n.id === 'n000000')).toBe(false)
    expect(out.tab?.noteMap.some((r) => r.noteId === 'n000000')).toBe(false)
  })

  it('re-frets for a capo', () => {
    const open = computeMusic(input())
    const capo = computeMusic(
      input({ options: { capo: 2, level: 'as_transcribed', fingeringMode: 'easiest' } }),
    )
    expect(capo.tab?.capo).toBe(2)
    expect(capo.tab?.alphaTex).toContain('\\capo 2')
    expect(capo.tab?.events).not.toEqual(open.tab?.events)
  })

  it('writes a bass line in the octave the energy in its notes says, as buildTab alone does', () => {
    const base = notes as Notes
    const [first] = base.notes
    if (!first) throw new Error('empty fixture')
    // The second note was heard an octave too high: most of its energy is an octave below.
    const line = [33, 45].map((pitch, i) => ({
      ...first,
      id: `b${i}`,
      onset_s: 0.5 + i * 0.6,
      offset_s: 1 + i * 0.6,
      pitch_midi: pitch,
      confidence: 0.9,
      low_band_energy: 0.95,
    }))
    const bass: Notes = { ...base, artefact: 'notes.bass', instrument: 'bass', notes: line }
    const out = computeMusic(
      input({ notes: bass, options: { capo: 0, level: 'full', fingeringMode: 'easiest' } }),
    )
    const alone = buildTab(bass, beats as Beats, {}, { chords: chords as Chords, chordNames: true })
    expect(out.tab?.notes.map((n) => n.pitch_midi)).toEqual([33, 33])
    expect(out.tab?.alphaTex).toBe(alone.alphaTex)
    // The energy is what moves it: without it the line stands as transcribed.
    const { low_band_energy: _, ...bare } = line[1] as (typeof line)[number]
    const silent = { ...bass, notes: line.map((n, i) => (i === 1 ? bare : n)) }
    expect(computeMusic(input({ notes: silent })).tab?.notes[1]?.pitch_midi).toBe(45)
  })

  it('writes the tab again for the tuning picked, on five strings too', () => {
    const base = notes as Notes
    const [first] = base.notes
    if (!first) throw new Error('empty fixture')
    const bass: Notes = {
      ...base,
      artefact: 'notes.bass',
      instrument: 'bass',
      notes: [{ ...first, pitch_midi: 24 }],
    }
    const options = { capo: 0, level: 'full', fingeringMode: 'easiest' } as const
    const four = computeMusic(input({ notes: bass, options }))
    const five = computeMusic(
      input({ notes: bass, options: { ...options, tuningMidi: TUNINGS.bass5_standard } }),
    )
    // A low C is an octave out on four strings and fret 1 of the low B string.
    expect(four.tab?.events[0]).toMatchObject({ unplayable: true })
    expect(five.tab?.tuningMidi).toEqual([43, 38, 33, 28, 23])
    expect(five.tab?.events[0]).toMatchObject({ string: 5, fret: 1 })
    expect(five.tab?.alphaTex).toContain('\\tuning (G2 D2 A1 E1 B0)')
  })

  it("reads the song's swing bars, so every part writes the same bars swung", () => {
    const plain = computeMusic(input())
    const swung = computeMusic(input({ swingBars: [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8] }))
    expect(swung.tab?.alphaTex).not.toBe(plain.tab?.alphaTex)
    // A second hit two thirds into each beat: a triplet in a swung bar, a sixteenth in a straight one.
    const late = (drums as DrumNotes).hits.map((hit) => ({
      ...hit,
      id: `late-${hit.id}`,
      onset_s: hit.onset_s + 0.4,
    }))
    const hits = [...(drums as DrumNotes).hits, ...late].sort((a, b) => a.onset_s - b.onset_s)
    const kit = (swingBars: number[]) =>
      computeMusic(input({ notes: { ...(drums as DrumNotes), hits }, swingBars })).drums?.staff
        .alphaTex
    expect(kit([])).not.toContain('tu 3')
    expect(kit([-1, 0, 1, 2, 3, 4, 5, 6, 7, 8])).toContain('tu 3')
  })

  it("judges chords by the chords' own confidence bands, not the notes'", () => {
    const strict = {
      ...(chords as Chords),
      params: { calibration: { bands: { high: 1, medium: 1 } } },
    }
    const music = computeMusic(input({ chords: strict }))
    const view = buildViewModel(music, practiceGrid(music.beats))
    expect(view.chords.every((c) => c.confidence === 'low')).toBe(true)
    expect(view.notes.some((n) => n.confidence === 'high')).toBe(true)
  })

  it('falls back to a valid level for the instrument', () => {
    const out = computeMusic(
      input({ options: { capo: 0, level: 'roots', fingeringMode: 'easiest' } }),
    )
    expect(out.tab).toBeDefined()
  })

  it('gives chords and beats only without notes', () => {
    const out = computeMusic(
      input({
        notes: undefined,
        ops: { beats: [{ op: 'tempo_octave', factor: 'double' }], chords: [], notes: [] },
      }),
    )
    expect(out.tab).toBeUndefined()
    expect(out.piano).toBeUndefined()
    expect(out.beats.beats.length).toBeGreaterThan((beats as Beats).beats.length)
    expect(out.displayChords.length).toBeGreaterThan(0)
  })

  it('gives piano the hand-split notes and the grand staff, with corrections, and no tab', () => {
    const piano = { ...(notes as Notes), artefact: 'notes.piano', instrument: 'piano' } as Notes
    const out = computeMusic(
      input({
        notes: piano,
        ops: { beats: [], chords: [], notes: [{ op: 'delete_note', note_id: 'n000000' }] },
      }),
    )
    expect(out.tab).toBeUndefined()
    expect(out.piano?.notes.length).toBe(piano.notes.length - 1)
    expect(out.piano?.notes.some((n) => n.id === 'n000000')).toBe(false)
    expect(new Set(out.piano?.notes.map((n) => n.hand))).toEqual(new Set(['left', 'right']))
    expect(out.displayChords.length).toBeGreaterThan(0)
    // The staff maps every note once, the deleted one not at all, on both staves.
    const staff = out.piano?.staff
    expect(staff?.alphaTex).toContain('\\clef F4')
    expect(staff?.noteMap.map((r) => r.noteId).sort()).toEqual(
      out.piano?.notes.map((n) => n.id).sort(),
    )
    expect(new Set(staff?.noteMap.map((r) => r.staff))).toEqual(new Set([0, 1]))
  })

  it('gives vocals the melody and its phrases, with corrections, and no tab', () => {
    const vocals = { ...(notes as Notes), artefact: 'notes.vocals', instrument: 'vocals' } as Notes
    const out = computeMusic(
      input({
        notes: vocals,
        ops: { beats: [], chords: [], notes: [{ op: 'delete_note', note_id: 'n000000' }] },
      }),
    )
    expect(out.tab).toBeUndefined()
    expect(out.piano).toBeUndefined()
    expect(out.melody?.notes.length).toBe(vocals.notes.length - 1)
    expect(out.melody?.notes.some((n) => n.id === 'n000000')).toBe(false)
    // Every note sits in exactly one phrase, in order.
    const covered = out.melody?.phrases.flatMap((p) =>
      Array.from({ length: p.to - p.from + 1 }, (_, i) => p.from + i),
    )
    expect(covered).toEqual(out.melody?.notes.map((_, i) => i))
    expect(out.displayChords.length).toBeGreaterThan(0)
  })

  it('builds drum hits and the drum staff at the level, falling back to every hit', () => {
    const drumInput = (level: MusicInput['options']['level']) =>
      input({
        notes: drums as DrumNotes,
        options: { capo: 0, level, fingeringMode: 'easiest' },
      })
    const out = computeMusic(drumInput('as_transcribed'))
    expect(out.tab).toBeUndefined()
    expect(out.drums?.hits.length).toBe((drums as DrumNotes).hits.length)
    expect(out.drums?.staff.alphaTex).toContain('instrument percussion')
    expect(new Set(out.drums?.staff.noteMap.map((r) => r.noteId))).toEqual(
      new Set(out.drums?.hits.map((h) => h.id)),
    )
    expect(computeMusic(drumInput('core_groove')).drums?.level).toBe('core_groove')
    // A guitar level a drum song doesn't have.
    expect(computeMusic(drumInput('chords_only')).drums?.level).toBe('as_transcribed')
  })
})
