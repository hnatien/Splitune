import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { answerLocally } from '@/lib/api'
import { m } from '@/lib/i18n'
import { appears, settles } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import type { PracticeSearch } from './practice-context'
import { PracticePage } from './practice-page'
import { ALL, coarse, SONG_ID, type StoryClip, seed, storyClip, tone } from './practice-story-data'

// The Loop dialog (12 §1.1, 27 §3.7.4) on the contracts' 8-bar
// fixture with bars 5–6 looped, at 1280 × 800 (every control in view, nothing scrolls), at 768 and
// on a 375 phone (the whole screen), in Dark and Light.
const VIEWPORTS = {
  desktop1280: {
    name: 'Desktop 1280',
    styles: { width: '1280px', height: '800px' },
    type: 'desktop',
  },
  tablet768: { name: 'Tablet 768', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
  phone375: { name: 'Phone 375', styles: { width: '375px', height: '812px' }, type: 'mobile' },
}
const meta = {
  title: 'Screens/Practice Loop',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const CHORUS = storyClip(1, 'Chorus riff', 5, 6, { best_clean_tempo_pct: 80 })
const BRIDGE = storyClip(2, 'Bridge bends', 3, 4, { best_clean_tempo_pct: 65 })

const screen =
  (search: PracticeSearch = { tab: 'loop' }, clips = [CHORUS, BRIDGE]) =>
  () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={seed(ALL, { clips })}>
      <PracticePage songId={SONG_ID} search={search} fetchAudio={tone} />
    </AppStory>
  )

const DESKTOP = { viewport: { value: 'desktop1280' } }
const TABLET = { viewport: { value: 'tablet768' } }
const PHONE = { viewport: { value: 'phone375' } }
const phone = () => coarse({ '(max-width: 640px)': true, '(orientation: landscape)': false })
const tablet = () => coarse({ '(orientation: landscape)': false })

/** `?tab=loop` opens the Loop dialog (27 §3.7.1). It is a layer of its own, so it is found in the
 * document; its body loads on demand, so the first story of a run waits for it. */
const loopDialog = async (canvasElement: HTMLElement) => {
  await waitFor(
    () =>
      expect(
        within(canvasElement.ownerDocument.body).getAllByRole('button', { name: 'Play' })[0],
      ).toBeEnabled(),
    {
      timeout: 20_000,
    },
  )
  const element = (await within(canvasElement.ownerDocument.body).findByRole(
    'dialog',
    { name: m['practice.loop']() },
    { timeout: 15_000 },
  )) as HTMLElement
  await settles(element)
  const dialog = within(element)
  await dialog.findByRole('group', { name: m['practice.bar_map']() }, { timeout: 15_000 })
  return { dialog, element }
}

const summaryOf = (element: HTMLElement) =>
  element.querySelector('[data-slot=tool-summary]')?.textContent ?? ''

/** Nothing in the dialog scrolls sideways (owner's review): a box that may scroll has no more
 * width than it shows, and no control or text reaches past a column's edge, where it would be cut
 * off. A switch's invisible hit area may. */
const noSidewaysScroll = (element: HTMLElement) => {
  for (const box of element.querySelectorAll<HTMLElement>(
    '[data-slot=tool-body], [data-slot=loop-column], [data-slot=bar-map]',
  )) {
    const sideways = getComputedStyle(box).overflowX
    if (sideways === 'auto' || sideways === 'scroll') {
      expect({ slot: box.dataset['slot'], width: box.scrollWidth }).toEqual({
        slot: box.dataset['slot'],
        width: box.clientWidth,
      })
    }
    const edge = box.getBoundingClientRect().right
    const past = [...box.querySelectorAll<HTMLElement>('*')].filter(
      (child) => child.getBoundingClientRect().right > edge + 0.5,
    )
    expect(past.map((child) => child.outerHTML.slice(0, 80))).toEqual([])
  }
  expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth)
}

/** At 1280 × 800 every control is in view at once: the body does not scroll, the bars, each
 * repeat, the saved clips and the speed ladder stand in three columns, and Play is the one
 * filled button. */
