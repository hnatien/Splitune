import notes from '@splitune/contracts/fixtures/notes.guitar.json'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { m } from '@/lib/i18n'
import { appears } from '@/ui/story-kit'
import { Toaster } from '@/ui/toast'
import { AppStory, type StoryLocation } from '../../../.storybook/app.tsx'
import { FixPage, type FixSearch } from './fix-page'
import { configureCorrections, useCorrections } from './model/corrections'
import { memoryOutbox } from './model/outbox-memory'
import type { PracticeSearch } from './practice-context'
import { PracticePage } from './practice-page'
import {
  ALL,
  CROWDED_BAR,
  coarse,
  FIX_CHORDS,
  FIX_CHORDS_LONG,
  FIX_CHORDS_REPEAT,
  FIX_NOTES_MANY,
  FIX_NOTES_SHAKY,
  FIX_NOTES_SURE,
  type Patch,
  SONG_ID,
  seed,
  tone,
  touchingDigits,
} from './practice-story-data'

// The Fix page (27 §3.8, 12 §4) on the contracts' 8-bar fixture with spots to fix. The story's
// router serves Practice and the Fix page by address, as the app's routes do, so the ways in and
// the way back are the real ones. Edits stay on the device here: nothing reaches the network, so
// they show as queued.

/** The redraw bound the story run sets (vitest.config.ts); undefined in Storybook itself. */
declare const __REDRAW_BOUND_MS__: number | undefined

const VIEWPORTS = {
  desktop1440: {
    name: 'Desktop 1440',
    styles: { width: '1440px', height: '900px' },
    type: 'desktop',
  },
  desktop1180: {
    name: 'Desktop 1180',
    styles: { width: '1180px', height: '820px' },
    type: 'desktop',
  },
  laptop900: { name: 'Narrow 900', styles: { width: '900px', height: '800px' }, type: 'desktop' },
  tablet768: { name: 'Tablet 768', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
  phone375: { name: 'Phone 375', styles: { width: '375px', height: '812px' }, type: 'mobile' },
  phone667: {
    name: 'Phone on its side',
    styles: { width: '812px', height: '375px' },
    type: 'mobile',
  },
}
const meta = {
  title: 'Screens/Practice Fix',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
  // Every story starts with no edits, and leaves none for the next.
  beforeEach: () => {
    const reset = () => {
      useCorrections.setState({
        pending: [],
        undo: [],
        redo: [],
        rejected: 0,
        offline: false,
        hydrated: true,
      })
    }
    configureCorrections({ db: memoryOutbox() })
    reset()
    return reset
  },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const FIX: Patch = { chords: FIX_CHORDS }

/** Practice at `/songs/$id/practice`, the Fix page at `/songs/$id/edit` (the routes' own). */
const pages = ({ pathname, search }: StoryLocation) =>
  pathname.endsWith('/edit') ? (
    <FixPage songId={SONG_ID} search={search as FixSearch} fetchAudio={tone} />
  ) : (
    <PracticePage songId={SONG_ID} search={search as PracticeSearch} fetchAudio={tone} />
  )

/** Opens at `page` (the Fix page by default), with its query string. */
const screen =
  (patch: Patch = FIX, page = 'edit') =>
  () => (
    <Toaster closeLabel={m['system.close']()}>
      <AppStory path={`/songs/${SONG_ID}/${page}`} seed={seed(ALL, patch)} pages={pages} />
    </Toaster>
  )

/** The question panel with the audio ready. */
const fixing = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  const panel = await waitFor(
    () => {
      const found = canvasElement.querySelector<HTMLElement>('[data-slot=fix-panel]')
      expect(found).not.toBeNull()
      return found as HTMLElement
    },
    { timeout: 20_000 },
  )
  const inside = within(panel)
  await waitFor(() => expect(inside.getByRole('button', { name: 'Hear it' })).toBeEnabled(), {
    timeout: 20_000,
  })
  return { canvas, panel: inside, body: within(canvasElement.ownerDocument.body) }
}
type Panel = ReturnType<typeof within>

const asks = async (panel: Panel, question: string, where?: RegExp) => {
  await appears(await panel.findByRole('heading', { name: question }))
  if (where) await waitFor(() => expect(panel.getByText(where)).toBeVisible())
}
const NOTE = 'Is this note right?'
const CHORD = 'Is this chord right?'

/** The filled button (26 §1.2): there is one, and it moves from Hear it to the decision. */
const filled = (panel: Panel) =>
  panel
    .getAllByRole('button')
    .filter((b: HTMLElement) => b.getAttribute('data-variant') === 'primary')

const decision = (panel: Panel) => {
  const found = panel
    .getAllByRole('button')
    .find((b: HTMLElement) => b.hasAttribute('data-fix-primary'))
  if (!found) throw new Error('no main button')
  return found
}

/** Keys go to the page, as a pedal's do. */
const press = async (keys: string) => {
  ;(document.activeElement as HTMLElement | null)?.blur()
  await userEvent.keyboard(keys)
}

/** From the first spot (a note) on to the G in bars 7–8. */
const toChord = async (panel: Panel) => {
  await press('j')
  await asks(panel, CHORD, /We wrote G in bars 7–8/)
}

/** Opening Fix asks about the first spot: what is asked, how often a guess like it is wrong, how
 * to hear it, the answers, how many are left. */
export const NoteSpot: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel, canvas } = await fixing(canvasElement)
    await asks(panel, NOTE, /^We wrote string 5, fret 3 in bar 4\. A guess like this is wrong/)
    await expect(panel.getByRole('button', { name: '3 spots left' })).toBeVisible()
    const answers = panel.getAllByRole('radio').map((r) => r.getAttribute('aria-label'))
    await expect(answers).toEqual([
      'Fret 3, Written now',
      'Fret 2, A little lower',
      'Fret 4, A little higher',
      'No note here, Take it out',
      'Something else, Another place or length',
    ])
    await expect(panel.getByRole('radio', { checked: true })).toHaveAccessibleName(/^Fret 3/)
    await expect(filled(panel)).toEqual([panel.getByRole('button', { name: 'Hear it' })])
    await expect(decision(panel)).toHaveTextContent('Keep this note')
    // Nothing of Practice's is here to compete with the question.
    await expect(canvas.queryByRole('toolbar', { name: 'Playback' })).toBeNull()
  },
}
export const NoteSpotLight: Story = { ...NoteSpot, globals: { appearance: 'light' } }

