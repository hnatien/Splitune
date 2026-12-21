import notes from '@splitune/contracts/fixtures/notes.guitar.json'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { m } from '@/lib/i18n'
import { appears } from '@/ui/story-kit'
import { Toaster } from '@/ui/toast'
import { AppStory, type StoryLocation } from '../../../.storybook/app.tsx'
import { FixPage, type FixSearch } from './fix-page'
import { useFix } from './fix-store'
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
      useFix.setState({ audition: null, replaceable: null, speedPct: null, focus: false })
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

/** Fix mode's inspector (brief §7): the panel docked from 1024 px, the sheet below that. */
const inspectorOf = async (canvasElement: HTMLElement) => {
  const doc = canvasElement.ownerDocument
  await waitFor(
    () => expect(doc.querySelector('[data-slot=inspector][data-mode=fix]')).not.toBeNull(),
    { timeout: 20_000 },
  )
  return doc.querySelector('[data-slot=inspector][data-mode=fix]') as HTMLElement
}

/** Fix mode with its first spot selected and the audio ready. */
const fixing = async (canvasElement: HTMLElement, spot = /^Spot 1 of \d+ · bar/) => {
  const canvas = within(canvasElement)
  const panel = within(await inspectorOf(canvasElement))
  await panel.findByRole('heading', { name: spot }, { timeout: 20_000 })
  const dock = within(await canvas.findByRole('toolbar', { name: 'Playback' }))
  await waitFor(
    () => expect(dock.getByRole('button', { name: m['practice.play']() })).toBeEnabled(),
    { timeout: 20_000 },
  )
  return { canvas, panel, dock, body: within(canvasElement.ownerDocument.body) }
}

/** The queue's count: the spot header's progress line, whose end is the number of spots left. */
const spotsLeft = (panel: ReturnType<typeof within>, count: number) =>
  waitFor(() =>
    expect(panel.getByRole('progressbar')).toHaveAttribute('aria-valuemax', String(count)),
  )

/** Keys go to the page, as a pedal's do. */
const press = async (keys: string) => {
  ;(document.activeElement as HTMLElement | null)?.blur()
  await userEvent.keyboard(keys)
}

const atLeast = async (element: HTMLElement, size: number) => {
  const box = element.getBoundingClientRect()
  await expect(Math.round(box.height)).toBeGreaterThanOrEqual(size)
  await expect(Math.round(box.width)).toBeGreaterThanOrEqual(size)
}

/** Nothing marked unsure (27 §4): Fix mode is on with the usual transport and the inspector,
 * which says so with the ready glyph and words. */
export const Empty: Story = {
  render: screen({ notes: FIX_NOTES_SURE }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled(), {
      timeout: 20_000,
    })
    const panel = within(await inspectorOf(canvasElement))
    const empty = await panel.findByText(m['practice.fix_empty']())
    await waitFor(() => expect(empty).toBeVisible())
    await expect(empty.closest('[data-slot=status]')).toHaveAttribute('data-kind', 'ready')
    await appears(await canvas.findByText(/^Fixing guitar/))
    await expect(canvas.getByRole('button', { name: m['fix.done']() })).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Play' })).toBeVisible()
  },
}

export const EmptyDaylight: Story = { ...Empty, globals: { appearance: 'light' } }

/** Choosing Fix selects the first spot of the queue: the unsure note (a wrong pitch costs most),
 * its bar looping in the Fix dock, the key line under the notation, the pill in the top bar. */
export const FirstSpot: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { canvas, panel, dock } = await fixing(canvasElement)
    await expect(panel.getByRole('heading', { name: 'Spot 1 of 3 · bar 4' })).toBeVisible()
    await expect(panel.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
    await spotsLeft(panel, 3)
    await expect(panel.getByRole('region', { name: 'Bar 4 · note 2' })).toBeVisible()
    // The transport's place reads the selected bar.
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-slot=position] > span:first-child'),
      ).toHaveTextContent(/^Bar 4$/),
    )
    await expect(dock.getByRole('group', { name: 'Listen to' })).toBeVisible()
    // The key row under the notation is gone (brief §5): the legend is the top bar's popover.
    await expect(canvas.queryByText(/^Unsure: we'd guess wrong about/)).toBeNull()
    await expect(canvas.getByText(/^Fixing guitar/)).toBeVisible()
    // The top bar keeps only Display and More beside the pill: no legend chip while fixing.
    await expect(canvas.queryByRole('button', { name: /Auto-transcribed/ })).toBeNull()
  },
}

/** A note spot (27 §3.7.4): the note with its "?", String and Fret, It's right, Delete note and
 * Report wrong. "It's right" takes the mark off and the spot out of the queue. */
