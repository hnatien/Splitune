import { describe, expect, it } from 'vitest'
import {
  barsPerSystem,
  busiestColumns,
  denseColumns,
  fitDigitPx,
  fitsRow,
  type Layers,
  resolveScreen,
  type ScreenInput,
} from './screen'

const NONE: Layers = {
  beats: true,
  stems: true,
  chords: false,
  tab: false,
  roll: false,
  melody: false,
  drums: false,
}

const screen = (input: Partial<Omit<ScreenInput, 'layers'>> & { layers?: Partial<Layers> }) =>
  resolveScreen({
    instrument: 'guitar',
    view: null,
    forceTab: false,
    chordsOnly: false,
    layout: 'desktop',
    ...input,
    layers: { ...NONE, ...input.layers },
  })

describe('the paper', () => {
  it.each([
    // [instrument, layers, view, paper]
    ['guitar', { chords: true, tab: true }, null, 'tab'],
    ['guitar', { chords: true, tab: true }, 'notes', 'guitar-notes'],
    ['guitar', { chords: true, tab: true }, 'chords', 'bar-sheet'],
    ['guitar', { chords: true }, null, 'bar-sheet'],
    ['bass', { tab: true }, 'chords', 'guitar-notes'],
    ['other', { chords: true }, null, 'bar-sheet'],
    ['piano', { chords: true, roll: true }, null, 'piano-notes'],
    ['piano', { chords: true, roll: true }, 'staff', 'piano-staff'],
    ['piano', { chords: true, roll: true }, 'chords', 'piano-chart'],
    ['piano', { chords: true }, null, 'piano-chart'],
    ['drums', { chords: true, drums: true }, null, 'drum-grid'],
    ['drums', { chords: true, drums: true }, 'staff', 'drum-staff'],
    ['drums', { chords: true, drums: true }, 'chords', 'bar-sheet'],
    ['vocals', { chords: true, melody: true }, null, 'melody'],
    ['vocals', { chords: true, melody: true }, 'chords', 'bar-sheet'],
    ['guitar', {}, null, 'placeholder'],
    ['drums', {}, 'staff', 'placeholder'],
  ] as const)('%s with %j and view %s shows %s', (instrument, layers, view, paper) => {
    expect(screen({ instrument, layers, view }).paper).toBe(paper)
  })

  it('keeps a chords-only recommendation on the chords until the learner forces the notation', () => {
    const input = { layers: { chords: true, tab: true }, chordsOnly: true }
    expect(screen(input).paper).toBe('bar-sheet')
    expect(screen({ ...input, forceTab: true }).paper).toBe('tab')
    expect(
      screen({ ...input, instrument: 'piano', layers: { chords: true, roll: true } }).paper,
    ).toBe('piano-chart')
  })

  it('shows the notation when there are no chords to fall back on', () => {
    expect(screen({ layers: { tab: true }, chordsOnly: true }).paper).toBe('tab')
    expect(screen({ instrument: 'vocals', layers: { melody: true }, chordsOnly: true }).paper).toBe(
      'melody',
    )
    expect(screen({ instrument: 'piano', layers: { roll: true }, chordsOnly: true }).paper).toBe(
      'piano-notes',
    )
  })

  it('does not depend on the layout', () => {
    const layers = { chords: true, tab: true }
    expect(screen({ layers, layout: 'phone-portrait' }).paper).toBe('tab')
  })
})