export const AllInView: Story = {
  render: screen(),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const { dialog, element } = await loopDialog(canvasElement)
    await expect(summaryOf(element)).toMatch(/^Bars 5–6 · 2 bars/)
    const body = element.querySelector('[data-slot=tool-body]') as HTMLElement
    expect(body.scrollHeight).toBeLessThanOrEqual(body.clientHeight + 1)
    noSidewaysScroll(element)
    for (const control of [
      dialog.getByRole('switch', { name: 'Repeat bars 5–6' }),
      dialog.getByRole('button', { name: '4 bars' }),
      dialog.getByRole('button', { name: /^Previous 2 bars/ }),
      dialog.getByRole('button', { name: /^Next 2 bars/ }),
      dialog.getByRole('button', { name: m['practice.clear_loop']() }),
      dialog.getByRole('group', { name: m['practice.loop_rest']() }),
      dialog.getByRole('switch', { name: m['practice.ask_after_pass']() }),
      dialog.getByRole('button', { name: /^Chorus riff/ }),
      dialog.getByRole('switch', { name: /Speed ladder/ }),
      dialog.getByRole('button', { name: m['practice.tool_done']() }),
    ]) {
      await expect(control).toBeVisible()
      const box = control.getBoundingClientRect()
      expect(box.bottom).toBeLessThanOrEqual(body.getBoundingClientRect().bottom + 80)
    }
    const filled = element.querySelectorAll('[data-variant=primary]')
    expect(filled).toHaveLength(1)
  },
}
export const AllInViewLight: Story = {
  ...AllInView,
  globals: { ...DESKTOP, appearance: 'light' },
}

/** The bars are chosen in the dialog: tap the first, the line says what to tap next, tap the last.
 * Esc after the first tap lets go of it and the dialog stays; the next Esc closes it. */