export const NoteSpot: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel, body } = await fixing(canvasElement)
    const card = within(panel.getByRole('region', { name: 'Bar 4 · note 2' }))
    // The selected note is named in words; the bar's notes are a list closed by default (brief §7).
    await expect(
      panel
        .getByRole('region', { name: 'Bar 4 · note 2' })
        .querySelector('[data-slot=selected-note]'),
    ).toHaveTextContent(/^C3 · string 5, fret 3/)
    await userEvent.click(card.getByText(/^All 4 notes in this bar$/))
    const unsure = card.getByRole('button', {
      name: 'C3 · string 5, fret 3, Unsure',
      pressed: true,
    })
    await expect(unsure).toBeVisible()
    // Unsure is a dashed edge and "?", never colour alone: the text stays ink.
    const face = unsure.firstElementChild as HTMLElement
    await expect(getComputedStyle(face).borderTopStyle).toBe('dashed')
    await expect(face).toHaveTextContent(/\?$/)
    const ink = getComputedStyle(panel.getByRole('heading', { name: /^Spot 1/ })).color
    await expect(getComputedStyle(face).color).toBe(ink)
    await expect(card.getByRole('textbox', { name: 'String' })).toHaveValue('5')
    await expect(card.getByRole('textbox', { name: 'Fret' })).toHaveValue('3')
    await expect(card.getByRole('button', { name: 'Delete note' })).toBeVisible()
    await expect(card.getByRole('button', { name: 'Report wrong' })).toBeVisible()
    await userEvent.click(card.getByRole('button', { name: "It's right" }))
    await appears(await body.findByText('Edit saved · bar 4'))
    await spotsLeft(panel, 2)
    await expect(
      card.getByRole('button', { name: 'C3 · string 5, fret 3', pressed: true }),
    ).toBeVisible()
    await expect(card.queryByRole('button', { name: "It's right" })).toBeNull()
  },
}

/** A note before the song's first beat (a count-in the beat tracker missed): music-core gives it
 * a bar before bar 1, so the tab starts a bar earlier than the beat grid. The card, the selected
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
    await expect(panel.getByRole('heading', { name: 'Spot 1 of 3 · bar 4' })).toBeVisible()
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
    // The selected note sits in the bar the card names…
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

/** A chord spot: the guess dashed with "?", how often a guess like it is wrong, and the other
 * likely chords as frequencies. Two taps from the spot to an alternative playing over the loop
 * (27 §2): next spot, then Hear. */
export const ChordSpot: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel, dock } = await fixing(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Next unsure spot' }))
    await appears(await panel.findByRole('heading', { name: 'Spot 2 of 3 · bar 7–8' }))
    const card = within(panel.getByRole('region', { name: 'Bar 7 · chord' }))
    await expect(
      card.getByText(/^Our first guess\. Wrong about 1 time in 2 for bars like this\.$/),
    ).toBeVisible()
    const rows = card.getAllByRole('listitem')
    await expect(rows[0]).toHaveTextContent(/Em.*about 1 in 3/)
    await expect(rows[1]).toHaveTextContent(/G7.*about 1 in 5/)
    await waitFor(() =>
      expect(
        canvasElement.querySelector('[data-slot=position] > span:first-child'),
      ).toHaveTextContent(/^Bar 7$/),
    )
    const hear = card.getByRole('button', { name: 'Hear Em over the loop' })
    await userEvent.click(hear)
    await expect(hear).toHaveAttribute('aria-pressed', 'true')
    await appears(await dock.findByRole('button', { name: 'Pause' }))
    await userEvent.click(dock.getByRole('button', { name: 'Pause' }))
  },
}

/** Keys only (27 §2): J to the next spot puts focus on its first action, Enter hears the
 * alternative, Tab and Enter use it; K goes back, Esc leaves. */