describe('what is shown and where', () => {
  it('opens every layout on the notation, a phone included', () => {
    const layers = { chords: true, tab: true }
    for (const layout of [
      'desktop',
      'tablet-landscape',
      'tablet-portrait',
      'phone-landscape',
      'phone-portrait',
    ] as const) {
      expect([layout, screen({ layers, layout })]).toMatchObject([
        layout,
        { shown: 'tab', paper: 'tab', glance: false },
      ])
    }
  })

  it('makes the glance view a phone portrait choice: its Chords view', () => {
    const layers = { chords: true, tab: true }
    expect(screen({ layers, layout: 'phone-portrait', view: 'chords' })).toMatchObject({
      shown: 'chords',
      glance: true,
      strip: false,
    })
    expect(screen({ layers, layout: 'tablet-portrait', view: 'chords' }).glance).toBe(false)
    expect(screen({ layers, layout: 'phone-portrait', view: 'tab' }).glance).toBe(false)
  })

  it('never puts the glance view over Getting ready: a phone with nothing yet keeps the paper', () => {
    expect(screen({ layout: 'phone-portrait' })).toMatchObject({
      glance: false,
      paper: 'placeholder',
    })
    // With only the tab so far there are no chords to glance at either.
    expect(screen({ layers: { tab: true }, layout: 'phone-portrait', view: 'chords' }).glance).toBe(
      false,
    )
  })

  it('gives the tab no strip, because it prints its chord names over the staff', () => {
    const layers = { chords: true, tab: true }
    expect(screen({ layers })).toMatchObject({ paper: 'tab', strip: false })
    // The lanes and the chord sheet do not print them, so they keep the strip.
    expect(screen({ layers, view: 'notes' })).toMatchObject({ paper: 'guitar-notes', strip: true })
    expect(screen({ layers, view: 'chords' })).toMatchObject({ paper: 'bar-sheet', strip: true })
  })

  it('shows the chords only when they exist, else the notation', () => {
    expect(screen({ layers: { tab: true }, view: 'chords' }).shown).toBe('tab')
    expect(screen({ layers: { chords: true, tab: true }, chordsOnly: true }).shown).toBe('chords')
    expect(screen({ layers: { tab: true }, chordsOnly: true }).shown).toBe('tab')
  })

  it('gives guitar Notes on phone landscape the strip room', () => {
    const layers = { chords: true, tab: true }
    const notes = screen({ layers, view: 'notes', layout: 'phone-landscape' })
    expect(notes).toMatchObject({ compactNotes: true, strip: false, paper: 'guitar-notes' })
    expect(screen({ layers, view: 'notes', layout: 'tablet-landscape' })).toMatchObject({
      compactNotes: false,
      strip: true,
    })
  })

  it.each([
    // [instrument, layers, chordsOnly, strip on desktop, strip on phone landscape]
    ['guitar', { chords: true, tab: true }, false, false, false],
    ['guitar', { chords: true }, false, true, true],
    // The level and capo sit in the key row under the notation, so they bring no strip.
    ['guitar', { tab: true }, false, false, false],
    ['bass', { tab: true }, false, false, false],
    ['drums', { drums: true }, false, false, false],
    // Piano without chords: only its options (the hands), which phones leave out.
    ['piano', { roll: true }, false, true, false],
    ['piano', { roll: true, chords: true }, false, true, true],
    // Vocals' phrases follow the melody, on phones too, even under a chords-only recommendation
    // with no chords to fall back on.
    ['vocals', { melody: true }, false, true, true],
    ['vocals', { melody: true }, true, true, true],
    ['other', {}, false, false, false],
  ] as const)(
    'gives %s with %j (chords only: %s) a strip: %s, on phones: %s',
    (instrument, layers, chordsOnly, desktop, phone) => {
      expect(screen({ instrument, layers, chordsOnly }).strip).toBe(desktop)
      expect(screen({ instrument, layers, chordsOnly, layout: 'phone-landscape' }).strip).toBe(
        phone,
      )
    },
  )

  it('offers levels for the tab, the drums and the melody, the capo for guitar and a tuning for the tab', () => {
    expect(screen({ layers: { tab: true } }).scoreTools).toEqual({ capo: true, tuning: true })
    expect(screen({ instrument: 'bass', layers: { tab: true } }).scoreTools).toEqual({
      capo: false,
      tuning: true,
    })
    expect(screen({ instrument: 'drums', layers: { drums: true } }).scoreTools).toEqual({
      capo: false,
      tuning: false,
    })
    expect(screen({ instrument: 'vocals', layers: { melody: true } }).scoreTools).toEqual({
      capo: false,
      tuning: false,
    })
    // Vocals' levels are the melody's: the chord sheet has none.
    const vocals = { instrument: 'vocals', layers: { melody: true, chords: true } } as const
    expect(screen({ ...vocals, view: 'chords' }).scoreTools).toBeNull()
    expect(screen({ ...vocals, chordsOnly: true }).scoreTools).toBeNull()
    expect(screen({ ...vocals, chordsOnly: true, forceTab: true }).scoreTools).toEqual({
      capo: false,
      tuning: false,
    })
    expect(
      screen({ instrument: 'piano', layers: { roll: true, chords: true } }).scoreTools,
    ).toBeNull()
  })

  it('offers piano all its options with the chords, only the hands without', () => {
    expect(screen({ instrument: 'piano', layers: { chords: true } }).pianoOptions).toBe('all')
    expect(screen({ instrument: 'piano', layers: { roll: true, chords: true } }).pianoOptions).toBe(
      'all',
    )
    expect(screen({ instrument: 'piano', layers: { roll: true } }).pianoOptions).toBe('hands')
    expect(screen({ instrument: 'piano' }).pianoOptions).toBeNull()
    expect(screen({ layers: { chords: true, tab: true } }).pianoOptions).toBeNull()
  })

  it('shows the legend once anything transcribed is on screen', () => {
    expect(screen({}).legend).toBe(false)
    expect(screen({ layers: { chords: true } }).legend).toBe(true)
    expect(screen({ instrument: 'piano', layers: { roll: true } }).legend).toBe(true)
  })
})

