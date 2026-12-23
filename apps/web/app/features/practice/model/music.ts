import { instrumentProfile, type PracticeLevel } from '@splitune/contracts'
import {
  applyBeatCorrections,
  applyChordCorrections,
  type BandThresholds,
  type Beats,
  type BuildTabResult,
  buildDrumScore,
  buildMelody,
  buildPianoScore,
  buildTab,
  type ChordSegment,
  type Chords,
  type CorrectionOp,
  type DrumLevel,
  type DrumNotes,
  type DrumScoreHit,
  keyNoteNames,
  keyScale,
  type Melody,
  type MelodyCurve,
  type MelodyLevel,
  melodyCurve,
  type Notes,
  type PianoNote,
  type PianoScore,
  recordedBands,
  simplifyChords,
  type TabLevel,
} from '@splitune/music-core'
import type { NoteRef } from '@splitune/notation'
import type { z } from 'zod'

// The effective music of a song (12 §4, 07): artefacts ⊕ corrections, then music-core's tab and
// display chords. Pure, so it runs in the Worker (music.worker.ts) and in tests.

export type Fingering = 'easiest' | 'as_played'

export interface MusicOptions {
  capo: number
  level: z.infer<typeof PracticeLevel>
  fingeringMode: Fingering
  /** The open strings the learner picked, string 1 first; none follows the analysis (07 §6.1). */
  tuningMidi?: readonly number[] | undefined
}

export interface MusicInput {
  beats: Beats
  chords?: Chords | undefined
  /** Absent until the notes stage is done, or for chords-only songs. Drums: notes.drums. */
  notes?: Notes | DrumNotes | undefined
  ops: { beats: CorrectionOp[]; chords: CorrectionOp[]; notes: CorrectionOp[] }
  beatsRev: number
  /** The song's swing bars (summary.swing_bars), so every part reads the same ones (07 §2.3). */
  swingBars?: readonly number[] | undefined
  options: MusicOptions
}

export interface MusicTab {
  alphaTex: string
  firstBar: number
  noteMap: BuildTabResult['noteMap']
  events: BuildTabResult['tab']['events']
  tuningMidi: number[]
  capo: number
  residualFlagged: string[]
  warnings: BuildTabResult['warnings']
  notes: Notes['notes']
}

export interface MusicStaff {
  alphaTex: string
  firstBar: number
  noteMap: PianoScore['noteMap']
}

export interface MusicOutput {
  beats: Beats
  chords?: Chords | undefined
  /** Labels as shown at this level (sevenths simplified to triads where the level says so). */
  displayChords: ChordSegment[]
  tab?: MusicTab | undefined
  /** Piano notes on the beat grid with their hands (21 V4): the falling-notes roll and the grand
   * staff's alphaTex. */
  piano?: { notes: PianoNote[]; staff: MusicStaff } | undefined
  /** Drums at the chosen level: hits on the beat grid (the drum grid) and the drum staff (step 25). */
  drums?:
    | {
        level: DrumLevel
        hits: DrumScoreHit[]
        fillBars: number[]
        staff: { alphaTex: string; firstBar: number; noteMap: NoteRef[] }
      }
    | undefined
  /** Vocals: the sung notes on their own timing, their phrases and the singer's range (step 18c). */
  melody?:
    | (Pick<Melody, 'level' | 'notes' | 'sung' | 'phrases' | 'range'> & {
        scale: number[]
        /** The measured pitch curve (step 23); null for analyses made before it. */
        curve: MelodyCurve | null
      })
    | undefined
  bands: BandThresholds
  /** The chords' own: another model writes them, calibrated by itself. */
  chordBands: BandThresholds
  /** Every pitch class's name in the song's key (C major's without one): E♭, not D#. */
  noteNames: string[]
}

// Spelled here, in the Worker, so the key speller stays out of the route's JS (12 §10).
const namesFor = (chords: Chords | undefined) =>
  keyNoteNames(chords?.key ?? { tonic: 'C', mode: 'major' })

// Vocals' level (step 23): one of the profile's three, or its default.
function melodyLevel(input: MusicInput): MelodyLevel {
  const { levels, defaultLevel } = instrumentProfile('vocals')
  return (levels.includes(input.options.level) ? input.options.level : defaultLevel) as MelodyLevel
}