export const KeysOnly: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { canvas, panel, dock, body } = await fixing(canvasElement)
    await press('j')
    await appears(await panel.findByRole('heading', { name: 'Spot 2 of 3 · bar 7–8' }))
    const hear = panel.getByRole('button', { name: 'Hear Em over the loop' })
    await waitFor(() => expect(hear).toHaveFocus())
    await userEvent.keyboard('{Enter}')
    await expect(hear).toHaveAttribute('aria-pressed', 'true')
    await appears(await dock.findByRole('button', { name: 'Pause' }))
    await userEvent.tab()
    await expect(panel.getByRole('button', { name: 'Use Em' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    await appears(await body.findByText('Edit saved · bar 7, G → Em'))
    // The chord is no longer a spot: from outside the queue K goes to its last one.
    await press('k')
    await appears(await panel.findByRole('heading', { name: 'Spot 2 of 2 · bar 3–4' }))
    await press('{Escape}')
    // Esc leaves the Fix page for Practice (12 §4): the pill and the Fix inspector go with it.
    await waitFor(() => expect(canvas.queryByText(/^Fixing/)).toBeNull(), {
      timeout: 5000,
    })
    // Leaving puts the panel back as it was before Fix: closed here, so no inspector is left.
    await waitFor(() =>
      expect(
        canvasElement.ownerDocument.querySelector('[data-slot=inspector][data-mode=fix]'),
      ).toBeNull(),
    )
  },
}

/** From Practice by key (12 §8), even with the Loop dialog open (its keys pass through): J opens
 * the Fix page on the first spot with focus on its first action, so Enter confirms it. */
export const EnterByKey: Story = {
  render: screen(FIX, 'practice?tab=loop'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // The screen behind the dialog is hidden from roles while it is open.
    await waitFor(
      () => expect(canvas.getByRole('button', { name: 'Play', hidden: true })).toBeEnabled(),
      { timeout: 20_000 },
    )
    await canvas.findByRole('region', { name: 'Tab', hidden: true }, { timeout: 20_000 })
    await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Loop' })
    await press('j')
    const panel = within(await inspectorOf(canvasElement))
    await appears(
      await panel.findByRole('heading', { name: 'Spot 1 of 3 · bar 4' }, { timeout: 20_000 }),
    )
    // The unsure F of the same bar has its own card: the note's action is the one focused.
    const note = within(panel.getByRole('region', { name: 'Bar 4 · note 2' }))
    await waitFor(() => expect(note.getByRole('button', { name: "It's right" })).toHaveFocus())
    await userEvent.keyboard('{Enter}')
    await appears(await within(canvasElement.ownerDocument.body).findByText('Edit saved · bar 4'))
  },
}

/** Y accepts the suggested fix (s47 direction §7): on a note spot "It's right", on a chord spot
 * its first alternative; the button carries the Y key, so the key and the button are one. */
export const AcceptByKey: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel, body } = await fixing(canvasElement)
    const note = within(panel.getByRole('region', { name: 'Bar 4 · note 2' }))
    await expect(note.getByRole('button', { name: "It's right" })).toHaveAttribute(
      'aria-keyshortcuts',
      'Y',
    )
    await press('y')
    await appears(await body.findByText('Edit saved · bar 4'))
    await spotsLeft(panel, 2)
    await press('j')
    const chord = within(await panel.findByRole('region', { name: 'Bar 7 · chord' }))
    await expect(chord.getByRole('button', { name: 'Use Em' })).toHaveAttribute(
      'aria-keyshortcuts',
      'Y',
    )
    // Only the spot's own suggestion answers Y.
    await expect(canvasElement.querySelectorAll('[data-fix-primary]')).toHaveLength(1)
    await press('y')
    // The first edit couldn't be sent here, so this one may say where it is kept.
    await appears(await body.findByText(/bar 7, G → Em$/))
  },
}

/** A shaky bar (26 §5): one spot for the bar, which can be confirmed whole. */
export const ShakyBar: Story = {
  render: screen({ notes: FIX_NOTES_SHAKY }),
  play: async ({ canvasElement }) => {
    const { panel, body } = await fixing(canvasElement)
    await expect(panel.getByRole('heading', { name: 'Spot 1 of 2 · bar 7' })).toBeVisible()
    const card = within(panel.getByRole('region', { name: 'Bar 7 · notes' }))
    await expect(
      card.getByText(/^Most notes in this bar are unsure\. Wrong about 1 time in \d+\.$/),
    ).toBeVisible()
    await userEvent.click(card.getByRole('button', { name: "It's right" }))
    await appears(await body.findByText('Edit saved · bar 7'))
    await spotsLeft(panel, 1)
  },
}

/** A beat fix (12 §4, §10): the song is re-barred in the browser within 300 ms and a line says
 * what that did, with Undo. */
export const BeatFix: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Half tempo' }))
    const line = await panel.findByRole('status')
    await expect(line).toHaveTextContent(/^Re-barred \d+ bars/)
    await expect(Number(line.getAttribute('data-requantize-ms'))).toBeLessThanOrEqual(300)
    await userEvent.click(within(line).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(panel.queryByRole('status')).toBeNull())
  },
}

/** After Use: the chord is the learner's (underlined "Edited by you", never colour alone), the
 * toast names the change, and Your edits lists it with Revert, which puts the guess back. */
