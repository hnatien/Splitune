import { describe, expect, it } from 'vitest'
import { LibrarySong, PlayerState } from './songs.ts'

const mix = { guitar: { gain_db: 3, muted: false, solo: false } }

describe('PlayerState', () => {
  it('reads state saved before parts unchanged', () => {
    const older = {
      speed_pct: 70,
      mix,
      playback_key_semitones: -2,
      view: 'tab',
      position_s: 12.5,
      selected_loop_id: null,
    }
    expect(PlayerState.parse(older)).toEqual(older)
    expect(PlayerState.parse({})).toEqual({})
  })

  it("keeps a part's tuning and fingering, and refuses a tuning no instrument has", () => {
    const state = {
      parts: { bass: { tuning_midi: [43, 38, 33, 28, 23], fingering: 'as_played' } },
    }
    expect(PlayerState.parse(state)).toEqual(state)
    expect(PlayerState.safeParse({ parts: { bass: { tuning_midi: [43, 38, 33] } } }).success).toBe(
      false,
    )
    expect(PlayerState.safeParse({ parts: { bass: { fingering: 'hard' } } }).success).toBe(false)
  })

  it('round-trips the view and the mix of each part', () => {
    const state = {
      speed_pct: 70,
      view: 'tab',
      mix,
      parts: {
        guitar: { view: 'tab', mix },
        bass: { view: 'chords_only' },
        piano: {},
      },
    }
    expect(PlayerState.parse(JSON.parse(JSON.stringify(PlayerState.parse(state))))).toEqual(state)
  })

  it('refuses a part that is not an instrument', () => {
    expect(PlayerState.safeParse({ parts: { kazoo: { view: 'tab' } } }).success).toBe(false)
  })
})

describe('LibrarySong', () => {
  it('needs the list of parts', () => {
    expect(Object.keys(LibrarySong.shape)).toContain('parts')
    expect(LibrarySong.shape.parts.safeParse(['guitar', 'bass']).success).toBe(true)
    expect(LibrarySong.shape.parts.safeParse(['kazoo']).success).toBe(false)
  })
})
