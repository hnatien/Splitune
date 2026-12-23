import { z } from 'zod'
import { Instrument, SourceKind } from '../analysis/common.ts'
import { RecommendedView } from '../analysis/summary.ts'
import {
  Analysis,
  AnalysisAccepted,
  AnalysisKind,
  AnalysisStatus,
  AnalysisType,
} from './analyses.ts'
import { ArtefactIndexEntry } from './artefacts.ts'
import { PageInput } from './common.ts'

export const SongStatus = z.enum([
  'importing',
  'analysing',
  'ready',
  'partial',
  'failed',
  'taken_down',
])

export const StemMix = z.object({
  gain_db: z.number().min(-60).max(12),
  muted: z.boolean(),
  solo: z.boolean(),
})

const Mix = z.record(z.string(), StemMix) // key = stem_id

// What is remembered for one part of a song (29 §5): its view and its mix, and for guitar and bass
// the open strings (string 1 first) and the fingering the learner picked (07 §6.1). No tuning means
// the learner made no choice, so the tab follows the analysis.
export const PartState = z.object({
  view: RecommendedView.optional(),
  mix: Mix.optional(),
  tuning_midi: z.array(z.number().int().min(0).max(127)).min(4).max(7).optional(),
  fingering: z.enum(['easiest', 'as_played']).optional(),
})

// Resume state (13-import-onboarding-and-youtube-embed.md §5); the client debounces PATCHes. The
// view and the mix are per part in `parts`; the top-level `view` and `mix` are what state saved
// before parts holds, and the fallback for a part without an entry.
export const PlayerState = z.object({
  speed_pct: z.number().int().min(25).max(200).optional(),
  mix: Mix.optional(),
  playback_key_semitones: z.number().int().min(-12).max(12).optional(),
  view: RecommendedView.optional(),
  position_s: z.number().nonnegative().optional(),
  selected_loop_id: z.uuid().nullable().optional(),
  parts: z.partialRecord(Instrument, PartState).optional(),
})

export const Song = z.object({
  id: z.uuid(),
  title: z.string(),
  artist: z.string().nullable(),
  instrument: Instrument,
  source_kind: SourceKind,
  source_url: z.url().nullable(),
  duration_s: z.number().nonnegative().nullable(),
  status: SongStatus,
  // Its first upload is under way (started within the last hour), on this device or another one.
  uploading: z.boolean().optional(),
  player_state: PlayerState,
  last_opened_at: z.iso.datetime().nullable(),
  created_at: z.iso.datetime(),
})

// Library query (27-screens-flows-and-content.md §3.5): title search, filter chips and sort. The
// `analysing` chip covers songs still importing (URL download) or analysing.
export const LibrarySort = z.enum(['last_practised', 'added', 'title'])
export const LibraryStatusFilter = z.enum(['ready', 'partial', 'analysing', 'failed'])

// `instrument` keeps the songs that have that part (29 §5): a key of the analysis' part_views, or
// the song's current part while no analysis of it has part_views.
export const ListSongsInput = PageInput.extend({
  q: z.string().trim().min(1).max(200).optional(),
  instrument: Instrument.optional(),
  status: LibraryStatusFilter.optional(),
  sort: LibrarySort.optional(),
})

// What a library card shows besides the song: the latest analysis' progress (stages finished of
// those planned, reused stages included) and the view finalize recommended ("Chords only"), whether
// its stems can still be played, and the best clean tempo of any clip with that clip's bars
// (0-based bar_index, 05 "indexing").
export const LibraryAnalysis = z.object({
  id: z.uuid(),
  type: AnalysisKind,
  status: AnalysisStatus,
  stages_done: z.number().int().nonnegative(),
  stages_total: z.number().int().nonnegative(),
  recommended_view: RecommendedView.nullable(),
})

export const BestClean = z.object({
  tempo_pct: z.number().int().min(1).max(200),
  start_bar: z.number().int(),
  end_bar: z.number().int(),
})

// A song's waveform in miniature (27 §3.5), as 0–100 of its own peak. The practice screen sends it
// once it has decoded the audio (songs.update); null until then.
export const SongWaveform = z.array(z.number().int().min(0).max(100)).length(96)

// `parts`: the parts the song's analysis found (29 §5), in the order of Instrument; empty until an
// analysis with part_views has finished. `has_finished_analysis`: an analysis of the song has
// finished (done or partial), so the song is practisable even while `latest_analysis` is a newer
// run that has not (29 §6).
export const LibrarySong = Song.extend({
  parts: z.array(Instrument),
  has_finished_analysis: z.boolean(),
  waveform: SongWaveform.nullable(),
  latest_analysis: LibraryAnalysis.nullable(),
  stems: z.enum(['available', 'expired', 'none']),
  best_clean: BestClean.nullable(),
})

export const SyncPoint = z.object({
  audio_s: z.number().nonnegative(),
  video_s: z.number().nonnegative(),
})

export const YoutubeVideoId = z.string().regex(/^[A-Za-z0-9_-]{11}$/)

// `finished_analysis`: the newest analysis that finished (done or partial) while a newer one,
// `latest_analysis`, has not (it is queued or running, or it failed or was cancelled); null
// otherwise. The song stays practisable on it while the other parts are found (29 §6).
export const SongDetail = Song.extend({
  latest_analysis: Analysis.nullable(),
  finished_analysis: Analysis.nullable(),
  artefacts: z.array(ArtefactIndexEntry),
  youtube: z.object({ video_id: YoutubeVideoId, sync_points: z.array(SyncPoint) }).nullable(),
})

// URL songs are created by import-url and example songs by onboarding, never through this call.
// `instrument` is the part the song opens on (29 §5); without it, the learner's primary instrument,
// else guitar.
export const CreateSongInput = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  artist: z.string().trim().min(1).max(200).optional(),
  instrument: Instrument.optional(),
  source_kind: z.enum(['upload', 'recording']),
})

export const CreateSongOutput = z.object({ song_id: z.uuid() })

export const UpdateSongInput = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1).max(200).optional(),
  artist: z.string().trim().min(1).max(200).nullable().optional(),
  instrument: Instrument.optional(),
  player_state: PlayerState.optional(),
  waveform: SongWaveform.optional(),
})

export const ImportUrlInput = z.object({
  url: z.url({ protocol: /^https?$/ }),
  instrument: Instrument.optional(), // as in CreateSongInput
  type: AnalysisType,
  download_video: z.boolean().optional(),
  // "Add anyway" after the duplicate notice, as for a file (CreateUploadInput).
  allow_duplicate: z.boolean().optional(),
})

// Download progress and errors (url_unsupported, url_download_failed, url_bot_check) are on the
// analysis' url_import stage. A link one of the learner's songs came from starts nothing.
export const ImportUrlOutput = z.union([
  AnalysisAccepted.extend({ song_id: z.uuid() }),
  z.object({ duplicate_of_song_id: z.uuid() }),
])

export const PutYoutubeInput = z.object({ id: z.uuid(), video_id: YoutubeVideoId })

// The song's own media (not an analysis artefact): `source` is the original upload or downloaded
// audio, played before stems exist and for Lite analyses; `video` is a URL import's downloaded
// video (13 §6a). Signed GET like artefact URLs.
export const SongMedia = z.enum(['source', 'video'])

export const SongMediaInput = z.object({ id: z.uuid(), kind: SongMedia })

export const PutSyncPointsInput = z.object({
  id: z.uuid(),
  sync_points: z.array(SyncPoint).max(500),
})