export const TapBars: Story = {
  render: screen(),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const { dialog, element } = await loopDialog(canvasElement)
    const map = within(dialog.getByRole('group', { name: m['practice.bar_map']() }))
    await expect(dialog.getByText(m['practice.bar_map_hint']())).toBeVisible()
    await userEvent.click(map.getByRole('button', { name: /^Bar 2\b/ }))
    await appears(await dialog.findByText('From bar 2: tap the last bar'))
    await expect(map.getByRole('button', { name: /^Bar 2\b.*first bar chosen/ })).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await appears(await dialog.findByText(m['practice.bar_map_hint']()))
    await expect(element).toBeVisible()
    await userEvent.click(map.getByRole('button', { name: /^Bar 2\b/ }))
    await userEvent.click(map.getByRole('button', { name: /^Bar 4\b/ }))
    await waitFor(() => expect(summaryOf(element)).toMatch(/^Bars 2–4 · 3 bars/))
    for (const bar of [2, 3, 4]) {
      await expect(
        map.getByRole('button', { name: new RegExp(`^Bar ${bar}\\b.*in the loop`) }),
      ).toHaveAttribute('data-loop')
    }
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(element).not.toBeInTheDocument())
  },
}
/** Length, Move, From and To and the switch act at once, and the head says the result. */
export const SetTheBars: Story = {
  render: screen(),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const { dialog, element } = await loopDialog(canvasElement)
    const length = within(dialog.getByRole('group', { name: m['practice.loop_length']() }))
    await expect(length.getByRole('button', { name: '2 bars' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await userEvent.click(length.getByRole('button', { name: '4 bars' }))
    await waitFor(() => expect(summaryOf(element)).toMatch(/^Bars 5–8 · 4 bars/))
    const previous = dialog.getByRole('button', { name: /^Previous 4 bars/ })
    await expect(previous).toHaveAttribute('aria-keyshortcuts', '⇧←')
    await userEvent.click(previous)
    await waitFor(() => expect(summaryOf(element)).toMatch(/^Bars 1–4/))
    await userEvent.click(dialog.getByRole('button', { name: m['practice.later_end']() }))
    await waitFor(() => expect(summaryOf(element)).toMatch(/^Bars 1–5 · 5 bars/))
    const repeat = dialog.getByRole('switch', { name: 'Repeat bars 1–5' })
    await expect(repeat).toHaveAttribute('aria-keyshortcuts', 'L')
    await userEvent.click(repeat)
    await expect(repeat).not.toBeChecked()
    await waitFor(() => expect(summaryOf(element)).toMatch(/Loop off/))
    await userEvent.click(
      within(dialog.getByRole('group', { name: m['practice.loop_rest']() })).getByRole('button', {
        name: m['settings.rest_bar'](),
      }),
    )
    await expect(
      within(dialog.getByRole('group', { name: m['practice.loop_rest']() })).getByRole('button', {
        name: m['settings.rest_bar'](),
      }),
    ).toHaveAttribute('aria-pressed', 'true')
  },
}
/** No loop yet: the lengths loop from the bar playing, each in words with its key. */
export const NoLoopYet: Story = {
  render: screen(),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const { dialog, element } = await loopDialog(canvasElement)
    await userEvent.click(dialog.getByRole('button', { name: m['practice.clear_loop']() }))
    await waitFor(() => expect(summaryOf(element)).toBe(m['practice.loop_none']()))
    const fresh = within(dialog.getByRole('group', { name: m['practice.loop_new']() }))
    const lengths = fresh.getAllByRole('button')
    await expect(lengths.map((b) => b.textContent)).toEqual(['1 bar', '2 bars', '4 bars', '8 bars'])
    await expect(lengths.map((b) => b.getAttribute('aria-keyshortcuts'))).toEqual([
      '1',
      '2',
      '4',
      '8',
    ])
    await expect(dialog.queryByRole('switch', { name: /^Repeat/ })).toBeNull()
    await userEvent.click(lengths[2] as HTMLElement)
    await waitFor(() => expect(summaryOf(element)).toMatch(/^Bars \d+–\d+ · 4 bars/))
  },
}
/** Saved clips are hairline rows: the one playing is the current item; a row loops its clip. */
export const SavedClips: Story = {
  render: screen(),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const { dialog, element } = await loopDialog(canvasElement)
    const chorus = dialog.getByRole('button', { name: /^Chorus riff/ })
    await expect(chorus).toHaveAttribute('aria-current', 'true')
    await expect(dialog.getByRole('button', { name: 'More for Bridge bends' })).toBeVisible()
    await userEvent.click(dialog.getByRole('button', { name: /^Bridge bends/ }))
    await waitFor(() => expect(summaryOf(element)).toMatch(/^Bars 3–4/))
    await waitFor(() =>
      expect(dialog.getByRole('button', { name: /^Bridge bends/ })).toHaveAttribute(
        'aria-current',
        'true',
      ),
    )
  },
}
/** No clip saved yet: one line says what a clip is for. */
export const NoClips: Story = {
  render: screen({ loop: '5-6', tab: 'loop' }, []),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const { dialog } = await loopDialog(canvasElement)
    await expect(dialog.getByText(m['practice.clips_empty']())).toBeVisible()
  },
}
/** The song's clips as the server keeps them, for a story that saves. */
let stored: StoryClip[] = []
const keepClips = async () => {
  // A loop is saved 500 ms after its last change, also when its screen has gone: the story before
  // this one saves its own first.
  await new Promise((resolve) => setTimeout(resolve, 700))
  stored = []
  answerLocally({
    handles: ([group]) => group === 'loops',
    call: async ([, procedure], input) => {
      const { id: _song, loop_id, ...fields } = input as Partial<StoryClip> & { loop_id?: string }
      if (procedure === 'list') return { items: [...stored] }
      if (procedure === 'create') {
        const clip = storyClip(stored.length + 1, null, 1, 1, fields)
        stored = [...stored, clip]
        return clip
      }
      const known = stored.find((clip) => clip.id === loop_id)
      if (procedure !== 'update' || !known) throw new Error(`loops.${procedure}`)
      const next = { ...known, ...fields }
      stored = stored.map((clip) => (clip === known ? next : clip))
      return next
    },
  })
  return () => answerLocally(undefined)
}
/** The loop is kept as the learner works on it (12 §5): one unnamed clip takes every change of its
 * bars, its rest, its count-in and its ladder; once it has a name, the next loop is another clip. */