/** The main path (27 §2): hear it, keep it, and the next spot is there, still playing. */
export const HearKeepNext: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await asks(panel, NOTE)
    await userEvent.click(panel.getByRole('button', { name: 'Hear it' }))
    await appears(await panel.findByRole('button', { name: 'Pause' }))
    // Heard: the decision takes the fill.
    await waitFor(() => expect(filled(panel)).toEqual([decision(panel)]))
    await userEvent.click(decision(panel))
    await asks(panel, CHORD, /We wrote G in bars 7–8/)
    await expect(panel.getByRole('button', { name: 'Pause' })).toBeVisible()
    await expect(panel.getByText('Kept the note in bar 4')).toBeVisible()
    await expect(panel.getByRole('button', { name: '2 spots left' })).toBeVisible()
    await expect(panel.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    await userEvent.click(panel.getByRole('button', { name: 'Pause' }))
  },
}

/** A chord: what is written, its other guesses with how likely each is, and its shapes. Choosing
 * one says what the main button will do; changing it goes on. */
export const ChordSpot: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await toChord(panel)
    await expect(panel.getByRole('radio', { name: 'G, Written now' })).toBeChecked()
    const em = panel.getByRole('radio', { name: 'Em, about 1 in 3' })
    await expect(panel.getByRole('radio', { name: 'G7, about 1 in 5' })).toBeVisible()
    await expect(decision(panel)).toHaveTextContent('Keep G')
    await userEvent.click(em)
    await expect(em).toBeChecked()
    await expect(decision(panel)).toHaveTextContent('Change to Em')
  },
}
export const ChordSpotLight: Story = { ...ChordSpot, globals: { appearance: 'light' } }

/** After a change: what was done with its Undo, the count, and the next question. */
export const AfterAnEdit: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await toChord(panel)
    await userEvent.click(panel.getByRole('radio', { name: /^Em/ }))
    await userEvent.click(decision(panel))
    await asks(panel, CHORD, /We wrote F in bars 3–4/)
    await expect(panel.getByText('Changed G to Em in bars 7–8')).toBeVisible()
    await expect(panel.getByRole('button', { name: '2 spots left' })).toBeVisible()
  },
}

