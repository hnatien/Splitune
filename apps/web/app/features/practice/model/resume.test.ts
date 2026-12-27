import beats from '@splitune/contracts/fixtures/beats.json'
import type { Beats } from '@splitune/music-core'
import { describe, expect, it } from 'vitest'
import { practiceGrid } from './grid'
import { barRange } from './loops'
import {
  partSaved,
  pickedState,
  planResume,
  type ResumeInput,
  rememberedParts,
  savedParts,
  savedView,
  startOptions,
} from './resume'

const grid = practiceGrid(beats as Beats)

const clip = {
  id: '00000000-0000-4000-8000-000000000001',
  song_id: '00000000-0000-4000-8000-000000000002',
  name: null,
  start_bar: 2,
  end_bar: 3,
  start_s: grid.barStart(2),
  end_s: grid.barStart(4),
  start_beat: 8,
  end_beat: 16,
  count_in_bars: 0,
  rest_between: 'none',
  best_clean_tempo_pct: null,
  created_at: '2026-11-04T10:00:00Z',
  updated_at: '2026-11-04T10:00:00Z',
} as unknown as ResumeInput['clips'][number]

const plan = (input: Partial<ResumeInput>) =>
  planResume({
    search: {},
    saved: {},
    instrument: 'guitar',
    level: 'as_transcribed',
    channels: true,
    grid,
    clips: [],
    ...input,
  })

describe('what every part was left on (29 §5)', () => {
  const mix = { bass: { gain_db: -9, muted: false, solo: false } }

  it('comes back as it was saved, each part with its own', () => {
    const saved = {
      parts: {
        guitar: { view: 'tab' as const },
        bass: { mix, tuning_midi: [43, 38, 33, 28, 23], fingering: 'as_played' as const },
      },
    }
    const memory = rememberedParts(saved)
    expect(memory.bass).toEqual({
      mix,
      options: {
        capo: 0,
        level: 'full',
        tuningMidi: [43, 38, 33, 28, 23],
        fingeringMode: 'as_played',
      },
    })
    expect(memory.guitar).toEqual({ view: 'tab', options: startOptions('guitar') })
    expect(savedParts(memory)).toEqual(saved.parts)
    expect(rememberedParts({})).toEqual({})
  })

  it('saves no level or capo, and nothing for a tab that was left as it came', () => {
    const options = { ...startOptions('guitar'), capo: 3, level: 'simplified' as const }
    expect(savedParts({ guitar: { view: 'tab', options }, vocals: {} })).toEqual({
      guitar: { view: 'tab' },
      vocals: {},
    })
  })
})

describe('pickedState (27 §3.7.8)', () => {
  const mix = { guitar: { gain_db: 0, muted: true, solo: false } }

  it('starts a song never opened at the top', () => {
    expect(pickedState({}, 'guitar', 'bass')).toEqual({ position_s: 0 })
  })

  it('keeps everything when the part is the one the song was left on', () => {
    const saved = { position_s: 71, speed_pct: 80, view: 'tab' as const, mix }
    expect(pickedState(saved, 'guitar', 'guitar')).toEqual(saved)
  })

  it("keeps the place, speed and clip for another part, but not the last part's view and mix", () => {
    const song = { position_s: 71, speed_pct: 80, selected_loop_id: clip.id }
    const picked = pickedState({ ...song, view: 'chords_only', mix }, 'guitar', 'bass')
    expect(picked).toEqual({ ...song, parts: { guitar: { view: 'chords_only', mix } } })
    expect(plan({ saved: picked, instrument: 'bass' }).mix).toEqual({ saved: undefined })
  })

  it('leaves what each part was left on as it is', () => {
    const parts = { guitar: { view: 'tab' as const }, bass: { mix } }
    expect(pickedState({ position_s: 5, view: 'tab', mix, parts }, 'guitar', 'bass')).toEqual({
      position_s: 5,
      parts,
    })
  })
})