export const AfterUse: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel, body } = await fixing(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Next unsure spot' }))
    const card = within(await panel.findByRole('region', { name: 'Bar 7 · chord' }))
    await userEvent.click(card.getByRole('button', { name: 'Use Em' }))
    const saved = await body.findByText('Edit saved · bar 7, G → Em')
    await expect(saved).toBeVisible()
    // The toast sits above the Fix dock, never over Play or the Listen to choice.
    const dock = within(canvasElement).getByRole('toolbar', { name: m['practice.transport']() })
    const toast = saved.closest('[data-slot=toast]') as HTMLElement
    await waitFor(() =>
      expect(toast.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        dock.getBoundingClientRect().top,
      ),
    )
    await appears(await card.findByText(m['practice.edited']()))
    const edits = within(await panel.findByRole('region', { name: 'Your edits' }))
    await expect(edits.getByText('Changed a chord · bar 7 · G → Em')).toBeVisible()
    await expect(edits.getByText(m['practice.fix_saved_note']())).toBeVisible()
    await userEvent.click(edits.getByRole('button', { name: 'Revert' }))
    await appears(await edits.findByText('Changed a chord · bar 7 · Em → G'))
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot=chord-guess]')).toHaveTextContent(/^G/),
    )
  },
}

/** Revert all (brief §7): the mode's one confirmation, Cancel first and focused; confirming puts
 * the transcription back, and the edits stay listed so Undo can bring them back. */
export const RevertAll: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel, body } = await fixing(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Next unsure spot' }))
    const card = within(await panel.findByRole('region', { name: 'Bar 7 · chord' }))
    await userEvent.click(card.getByRole('button', { name: 'Use Em' }))
    await appears(await body.findByText(/bar 7, G → Em$/))
    const edits = within(await panel.findByRole('region', { name: 'Your edits' }))
    await userEvent.click(edits.getByRole('button', { name: m['edit.revert_all']() }))
    const dialog = await body.findByRole('alertdialog', {
      name: m['edit.revert_all_title_one'](),
    })
    const cancel = within(dialog).getByRole('button', { name: m['common.cancel']() })
    await waitFor(() => expect(cancel).toHaveFocus())
    await userEvent.click(
      within(dialog).getByRole('button', { name: m['edit.revert_all_confirm_one']() }),
    )
    await appears(await edits.findByText('Changed a chord · bar 7 · Em → G'))
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot=chord-guess]')).toHaveTextContent(/^G/),
    )
  },
}

/** Delete or Backspace deletes the selected note (brief §7), as the Delete note button does. */
export const DeleteByKey: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    const card = within(panel.getByRole('region', { name: 'Bar 4 · note 2' }))
    await expect(card.getByRole('button', { name: m['editor.delete_note']() })).toHaveAttribute(
      'aria-keyshortcuts',
      'Delete Backspace',
    )
    await press('{Delete}')
    const edits = within(await panel.findByRole('region', { name: 'Your edits' }))
    await appears(await edits.findByText('Deleted a note · bar 4'))
  },
}

/** Undo says what it takes back (brief §7) and brings the bar it changed back into the selection;
 * with nothing done, Your edits says how to start. */
export const UndoShowsBar: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { canvas, panel, body } = await fixing(canvasElement)
    await appears(await panel.findByText(m['edit.history_empty']()))
    await userEvent.click(panel.getByRole('button', { name: 'Next unsure spot' }))
    const card = within(await panel.findByRole('region', { name: 'Bar 7 · chord' }))
    await userEvent.click(card.getByRole('button', { name: 'Use Em' }))
    await appears(await body.findByText(/bar 7, G → Em$/))
    // Elsewhere in the song, then Undo.
    await userEvent.click(panel.getByRole('button', { name: 'Previous unsure spot' }))
    await appears(await panel.findByRole('heading', { name: 'Spot 2 of 2 · bar 3–4' }))
    const undo = canvas.getByRole('button', { name: m['editor.undo']() })
    await userEvent.hover(undo)
    await appears(await body.findByText('Undo: Changed a chord · bar 7 · G → Em'))
    await userEvent.click(undo)
    await appears(await panel.findByRole('heading', { name: /bar 7/ }))
  },
}

/** Offline (27 §4): an edit waits on this device; the toast and its row say so. */
export const OfflineQueued: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel, body } = await fixing(canvasElement)
    useCorrections.setState({ offline: true })
    // The edit is made on the drawn tab: a click while the score is still drawn the first time
    // (alphaTab's font and render worker) would time that first draw, not the redraw (12 §10).
    const notation = canvasElement.querySelector('[data-slot=notation]') as HTMLElement
    await waitFor(
      () =>
        expect(
          within(notation).getAllByRole('button', { name: /string 5, fret 3$/ })[0],
        ).toBeVisible(),
      { timeout: 10_000 },
    )
    const card = within(panel.getByRole('region', { name: 'Bar 4 · note 2' }))
    await userEvent.click(card.getByRole('button', { name: 'Fret up' }))
    await appears(await body.findByText('Saved on this device · bar 4, string 5 → fret 4'))
    // The tab is redrawn with the new fret within 12 §10's 150 ms (300 ms in CI:
    // vitest.config.ts).
    await waitFor(() =>
      expect(within(notation).getByRole('button', { name: /fret 4$/ })).toBeVisible(),
    )
    await expect(Number(notation.getAttribute('data-update-ms'))).toBeLessThanOrEqual(
      typeof __REDRAW_BOUND_MS__ === 'number' ? __REDRAW_BOUND_MS__ : 150,
    )
    const edits = within(await panel.findByRole('region', { name: 'Your edits' }))
    await appears(await edits.findByText('Saved on this device'))
    await expect(edits.getByText('Changed a note · bar 4')).toBeVisible()
  },
}

