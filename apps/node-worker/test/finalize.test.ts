import { Beats, Chords, Sections, Summary } from '@splitune/contracts'
import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import { chordsConfidenceMean, type FinalizeInputs, finalize, noteStats } from '../src/finalize.ts'
import { loadViews } from '../src/views.ts'
import { ANALYSIS_ID, bassNotes, beats, chords, drumNotes, guitarNotes, stems } from './fixtures.ts'

const views = loadViews()

// A 24-bar song at 120 BPM, one chord per bar: verse, chorus, verse.
function sectionSong(): { beats: z.infer<typeof Beats>; chords: z.infer<typeof Chords> } {
  const verse = ['A:min', 'F:maj', 'C:maj', 'G:maj']
  const chorus = ['F:maj', 'G:maj', 'E:min', 'A:min']
  const bars = [...verse, ...verse, ...chorus, ...chorus, ...verse, ...verse]
  const duration = 0.5 + bars.length * 2 + 1
  const id = (prefix: string, i: number) => `${prefix}${String(i).padStart(4, '0')}`
  return {
    beats: Beats.parse({
      ...beats(),
      duration_s: duration,
      bpm: 120,
      first_downbeat_t: 0.5,
      beats: Array.from({ length: bars.length * 4 }, (_, i) => ({
        id: id('b', i),
        t: 0.5 + i * 0.5,
        activation: 0.9,
        is_downbeat: i % 4 === 0,
        bar_index: Math.floor(i / 4),
        beat_in_bar: (i % 4) + 1,
      })),
    }),
    chords: Chords.parse({
      ...chords(),
      duration_s: duration,
      segments: bars.map((label, k) => ({
        id: id('c', k),
        t0: 0.5 + 2 * k,
        t1: 2.5 + 2 * k,
        label,
        confidence: 0.9,
        top_k: [],
        beat_aligned: true,
      })),
    }),
  }
}

const HEADER = { userId: 'usr_01JB7Q3K9W2F', artefactVersion: 2, createdAt: '2026-11-08T12:00:00Z' }