export const KeptAsItChanges: Story = {
  beforeEach: keepClips,
  render: screen({ tab: 'loop' }, []),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const { dialog } = await loopDialog(canvasElement)
    const press = (name: string | RegExp) => userEvent.click(dialog.getByRole('button', { name }))
    const saved = (clips: Partial<StoryClip>[]) =>
      waitFor(() => expect(stored).toEqual(clips.map((clip) => expect.objectContaining(clip))), {
        timeout: 5_000,
      })
    await press('4 bars')
    await saved([{ name: null, start_bar: 0, end_bar: 3, end_beat: 4 }])
    await appears(await dialog.findByRole('button', { name: m['practice.save_this_loop']() }))
    await press('2 bars')
    await saved([{ name: null, start_bar: 0, end_bar: 1 }])
    await press(m['settings.rest_bar']())
    await saved([{ end_bar: 1, rest_between: 'bar' }])
    await userEvent.keyboard('i')
    await saved([{ end_bar: 1, rest_between: 'bar', count_in_bars: 2 }])
    const ladder = dialog.getByRole('switch', { name: /Speed ladder/ })
    await userEvent.click(ladder)
    await saved([{ trainer: expect.objectContaining({ start_pct: 70, current_pct: 70 }) }])
    await userEvent.click(ladder)
    await saved([{ rest_between: 'bar', count_in_bars: 2, trainer: null }])
    await press(m['practice.save_this_loop']())
    await userEvent.type(dialog.getByRole('textbox', { name: m['practice.clip_name']() }), 'Riff')
    await press(m['practice.save_clip']())
    await saved([{ name: 'Riff', end_bar: 1 }])
    await appears(await dialog.findByRole('button', { name: /^Riff/ }))
    await press(/^Next 2 bars/)
    // The new loop keeps the rest and the count-in the player has.
    await saved([
      { name: 'Riff', start_bar: 0, end_bar: 1 },
      { name: null, start_bar: 2, end_bar: 3, rest_between: 'bar', count_in_bars: 2 },
    ])
  },
}
/** The learner listens without closing: Play in the foot plays and says Pause, Space does the
 * same with the dialog focused, and Done closes it with the song still playing. */
export const Listen: Story = {
  render: screen(),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const { dialog, element } = await loopDialog(canvasElement)
    const listen = within(dialog.getByRole('group', { name: m['practice.listen']() }))
    await userEvent.click(listen.getByRole('button', { name: 'Play' }))
    await appears(await listen.findByRole('button', { name: 'Pause' }))
    await userEvent.click(dialog.getByRole('button', { name: '4 bars' }))
    await expect(listen.getByRole('button', { name: 'Pause' })).toBeVisible()
    element.focus()
    await userEvent.keyboard(' ')
    await appears(await listen.findByRole('button', { name: 'Play' }))
    await userEvent.click(dialog.getByRole('button', { name: m['practice.tool_done']() }))
    await waitFor(() => expect(element).not.toBeInTheDocument())
  },
}
/** Loop in the transport opens the dialog, and focus comes back to it on close. */
export const FromTheTransport: Story = {
  render: screen({}),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled(), {
      timeout: 20_000,
    })
    const loop = canvas.getByRole('button', { name: /^Loop: / })
    await expect(loop).toHaveAccessibleName('Loop: Bars 5–6')
    await userEvent.click(loop)
    const { element } = await loopDialog(canvasElement)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(element).not.toBeInTheDocument())
    await waitFor(() => expect(loop).toHaveFocus())
  },
}

/** A tablet: the columns pair up and the body scrolls down, never sideways. */
export const Tablet: Story = {
  beforeEach: tablet,
  render: screen(),
  globals: TABLET,
  play: async ({ canvasElement }) => {
    const { dialog, element } = await loopDialog(canvasElement)
    noSidewaysScroll(element)
    await expect(dialog.getByRole('button', { name: '8 bars' })).toBeVisible()
    const box = element.getBoundingClientRect()
    expect(box.width).toBeLessThanOrEqual(768)
  },
}
/** A phone: the dialog is the whole screen, one column, Play and Done always at its foot. */
export const Phone: Story = {
  beforeEach: phone,
  render: screen(),
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const { dialog, element } = await loopDialog(canvasElement)
    noSidewaysScroll(element)
    const box = element.getBoundingClientRect()
    expect(Math.round(box.width)).toBe(375)
    expect(Math.round(box.top)).toBe(0)
    const done = dialog.getByRole('button', { name: m['practice.tool_done']() })
    expect(done.getBoundingClientRect().bottom).toBeLessThanOrEqual(812)
    await userEvent.click(
      within(dialog.getByRole('group', { name: m['practice.bar_map']() })).getByRole('button', {
        name: /^Bar 7\b/,
      }),
    )
    await appears(await dialog.findByText('From bar 7: tap the last bar'))
  },
}