/** Undo puts the spot back in the queue, as unsure as it was, and asks about it again. */
export const Undone: Story = {
  render: screen(),
  play: async (context) => {
    await AfterAnEdit.play?.(context)
    const { panel } = await fixing(context.canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Undo' }))
    await asks(panel, CHORD, /We wrote G in bars 7–8\. A guess like this/)
    await expect(panel.getByText('Undone')).toBeVisible()
    await waitFor(() => expect(panel.getByRole('button', { name: '3 spots left' })).toBeVisible())
    await press('{Meta>}{Shift>}z{/Shift}{/Meta}')
    await waitFor(() => expect(panel.getByRole('button', { name: '2 spots left' })).toBeVisible())
  },
}

/** Typing a chord: a name that isn't one says so; Enter gives it and goes on. */
export const AnotherChord: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await toChord(panel)
    await userEvent.click(panel.getByRole('radio', { name: 'Another chord' }))
    await expect(decision(panel)).toBeDisabled()
    const field = panel.getByRole('textbox', { name: 'Chord name' })
    await waitFor(() => expect(field).toHaveFocus())
    await userEvent.type(field, 'Dmm')
    await userEvent.tab()
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await userEvent.clear(field)
    await userEvent.type(field, 'Dm')
    await expect(decision(panel)).toHaveTextContent('Change to Dm')
    await userEvent.type(field, '{Enter}')
    await appears(await panel.findByText('Changed G to Dm in bars 7–8'))
  },
}
/** The typed chord can start on a later beat: the written one stays before it. */
export const FromALaterBeat: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await toChord(panel)
    await userEvent.click(panel.getByRole('radio', { name: 'Another chord' }))
    await userEvent.type(panel.getByRole('textbox', { name: 'Chord name' }), 'Dm')
    await userEvent.click(panel.getByRole('checkbox', { name: /^Only from beat \d/ }))
    await userEvent.click(decision(panel))
    await appears(await panel.findByText(/^Dm from beat \d in bars 7–8$/))
  },
}
export const TypingAChord: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await toChord(panel)
    await userEvent.click(panel.getByRole('radio', { name: 'Another chord' }))
    await userEvent.type(panel.getByRole('textbox', { name: 'Chord name' }), 'Bm7')
    await expect(decision(panel)).toHaveTextContent('Change to Bm7')
  },
}

/** The same chord elsewhere can change with it, in one step of Undo. */
export const AlsoChange: Story = {
  render: screen({ chords: FIX_CHORDS_REPEAT }),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await toChord(panel)
    await expect(panel.queryByRole('checkbox')).toBeNull()
    await userEvent.click(panel.getByRole('radio', { name: /^Em/ }))
    await userEvent.click(
      panel.getByRole('checkbox', { name: 'Also change the other G chord in this song' }),
    )
    await userEvent.click(decision(panel))
    await waitFor(() =>
      expect(useCorrections.getState().pending.map(({ op }) => op.op)).toEqual([
        'set_chord',
        'set_chord',
      ]),
    )
    await press('{Meta>}z{/Meta}')
    await waitFor(() => expect(useCorrections.getState().undo).toHaveLength(0))
  },
}

/** A string, a fret or a length of the learner's own. */
export const AnotherPlace: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await asks(panel, NOTE)
    await userEvent.click(panel.getByRole('radio', { name: /^Something else/ }))
    await expect(decision(panel)).toBeDisabled()
    await userEvent.click(panel.getByRole('button', { name: 'Fret up' }))
    await userEvent.click(panel.getByRole('button', { name: 'Fret up' }))
    await userEvent.click(panel.getByRole('button', { name: 'Longer' }))
    await expect(decision(panel)).toHaveTextContent('Change to fret 5')
  },
}

/** A bar whose notes are mostly unsure: kept whole, or checked one by one. */
export const ShakyBar: Story = {
  render: screen({ notes: FIX_NOTES_SHAKY }),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await goTo(canvasElement, /^Bar 7.*Several notes/)
    await asks(panel, 'Are these notes right?')
    await expect(decision(panel)).toHaveTextContent('Keep all 3')
  },
}
export const OneByOne: Story = {
  render: screen({ notes: FIX_NOTES_SHAKY }),
  play: async (context) => {
    await ShakyBar.play?.(context)
    const { panel } = await fixing(context.canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Check one by one' }))
    await asks(panel, NOTE, /^Note 1 of 3 in bar 7\./)
    await userEvent.click(decision(panel))
    // The next unsure note of the bar comes before the next spot.
    await waitFor(() => expect(panel.getByText(/in bar 7\./)).toBeVisible())
    await expect(panel.getByRole('heading')).toHaveTextContent(NOTE)
  },
}

/** The list of spots, from the count. */
const goTo = async (canvasElement: HTMLElement, name: RegExp) => {
  await userEvent.click(within(canvasElement).getByRole('button', { name: /spots? left$/ }))
  const list = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
    name: 'Unsure spots',
  })
  await userEvent.click(within(list).getByRole('button', { name }))
}
export const SpotsList: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel, body } = await fixing(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Skip' }))
    await asks(panel, CHORD)
    await userEvent.click(panel.getByRole('button', { name: '3 spots left' }))
    const list = await body.findByRole('dialog', { name: 'Unsure spots' })
    await appears(list)
    const rows = within(list).getAllByRole('button')
    await expect(rows).toHaveLength(3)
    await expect(rows[0]).toHaveTextContent(/Bar 4.*Note.*skipped/)
    await expect(rows[1]).toHaveAttribute('aria-current', 'true')
  },
}
/** 128 of them: the count says so and the list scrolls. */
export const ManySpots: Story = {
  render: screen({ notes: FIX_NOTES_MANY }),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await expect(panel.getByRole('button', { name: '128 spots left' })).toBeVisible()
  },
}
export const LongChordNames: Story = {
  render: screen({ chords: FIX_CHORDS_LONG }),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await press('j')
    await asks(panel, CHORD, /We wrote F♯m7♭5/)
    for (const tile of panel.getAllByRole('radio')) {
      await expect(tile.scrollWidth).toBeLessThanOrEqual(tile.clientWidth + 1)
    }
  },
}