describe('finalize', () => {
  it('summarises the part and leaves the tab to the browser', () => {
    const result = finalize(
      ANALYSIS_ID,
      { beats: beats(), chords: chords(), stems: stems(), notes: { guitar: guitarNotes() } },
      { instruments: ['guitar'] },
      views,
    )
    expect(result.status).toBe('done')
    expect(result).not.toHaveProperty('tabs')
    const summary = Summary.parse(result.summary)
    expect(summary.per_instrument).toEqual([
      {
        instrument: 'guitar',
        note_confidence_mean: noteStats(guitarNotes()).noteConfidenceMean,
        fraction_low_conf: 0.0313, // 1 of 32 notes (0.31) below the default medium band (0.4)
        recommended_view: 'tab',
        reasons: [],
      },
    ])
    // The fixture's only rough stem: its bass extra was left out (c3d24ce).
    expect(summary.rough_stems).toEqual(['drums'])
    expect(summary.chords_confidence_mean).toBeGreaterThan(0)
  })

  it('reports missing notes, chords and stems as a partial analysis', () => {
    const result = finalize(
      ANALYSIS_ID,
      { beats: beats(), notes: { guitar: guitarNotes() } },
      { instruments: ['guitar', 'bass'] },
      views,
    )
    expect(result.status).toBe('partial')
    expect(result.summary.per_instrument.map((s) => [s.instrument, s.reasons])).toEqual([
      ['guitar', ['stems_unavailable']],
      ['bass', ['notes_unavailable']],
    ])
    expect(result.summary.chords_confidence_mean).toBe(0)
    expect(result.summary.rough_stems).toEqual([])
  })

  it('keeps the tab view for a rough bass stem with few unsure notes', () => {
    const result = finalize(
      ANALYSIS_ID,
      { beats: beats(), chords: chords(), stems: stems(), notes: { bass: bassNotes() } },
      { instruments: ['bass'] },
      views,
    )
    // Unless P2 gated bass.
    expect(result.summary.per_instrument[0]?.recommended_view).toBe(
      views.quality_gate.bass === 'fail' ? 'chords_only' : 'tab',
    )
  })

  it('stores the swing bars all the parts vote for together', () => {
    const song = sectionSong()
    const at = (beat: number, share: number) => 0.5 + (beat + share) * 0.5
    const beatsOf = Array.from({ length: song.beats.beats.length }, (_, i) => i)
    const hit = drumNotes().hits[0]
    if (hit === undefined) throw new Error('empty drums fixture')
    const drums = {
      ...drumNotes(),
      hits: beatsOf.flatMap((b) =>
        [0, 2 / 3].map((s, k) => ({ ...hit, id: `d${b}.${k}`, onset_s: at(b, s) })),
      ),
    }
    const bass = bassNotes()
    // The bass alone, on the beat, says nothing about swing.
    const sparse = {
      ...bass,
      notes: bass.notes.map((n, i) => ({ ...n, onset_s: at(i, 0), offset_s: at(i, 0.9) })),
    }
    const swing = (notes: FinalizeInputs['notes']) =>
      Summary.parse(
        finalize(ANALYSIS_ID, { ...song, notes }, { instruments: ['bass'] }, views).summary,
      ).swing_bars
    expect(swing({ bass: sparse })).toEqual([])
    expect(swing({ bass: sparse, drums })).toEqual(Array.from({ length: 25 }, (_, i) => i - 1))
  })

  it('recommends a view for each kind of part', () => {
    const vocals = { ...guitarNotes(), artefact: 'notes.vocals', instrument: 'vocals' as const }
    const result = finalize(
      ANALYSIS_ID,
      { beats: beats(), chords: chords(), stems: stems(), notes: { vocals } },
      { instruments: ['vocals'] },
      views,
    )
    // Vocals are written out as the melody over the pitch curve (step 23).
    expect(result.summary.per_instrument[0]).toMatchObject({ recommended_view: 'f0', reasons: [] })
    const other = { ...guitarNotes(), artefact: 'notes.other', instrument: 'other' as const }
    const unsupported = finalize(
      ANALYSIS_ID,
      { beats: beats(), chords: chords(), stems: stems(), notes: { other } },
      { instruments: ['other'] },
      views,
    )
    expect(unsupported.summary.per_instrument[0]).toMatchObject({
      recommended_view: 'chords_only',
      reasons: ['notation_not_supported'],
    })
  })

  it('summarises drum hits and counts missing drums as partial', () => {
    const drums = drumNotes()
    const result = finalize(
      ANALYSIS_ID,
      { beats: beats(), chords: chords(), stems: stems(), notes: { drums } },
      { instruments: ['drums'] },
      views,
    )
    expect(result.status).toBe('done')
    expect(result.summary.per_instrument[0]).toMatchObject({
      instrument: 'drums',
      note_confidence_mean: noteStats(drums).noteConfidenceMean,
    })
    expect(result.summary.per_instrument[0]?.reasons).not.toContain('notes_unavailable')
    const missing = finalize(
      ANALYSIS_ID,
      { beats: beats(), chords: chords(), stems: stems(), notes: {} },
      { instruments: ['drums'] },
      views,
    )
    expect(missing.status).toBe('partial')
    expect(missing.summary.per_instrument[0]?.reasons).toEqual(['notes_unavailable'])
  })
})

