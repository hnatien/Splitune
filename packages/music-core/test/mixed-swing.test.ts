import { instrumentProfile } from '@splitune/contracts'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { split } from '../src/export/alphatex-bars.ts'
import {
  buildDrumScore,
  buildPianoScore,
  buildTab,
  type DrumLevel,
  type PianoLevel,
} from '../src/index.ts'
import type { TabLevel } from '../src/types.ts'
import { loadAlphaTex } from './alphatab.ts'
import { makeBeats, makeChords, makeDrums, makeNotes } from './helpers.ts'

// Songs whose bars mix the straight and the triplet grid (07 §2.3): every level of every part must
// come out, with every note it shows on the page.

const beats = makeBeats({ bars: 6, start: 0.5 })
const onset = fc.double({ min: 0.5, max: 12.4, noNaN: true })
const swingBars = fc.uniqueArray(fc.integer({ min: 0, max: 5 }))
const chordTimes = fc.uniqueArray(fc.integer({ min: 1, max: 95 }), { maxLength: 8 })
// Chord changes on 1/32 positions, so they fall between both grids.
const chordsAt = (steps: number[]) => {
  const edges = [0.5, ...steps.sort((a, b) => a - b).map((s) => 0.5 + s * 0.125), 12.5]
  const labels = ['A:min', 'F:maj', 'C:maj', 'G:7']
  return makeChords(
    edges.slice(1).map((t1, i) => ({ t0: edges[i] as number, t1, label: labels[i % 4] as string })),
  )
}

describe('mixed straight and swung bars', () => {
  it('guitar and bass write every placed note at every level (property)', () => {
    fc.assert(
      fc.property(
        fc.array(onset, { maxLength: 40 }),
        swingBars,
        chordTimes,
        (onsets, swing, steps) => {
          for (const instrument of ['guitar', 'bass'] as const) {
            const base = instrument === 'bass' ? 33 : 52
            const notes = makeNotes(
              onsets.map((onset_s, i) => ({ onset_s, pitch_midi: base + (i % 7) })),
              instrument,
            )
            for (const level of instrumentProfile(instrument).levels) {
              const result = buildTab(
                notes,
                beats,
                {},
                { chords: chordsAt(steps), level: level as TabLevel, swingBars: swing },
              )
              const placed = result.tab.events.filter((e) => e.string !== undefined)
              expect(new Set(result.noteMap.map((r) => r.noteId))).toEqual(
                new Set(placed.map((e) => e.note_id)),
              )
            }
          }
        },
      ),
      { numRuns: 60 },
    )
  })

  it('drums and piano write every shown note at every level (property)', () => {
    const gm = fc.constantFrom(36, 38, 42, 47, 49, 51)
    fc.assert(
      fc.property(
        fc.array(fc.tuple(gm, onset), { maxLength: 60 }),
        swingBars,
        chordTimes,
        (rows, swing, steps) => {
          for (const level of instrumentProfile('drums').levels) {
            const score = buildDrumScore(
              makeDrums(rows),
              beats,
              {},
              { level: level as DrumLevel, swingBars: swing },
            )
            expect(score.hitMap.map((r) => r.hitId).sort()).toEqual(
              score.hits.map((h) => h.id).sort(),
            )
          }
          const notes = makeNotes(
            rows.map(([pitch_midi, onset_s]) => ({ onset_s, pitch_midi })),
            'piano',
          )
          for (const level of instrumentProfile('piano').levels) {
            const score = buildPianoScore(
              notes,
              beats,
              {},
              { chords: chordsAt(steps), level: level as PianoLevel, swingBars: swing },
            )
            expect(loadAlphaTex(score.alphaTex).diagnostics).toEqual([])
          }
        },
      ),
      { numRuns: 40 },
    )
  })

  it('writes any length from any place: both ends round to the grid of the bar', () => {
    fc.assert(
      fc.property(fc.nat(3840), fc.nat(3840), fc.boolean(), (a, b, swing) => {
        const [from, to] = [Math.min(a, b), Math.max(a, b)]
        const unit = swing ? 320 : 120
        const written = split(from, to - from, swing).reduce((sum, d) => sum + d.ticks, 0)
        expect(written).toBe(Math.round(to / unit) * unit - Math.round(from / unit) * unit)
      }),
    )
  })
})