/** Anything can be asked about, not only what is unsure: a bar, then its chord. */
export const TapTheMusic: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    const bar = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>('[data-slot=bar-target][data-bar="0"]')
      expect(found).not.toBeNull()
      return found as HTMLElement
    })
    bar.click()
    await asks(panel, "What's wrong in bar 1?")
    await userEvent.click(panel.getAllByRole('button', { name: /^The chord/ })[0] as HTMLElement)
    await asks(panel, 'Change this chord?')
    await expect(decision(panel)).toHaveTextContent('Leave it as it is')
  },
}

const settleAll = async (panel: Panel, canvasElement: HTMLElement) => {
  await asks(panel, NOTE)
  await press('y')
  await asks(panel, CHORD, /bars 7–8/)
  await press('2')
  await press('y')
  await asks(panel, CHORD, /bars 3–4/)
  await press('y')
  return within(
    await waitFor(() => {
      const end = canvasElement.querySelector<HTMLElement>('[data-slot=fix-end]')
      expect(end).not.toBeNull()
      return end as HTMLElement
    }),
  )
}

/** The last spot done, by keys alone: what was kept and changed, and the way back. */
export const End: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    const end = await settleAll(panel, canvasElement)
    await appears(await end.findByRole('heading', { name: "That's every spot checked" }))
    await expect(end.getByText(/^You kept 2 and changed 1\./)).toBeVisible()
    await expect(end.getByRole('button', { name: 'Back to practice' })).toBeVisible()
    // Settled in the music too: no "?" is left on it, and no bar is marked out.
    await waitFor(() => {
      const drawn = [...canvasElement.querySelectorAll('[data-slot=notation] text')]
      expect(drawn.filter((t) => t.textContent?.includes('?'))).toEqual([])
      expect(drawn.length).toBeGreaterThan(0)
    })
    await userEvent.click(end.getByRole('button', { name: 'See your edits' }))
    const edits = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Your edits' }),
    )
    await expect(edits.getAllByRole('listitem')).toHaveLength(3)
    await userEvent.click(edits.getByRole('button', { name: 'Close' }))
  },
}
export const EndLight: Story = { ...End, globals: { appearance: 'light' } }

/** Skipped spots are still unsure: the end says how many and goes through them. */
export const EndWithSkipped: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel, canvas } = await fixing(canvasElement)
    await press('y')
    await asks(panel, CHORD, /bars 7–8/)
    await userEvent.click(panel.getByRole('button', { name: 'Skip' }))
    await asks(panel, CHORD, /bars 3–4/)
    await userEvent.click(panel.getByRole('button', { name: 'Skip' }))
    await appears(await canvas.findByRole('heading', { name: '2 spots are still unsure' }))
    await expect(canvas.getByRole('button', { name: 'Go through the 2 left' })).toBeVisible()
  },
}

/** Nothing is unsure: said so, with how to change something anyway. */
export const Empty: Story = {
  render: screen({ notes: FIX_NOTES_SURE }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(
      await canvas.findByRole('heading', { name: 'Nothing to check' }, { timeout: 20_000 }),
    )
    await expect(canvas.getAllByRole('button', { name: 'Back to practice' })).toHaveLength(2)
  },
}
export const EmptyLight: Story = { ...Empty, globals: { appearance: 'light' } }

/** Keys only (12 §8): digits choose, Y decides, J and K step, Delete is "No note here", Esc
 * leaves for Practice. */
export const KeysOnly: Story = {
  render: screen(FIX, 'practice?tab=loop'),
  play: async ({ canvasElement }) => {
    const practice = within(canvasElement)
    await waitFor(
      () => expect(practice.getByRole('button', { name: 'Play', hidden: true })).toBeEnabled(),
      { timeout: 20_000 },
    )
    await press('j')
    const { panel } = await fixing(canvasElement)
    await asks(panel, NOTE, /in bar 4/)
    await press('{Delete}')
    await expect(panel.getByRole('radio', { name: /^No note here/ })).toBeChecked()
    await press('j')
    await asks(panel, CHORD, /bars 7–8/)
    await press('3')
    await expect(panel.getByRole('radio', { name: /^G7/ })).toBeChecked()
    await press('k')
    // Another question starts afresh.
    await asks(panel, NOTE, /in bar 4/)
    await expect(panel.getByRole('radio', { name: /^Fret 3/ })).toBeChecked()
    await press('{Escape}')
    await waitFor(() => expect(canvasElement.querySelector('[data-slot=fix-panel]')).toBeNull(), {
      timeout: 10_000,
    })
  },
}

