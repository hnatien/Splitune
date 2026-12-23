import {
  type Beats,
  type Chords,
  type DrumNotes,
  type Instrument,
  type Notes,
  SCHEMA_VERSION,
  type Sections,
  type Stems,
  type Summary,
} from '@splitune/contracts'
import { confidenceBand, noveltySections, recordedBands, songSwingBars } from '@splitune/music-core'
import type { z } from 'zod'
import { recommendView, type ViewsConfig } from './views.ts'

// finalize (06 §2): notes + beats + chords → the summary, with each part's recommended view and the
// swing bars every part shares (07 §2.3), plus the fallback sections (21 V3: music-core's
// "Part A/B/C" from the chords) when no stage made any. The scores themselves are built in the
// browser, where the learner's fixes, level and tuning are.
// A song-level analysis (29 §3.5) plans a notes stage for every part: finalize then lists the
// parts that are in the song (a stem stem_post kept, or notes), the song's current part first and
// always, and a part that isn't there never makes the analysis partial.
// Pure: the worker does the I/O.

type InstrumentName = z.infer<typeof Instrument>

type Transcription = z.infer<typeof Notes> | z.infer<typeof DrumNotes>

export interface FinalizeInputs {
  beats: z.infer<typeof Beats>
  chords?: z.infer<typeof Chords>
  stems?: z.infer<typeof Stems>
  // The sections stage's artefact; without it finalize makes the fallback.
  sections?: z.infer<typeof Sections>
  // DrumNotes for drums (step 25): hits, not notes.
  notes: Partial<Record<InstrumentName, Transcription>>
  // Parts whose notes were written but can't be used: listed as unavailable, not as absent.
  unusable?: readonly InstrumentName[]
}

export interface FinalizeOptions {
  // What the analysis was planned for: one instrument, or with `scope: 'song'` the song's current
  // part and then every other part with a notes stage.
  instruments: readonly InstrumentName[]
  scope?: 'song'
  // lite runs no separation or transcription: only missing chords make it partial.
  profile?: 'full' | 'lite'
  // Header of the fallback sections artefact; without it (a request with no `sections` output)
  // none is made.
  fallbackSections?: { userId: string; artefactVersion: number; createdAt: string }
  // Hears about an extra (sections, swing bars) that failed: the analysis goes on without it.
  onError?: (what: 'sections' | 'swing_bars', error: unknown) => void
}

export interface FinalizeResult {
  summary: z.infer<typeof Summary>
  // The fallback sections to write; absent when the stage's own exist, without chords, or when
  // the chords show a single part (no fake sections). Sections never make an analysis partial.
  sections?: z.infer<typeof Sections>
  // partial: some part of the requested result is missing (chords, stems, or the notes of an
  // instrument; in a song-level analysis only of a part that is in the song).
  status: 'done' | 'partial'
}

// An empty transcription counts as all-low: there is nothing note-exact to show. Drum hits count
// as notes.
export function noteStats(notes: Transcription): {
  noteConfidenceMean: number
  fractionLowConf: number
} {
  const list: readonly { confidence: number }[] = 'hits' in notes ? notes.hits : notes.notes
  if (list.length === 0) return { noteConfidenceMean: 0, fractionLowConf: 1 }
  const bands = recordedBands(notes)
  const mean = list.reduce((sum, n) => sum + n.confidence, 0) / list.length
  const low = list.filter((n) => confidenceBand(n.confidence, bands) === 'low').length
  return { noteConfidenceMean: round(mean), fractionLowConf: round(low / list.length) }
}

// Duration-weighted over chord segments; "N" (no chord) segments don't count.
export function chordsConfidenceMean(chords: z.infer<typeof Chords> | undefined): number {
  if (chords === undefined) return 0
  let weight = 0
  let total = 0
  for (const s of chords.segments) {
    if (s.label === 'N') continue
    const d = Math.max(0, s.t1 - s.t0)
    weight += d
    total += d * s.confidence
  }
  return weight > 0 ? round(total / weight) : 0
}

const round = (x: number) => Math.round(x * 10_000) / 10_000

function fallbackSections(
  analysisId: string,
  inputs: FinalizeInputs,
  header: NonNullable<FinalizeOptions['fallbackSections']>,
): z.infer<typeof Sections> | undefined {
  if (inputs.sections !== undefined) return undefined
  const { segments, params } = noveltySections(inputs.beats, inputs.chords)
  if (segments.length === 0) return undefined
  return {
    schema_version: SCHEMA_VERSION,
    artefact: 'sections',
    artefact_version: header.artefactVersion,
    analysis_id: analysisId,
    user_id: header.userId,
    audio_hash: inputs.beats.audio_hash,
    sample_rate: inputs.beats.sample_rate,
    duration_s: inputs.beats.duration_s,
    models: [],
    params,
    created_at: header.createdAt,
    segments,
  }
}

function isolatedStemQuality(
  stems: z.infer<typeof Stems> | undefined,
  instrument: InstrumentName,
): 'good' | 'rough' | undefined {
  return stems?.stems.find((s) => s.kind === 'isolated' && s.instrument === instrument)
    ?.quality_hint
}

export function finalize(
  analysisId: string,
  inputs: FinalizeInputs,
  options: FinalizeOptions,
  views: ViewsConfig,
): FinalizeResult {
  const inSong = (i: InstrumentName) =>
    isolatedStemQuality(inputs.stems, i) !== undefined || inputs.unusable?.includes(i) === true
  const attempt = <T>(what: 'sections' | 'swing_bars', make: () => T): T | undefined => {
    try {
      return make()
    } catch (error) {
      options.onError?.(what, error)
      return undefined
    }
  }
  // The current part is listed even when absent (chords only, notes_unavailable), so the screen
  // has something to say.
  const listed =
    options.scope === 'song'
      ? options.instruments.filter(
          (i, index) => index === 0 || inSong(i) || inputs.notes[i] !== undefined,
        )
      : options.instruments
  const perInstrument = listed.map((instrument) => {
    const notes = inputs.notes[instrument]
    const stemQuality = isolatedStemQuality(inputs.stems, instrument)
    return recommendView(
      {
        instrument,
        ...(notes === undefined ? {} : { notes: noteStats(notes) }),
        ...(stemQuality === undefined ? {} : { stemQuality }),
        stemsUnavailable: inputs.stems === undefined,
      },
      views,
    )
  })
  const swingBars = attempt('swing_bars', () =>
    songSwingBars(inputs.beats, Object.values(inputs.notes)),
  )
  const summary: z.infer<typeof Summary> = {
    schema_version: SCHEMA_VERSION,
    analysis_id: analysisId,
    per_instrument: perInstrument,
    chords_confidence_mean: chordsConfidenceMean(inputs.chords),
    rough_stems: (inputs.stems?.stems ?? [])
      .filter((s) => s.quality_hint === 'rough')
      .map((s) => s.stem_id),
    ...(swingBars === undefined ? {} : { swing_bars: swingBars }),
  }
  const { fallbackSections: header } = options
  const sections =
    header === undefined
      ? undefined
      : attempt('sections', () => fallbackSections(analysisId, inputs, header))
  const missing =
    inputs.chords === undefined ||
    (options.profile !== 'lite' &&
      (inputs.stems === undefined ||
        listed.some(
          (i) => inputs.notes[i] === undefined && (options.scope !== 'song' || inSong(i)),
        )))
  return {
    summary,
    ...(sections === undefined ? {} : { sections }),
    status: missing ? 'partial' : 'done',
  }
}
