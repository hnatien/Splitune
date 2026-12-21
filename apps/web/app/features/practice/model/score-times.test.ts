import beats from '@splitune/contracts/fixtures/beats.json'
import chords from '@splitune/contracts/fixtures/chords.json'
import notes from '@splitune/contracts/fixtures/notes.guitar.json'
import type { Beats, Chords, Notes } from '@splitune/music-core'
import { barNumberText } from '@splitune/notation'
import { describe, expect, it } from 'vitest'
import { practiceGrid, scoreTimes } from './grid'
import { computeMusic } from './music'

// The tab, its printed bar numbers, the Fix card and the loop name a bar the same way (27 §3.7.1).
// music-core starts the tab at its own first bar (alphaTexFirstBar), which is not always the
// grid's: a pickup with no notes in it is left out, and notes before the first detected beat get
// an extrapolated bar. The notation's bar 0 must be that bar, not the grid's first.

const fixtureBeats = beats as Beats
const fixtureNotes = notes as Notes

/** The fixture's beats with every downbeat one beat later: beat 0 becomes a one-beat pickup. */
const pickupBeats: Beats = {
  ...fixtureBeats,
  beats: fixtureBeats.beats.map((b, i) => ({ ...b, is_downbeat: i % 4 === 1 })),
}

const fixtureChords = chords as Chords
/** The chords from the first downbeat on, so nothing is written in the pickup. */
const chordsFromBar0: Chords = {
  ...fixtureChords,
  segments: fixtureChords.segments.map((s) => (s.t0 < 1.1 ? { ...s, label: 'N' } : s)),
}

const CASES: { name: string; beats: Beats; notes: Notes; chords?: Chords }[] = [
  { name: 'no pickup', beats: fixtureBeats, notes: fixtureNotes },
  { name: 'a pickup with notes in it', beats: pickupBeats, notes: fixtureNotes },
  {
    name: 'a pickup with no notes in it',
    beats: pickupBeats,
    notes: { ...fixtureNotes, notes: fixtureNotes.notes.filter((n) => n.onset_s >= 1.1) },
    chords: chordsFromBar0,
  },
  {
    name: 'no pickup, a note before the first beat',
    beats: fixtureBeats,
    notes: {
      ...fixtureNotes,
      notes: [
        {
          ...(fixtureNotes.notes[0] as Notes['notes'][number]),
          id: 'n_early',
          onset_s: 0.02,
          offset_s: 0.3,
        },
        ...fixtureNotes.notes,
      ],
    },
  },
]

describe('score times', () => {
  for (const { name, beats: songBeats, notes: songNotes, chords: songChords } of CASES) {
    it(`numbers every tab bar as the grid does: ${name}`, () => {
      const music = computeMusic({
        beats: songBeats,
        chords: songChords ?? fixtureChords,
        notes: songNotes,
        ops: { beats: [], chords: [], notes: [] },
        beatsRev: 0,
        options: { capo: 0, level: 'as_transcribed', fingeringMode: 'easiest' },
      })
      const tab = music.tab
      if (!tab) throw new Error('no tab')
      const grid = practiceGrid(music.beats)
      const times = scoreTimes(grid, tab.firstBar)
      const events = new Map(tab.events.map((e) => [e.note_id, e]))
      expect(tab.noteMap.length).toBeGreaterThan(0)
      for (const ref of tab.noteMap) {
        const event = events.get(ref.noteId)
        if (!event) throw new Error(`no event for ${ref.noteId}`)
        // The bar the view selects, rings and loops is the bar the card names…
        expect(times.firstBar + ref.bar).toBe(event.bar)
        // …the number printed over it is that bar's (alphaTab prints its bar i as i + 1)…
        if (event.bar >= 0)
          expect(barNumberText(ref.bar + 1, times.firstBar)).toBe(`${event.bar + 1}  `)
        // …and the bar's sync point is its own downbeat, not the next or the previous one's.
        const note = songNotes.notes.find((n) => n.id === ref.noteId)
        const [downbeat = 0] = times.beatsOf(times.firstBar + ref.bar)
        const [next = 0] = times.beatsOf(times.firstBar + ref.bar + 1)
        expect(note?.onset_s).toBeGreaterThanOrEqual(downbeat - 0.31)
        expect(note?.onset_s).toBeLessThan(next)
      }
    })
  }
})