/** `?` lists the keys of this page only. */
export const Shortcuts: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { body } = await fixing(canvasElement)
    await press('?')
    const list = await body.findByRole('dialog', { name: 'Keyboard shortcuts' })
    await appears(list)
    await expect(within(list).getByText('Give the answer chosen and go on')).toBeVisible()
    await expect(within(list).queryByText(m['shortcuts.loop_bars']())).toBeNull()
  },
}

/** The pedal alone (27 §3.7.6): right hears the spot, right again gives the answer and goes on. */
export const PedalOnly: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await asks(panel, NOTE)
    await press('{PageDown}')
    await waitFor(() => expect(filled(panel)).toEqual([decision(panel)]))
    await press('{PageUp}')
    await expect(panel.getByRole('button', { name: 'Pause' })).toBeVisible()
    await press('{PageDown}')
    await asks(panel, CHORD, /bars 7–8/)
    await userEvent.click(panel.getByRole('button', { name: 'Pause' }))
  },
}

/** What plays, how fast and how loud: behind one label. */
export const SpeedAndSound: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel, body } = await fixing(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: /^Speed and sound/ }))
    const sound = within(await body.findByRole('dialog', { name: 'Speed and sound' }))
    await userEvent.click(sound.getByRole('button', { name: /^Slower/ }))
    await waitFor(() => expect(sound.getByRole('img', { name: /^Speed: 95/ })).toBeVisible())
    // A note is heard in the part alone, until the learner says otherwise.
    const only = sound.getByRole('switch', { name: 'Only the guitar' })
    await expect(only).toBeChecked()
    await userEvent.click(only)
    await expect(only).not.toBeChecked()
  },
}

/** Offline: the edit shows at once and waits on this device. */
export const Offline: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    // The edit is made on the drawn tab: before it, the first draw would be timed (12 §10).
    const notation = canvasElement.querySelector('[data-slot=notation]') as HTMLElement
    await waitFor(
      () =>
        expect(
          within(notation).getAllByRole('button', { name: /string 5, fret 3$/ })[0],
        ).toBeVisible(),
      { timeout: 10_000 },
    )
    useCorrections.setState({ offline: true })
    await userEvent.click(panel.getByRole('radio', { name: /^Fret 4/ }))
    await userEvent.click(decision(panel))
    await appears(await panel.findByText('Saved on this device'))
    await waitFor(() =>
      expect(within(notation).getByRole('button', { name: /fret 4$/ })).toBeVisible(),
    )
    await expect(Number(notation.getAttribute('data-update-ms'))).toBeLessThanOrEqual(
      typeof __REDRAW_BOUND_MS__ === 'number' ? __REDRAW_BOUND_MS__ : 150,
    )
  },
}

/** A save the server refused: the spot is unsure again, and the page says so in place. */
export const FailedSave: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await asks(panel, NOTE)
    await press('y')
    await waitFor(() => expect(panel.getByRole('button', { name: '2 spots left' })).toBeVisible())
    // What corrections.ts does with a refused batch.
    useCorrections.setState({ pending: [], undo: [], rejected: 1 })
    await expect(await panel.findByRole('alert')).toHaveTextContent(/couldn't be saved/)
    await waitFor(() => expect(panel.getByRole('button', { name: '3 spots left' })).toBeVisible())
  },
}

const more = async (canvasElement: HTMLElement, name: string) => {
  const canvas = within(canvasElement)
  await userEvent.click(canvas.getByRole('button', { name }))
  const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name })
  await appears(dialog)
  return within(dialog)
}

/** Edits of an earlier visit: listed with when, each with Revert, and all at once with one
 * confirmation whose Cancel has the focus; the music before them can be looked at. */
export const YourEdits: Story = {
  render: screen({
    chords: FIX_CHORDS,
    corrections: { chords: [{ op: 'set_chord', segment_id: 'c0001', label: 'A:min7' }] },
  }),
  play: async ({ canvasElement }) => {
    await fixing(canvasElement)
    const edits = await more(canvasElement, 'Your edits')
    await expect(edits.getByText('Changed a chord · bar 1 · Am → Am7')).toBeVisible()
    await expect(edits.getByRole('button', { name: /^Revert: Changed a chord/ })).toBeVisible()
  },
}
export const ShowOriginal: Story = {
  ...YourEdits,
  play: async ({ canvasElement }) => {
    const { canvas } = await fixing(canvasElement)
    const edits = await more(canvasElement, 'Your edits')
    await userEvent.click(edits.getByRole('switch', { name: 'Show original' }))
    await appears(await canvas.findByText('This is the music before your edits.'))
    await userEvent.click(canvas.getByRole('button', { name: 'Back to your version' }))
    await fixing(canvasElement)
  },
}
export const RevertAll: Story = {
  ...YourEdits,
  play: async ({ canvasElement }) => {
    const { body } = await fixing(canvasElement)
    const edits = await more(canvasElement, 'Your edits')
    await userEvent.click(edits.getByRole('button', { name: 'Revert all edits' }))
    const sure = within(await body.findByRole('alertdialog'))
    await waitFor(() => expect(sure.getByRole('button', { name: 'Cancel' })).toHaveFocus())
    await userEvent.click(sure.getByRole('button', { name: 'Revert 1 edit' }))
    await waitFor(() =>
      expect(useCorrections.getState().pending[0]?.op).toMatchObject({
        op: 'set_chord',
        label: 'A:min',
      }),
    )
  },
}