/** Edits from an earlier visit (the server's): listed with when, each with Revert; Show original
 * shows the transcription without them. */
export const SavedEdits: Story = {
  render: screen({
    chords: FIX_CHORDS,
    corrections: { chords: [{ op: 'set_chord', segment_id: 'c0001', label: 'A:min7' }] },
  }),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    const edits = within(panel.getByRole('region', { name: 'Your edits' }))
    await expect(edits.getByText('Changed a chord · bar 1 · Am → Am7')).toBeVisible()
    await expect(edits.getByRole('button', { name: 'Revert' })).toBeVisible()
    await userEvent.click(edits.getByRole('switch', { name: 'Show original' }))
    await appears(await panel.findByText(m['fix.showing_original']()))
    await expect(edits.queryByRole('button', { name: 'Revert' })).toBeNull()
    await userEvent.click(edits.getByRole('switch', { name: 'Show original' }))
    await appears(await panel.findByRole('region', { name: 'Bar 4 · note 2' }))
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
    const ink = getComputedStyle(panel.getByRole('heading', { name: /^Spot 1/ })).color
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

/** Replace all in this song (12 §4): after a change, the other bars with the chord it had can
 * take the same change in one go, with one Undo. */
export const ReplaceAll: Story = {
  render: screen({ chords: FIX_CHORDS_REPEAT }),
  play: async ({ canvasElement }) => {
    const { panel, body } = await fixing(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Next unsure spot' }))
    const card = within(await panel.findByRole('region', { name: 'Bar 7 · chord' }))
    await userEvent.click(card.getByRole('button', { name: 'Use Em' }))
    await appears(await card.findByText('Every other G in this song becomes Em too (1).'))
    await userEvent.click(card.getByRole('button', { name: 'Replace all in this song' }))
    // The first edit couldn't be sent here, so this one may say where it is kept.
    await appears(await body.findByText(/G → Em, and 1 more in this song$/))
    const edits = within(await panel.findByRole('region', { name: 'Your edits' }))
    await expect(edits.getByText('Changed a chord · bar 3 · G → Em')).toBeVisible()
  },
}

/** Well over 99 spots: the header counts them all, J still steps. */
export const ManySpots: Story = {
  render: screen({ notes: FIX_NOTES_MANY }),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await expect(panel.getByRole('heading', { name: /^Spot 1 of 128 · bar/ })).toBeVisible()
    await press('j')
    await appears(await panel.findByRole('heading', { name: /^Spot 2 of 128 · bar/ }))
  },
}

/** Long chord names (F♯m7♭5 and its neighbours): the rows keep their Hear and Use inside the
 * card. */
export const LongChordNames: Story = {
  render: screen({ chords: FIX_CHORDS_LONG, notes: FIX_NOTES_SURE }),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    const card = panel.getByRole('region', { name: 'Bar 7 · chord' })
    await expect(within(card).getByRole('button', { name: 'Use F♯m7' })).toBeVisible()
    const cardBox = card.getBoundingClientRect()
    for (const row of within(card).getAllByRole('listitem')) {
      const use = within(row).getByRole('button', { name: /^Use / })
      await expect(use.getBoundingClientRect().right).toBeLessThanOrEqual(cardBox.right)
    }
  },
}