describe('the view switch', () => {
  const values = (input: Parameters<typeof screen>[0]) =>
    screen(input).viewSwitch?.items.map((item) => `${item.value}:${item.label}`)

  it('needs both the chords and a notation', () => {
    expect(screen({ layers: { chords: true } }).viewSwitch).toBeNull()
    expect(screen({ layers: { tab: true } }).viewSwitch).toBeNull()
  })

  it.each([
    ['guitar', { chords: true, tab: true }, ['tab:tab', 'notes:notes', 'chords:chords']],
    ['piano', { chords: true, roll: true }, ['chords:chart', 'tab:notes', 'staff:staff']],
    ['drums', { chords: true, drums: true }, ['tab:grid', 'staff:staff', 'chords:chords']],
    ['vocals', { chords: true, melody: true }, ['tab:melody', 'chords:chords']],
  ] as const)('offers %s its notations', (instrument, layers, items) => {
    expect(values({ instrument, layers })).toEqual(items)
  })

  it('selects the second notation only while the notation is shown', () => {
    const piano = { instrument: 'piano', layers: { chords: true, roll: true } } as const
    expect(screen({ ...piano, view: 'staff' }).viewSwitch?.selected).toBe('staff')
    expect(screen({ ...piano, view: 'staff', chordsOnly: true }).viewSwitch?.selected).toBe(
      'chords',
    )
    const guitar = { layers: { chords: true, tab: true } }
    expect(screen({ ...guitar, view: 'notes' }).viewSwitch?.selected).toBe('notes')
    // Staff means nothing to guitar: the first notation stays selected.
    expect(screen({ ...guitar, view: 'staff' }).viewSwitch?.selected).toBe('tab')
  })
})

describe('the chords-only banner', () => {
  it('shows while the notation is held back by the recommendation', () => {
    const layers = { chords: true, tab: true }
    expect(screen({ layers, chordsOnly: true }).banner).toEqual({
      kind: 'held',
      title: 'reason',
      notes: false,
    })
    expect(screen({ layers, chordsOnly: true, forceTab: true }).banner).toBeNull()
    expect(screen({ layers: { chords: true }, chordsOnly: true }).banner).toBeNull()
  })

  it.each([
    ['piano', { roll: true }, { kind: 'held', title: 'piano', notes: true }],
    ['vocals', { melody: true }, { kind: 'held', title: 'vocals', notes: true }],
    ['drums', { drums: true }, { kind: 'held', title: 'reason', notes: true }],
  ] as const)('speaks of %s notes', (instrument, layers, banner) => {
    expect(
      screen({ instrument, layers: { ...layers, chords: true }, chordsOnly: true }).banner,
    ).toEqual(banner)
  })

  it('only notes the doubt when there are no chords to fall back on', () => {
    for (const [instrument, layers] of [
      ['guitar', { tab: true }],
      ['vocals', { melody: true }],
      ['piano', { roll: true }],
      ['drums', { drums: true }],
    ] as const) {
      expect(screen({ instrument, layers, chordsOnly: true }).banner).toEqual({ kind: 'unsure' })
      expect(screen({ instrument, layers, chordsOnly: true, forceTab: true }).banner).toEqual({
        kind: 'unsure',
      })
    }
  })

  it('names the notation for analytics', () => {
    expect(screen({ layers: { tab: true } }).notationEvent).toBe('tab')
    expect(screen({ instrument: 'vocals', layers: { melody: true } }).notationEvent).toBe('notes')
  })
})