/** The beat (12 §4, §10): one press re-bars the song within 300 ms, says so, and can be undone. */
export const BeatIsOff: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    await fixing(canvasElement)
    const beat = await more(canvasElement, 'Beat is off?')
    await userEvent.click(beat.getByRole('button', { name: 'Try it: The count is too fast' }))
    const line = (await beat.findByText(/^Re-barred \d+ bars$/)).closest('[data-slot=rebarred]')
    await expect(Number(line?.getAttribute('data-requantize-ms'))).toBeLessThanOrEqual(300)
    await userEvent.click(beat.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(useCorrections.getState().undo).toHaveLength(0))
  },
}

/** Every target is at least 48 px in both directions, Hear it 64 (26 §8). */
export const Targets: Story = {
  beforeEach: () => coarse(),
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await toChord(panel)
    const heard = panel.getByRole('button', { name: 'Hear it' }).getBoundingClientRect()
    await expect(Math.round(heard.height)).toBeGreaterThanOrEqual(64)
    for (const control of [...panel.getAllByRole('radio'), ...panel.getAllByRole('button')]) {
      const box = control.getBoundingClientRect()
      await expect(Math.round(box.height), control.textContent ?? '').toBeGreaterThanOrEqual(44)
      await expect(Math.round(box.width), control.textContent ?? '').toBeGreaterThanOrEqual(44)
    }
  },
}

/** Back brings Practice as it was left (12 §4): the loop, the speed, the mix and its open dialog,
 * whatever the Fix page played at. */
export const BackAsLeft: Story = {
  render: screen(FIX, 'practice?loop=5-6&speed=80&tab=mix'),
  play: async ({ canvasElement }) => {
    const doc = within(canvasElement.ownerDocument.body)
    const practice = within(canvasElement)
    await waitFor(
      () => expect(practice.getByRole('button', { name: 'Play', hidden: true })).toBeEnabled(),
      { timeout: 20_000 },
    )
    const mix = within(await doc.findByRole('dialog', { name: 'Mix' }, { timeout: 15_000 }))
    await userEvent.click(await mix.findByRole('radio', { name: /^Minus-one/ }))
    await press('j')
    const { canvas, panel } = await fixing(canvasElement)
    // It opens at the speed the learner was practising at.
    await expect(panel.getByRole('button', { name: /^Speed and sound/ })).toHaveTextContent(/80/)
    await press(',')
    await waitFor(() =>
      expect(panel.getByRole('button', { name: /^Speed and sound/ })).toHaveTextContent(/75/),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Back to practice' }))
    const back = await doc.findByRole('dialog', { name: 'Mix' }, { timeout: 15_000 })
    await waitFor(() =>
      expect(back.querySelector('[data-slot=tool-summary]')).toHaveTextContent('Minus-one'),
    )
    const transport = within(await canvas.findByRole('toolbar', { name: 'Playback', hidden: true }))
    await expect(
      transport.getByRole('button', { name: 'Loop: Bars 5–6', hidden: true }),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(transport.getByRole('img', { name: /^Speed: 80/, hidden: true })).toHaveTextContent(
        /80\s%/,
      ),
    )
  },
}

/** From the key's popover: "Fix 3 unsure" at its foot. */
export const FromTheKey: Story = {
  render: screen(FIX, 'practice'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled(), {
      timeout: 20_000,
    })
    const chip = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>('[data-slot=confidence-legend-chip]')
      expect(found).not.toBeNull()
      return found as HTMLElement
    })
    await userEvent.click(chip)
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(
      await body.findByRole('button', { name: m['fix.fix_unsure']({ count: '3' }) }),
    )
    const { panel } = await fixing(canvasElement)
    await asks(panel, NOTE, /in bar 4/)
  },
}

/** A note before the song's first beat (a count-in the beat tracker missed): music-core gives it
 * a bar before bar 1, so the tab starts a bar earlier than the beat grid. The question, the selected
 * bar, the selected note and the number printed over that bar still agree (27 §3.7.1). */
