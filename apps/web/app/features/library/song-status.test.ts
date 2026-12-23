import type { LibrarySong } from '@splitune/contracts'
import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import { cardStatus, changesOnItsOwn, isInProgress, songNeed } from './song-status'

type Song = z.infer<typeof LibrarySong>

const base: Song = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Riff',
  artist: null,
  instrument: 'guitar',
  source_kind: 'upload',
  source_url: null,
  duration_s: 120,
  status: 'ready',
  player_state: {},
  last_opened_at: null,
  created_at: '2026-10-21T10:00:00Z',
  latest_analysis: {
    id: '00000000-0000-4000-8000-000000000002',
    type: 'full',
    status: 'done',
    stages_done: 7,
    stages_total: 7,
    recommended_view: 'tab',
  },
  has_finished_analysis: true,
  stems: 'available',
  best_clean: null,
  waveform: null,
  parts: [],
}

const analysis = (patch: Partial<NonNullable<Song['latest_analysis']>>) => ({
  ...base,
  latest_analysis: { ...(base.latest_analysis as NonNullable<Song['latest_analysis']>), ...patch },
})

/** A song on its first analysis: nothing has finished, so the list gives it no stems. */
const first = (patch: Partial<NonNullable<Song['latest_analysis']>>): Song => ({
  ...analysis(patch),
  has_finished_analysis: false,
  stems: 'none',
})

describe('cardStatus', () => {
  it('maps every library state', () => {
    expect(cardStatus(base, false)).toEqual({ kind: 'ready' })
    expect(cardStatus({ ...base, latest_analysis: null, status: 'importing' }, true)).toEqual({
      kind: 'uploading',
    })
    expect(cardStatus({ ...base, latest_analysis: null, status: 'importing' }, false)).toEqual({
      kind: 'upload_unfinished',
    })
    expect(cardStatus(first({ status: 'queued', stages_done: 0 }), false)).toEqual({
      kind: 'queued',
    })
    expect(
      cardStatus({ ...first({ status: 'queued', stages_done: 0 }), status: 'importing' }, false),
    ).toEqual({ kind: 'downloading' })
    expect(
      cardStatus(first({ status: 'running', stages_done: 2, stages_total: 5 }), false),
    ).toEqual({
      kind: 'analysing',
      done: 2,
      total: 5,
    })
    expect(cardStatus(first({ status: 'failed' }), false)).toEqual({ kind: 'failed' })
    expect(cardStatus({ ...base, stems: 'expired' }, false)).toEqual({ kind: 'stems_expired' })
    expect(cardStatus(analysis({ recommended_view: 'chords_only' }), false)).toEqual({
      kind: 'chords_only',
    })
    expect(cardStatus(analysis({ status: 'partial' }), false)).toEqual({ kind: 'partial' })
  })

  it('tells an upload under way elsewhere from one nobody is sending', () => {
    const empty: Song = { ...base, latest_analysis: null, status: 'importing' }
    const elsewhere = cardStatus({ ...empty, uploading: true }, false)
    expect(elsewhere).toEqual({ kind: 'uploading_elsewhere' })
    expect(songNeed(elsewhere)).toBe('getting_ready')
    // Nothing here says when it ends: the list has to be asked again.
    expect(changesOnItsOwn(elsewhere)).toBe(true)
    expect(changesOnItsOwn(cardStatus(empty, false))).toBe(false)
  })

  it('keeps a song practisable when analysing it again failed', () => {
    for (const status of ['failed', 'cancelled'] as const) {
      const again = cardStatus(analysis({ status }), false)
      expect(again).toEqual({ kind: 'ready', again: 'failed' })
      expect(songNeed(again)).toBe('ready')
      expect(isInProgress(again)).toBe(false)
    }
    expect(cardStatus({ ...analysis({ status: 'failed' }), stems: 'expired' }, false)).toEqual({
      kind: 'stems_expired',
    })
  })
})

describe('a song analysed again', () => {
  const rerun = analysis({ status: 'running', stages_done: 3, stages_total: 12 })

  it('stays ready on its finished analysis while the other parts are found', () => {
    // An older song: stems of the finished analysis, no part list yet.
    const older = cardStatus(rerun, false)
    expect(older).toEqual({ kind: 'ready', again: 'parts' })
    expect(songNeed(older)).toBe('ready')
    expect(isInProgress(older)).toBe(true)
    // A Lite song that has finished has no stems, and one from before part views no part list.
    expect(cardStatus({ ...rerun, stems: 'none', parts: ['guitar'] }, false)).toEqual({
      kind: 'ready',
      again: 'analysis',
    })
    expect(cardStatus({ ...rerun, stems: 'none' }, false)).toEqual({
      kind: 'ready',
      again: 'parts',
    })
    expect(cardStatus({ ...rerun, parts: ['guitar', 'bass'] }, false)).toEqual({
      kind: 'ready',
      again: 'analysis',
    })
    expect(cardStatus({ ...rerun, stems: 'expired' }, false)).toEqual({
      kind: 'ready',
      again: 'parts',
    })
  })

  it('waits when nothing has finished yet', () => {
    const first = cardStatus({ ...rerun, has_finished_analysis: false, stems: 'none' }, false)
    expect(first).toEqual({ kind: 'analysing', done: 3, total: 12 })
    expect(songNeed(first)).toBe('getting_ready')
    expect(isInProgress({ kind: 'ready' })).toBe(false)
  })
})

describe('songNeed', () => {
  it('groups songs by what they need', () => {
    for (const kind of ['uploading', 'downloading', 'queued'] as const) {
      expect(songNeed({ kind })).toBe('getting_ready')
    }
    expect(songNeed({ kind: 'analysing', done: 2, total: 8 })).toBe('getting_ready')
    for (const kind of ['failed', 'stems_expired', 'upload_unfinished'] as const) {
      expect(songNeed({ kind })).toBe('needs_you')
    }
    for (const kind of ['ready', 'partial', 'chords_only'] as const) {
      expect(songNeed({ kind })).toBe('ready')
    }
  })
})