describe('barsPerSystem', () => {
  // 24 px is the desk's tab digit, 36 the music stand's, 54 the floor's (26 §6.3).
  it('gives a wide desktop four bars and never more', () => {
    expect(barsPerSystem(1440, 24)).toBe(4)
    expect(barsPerSystem(2560, 24)).toBe(4)
  })

  it('drops bars as the pane narrows: a docked panel, an upright tablet, a phone', () => {
    expect(barsPerSystem(1024, 24)).toBe(3)
    // 1180 px with the 340 px tools panel docked.
    expect(barsPerSystem(840, 24)).toBe(2)
    expect(barsPerSystem(768, 24)).toBe(2)
    expect(barsPerSystem(375, 24)).toBe(1)
  })

  it('gives busy bars more room: sixteen note columns a bar halves a desktop row', () => {
    expect(barsPerSystem(1440, 24, 8)).toBe(4)
    expect(barsPerSystem(1024, 24, 8)).toBe(3)
    // Triplet eighths, twelve columns a bar: two bars with or without the panel docked.
    expect(barsPerSystem(1440, 24, 12)).toBe(2)
    expect(barsPerSystem(1100, 24, 12)).toBe(2)
    expect(barsPerSystem(1440, 24, 16)).toBe(2)
    expect(barsPerSystem(1040, 24, 16)).toBe(1)
  })

  it('counts the note columns of a bar near the busiest, not of the one crowded fill', () => {
    const bar = (index: number, beats: number) =>
      Array.from({ length: beats }, (_, beat) => ({ bar: index, beat }))
    // A chord is one column; nine bars of four columns and one fill of sixteen.
    const song = [...Array.from({ length: 9 }, (_, i) => bar(i, 4)).flat(), ...bar(9, 16)]
    expect(denseColumns([...song, { bar: 0, beat: 0 }])).toBe(4)
    expect(denseColumns([])).toBe(0)
  })

  it('gives larger reading sizes fewer, wider bars', () => {
    expect(barsPerSystem(1440, 36)).toBe(3)
    expect(barsPerSystem(768, 36)).toBe(1)
    expect(barsPerSystem(1440, 54)).toBe(2)
  })

  it('never returns less than one bar, even before the pane is measured', () => {
    expect(barsPerSystem(0, 24)).toBe(1)
  })
})

describe('a bar too busy for any row', () => {
  const bar = (index: number, beats: number) =>
    Array.from({ length: beats }, (_, beat) => ({ bar: index, beat }))

  it('finds the busiest bar, one crowded fill included', () => {
    const song = [...Array.from({ length: 9 }, (_, i) => bar(i, 4)).flat(), ...bar(9, 16)]
    expect(busiestColumns(song)).toBe(16)
    expect(busiestColumns([])).toBe(0)
  })

  it('keeps the page where the busiest bar fits at the floor', () => {
    expect(fitsRow(1440, 16, 18)).toBe(true)
    expect(fitsRow(375, 8, 18)).toBe(true)
  })

  it('puts the tab on one line where it cannot: sixteenths on a phone, eighths at the stand', () => {
    expect(fitsRow(375, 16, 18)).toBe(false)
    expect(fitsRow(375, 8, 36)).toBe(false)
    // Unmeasured, nothing is decided against the page.
    expect(fitsRow(375, 0, 18)).toBe(true)
  })
})

describe('fitDigitPx', () => {
  it('keeps the reading size wherever one bar fits', () => {
    expect(fitDigitPx(1440, 36, 12)).toBe(36)
    expect(fitDigitPx(375, 36, 4)).toBe(36)
    expect(fitDigitPx(375, 36, 0)).toBe(36)
  })

  it('shrinks a busy bar on a phone toward the 18 px floor, never under it', () => {
    // 311 px of score over 8 columns of 1.65 digits: 23 px.
    expect(fitDigitPx(375, 36, 8)).toBe(23)
    expect(fitDigitPx(375, 36, 12)).toBe(18)
  })

  it('keeps a far distance at its own floor', () => {
    expect(fitDigitPx(375, 54, 10, 36)).toBe(36)
    expect(fitDigitPx(768, 54, 10, 36)).toBe(42)
  })
})