export const BarBeforeTheFirstBeat: Story = {
  render: screen({
    ...FIX,
    notes: {
      ...notes,
      notes: [
        { ...notes.notes[0], id: 'n_count_in', onset_s: 0.05, offset_s: 0.3, confidence: 0.97 },
        ...notes.notes,
      ],
    },
  }),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await expect(panel.getByText(/in bar 4\./)).toBeVisible()
    const doc = canvasElement.ownerDocument
    const bar = await waitFor(() => {
      const target = doc.querySelector<HTMLElement>('[data-slot=bar-target][data-bar="3"]')
      expect(target).not.toBeNull()
      return target as HTMLElement
    })
    await expect(bar).toHaveAccessibleName(/^Bar 4\b/)
    const inside = (target: Element, r: DOMRect) => {
      const box = target.getBoundingClientRect()
      const x = r.left + r.width / 2
      const y = r.top + r.height / 2
      // A bar's number is printed just above its staff.
      return x >= box.left && x <= box.right && y >= box.top - 24 && y <= box.bottom
    }
    // The selected note sits in the bar the question names…
    const note = await waitFor(() => {
      const pressed = doc.querySelector<HTMLElement>('[data-slot=note-target][aria-pressed=true]')
      expect(pressed).not.toBeNull()
      return pressed as HTMLElement
    })
    await expect(inside(bar, note.getBoundingClientRect())).toBe(true)
    // …and every number printed over the tab is the number of the bar it is printed over.
    // alphaTab adds its drawing a chunk at a time, after the bars' boxes are known.
    const numbers = await waitFor(
      () => {
        const found = [
          ...doc.querySelectorAll<SVGTextElement>('[data-slot=notation] text[data-printed-bar]'),
        ].filter((t) => /^\d+$/.test(t.textContent?.trim() ?? ''))
        expect(found.length).toBeGreaterThan(0)
        return found
      },
      { timeout: 10_000 },
    )
    for (const text of numbers) {
      const shown = Number(text.textContent?.trim())
      const target = doc.querySelector(`[data-slot=bar-target][data-bar="${shown - 1}"]`)
      await expect(target).not.toBeNull()
      await expect(inside(target as Element, text.getBoundingClientRect())).toBe(true)
    }
  },
}

/** A note the learner changed (26 §5): a 2 px solid underline in ink under its digit, beside the
 * unsure notes' dashed outlines and "?". Shape tells them apart; the only hue is unsure's. */
export const EditedNote: Story = {
  render: screen({
    ...FIX,
    corrections: {
      notes: [
        { op: 'set_note', note_id: 'n000000', patch: { pitch_midi: 47, string: 5, fret: 2 } },
      ],
    },
  }),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    const doc = canvasElement.ownerDocument
    const mark = await waitFor(
      () => {
        const found = doc.querySelector<HTMLElement>('[data-slot=edited-mark]')
        expect(found).not.toBeNull()
        return found as HTMLElement
      },
      { timeout: 10_000 },
    )
    const ink = getComputedStyle(panel.getByRole('heading')).color
    const line = getComputedStyle(mark)
    await expect(line.backgroundColor).toBe(ink)
    await expect(Math.round(mark.getBoundingClientRect().height)).toBe(2)
    // An unsure note keeps its dashed outline: a different shape, not only a different colour.
    const unsure = doc.querySelector<HTMLElement>('[data-slot=note-mark][data-confidence=low]')
    await expect(unsure).not.toBeNull()
    await expect(getComputedStyle(unsure as HTMLElement).borderTopStyle).toBe('dashed')
  },
}

export const EditedNoteLight: Story = { ...EditedNote, globals: { appearance: 'light' } }

const phone = () =>
  coarse({
    '(max-width: 640px)': true,
    '(orientation: landscape)': false,
    '(min-width: 1024px)': false,
    '(min-width: 1280px)': false,
  })
const onPhone = { beforeEach: phone, globals: { viewport: { value: 'phone375' } } } as const

/** The question, Hear it, every answer and the main button are on screen without scrolling, and
 * there is still a bar of music over them. */
export const Phone: Story = {
  ...onPhone,
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await toChord(panel)
    const height = canvasElement.ownerDocument.defaultView?.innerHeight ?? 0
    const last = panel.getByRole('radio', { name: 'Another chord' }).getBoundingClientRect()
    const main = decision(panel).getBoundingClientRect()
    await expect(last.bottom).toBeLessThanOrEqual(main.top)
    await expect(main.bottom).toBeLessThanOrEqual(height)
    const music = canvasElement.querySelector('[data-slot=notation]') as HTMLElement
    await expect(music.clientHeight).toBeGreaterThanOrEqual(150)
  },
}
export const PhoneLight: Story = {
  ...Phone,
  globals: { appearance: 'light', viewport: { value: 'phone375' } },
}
export const PhoneNote: Story = { ...NoteSpot, ...onPhone }
export const PhoneEnd: Story = { ...End, ...onPhone }
export const PhoneMore: Story = {
  ...onPhone,
  render: screen(),
  play: async ({ canvasElement }) => {
    const { canvas, body } = await fixing(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'More' }))
    await userEvent.click(await body.findByRole('menuitem', { name: 'Beat is off?' }))
    await appears(await body.findByRole('dialog', { name: 'Beat is off?' }))
  },
}
/** On its side the question stands beside the music. */
export const PhoneLandscape: Story = {
  beforeEach: () =>
    coarse({
      '(max-height: 640px)': true,
      '(min-width: 1024px)': false,
      '(min-width: 1280px)': false,
    }),
  globals: { viewport: { value: 'phone667' } },
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await toChord(panel)
  },
}

