import { Tab } from '@splitune/contracts'
import { describe, expect, it } from 'vitest'
import { buildTab, PPQ } from '../src/index.ts'
import { loadAlphaTex } from './alphatab.ts'
import { makeBeats, makeNotes } from './helpers.ts'

// Onsets that snap to one tick although they were played one after the other (07 §2.5). At 75 BPM a
// 1/16 is 200 ms, so two notes 150 ms apart can share one.
const beats = makeBeats({ bpm: 75, bars: 2, start: 0.8 })
const at = (beat: number, late = 0) => 0.8 + beat * 0.8 + late

type Row = [id: string, onset: number, pitch: number]
const build = (rows: Row[], options = {}) =>
  buildTab(
    makeNotes(
      rows.map(([id, onset_s, pitch_midi]) => ({
        id,
        onset_s,
        offset_s: onset_s + 0.3,
        pitch_midi,
      })),
    ),
    beats,
    {},
    options,
  )

// Loads the tab and returns [beat start, is grace, note ids] of every rendered beat with notes.
function rendered(result: ReturnType<typeof build>) {
  expect(Tab.safeParse(result.tab).error).toBeUndefined()
  const { score, diagnostics } = loadAlphaTex(result.alphaTex)
  expect(diagnostics).toEqual([])
  const bars = score.tracks[0]?.staves[0]?.bars ?? []
  const beatsOf = new Map<string, { start: number; grace: boolean; ids: string[] }>()
  for (const ref of result.noteMap) {
    const beat = bars[ref.bar]?.voices[ref.voice]?.beats[ref.beat]
    if (beat?.notes[ref.note] === undefined) throw new Error(`${ref.noteId} not rendered`)
    const key = `${ref.bar}:${ref.beat}`
    const seen = beatsOf.get(key) ?? {
      start: ref.bar * 4 * PPQ + beat.displayStart,
      grace: beat.graceType !== 0,
      ids: [],
    }
    seen.ids.push(ref.noteId)
    beatsOf.set(key, seen)
  }
  expect(result.noteMap.map((r) => r.noteId).sort()).toEqual(
    result.tab.events.map((e) => e.note_id).sort(),
  )
  return [...beatsOf.values()].map((b) => [b.start, b.grace, b.ids.sort()])
}

describe('notes that share a tick but not a moment', () => {
  it('writes a quick note before the beat as a grace note', () => {
    const result = build([
      ['early', at(4, -0.08), 62],
      ['main', at(4), 64],
    ])
    expect(result.tab.events).toMatchObject([
      { note_id: 'early', grace: true, bar: 0, beat: 4 },
      { note_id: 'main', bar: 1, beat: 1, tick: 0 },
    ])
    expect(result.tab.events[1]?.grace).toBeUndefined()
    expect(rendered(result).map(([, grace, ids]) => [grace, ids])).toEqual([
      [true, ['early']],
      [false, ['main']],
    ])
  })

  it('keeps a strum in one chord, however slow', () => {
    const strum: Row[] = [40, 47, 52, 55, 59, 64].map((pitch, k) => [
      `s${k}`,
      at(4, -0.07 + k * 0.03),
      pitch,
    ])
    const result = build(strum)
    expect(rendered(result)).toHaveLength(1)
    expect(new Set(result.tab.events.map((e) => `${e.bar}.${e.beat}.${e.tick}`)).size).toBe(1)
  })

  it('gives a note played after the chord the 32nd that follows it, in that beat only', () => {
    const result = build([
      ['c0', at(4), 48],
      ['c1', at(4), 52],
      ['after', at(4, 0.09), 60],
      ['next', at(5), 62],
    ])
    expect(result.tab.events.find((e) => e.note_id === 'after')).toMatchObject({
      bar: 1,
      beat: 1,
      tick: 120,
    })
    expect(rendered(result)).toEqual([
      [4 * PPQ, false, ['c0', 'c1']],
      [4 * PPQ + 120, false, ['after']],
      [5 * PPQ, false, ['next']],
    ])
  })

  it('moves the chord to the 32nd before when that is nearer than the note after it', () => {
    const result = build([
      ['c0', at(4, -0.09), 48],
      ['c1', at(4, -0.09), 52],
      ['on', at(4), 60],
    ])
    expect(rendered(result)).toEqual([
      [4 * PPQ - 120, false, ['c0', 'c1']],
      [4 * PPQ, false, ['on']],
    ])
  })

  it('no longer flags a note it gave a better place, and leaves the easier levels alone', () => {
    const rows: Row[] = [
      ['early', at(4, -0.098), 62],
      ['main', at(4), 64],
    ]
    expect(build(rows).residualFlagged).toEqual([])
    const simple = build(rows, { level: 'simplified' }).tab.events
    expect(simple.map((e) => [e.bar, e.beat, e.tick, e.grace])).toEqual([
      [1, 1, 0, undefined],
      [1, 1, 0, undefined],
    ])
  })
})