// The stems fixture has a guitar, drums and "other" stem: in a song-level analysis the bass, piano
// and vocals are absent from the song.
describe('finalize, song-level', () => {
  const PARTS = ['guitar', 'bass', 'piano', 'drums', 'vocals'] as const
  const song = (notes: FinalizeInputs['notes'], instruments: readonly (typeof PARTS)[number][]) =>
    finalize(
      ANALYSIS_ID,
      { beats: beats(), chords: chords(), stems: stems(), notes },
      { instruments, scope: 'song' },
      views,
    )

  it('lists the parts that are in the song and is done without the absent ones', () => {
    const result = song({ guitar: guitarNotes(), drums: drumNotes() }, PARTS)
    expect(result.status).toBe('done')
    expect(result.summary.per_instrument.map((p) => [p.instrument, p.reasons])).toEqual([
      ['guitar', []],
      ['drums', []],
    ])
    Summary.parse(result.summary)
  })

  it('is partial when a part that is in the song has no notes', () => {
    const result = song({ guitar: guitarNotes() }, PARTS)
    expect(result.status).toBe('partial')
    expect(
      result.summary.per_instrument.map((p) => [p.instrument, p.recommended_view, p.reasons]),
    ).toEqual([
      ['guitar', 'tab', []],
      ['drums', 'chords_only', ['notes_unavailable']],
    ])
  })

  it('lists a part whose notes cannot be read as unavailable, whatever its stem says', () => {
    const result = finalize(
      ANALYSIS_ID,
      {
        beats: beats(),
        chords: chords(),
        stems: stems(),
        notes: { guitar: guitarNotes(), drums: drumNotes() },
        unusable: ['bass'],
      },
      { instruments: PARTS, scope: 'song' },
      views,
    )
    expect(result.status).toBe('partial')
    expect(result.summary.per_instrument.map((p) => [p.instrument, p.reasons])).toEqual([
      ['guitar', []],
      ['bass', ['notes_unavailable']],
      ['drums', []],
    ])
  })

  it('lists an absent current part first as chords only, without making the analysis partial', () => {
    const result = song({ guitar: guitarNotes(), drums: drumNotes() }, [
      'piano',
      'guitar',
      'bass',
      'drums',
      'vocals',
    ])
    expect(result.status).toBe('done')
    expect(
      result.summary.per_instrument.map((p) => [p.instrument, p.recommended_view, p.reasons]),
    ).toEqual([
      ['piano', 'chords_only', ['notes_unavailable']],
      ['guitar', 'tab', []],
      ['drums', expect.any(String), []],
    ])
  })

  it('lists a part whose notes came without a stem (the solo instrument, the mixture fallback)', () => {
    // No stems at all: separation failed and only the current part transcribed the mixture.
    const result = finalize(
      ANALYSIS_ID,
      { beats: beats(), chords: chords(), notes: { bass: bassNotes() } },
      { instruments: ['bass', 'guitar', 'piano', 'drums', 'vocals'], scope: 'song' },
      views,
    )
    expect(result.status).toBe('partial') // the stems are missing
    expect(result.summary.per_instrument.map((p) => [p.instrument, p.reasons])).toEqual([
      ['bass', ['stems_unavailable']],
    ])
  })

  it('leaves a part-level analysis as it was: every requested instrument is listed', () => {
    const result = finalize(
      ANALYSIS_ID,
      { beats: beats(), chords: chords(), stems: stems(), notes: { guitar: guitarNotes() } },
      { instruments: ['guitar', 'piano'] },
      views,
    )
    expect(result.status).toBe('partial')
    expect(result.summary.per_instrument.map((p) => p.instrument)).toEqual(['guitar', 'piano'])
  })
})