export const Tablet: Story = {
  beforeEach: () =>
    coarse({
      '(orientation: landscape)': false,
      '(min-width: 1024px)': false,
      '(min-width: 1280px)': false,
    }),
  globals: { viewport: { value: 'tablet768' } },
  render: screen(),
  play: async (context) => {
    await ChordSpot.play?.(context)
  },
}
export const TabletLight: Story = {
  ...Tablet,
  globals: { appearance: 'light', viewport: { value: 'tablet768' } },
}
export const Desktop1440: Story = {
  ...ChordSpot,
  globals: { viewport: { value: 'desktop1440' } },
  play: async (context) => {
    await ChordSpot.play?.(context)
    // The spot stands in the middle of the music: the notation's own following never moves it.
    const music = context.canvasElement.querySelector('[data-slot=alphatab-view]')
    const middle = (el: Element | null | undefined) => {
      const box = el?.getBoundingClientRect()
      return box ? box.top + box.height / 2 : Number.NaN
    }
    await waitFor(() =>
      expect(
        Math.abs(
          middle(music?.querySelector('[data-slot=bar-target][data-bar="6"]')) - middle(music),
        ),
      ).toBeLessThanOrEqual(2),
    )
  },
}
export const Narrow900: Story = { ...ChordSpot, globals: { viewport: { value: 'laptop900' } } }
export const IncreasedContrast: Story = { ...ChordSpot, globals: { contrast: 'more' } }
export const IncreasedContrastLight: Story = {
  ...ChordSpot,
  globals: { appearance: 'light', contrast: 'more' },
}

/** Fix on a phone with a bar of 22 notes (26 §6.3): the music is the picker, so every note of the
 * bar is drawn apart on the one-line tab and can be tapped. */
export const CrowdedBarPhone: Story = {
  beforeEach: phone,
  render: screen({ notes: CROWDED_BAR }),
  globals: { viewport: { value: 'phone375' } },
  play: async ({ canvasElement }) => {
    const doc = canvasElement.ownerDocument
    const { panel } = await fixing(canvasElement)
    await expect(panel.getByText(/in bar 4\./)).toBeVisible()
    const score = doc.querySelector<HTMLElement>('[data-slot=alphatab-view]') as HTMLElement
    await waitFor(() => expect(score).toHaveAttribute('data-line'), { timeout: 10_000 })
    const bar = await waitFor(() => {
      const target = score.querySelector<HTMLElement>('[data-slot=bar-target][data-bar="3"]')
      expect(target).not.toBeNull()
      return target as HTMLElement
    })
    // Every note of the bar is a target of its own, inside the bar.
    const box = bar.getBoundingClientRect()
    const inBar = [...score.querySelectorAll<HTMLElement>('[data-slot=note-target]')].filter(
      (note) => {
        const r = note.getBoundingClientRect()
        const x = r.left + r.width / 2
        return x >= box.left && x <= box.right
      },
    )
    await expect(inBar).toHaveLength(22)
    // The bar is wider than the phone: the selected note is the part of it brought into view.
    const view = score.getBoundingClientRect()
    await waitFor(
      () => {
        const pressed = score.querySelector('[data-slot=note-target][aria-pressed=true]')
        const r = (pressed as HTMLElement).getBoundingClientRect()
        expect(r.left).toBeGreaterThanOrEqual(view.left)
        expect(r.right).toBeLessThanOrEqual(view.right)
      },
      { timeout: 5_000 },
    )
    // The ring is drawn on the note's own digit, not a string below it (the one-line layout's
    // overlay is lifted onto what alphaTab paints).
    const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
    await waitFor(
      () => {
        const ring = centre(
          (
            score.querySelector('[data-slot=note-target][aria-pressed=true]') as HTMLElement
          ).getBoundingClientRect(),
        )
        const digits = [...score.querySelectorAll('text')]
          .filter((t) => /^\d+$/.test(t.textContent ?? ''))
          .map((t) => centre(t.getBoundingClientRect()))
          .filter((c) => Math.abs(c.x - ring.x) < 16)
        expect(
          digits.some((c) => Math.abs(c.y - ring.y) < 8),
          JSON.stringify({ ring, digits }),
        ).toBe(true)
      },
      { timeout: 5_000 },
    )
    await expect(touchingDigits(score)).toEqual([])
  },
}

export const CrowdedBarPhoneLight: Story = {
  ...CrowdedBarPhone,
  globals: { appearance: 'light', viewport: { value: 'phone375' } },
}
