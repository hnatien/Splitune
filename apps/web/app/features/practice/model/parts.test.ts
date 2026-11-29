import type { Analysis, Summary } from '@splitune/contracts'
import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import { hasSwitcher, nextPart, openingPart, partList } from './parts'

type AnalysisDoc = z.infer<typeof Analysis>

const analysis = (
  stages: Record<string, { status: string; error_code?: string }>,
  patch: Partial<AnalysisDoc> = {},
) => ({ type: 'full', requested_instrument: null, stages, ...patch }) as unknown as AnalysisDoc

const summary = (parts: Record<string, string>) =>
  ({
    per_instrument: Object.entries(parts).map(([instrument, recommended_view]) => ({
      instrument,
      recommended_view,
    })),
  }) as unknown as z.infer<typeof Summary>

const done = { status: 'done' }
const absent = { status: 'skipped', error_code: 'part_absent' }

// A band song analysed once (29): guitar, bass and vocals found, no piano and no drums.
const band = partList(
  analysis({
    'notes.guitar': done,
    'notes.bass': done,
    'notes.vocals': done,
    'notes.piano': absent,
    'notes.drums': absent,
  }),
  // Finalize lists the current part first; the switcher keeps one fixed order.
  summary({ vocals: 'f0', guitar: 'tab', bass: 'chords_only' }),
)

describe('the parts of a song (29 §6)', () => {
  it('lists the present parts in one order, with the ones that open on their chords', () => {
    expect(band.parts).toEqual([
      { instrument: 'guitar', chordsOnly: false },
      { instrument: 'bass', chordsOnly: true },
      { instrument: 'vocals', chordsOnly: false },
    ])
    expect(band.absent).toEqual(['piano', 'drums'])
    expect(band.older).toBe(false)
    expect(hasSwitcher(band)).toBe(true)
  })

  it('does not call a part absent because its stage was skipped for another reason', () => {
    const list = partList(
      analysis({
        'notes.guitar': done,
        'notes.bass': { status: 'skipped', error_code: 'stems_unavailable' },
      }),
      summary({ guitar: 'tab' }),
    )
    expect(list.absent).toEqual([])
  })

  it('leaves out an absent part that finalize listed because the song was on it', () => {
    const list = partList(
      analysis({ 'notes.piano': absent, 'notes.guitar': done, 'notes.bass': done }),
      summary({ piano: 'chords_only', guitar: 'tab', bass: 'tab' }),
    )
    expect(list.parts.map((part) => part.instrument)).toEqual(['guitar', 'bass'])
    // The song opens on the first part it has, in mixer order.
    expect(openingPart(list, 'piano')).toBe('guitar')
    expect(openingPart(list, 'bass')).toBe('bass')
  })

  it('keeps the current part when the song has no part at all', () => {
    const list = partList(analysis({ 'notes.guitar': absent }), summary({ guitar: 'chords_only' }))
    expect(list.parts).toEqual([])
    expect(openingPart(list, 'guitar')).toBe('guitar')
    expect(hasSwitcher(list)).toBe(false)
  })

  it('has no switcher for one present part, or for a Lite song', () => {
    const one = partList(
      analysis({ 'notes.guitar': done, 'notes.bass': absent }),
      summary({ guitar: 'tab' }),
    )
    expect(hasSwitcher(one)).toBe(false)
    const lite = partList(
      analysis({}, { type: 'lite', requested_instrument: 'guitar' }),
      summary({ guitar: 'chords_only' }),
    )
    expect(lite.older).toBe(false)
    expect(hasSwitcher(lite)).toBe(false)
  })

  it('offers to find the other parts of an older song, analysed for one part', () => {
    const older = partList(
      analysis({ 'notes.guitar': done }, { requested_instrument: 'guitar' }),
      summary({ guitar: 'tab' }),
    )
    expect(older.older).toBe(true)
    expect(hasSwitcher(older)).toBe(true)
  })

  it('steps to the next part and wraps', () => {
    expect(nextPart(band, 'guitar')).toBe('bass')
    expect(nextPart(band, 'vocals')).toBe('guitar')
    const one = partList(analysis({ 'notes.guitar': done }), summary({ guitar: 'tab' }))
    expect(nextPart(one, 'guitar')).toBe('guitar')
  })

  it('lists nothing before the summary is read', () => {
    expect(partList(undefined, undefined)).toEqual({ parts: [], absent: [], older: false })
  })
})
