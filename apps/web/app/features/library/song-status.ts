import type { LibrarySong } from '@splitune/contracts'
import type { z } from 'zod'

// The one status a library row shows (27 §3.5). Rows are grouped by what the song needs
// (s47 direction §6). A song with a finished analysis stays ready while a newer one runs
// (29 §6): it is practised on the finished one, and `again` says what the new run is for, or that
// it failed.

type Song = z.infer<typeof LibrarySong>

export type CardStatus =
  | { kind: 'uploading' }
  /** Another tab or device is sending the song's file (13 §2). */
  | { kind: 'uploading_elsewhere' }
  | { kind: 'upload_unfinished' }
  | { kind: 'downloading' }
  | { kind: 'queued' }
  | { kind: 'analysing'; done: number; total: number }
  | { kind: 'failed' }
  | { kind: 'stems_expired' }
  | { kind: 'chords_only' }
  | { kind: 'partial' }
  | { kind: 'ready'; again?: 'parts' | 'analysis' | 'failed' }

export function cardStatus(song: Song, uploading: boolean): CardStatus {
  const analysis = song.latest_analysis
  if (!analysis) {
    if (uploading) return { kind: 'uploading' }
    if (song.uploading) return { kind: 'uploading_elsewhere' }
    return song.status === 'failed' ? { kind: 'failed' } : { kind: 'upload_unfinished' }
  }
  if (song.status === 'failed' || analysis.status === 'failed' || analysis.status === 'cancelled') {
    // A re-run that failed takes nothing away: the song is practised on its finished analysis.
    if (!song.has_finished_analysis) return { kind: 'failed' }
    return song.stems === 'expired' ? { kind: 'stems_expired' } : { kind: 'ready', again: 'failed' }
  }
  if (analysis.status === 'queued' || analysis.status === 'running') {
    // An older song has no part list yet: this run finds its other parts.
    if (song.has_finished_analysis) {
      return { kind: 'ready', again: song.parts.length === 0 ? 'parts' : 'analysis' }
    }
    if (song.status === 'importing' && analysis.stages_done === 0) return { kind: 'downloading' }
    if (analysis.stages_done === 0 && analysis.status === 'queued') return { kind: 'queued' }
    return { kind: 'analysing', done: analysis.stages_done, total: analysis.stages_total }
  }
  if (song.stems === 'expired') return { kind: 'stems_expired' }
  if (analysis.recommended_view === 'chords_only') return { kind: 'chords_only' }
  return analysis.status === 'partial' ? { kind: 'partial' } : { kind: 'ready' }
}

/** An analysis of the song is queued or running, a re-run of a practisable song included. */
export const isInProgress = (status: CardStatus) =>
  status.kind === 'queued' ||
  status.kind === 'analysing' ||
  status.kind === 'downloading' ||
  (status.kind === 'ready' && (status.again === 'parts' || status.again === 'analysis'))

/** The song's state can change without anything done on this page: the list asks for it again. */
export const changesOnItsOwn = (status: CardStatus) =>
  isInProgress(status) || status.kind === 'uploading_elsewhere'

export type SongNeed = 'getting_ready' | 'needs_you' | 'ready'

/** Which library group a song sits in: still on its way, waiting for the learner, or playable. */
export function songNeed(status: CardStatus): SongNeed {
  switch (status.kind) {
    case 'uploading':
    case 'uploading_elsewhere':
    case 'downloading':
    case 'queued':
    case 'analysing':
      return 'getting_ready'
    case 'failed':
    case 'stems_expired':
    case 'upload_unfinished':
      return 'needs_you'
    default:
      return 'ready'
  }
}