/** Listen to (27 §3.7.4): Original · Your part · Tab synth · Both, one always chosen. */
export const ListenTo: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { dock } = await fixing(canvasElement)
    const listen = within(dock.getByRole('group', { name: 'Listen to' }))
    await expect(listen.getByRole('button', { name: 'Original' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    for (const name of ['Your part', 'Both', 'Tab synth']) {
      await userEvent.click(listen.getByRole('button', { name }))
      await expect(listen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true')
    }
    await userEvent.click(dock.getByRole('button', { name: m['practice.play']() }))
    await appears(await dock.findByRole('button', { name: 'Pause' }))
    await userEvent.click(dock.getByRole('button', { name: 'Pause' }))
  },
}

/** Fix-mode targets (26 §8): Play 64, the speed − / + and Listen to items 48 like the transport,
 * nothing in the tab under 44. Play is the screen's one filled control: Done and Use are outline. */
export const Targets: Story = {
  render: screen(),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const { canvas, panel, dock } = await fixing(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Next unsure spot' }))
    await panel.findByRole('region', { name: 'Bar 7 · chord' })
    await atLeast(dock.getByRole('button', { name: m['practice.play']() }), 64)
    for (const name of [/^Slower/, /^Faster/]) {
      await atLeast(dock.getByRole('button', { name }), 48)
    }
    const filled = [
      ...canvasElement.querySelectorAll('[data-variant=primary], [data-tone=primary]'),
    ].filter((element) => element.getBoundingClientRect().width > 0)
    await expect(filled).toEqual([dock.getByRole('button', { name: m['practice.play']() })])
    for (const item of within(dock.getByRole('group', { name: 'Listen to' })).getAllByRole(
      'button',
    )) {
      await expect(Math.round(item.getBoundingClientRect().height)).toBeGreaterThanOrEqual(48)
    }
    // Every drawn control: the bar's note list is closed by default, its chips not drawn.
    const controls = [
      ...panel.getAllByRole('button').filter((button) => button.getClientRects().length > 0),
      canvas.getByRole('button', { name: m['fix.done']() }),
      canvas.getByRole('button', { name: m['editor.undo']() }),
    ]
    for (const control of controls) {
      await expect(Math.round(control.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    }
  },
}

/** Done goes back to Practice as it was left (12 §4): the learner's loop and speed, whatever the
 * Fix page did with the player. */
export const Done: Story = {
  render: screen(FIX, 'practice?loop=5-6&speed=80&tab=mix'),
  play: async ({ canvasElement }) => {
    const practice = within(canvasElement)
    await waitFor(
      () => expect(practice.getByRole('button', { name: 'Play', hidden: true })).toBeEnabled(),
      { timeout: 20_000 },
    )
    // A mix of the learner's own, with the Mix dialog open.
    const drawer = within(
      await within(canvasElement.ownerDocument.body).findByRole(
        'dialog',
        { name: 'Mix' },
        { timeout: 15_000 },
      ),
    )
    await userEvent.click(await drawer.findByRole('radio', { name: /^Minus-one/ }))
    await press('j')
    const { canvas, dock } = await fixing(canvasElement)
    await userEvent.click(dock.getByRole('button', { name: /^Slower/ }))
    await expect(dock.getByRole('button', { name: /^Speed: 75/ })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: m['fix.done']() }))
    // The Mix dialog comes back open, as it was left: the screen behind it is hidden from roles.
    const back = await within(canvasElement.ownerDocument.body).findByRole(
      'dialog',
      { name: 'Mix' },
      { timeout: 15_000 },
    )
    await waitFor(() =>
      expect(back.querySelector('[data-slot=tool-summary]')).toHaveTextContent('Minus-one'),
    )
    const transport = within(await canvas.findByRole('toolbar', { name: 'Playback', hidden: true }))
    // The loop's range is in words as Loop's value.
    await expect(
      transport.getByRole('button', { name: 'Loop: Bars 5–6', hidden: true }),
    ).toBeInTheDocument()
    // The readout counts back up to the practice speed.
    await waitFor(() =>
      expect(transport.getByRole('button', { name: /^Speed: 80/, hidden: true })).toHaveTextContent(
        /80\s%/,
      ),
    )
    await expect(canvas.queryByText(/^Fixing/)).toBeNull()
    await expect(
      transport.getByRole('button', { name: /^Mix: Minus-one/, hidden: true }),
    ).toBeInTheDocument()
  },
}

/** Practice-Fix.dc.html at 1440. */
export const Wide: Story = {
  render: screen(),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await userEvent.click(panel.getByRole('button', { name: 'Next unsure spot' }))
    await appears(await panel.findByRole('region', { name: 'Bar 7 · chord' }))
  },
}

/** At 1180 the inspector is still docked and the pill keeps its words. */
export const At1180: Story = {
  ...Wide,
  globals: { viewport: { value: 'desktop1180' } },
}

export const Daylight: Story = { ...Wide, globals: { appearance: 'light' } }

export const Daylight1440: Story = {
  ...Wide,
  globals: { appearance: 'light', viewport: { value: 'desktop1440' } },
}

export const IncreasedContrast: Story = { ...Wide, globals: { contrast: 'more' } }

export const DaylightIncreasedContrast: Story = {
  ...Wide,
  globals: { appearance: 'light', contrast: 'more' },
}

// A phone as its feature queries report it: touch, portrait, ≤ 640 wide.
const phone = () => coarse({ '(max-width: 640px)': true, '(orientation: landscape)': false })

/** Fix on a phone with a bar of 22 notes (26 §6.3): the music is the picker, so every note of the
 * bar is drawn apart on the one-line tab and can be tapped; the sheet names the bar. */
export const CrowdedBarPhone: Story = {
  beforeEach: phone,
  render: screen({ notes: CROWDED_BAR }),
  globals: { viewport: { value: 'phone375' } },
  play: async ({ canvasElement }) => {
    const doc = canvasElement.ownerDocument
    const panel = within(await inspectorOf(canvasElement))
    await panel.findByRole('heading', { name: /^Spot 1 of 1 · bar 4/ }, { timeout: 20_000 })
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

/** Fix mode on a phone (brief §7): E opens the bar that's playing in the inspector's sheet above
 * the transport, which takes its room from the stage, so the bar being fixed stays in view; it says
 * where it is in the queue, steps through the unsure spots from inside the sheet, and closes
 * with a visible Close. */
export const EditorSheetPhone: Story = {
  beforeEach: phone,
  render: screen(FIX, 'practice'),
  globals: { viewport: { value: 'phone375' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled(), {
      timeout: 20_000,
    })
    await press('e')
    const body = within(canvasElement.ownerDocument.body)
    const sheet = await body.findByRole(
      'dialog',
      { name: m['edit.inspector']() },
      { timeout: 5_000 },
    )
    const inSheet = within(sheet)
    const queueHead = () =>
      within(sheet.querySelector('[data-slot=fix-queue]') as HTMLElement).getByRole('heading')
    // Before the first downbeat E takes the first bar, as Fix mode does on every device.
    await waitFor(() => expect(queueHead()).toHaveTextContent(/^Bar 1$/))
    const transport = canvas.getByRole('toolbar', { name: 'Playback' })
    // Measured once the sheet has risen into place.
    await waitFor(() =>
      expect(sheet.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        transport.getBoundingClientRect().top + 1,
      ),
    )
    const box = sheet.getBoundingClientRect()
    // 45 % of the height at most (layout.ts PANEL_SHEET), so the bar fits above it.
    expect(box.height).toBeLessThanOrEqual(window.innerHeight * 0.45 + 1)
    await expect(inSheet.getByRole('button', { name: 'Next unsure spot' })).toBeVisible()
    await userEvent.click(inSheet.getByRole('button', { name: 'Next unsure spot' }))
    await waitFor(() => expect(queueHead()).toHaveTextContent(/^Spot 1 of 3 · bar 4$/))
    // The bar being fixed is in view above the sheet, never under it, and the sheet has no bleed
    // over the transport's status row.
    const score = canvasElement.querySelector('[data-slot=alphatab-view]') as HTMLElement
    const barFour = () => {
      const target = [...score.querySelectorAll<HTMLElement>('[data-slot=bar-target]')].find(
        (candidate) => /^Bar 4\b/.test(candidate.getAttribute('aria-label') ?? ''),
      )
      if (!target) throw new Error('No bar 4 in the score')
      return target
    }
    // The score is drawn again as the sheet takes its room and then scrolls smoothly, so the bar
    // takes a moment to be there and to arrive.
    await waitFor(
      () => {
        const bar = barFour().getBoundingClientRect()
        expect(bar.top).toBeGreaterThanOrEqual(score.getBoundingClientRect().top - 1)
        expect(bar.bottom).toBeLessThanOrEqual(sheet.getBoundingClientRect().top + 1)
      },
      { timeout: 5_000 },
    )
    await expect(getComputedStyle(sheet, '::after').height).toBe('0px')
    // J and K walk the same queue as the sheet's own buttons, single notes and chords included.
    await press('j')
    await waitFor(() => expect(queueHead()).toHaveTextContent(/^Spot 2 of 3 · /))
    await press('k')
    await waitFor(() => expect(queueHead()).toHaveTextContent(/^Spot 1 of 3 · bar 4$/))
    await userEvent.click(inSheet.getByRole('button', { name: m['practice.close_tools']() }))
    await waitFor(() =>
      expect(body.queryByRole('dialog', { name: m['edit.inspector']() })).toBeNull(),
    )
    // Closed, J opens it again on the first unsure spot in the song.
    await press('j')
    await waitFor(() =>
      expect(body.getByRole('dialog', { name: m['edit.inspector']() })).toBeVisible(),
    )
  },
}
export const EditorSheetPhoneLight: Story = {
  ...EditorSheetPhone,
  globals: { appearance: 'light', viewport: { value: 'phone375' } },
}

/** On a tablet (768, touch) the same sheet; E takes the bar that's playing. */
export const EditorSheetTablet: Story = {
  beforeEach: () => coarse({ '(orientation: landscape)': false }),
  render: screen(FIX, 'practice'),
  globals: { viewport: { value: 'tablet768' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled(), {
      timeout: 20_000,
    })
    await press('e')
    const sheet = within(
      await within(canvasElement.ownerDocument.body).findByRole(
        'dialog',
        { name: m['edit.inspector']() },
        { timeout: 5_000 },
      ),
    )
    await userEvent.click(sheet.getByRole('button', { name: 'Next unsure spot' }))
    await appears(await sheet.findByRole('region', { name: 'Bar 4 · note 2' }))
    await expect(sheet.getByRole('region', { name: m['practice.beat_off']() })).toBeVisible()
    await expect(sheet.getByRole('button', { name: m['practice.close_tools']() })).toBeVisible()
  },
}
export const EditorSheetTabletLight: Story = {
  ...EditorSheetTablet,
  globals: { appearance: 'light', viewport: { value: 'tablet768' } },
}

/** The Fix page at its own address (27 §3.8), with the transport and the tab around the
 * inspector, and the way back to the song in the top bar. */
export const Editor: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const inspector = within(
      await canvas.findByRole(
        'complementary',
        { name: 'Bar and note details' },
        { timeout: 20_000 },
      ),
    )
    await appears(
      await inspector.findByRole('heading', { name: 'Spot 1 of 3 · bar 4' }, { timeout: 20_000 }),
    )
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    await waitFor(() => expect(tab).toBeVisible())
    // The bars are drawn (the tab's own keyboard targets) before anything is checked.
    await waitFor(() => expect(tab.querySelector('[data-slot=bar-target]')).not.toBeNull(), {
      timeout: 20_000,
    })
    await expect(canvas.getByRole('button', { name: m['editor.redo']() })).toBeDisabled()
    await expect(canvas.getByRole('button', { name: m['fix.back_to_practice']() })).toBeVisible()
    await expect(canvas.getByRole('toolbar', { name: 'Playback' })).toBeVisible()
    await press('j')
    await appears(await inspector.findByRole('heading', { name: 'Spot 2 of 3 · bar 7–8' }))
  },
}

export const EditorDaylight: Story = { ...Editor, globals: { appearance: 'light' } }

/** Below 1024 px the inspector is the sheet above the transport, and the stage gives up its
 * height, so the music keeps its width and is never under the sheet. */
export const EditorNarrow: Story = {
  render: screen(),
  globals: { viewport: { value: 'laptop900' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const inspector = await inspectorOf(canvasElement)
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    await waitFor(() =>
      expect(inspector.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        tab.getBoundingClientRect().bottom - 1,
      ),
    )
    expect(Math.round(tab.getBoundingClientRect().width)).toBeGreaterThanOrEqual(800)
  },
}
export const EditorNarrowDaylight: Story = {
  ...EditorNarrow,
  globals: { appearance: 'light', viewport: { value: 'laptop900' } },
}

/** What the Fix page tells a learner who doesn't read notation (12 §4): under the spot, why it
 * matters in words; below, every unsure spot of the part as a list to go to, each with where it is,
 * what it is and how often a guess like it is wrong. */
export const WhyAndAllSpots: Story = {
  render: screen(),
  play: async ({ canvasElement }) => {
    const { panel } = await fixing(canvasElement)
    await expect(panel.getByText(m['fix.why_pitch']())).toBeVisible()
    await userEvent.click(panel.getByText(m['fix.all_spots']({ count: '3' })))
    const list = within(canvasElement.querySelector('[data-slot=fix-spot-list] ol') as HTMLElement)
    const rows = list.getAllByRole('button')
    await expect(rows).toHaveLength(3)
    await expect(rows[0]).toHaveAttribute('aria-current', 'true')
    // A row goes to its spot, and the line under the header follows it.
    await userEvent.click(rows[1] as HTMLElement)
    await appears(await panel.findByRole('heading', { name: 'Spot 2 of 3 · bar 7–8' }))
    await expect(panel.getByText(m['fix.why_chord_root']())).toBeVisible()
  },
}
export const WhyAndAllSpotsLight: Story = {
  ...WhyAndAllSpots,
  globals: { appearance: 'light' },
}

/** From the key's popover (12 §4): "Fix 3 unsure" at its foot opens the Fix page, whose top bar
 * goes back to the song. */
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
    await expect(panel.getByRole('heading', { name: 'Spot 1 of 3 · bar 4' })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: m['fix.back_to_practice']() }))
    await waitFor(() => expect(canvas.queryByText(/^Fixing/)).toBeNull(), { timeout: 10_000 })
    await expect(canvasElement.querySelector('[data-slot=inspector][data-mode=fix]')).toBeNull()
  },
}
export const FromTheKeyLight: Story = { ...FromTheKey, globals: { appearance: 'light' } }