export function computeMusic(input: MusicInput): MusicOutput {
  const bands = recordedBands(input.notes)
  const chordBands = recordedBands(input.chords)
  const swing = input.swingBars ? { swingBars: input.swingBars } : {}
  if (input.notes && 'hits' in input.notes) return drumMusic(input, input.notes, bands)
  const notes = input.notes
  const instrument = notes?.instrument
  if (notes && (instrument === 'guitar' || instrument === 'bass')) {
    const { levels, defaultLevel } = instrumentProfile(instrument)
    const level = (
      levels.includes(input.options.level) ? input.options.level : defaultLevel
    ) as TabLevel
    const built = buildTab(
      notes,
      input.beats,
      {
        notes: input.ops.notes,
        beats: input.ops.beats,
        chords: input.ops.chords,
        beatsRev: input.beatsRev,
      },
      {
        ...(input.chords ? { chords: input.chords } : {}),
        capo: input.options.capo,
        level,
        fingeringMode: input.options.fingeringMode,
        ...(input.options.tuningMidi ? { tuningMidi: input.options.tuningMidi } : {}),
        ...swing,
        bands,
        // Chord names sit over the bar where they change, as in every tab players know.
        chordNames: true,
      },
    )
    return {
      beats: built.effective.beats,
      chords: built.effective.chords,
      displayChords: built.displayChords,
      bands,
      chordBands,
      noteNames: namesFor(built.effective.chords),
      tab: {
        alphaTex: built.alphaTex,
        firstBar: built.alphaTexFirstBar,
        noteMap: built.noteMap,
        events: built.tab.events,
        tuningMidi: built.tab.tuning_midi,
        capo: built.tab.capo,
        residualFlagged: built.residualFlagged,
        warnings: built.warnings,
        notes: built.effective.notes.notes,
      },
    }
  }
  const corrections = { notes: input.ops.notes, beats: input.ops.beats, chords: input.ops.chords }
  const extra = { ...(input.chords ? { chords: input.chords } : {}), ...swing }
  const melody =
    notes && instrument === 'vocals'
      ? buildMelody(notes, input.beats, corrections, { ...extra, bands, level: melodyLevel(input) })
      : undefined
  const piano =
    notes && instrument === 'piano'
      ? buildPianoScore(notes, input.beats, corrections, {
          ...extra,
          bands,
          // Piano's "Simple" (V13): the right hand's melody over block chords, on quarter and half
          // notes. The falling notes, the staff and the chart all read this one level.
          level: input.options.level === 'simplified' ? 'simplified' : 'as_transcribed',
        })
      : undefined
  const effective = piano?.effective ?? melody?.effective
  const beats = effective?.beats ?? applyBeatCorrections(input.beats, input.ops.beats).value
  const chords =
    effective?.chords ??
    (input.chords && applyChordCorrections(input.chords, input.ops.chords).value)
  return {
    beats,
    chords,
    // Without a tab the level simplifies the chords to triads (piano's "Simple" does the same to
    // its notes above).
    displayChords: chords
      ? simplifyChords(
          chords.segments,
          input.options.level === 'simplified' ? 'simplified' : 'as_transcribed',
        )
      : [],
    ...(piano
      ? {
          piano: {
            notes: piano.notes,
            staff: {
              alphaTex: piano.alphaTex,
              firstBar: piano.alphaTexFirstBar,
              noteMap: piano.noteMap,
            },
          },
        }
      : {}),
    ...(melody
      ? {
          melody: {
            level: melody.level,
            sung: melody.sung,
            notes: melody.notes,
            phrases: melody.phrases,
            range: melody.range,
            scale: keyScale(chords?.key ?? { tonic: 'C', mode: 'major' }),
            curve: notes && 'notes' in notes ? melodyCurve(notes) : null,
          },
        }
      : {}),
    bands,
    chordBands,
    noteNames: namesFor(chords),
  }
}

// Drums: the hits at the chosen level and their staff. The level changes the hits only; the chords
// stay as detected.
function drumMusic(input: MusicInput, drums: DrumNotes, bands: BandThresholds): MusicOutput {
  const { levels, defaultLevel } = instrumentProfile('drums')
  const level = (
    levels.includes(input.options.level) ? input.options.level : defaultLevel
  ) as DrumLevel
  const score = buildDrumScore(
    drums,
    input.beats,
    { beats: input.ops.beats },
    {
      bands,
      level,
      ...(input.swingBars ? { swingBars: input.swingBars } : {}),
    },
  )
  const chords = input.chords && applyChordCorrections(input.chords, input.ops.chords).value
  return {
    beats: score.effective.beats,
    chords,
    displayChords: chords?.segments ?? [],
    drums: {
      level: score.level,
      hits: score.hits,
      fillBars: score.fillBars,
      staff: {
        alphaTex: score.alphaTex,
        firstBar: score.alphaTexFirstBar,
        noteMap: score.hitMap.map(({ hitId, ...at }) => ({ noteId: hitId, ...at })),
      },
    },
    bands,
    chordBands: recordedBands(input.chords),
    noteNames: namesFor(chords),
  }
}