describe('planResume', () => {
  it('starts fresh with nothing saved or asked for', () => {
    expect(plan({})).toEqual({ mix: { saved: undefined }, loop: null })
  })

  it('starts the level toggle at a requested level the instrument has', () => {
    expect(plan({ search: { level: 'simplified' } }).level).toBe('simplified')
    expect(plan({ search: { level: 'roots' } }).level).toBeUndefined()
  })

  it("moves a level assumed before the song loaded to the instrument's default", () => {
    expect(plan({ instrument: 'bass' }).level).toBe('full')
    expect(plan({ instrument: 'bass', search: { level: 'roots' } }).level).toBe('roots')
    expect(plan({ instrument: 'drums', level: 'chords_only' }).level).toBe('as_transcribed')
  })

  it('takes the speed from the URL over the saved one', () => {
    expect(plan({ saved: { speed_pct: 80 } }).speed).toBe(80)
    expect(plan({ search: { speed: 70 }, saved: { speed_pct: 80 } }).speed).toBe(70)
  })

  it('applies a mix preset once the channels are listed, else keeps the saved mix', () => {
    const mix = { bass: { gain_db: -6, muted: false, solo: false } }
    expect(plan({ search: { mix: 'minus-one' }, saved: { mix } }).mix).toEqual({
      preset: 'minus-one',
    })
    expect(plan({ search: { mix: 'minus-one' }, saved: { mix }, channels: false }).mix).toEqual({
      saved: mix,
    })
  })

  it('opens on the view asked for in the URL over the saved one', () => {
    expect(plan({ search: { view: 'tab' } }).view).toBe('tab')
    expect(plan({ search: { view: 'chords' } }).view).toBe('chords')
    expect(plan({ saved: { view: 'chords_only' } }).view).toBe('chords')
    expect(plan({ saved: { view: 'tab' } }).view).toBe('tab')
    expect(plan({ search: { view: 'chords' }, saved: { view: 'tab' } }).view).toBe('chords')
    // The summary's other views are never saved by the screen: the layout decides.
    expect(plan({ saved: { view: 'roll' } }).view).toBeUndefined()
  })

  it('loops the URL bars (1-based) over the saved clip, which needs the grid', () => {
    const saved = { selected_loop_id: clip.id }
    expect(plan({ search: { loop: '2-3' }, saved, clips: [clip] }).loop).toEqual({
      range: barRange(grid, 1, 2),
    })
    expect(plan({ saved, clips: [clip] }).loop).toEqual({ clip })
    expect(plan({ search: { loop: 'x' }, saved, clips: [clip] }).loop).toEqual({ clip })
    expect(plan({ search: { loop: '2-3' }, grid: undefined }).loop).toBeNull()
  })

  it('opens the saved clip whose bars the URL names, so its history carries on', () => {
    const other = { ...clip, id: '00000000-0000-4000-8000-000000000009', start_bar: 0, end_bar: 1 }
    expect(
      plan({ search: { loop: '3-4' }, saved: { selected_loop_id: other.id }, clips: [other, clip] })
        .loop,
    ).toEqual({ clip })
  })

  it('seeks to the saved position', () => {
    expect(plan({ saved: { position_s: 12.5 } }).seek).toBe(12.5)
  })

  it('starts at the place the URL names, and leaves a saved clip that does not hold it', () => {
    const saved = { position_s: 12.5, selected_loop_id: clip.id }
    const at = (seconds: number) => plan({ search: { at: seconds }, saved, clips: [clip] })
    expect(at(clip.start_s)).toMatchObject({ seek: clip.start_s, loop: { clip } })
    expect(at(clip.end_s + 1)).toMatchObject({ seek: clip.end_s + 1, loop: null })
    expect(at(0).seek).toBe(0)
  })
})

describe('savedView', () => {
  it('saves the chords when chosen, the notation once asked for, else nothing', () => {
    expect(savedView(null, false)).toBeUndefined()
    expect(savedView('chords', false)).toBe('chords_only')
    expect(savedView('tab', true)).toBe('tab')
    // Notes and Staff stay with the session; the notation opens next time.
    expect(savedView('notes', true)).toBe('tab')
    expect(savedView(null, true)).toBe('tab')
  })

  it('round-trips through planResume', () => {
    for (const [view, forceTab, opened] of [
      ['chords', false, 'chords'],
      ['staff', true, 'tab'],
    ] as const) {
      expect(plan({ saved: { view: savedView(view, forceTab) } }).view).toBe(opened)
    }
  })
})

describe('per-part state (29 §5)', () => {
  const mix = (gain_db: number) => ({ guitar: { gain_db, muted: false, solo: false } })
  const saved = {
    view: 'chords_only' as const,
    mix: mix(-3),
    parts: { bass: { view: 'tab' as const, mix: mix(6) } },
  }

  it("reads a part's own view and mix", () => {
    expect(partSaved(saved, 'bass', false)).toEqual({ view: 'tab', mix: mix(6) })
    expect(partSaved(saved, 'bass', true)).toEqual({ view: 'tab', mix: mix(6) })
  })

  it('falls back to the older top-level state only for the part the song opens on', () => {
    expect(partSaved(saved, 'guitar', true)).toEqual({ view: 'chords_only', mix: mix(-3) })
    expect(partSaved(saved, 'vocals', false)).toEqual({})
  })

  it('resumes the opening part from its own entry', () => {
    expect(plan({ saved, instrument: 'bass' })).toMatchObject({
      view: 'tab',
      mix: { saved: mix(6) },
    })
    expect(plan({ saved, instrument: 'guitar' })).toMatchObject({
      view: 'chords',
      mix: { saved: mix(-3) },
    })
  })
})