describe('fallback sections', () => {
  it('letters the parts of the chords when the sections stage gave none', () => {
    const song = sectionSong()
    const result = finalize(
      ANALYSIS_ID,
      { ...song, notes: {} },
      { instruments: ['guitar'], profile: 'lite', fallbackSections: HEADER },
      views,
    )
    expect(result.status).toBe('done')
    const sections = Sections.parse(result.sections)
    expect(sections).toMatchObject({
      artefact: 'sections',
      artefact_version: 2,
      analysis_id: ANALYSIS_ID,
      user_id: HEADER.userId,
      audio_hash: song.beats.audio_hash,
      duration_s: song.beats.duration_s,
      created_at: HEADER.createdAt,
      models: [],
      params: { method: 'chord_boundaries' },
    })
    expect(sections.segments.map((s) => [s.id, s.t0, s.label])).toEqual([
      ['part-a1', 0, 'unknown'],
      ['part-b1', 16.5, 'unknown'],
      ['part-a2', 32.5, 'unknown'],
    ])
    expect(sections.segments.at(-1)?.t1).toBe(song.beats.duration_s)
  })

  it("keeps the stage's own sections and makes none without chords, parts or an output", () => {
    const song = sectionSong()
    const own = Sections.parse({
      ...song.beats,
      artefact: 'sections',
      segments: [{ id: 's0000', t0: 0, t1: 48.5, label: 'verse', boundary_confidence: 1 }],
    })
    const run = (inputs: FinalizeInputs, header = true) =>
      finalize(
        ANALYSIS_ID,
        inputs,
        {
          instruments: ['guitar'],
          profile: 'lite',
          ...(header ? { fallbackSections: HEADER } : {}),
        },
        views,
      ).sections
    expect(run({ ...song, sections: own, notes: {} })).toBeUndefined()
    expect(run({ beats: song.beats, notes: {} })).toBeUndefined()
    expect(run({ beats: beats(), chords: chords(), notes: {} })).toBeUndefined() // one progression
    expect(run({ ...song, notes: {} }, false)).toBeUndefined()
  })

  it('goes on without sections or swing bars when making them fails', () => {
    const song = sectionSong()
    const broken = { ...song.beats, meter: undefined as never }
    const errors: string[] = []
    const result = finalize(
      ANALYSIS_ID,
      { ...song, beats: broken, stems: stems(), notes: { guitar: guitarNotes() } },
      {
        instruments: ['guitar'],
        fallbackSections: HEADER,
        onError: (what) => errors.push(what),
      },
      views,
    )
    expect(errors).toEqual(['swing_bars', 'sections'])
    expect(result.sections).toBeUndefined()
    expect(result.status).toBe('done')
    expect(Summary.parse(result.summary).per_instrument[0]?.recommended_view).toBe('tab')
  })

  it('never makes an analysis partial', () => {
    const song = sectionSong()
    const result = finalize(
      ANALYSIS_ID,
      { ...song, stems: stems(), notes: { guitar: guitarNotes() } },
      { instruments: ['guitar'], fallbackSections: HEADER },
      views,
    )
    expect(result.status).toBe('done')
    expect(result.sections?.segments).toHaveLength(3)
  })
})

describe('note and chord statistics', () => {
  it('uses the calibration bands recorded by the notes stage', () => {
    const notes = guitarNotes()
    const strict = {
      ...notes,
      params: { ...notes.params, calibration: { bands: { high: 0.95, medium: 0.9 } } },
    }
    expect(noteStats(strict).fractionLowConf).toBeGreaterThan(noteStats(notes).fractionLowConf)
  })

  it('scores drum hits like notes', () => {
    const drums = drumNotes()
    const mean = drums.hits.reduce((sum, h) => sum + h.confidence, 0) / drums.hits.length
    expect(noteStats(drums).noteConfidenceMean).toBeCloseTo(mean, 4)
    expect(noteStats({ ...drums, hits: [] }).fractionLowConf).toBe(1)
  })

  it('treats an empty transcription as all-low', () => {
    expect(noteStats({ ...guitarNotes(), notes: [] })).toEqual({
      noteConfidenceMean: 0,
      fractionLowConf: 1,
    })
  })

  it('weights chord confidence by duration and skips N', () => {
    const c = chords()
    const segments = [
      {
        ...(c.segments[0] as (typeof c.segments)[number]),
        t0: 0,
        t1: 1,
        label: 'N',
        confidence: 0,
      },
      {
        ...(c.segments[0] as (typeof c.segments)[number]),
        t0: 1,
        t1: 4,
        label: 'A:min',
        confidence: 0.9,
      },
      {
        ...(c.segments[0] as (typeof c.segments)[number]),
        t0: 4,
        t1: 5,
        label: 'F:maj',
        confidence: 0.5,
      },
    ]
    expect(chordsConfidenceMean({ ...c, segments })).toBe(0.8)
    expect(chordsConfidenceMean(undefined)).toBe(0)
  })
})
