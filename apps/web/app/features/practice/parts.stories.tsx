import summary from '@splitune/contracts/fixtures/summary.json'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { useRouterState } from '@tanstack/react-router'
import type * as React from 'react'
import { useEffect, useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { m } from '@/lib/i18n'
import { Toaster } from '@/ui/toast'
import { AppStory } from '../../../.storybook/app.tsx'
import { EditPage } from './edit-page'
import type { AudioRequest, FetchAudio } from './practice-context'
import { PracticePage } from './practice-page'
import {
  ALL,
  BAND_KINDS,
  band,
  coarse,
  type Kind,
  type Patch,
  SONG_ID,
  seed,
  toneWav,
} from './practice-story-data'

// The song's parts (27 §3.7.7, 29 §6) and the waiting screen (27 §3.7.3) on the fixture song as a
// band analysed once: guitar, bass and vocals found, no piano and no drums. The part switcher's
// states (ready, chords only, the absent line, one part, an older song and its "Find the other
// parts"), the switch itself (the audio is never asked for again, the loop and the speed stay,
// each part's view comes back) and the waiting screen (nothing to play, then one move to
// practice). Audio is a generated tone; nothing reaches the network.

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
  phone375: { name: 'Phone 375', styles: { width: '375px', height: '812px' }, type: 'mobile' },
  phone320: { name: 'Phone 320', styles: { width: '320px', height: '740px' }, type: 'mobile' },
}
const meta = {
  title: 'Screens/Practice parts',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

// What the screen asked the audio for, and the story's Query cache, for the play functions.
let requests: AudioRequest[] = []
let cache: QueryClient | undefined
const audio: FetchAudio = async (request) => {
  requests.push(request)
  return toneWav()
}

// As in the app, the toasts are listening before a song opens.
function AfterMount({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  return mounted ? children : null
}

const screen = (kinds: Kind[], patch: Patch, search: { loop?: string; speed?: number } = {}) =>
  function Render() {
    return (
      <AppStory
        path={`/songs/${SONG_ID}/practice`}
        seed={(client) => {
          requests = []
          cache = client
          seed(kinds, patch)(client)
        }}
      >
        <Toaster closeLabel={m['system.close']()}>
          <AfterMount>
            <PracticePage songId={SONG_ID} search={search} fetchAudio={audio} />
          </AfterMount>
        </Toaster>
      </AppStory>
    )
  }

// Ready to practise, with the bar's centre controls (the part switcher and the view tabs) loaded:
// they arrive in their own chunk, on a slow machine seconds after Play is enabled.
const playable = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  await waitFor(
    () => {
      expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled()
      expect(canvas.getByRole('group', { name: 'View' })).toBeVisible()
    },
    { timeout: 20_000 },
  )
  return canvas
}
const page = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body)
const phone = () => coarse({ '(max-width: 640px)': true, '(orientation: landscape)': false })
const PHONE = { viewport: { value: 'phone375', isRotated: false } }
const WIDE = { viewport: { value: 'desktop1440', isRotated: false } }
const LIGHT = { appearance: 'light' }

const openMenu = async (canvasElement: HTMLElement, part: string) => {
  const canvas = await playable(canvasElement)
  await userEvent.click(await canvas.findByRole('button', { name: `Part: ${part}` }))
  const menu = await page(canvasElement).findByRole('menu')
  // The menu fades in (26 §10), and a busy machine may not draw a frame for a second or more.
  await waitFor(() => expect(menu).toBeVisible(), { timeout: 20_000 })
  return menu
}

/** The switcher's menu: the present parts with a check on the current one, "Chords only" in words
 * on a part that opens on its chords, and one quiet line for the parts that weren't found. The
 * part is named in the bar, so the meta line under the title leaves it out. */
export const Menu: Story = {
  render: screen(BAND_KINDS, band('chords_only')),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const menu = await openMenu(canvasElement, 'Guitar')
    const items = within(menu).getAllByRole('menuitemradio')
    await expect(items.map((item) => item.textContent)).toEqual([
      'Guitar',
      'BassChords only',
      'Vocals',
    ])
    await expect(items[0]).toHaveAttribute('aria-checked', 'true')
    // The check is the cue, not a colour.
    await expect(items[0]?.querySelector('svg')).not.toBeNull()
    await expect(items[1]?.querySelector('svg')).toBeNull()
    await waitFor(() =>
      expect(within(menu).getByText('No piano or drums in this song')).toBeVisible(),
    )
    const title = within(canvasElement).getByText('Riff in A minor')
    await expect(title.parentElement).not.toHaveTextContent('Guitar')
  },
}

export const MenuLight: Story = { ...Menu, globals: { ...WIDE, ...LIGHT } }

/** At 1180 px the title, the switcher, the view tabs and the bar's own controls all fit. */
export const Menu1180: Story = {
  ...Menu,
  globals: { viewport: { value: 'desktop1180', isRotated: false } },
}

/** Guitar → bass → vocals → guitar while the song plays: the stems are fetched once and never
 * again, playback goes on, the loop and the speed stay, and each part has its own notation and
 * views. */
export const Switching: Story = {
  render: screen(BAND_KINDS, band(), { loop: '3-4', speed: 70 }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const views = () =>
      within(canvas.getByRole('group', { name: 'View' }))
        .getAllByRole('button')
        .map((button) => button.textContent)
    await waitFor(() => expect(views()).toEqual(['Tab', 'Notes', 'Chords']))
    const stems = requests.filter((request) => request.kind === 'stem').length
    await expect(stems).toBe(4)
    await userEvent.click(canvas.getByRole('button', { name: 'Play' }))
    await canvas.findByRole('button', { name: 'Pause' })

    const choose = async (from: string, to: string) => {
      await userEvent.click(await canvas.findByRole('button', { name: `Part: ${from}` }))
      const menu = await page(canvasElement).findByRole('menu')
      await userEvent.click(within(menu).getByRole('menuitemradio', { name: to }))
      await canvas.findByRole('button', { name: `Part: ${to}` })
      // The menu has gone: the page has its keys back.
      await waitFor(() => expect(page(canvasElement).queryByRole('menu')).toBeNull())
    }
    // Between two parts with a tab the tab stays: it never gives way to the chords while the
    // next part's music is worked out, and the name changes with the notation.
    const tab = () => canvasElement.querySelector(':is(section, [role=region])[aria-label="Tab"]')
    let gone = 0
    const watch = new MutationObserver(() => {
      if (!tab()) gone += 1
    })
    watch.observe(canvasElement, { childList: true, subtree: true })
    await choose('Guitar', 'Bass')
    watch.disconnect()
    await expect(tab()).not.toBeNull()
    await expect(gone).toBe(0)
    await waitFor(() => expect(views()).toEqual(['Tab', 'Notes', 'Chords']))
    // A view chosen on bass is bass's own.
    await userEvent.click(
      within(canvas.getByRole('group', { name: 'View' })).getByRole('button', { name: 'Chords' }),
    )
    await choose('Bass', 'Vocals')
    await waitFor(() => expect(views()).toEqual(['Melody', 'Chords']))
    // The key steps through the parts too, and wraps.
    await userEvent.keyboard('b')
    await canvas.findByRole('button', { name: 'Part: Guitar' })
    await waitFor(() =>
      expect(
        within(canvas.getByRole('group', { name: 'View' })).getByRole('button', { name: 'Tab' }),
      ).toHaveAttribute('aria-pressed', 'true'),
    )
    await choose('Guitar', 'Bass')
    await waitFor(() =>
      expect(
        within(canvas.getByRole('group', { name: 'View' })).getByRole('button', {
          name: 'Chords',
        }),
      ).toHaveAttribute('aria-pressed', 'true'),
    )
    // Still playing, the same loop at the same speed, and no audio asked for again.
    await expect(canvas.getByRole('button', { name: 'Pause' })).toBeVisible()
    await expect(canvasElement).toHaveTextContent('Loop · bars 3–4')
    await expect(canvasElement).toHaveTextContent(/70\s%/)
    await expect(requests.filter((request) => request.kind === 'stem').length).toBe(stems)
    await expect(requests.some((request) => request.kind === 'source')).toBe(false)
    await userEvent.click(canvas.getByRole('button', { name: 'Pause' }))
  },
}

/** The mixer follows the part: "Your part" is the part on screen, first in the list. */
export const MixerFollows: Story = {
  render: screen(BAND_KINDS, band()),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await userEvent.keyboard('x')
    const panel = await canvas.findByRole('complementary', { name: 'Practice tools' })
    const yours = () => within(panel).getByText(m['mixer.your_part']()).closest('[data-slot]')
    await waitFor(() => expect(yours()).toHaveTextContent('Guitar'))
    await userEvent.keyboard('b')
    await waitFor(() => expect(yours()).toHaveTextContent('Bass'))
  },
}

/** A phone's bar has no room for the switcher: the parts are the first rows of the ⋯ panel. */
export const Phone: Story = {
  beforeEach: phone,
  render: screen(BAND_KINDS, band('chords_only')),
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await expect(canvas.queryByRole('button', { name: /^Part: / })).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: 'More' }))
    const rows = await page(canvasElement).findByRole('radiogroup', { name: 'Parts in this song' })
    await expect(within(rows).getByRole('radio', { name: /Guitar/ })).toBeChecked()
    await expect(within(rows).getByRole('radio', { name: /Bass/ })).toHaveTextContent('Chords only')
    await waitFor(() =>
      expect(page(canvasElement).getByText('No piano or drums in this song')).toBeVisible(),
    )
    await userEvent.click(within(rows).getByRole('radio', { name: /Vocals/ }))
    await waitFor(() =>
      expect(
        within(canvas.getByRole('group', { name: 'View' }))
          .getAllByRole('button')
          .map((button) => button.textContent),
      ).toEqual(['Melody', 'Chords']),
    )
  },
}

export const PhoneLight: Story = { ...Phone, globals: { ...PHONE, ...LIGHT } }

/** The narrowest phone (320 px): three view tabs are wider than the bar has room for, so they
 * scroll in their own place. The bar stays the screen's width, ⋯ is whole, and opening it does not
 * move the page sideways. */
export const Phone320: Story = {
  beforeEach: phone,
  render: screen(BAND_KINDS, band()),
  globals: { viewport: { value: 'phone320', isRotated: false } },
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const shell = canvasElement.querySelector('[data-density=practice]') as HTMLElement
    const held = async () => {
      await expect(shell.scrollWidth).toBeLessThanOrEqual(shell.clientWidth)
      await expect(shell.scrollLeft).toBe(0)
    }
    await held()
    const more = canvas.getByRole('button', { name: 'More' })
    const width = canvasElement.ownerDocument.documentElement.clientWidth
    await expect(more.getBoundingClientRect().right).toBeLessThanOrEqual(width)
    await userEvent.click(more)
    await page(canvasElement).findByRole('radiogroup', { name: 'Parts in this song' })
    await held()
    await userEvent.keyboard('{Escape}')
    await waitFor(() =>
      expect(page(canvasElement).queryByRole('dialog', { name: 'More' })).toBeNull(),
    )
    await held()
    // The view that was out of sight is reached by scrolling the tabs, not the page.
    const views = canvas.getByRole('group', { name: 'View' })
    const chords = within(views).getByRole('button', { name: 'Chords' })
    chords.scrollIntoView({ inline: 'end' })
    await expect(chords.getBoundingClientRect().right).toBeLessThanOrEqual(
      more.getBoundingClientRect().left,
    )
    await held()
  },
}

const ONE_PART: Patch = {
  summary: { ...summary, per_instrument: summary.per_instrument.slice(0, 1) },
}

/** One present part and nothing to find: no switcher, and the part stays in the meta line. */
export const OnePart: Story = {
  render: screen(ALL, {
    ...ONE_PART,
    songLevel: { 'notes.bass': { status: 'skipped', error_code: 'part_absent' } },
  }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await expect(canvas.queryByRole('button', { name: /^Part: / })).toBeNull()
    await expect(canvas.getByText('Riff in A minor').parentElement).toHaveTextContent('Guitar')
    // The key answers in words instead of doing nothing.
    await userEvent.keyboard('b')
    await waitFor(() =>
      expect(canvasElement.ownerDocument.querySelector('[data-slot=pedal-hud]')).toHaveTextContent(
        'This song has one part',
      ),
    )
  },
}

/** An older song, analysed for guitar only: its one part, and "Find the other parts". */
export const OlderSong: Story = {
  render: screen(ALL, ONE_PART),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const menu = await openMenu(canvasElement, 'Guitar')
    await expect(within(menu).getAllByRole('menuitemradio')).toHaveLength(1)
    await waitFor(() =>
      expect(within(menu).getByRole('menuitem', { name: 'Find the other parts' })).toBeVisible(),
    )
    await expect(menu).toHaveTextContent('This song was analysed for guitar only.')
  },
}

export const OlderSongLight: Story = { ...OlderSong, globals: { ...WIDE, ...LIGHT } }

/** The other parts are being found: the song plays on as it is, a line above the music says so,
 * and the menu no longer offers to find them. */
export const FindingParts: Story = {
  render: screen(ALL, { ...ONE_PART, finding: true }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await expect(canvas.getByText(m['practice.finding_parts_banner']())).toBeVisible()
    await expect(canvas.queryByRole('heading', { level: 1 })).toBeNull()
    const menu = await openMenu(canvasElement, 'Guitar')
    await expect(within(menu).queryByRole('menuitem', { name: 'Find the other parts' })).toBeNull()
    await expect(menu).toHaveTextContent('Finding the other parts.')
  },
}

/** The other parts have been found while the song is open: it moves to the new analysis, says so
 * once, and the switcher has every part. The line above the music goes. */
export const PartsFound: Story = {
  render: screen(ALL, { ...ONE_PART, finding: true }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await expect(canvas.getByText(m['practice.finding_parts_banner']())).toBeVisible()
    if (!cache) throw new Error('no cache')
    // What the song reads as once the newer analysis has finished: it is the latest, and no
    // finished one stands in for it.
    seed(BAND_KINDS, band())(cache)
    await expect(await page(canvasElement).findByText('The other parts are ready.')).toBeVisible()
    await waitFor(() => expect(canvas.queryByText(m['practice.finding_parts_banner']())).toBeNull())
    const menu = await openMenu(canvasElement, 'Guitar')
    await expect(
      within(menu)
        .getAllByRole('menuitemradio')
        .map((item) => item.textContent),
    ).toEqual(['Guitar', 'Bass', 'Vocals'])
    await expect(within(menu).queryByRole('menuitem', { name: 'Find the other parts' })).toBeNull()
    await expect(menu).not.toHaveTextContent('Finding the other parts.')
  },
}

export const PartsFoundLight: Story = { ...PartsFound, globals: { ...WIDE, ...LIGHT } }

/** The song was saved on piano and has none: it opens on the first part it has, and says so. */
export const AbsentPart: Story = {
  render: screen(BAND_KINDS, { ...band(), instrument: 'piano' }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await expect(await canvas.findByRole('button', { name: 'Part: Guitar' })).toBeVisible()
    await expect(
      await page(canvasElement).findByText('No piano in this song. Showing guitar.'),
    ).toBeVisible()
  },
}

// A song-level run still going: every part's transcription is to come.
const WAITING_PARTS: NonNullable<Patch['songLevel']> = {
  'notes.bass': { status: 'pending' },
  'notes.piano': { status: 'pending' },
  'notes.drums': { status: 'pending' },
  'notes.vocals': { status: 'pending' },
}

const noPractice = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  await expect(canvas.queryByRole('toolbar', { name: 'Playback' })).toBeNull()
  await expect(canvas.queryByRole('button', { name: 'Play' })).toBeNull()
  await expect(canvasElement.querySelector('[data-slot=notation-placeholder]')).toBeNull()
  await expect(canvas.queryByRole('group', { name: 'View' })).toBeNull()
  await expect(requests).toEqual([])
}

/** The waiting screen: the song's title, what is being worked out, the overall bar with a time
 * and the steps, the five transcriptions as one row. Nothing to play, and no audio asked for. */
export const Waiting: Story = {
  render: screen([], { running: true, songLevel: WAITING_PARTS }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const title = await canvas.findByRole('heading', { level: 1 }, { timeout: 10_000 })
    await expect(title).toHaveTextContent('Riff in A minor')
    await expect(canvas.getByText(m['practice.waiting_lead']())).toBeVisible()
    await expect(canvas.getByRole('progressbar')).toBeVisible()
    const steps = canvas.getAllByRole('listitem')
    await expect(steps).toHaveLength(8)
    await expect(canvas.getByText('Separating the instruments')).toBeVisible()
    await expect(canvas.getByText('Transcribing the parts')).toBeVisible()
    await expect(canvas.getAllByRole('link', { name: /library/i }).length).toBeGreaterThan(0)
    await noPractice(canvasElement)
  },
}

export const WaitingLight: Story = { ...Waiting, globals: { ...WIDE, ...LIGHT } }
export const WaitingPhone: Story = { ...Waiting, globals: PHONE }
export const WaitingPhoneLight: Story = { ...Waiting, globals: { ...PHONE, ...LIGHT } }

/** The processing machine is offline: the queued line, and no time promised. */
export const WaitingOffline: Story = {
  render: screen([], { workerOffline: true, songLevel: WAITING_PARTS }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(
      await canvas.findByText(m['analysis.queued_offline'](), undefined, { timeout: 10_000 }),
    ).toBeVisible()
    await expect(canvas.queryByText(/min left/)).toBeNull()
    await noPractice(canvasElement)
  },
}

export const WaitingOfflineLight: Story = { ...WaitingOffline, globals: { ...WIDE, ...LIGHT } }

/** The analysis finishes: the waiting screen gives way to the practice screen once, complete,
 * and only then is the audio asked for. */
export const WaitingThenPractice: Story = {
  render: screen([], { running: true, songLevel: WAITING_PARTS }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByRole('heading', { level: 1 }, { timeout: 10_000 })
    await noPractice(canvasElement)
    if (!cache) throw new Error('no cache')
    // What the song and its analysis read as once finalize has ended.
    seed(BAND_KINDS, band())(cache)
    await playable(canvasElement)
    await expect(canvas.queryByRole('heading', { level: 1 })).toBeNull()
    await expect(await canvas.findByRole('button', { name: 'Part: Guitar' })).toBeVisible()
    await waitFor(() =>
      expect(
        within(canvas.getByRole('group', { name: 'View' })).getAllByRole('button'),
      ).toHaveLength(3),
    )
    await expect(requests.filter((request) => request.kind === 'stem')).toHaveLength(4)
  },
}

function Path() {
  const path = useRouterState({ select: (state) => state.location.pathname })
  return (
    <output data-testid="path" hidden>
      {path}
    </output>
  )
}

/** The full editor of a song still being analysed (27 §3.8): it mounts nothing of practice, asks
 * for no audio and goes to the song's practice route, which is the waiting screen. */
export const EditorWaits: Story = {
  render: () => (
    <AppStory
      path={`/songs/${SONG_ID}/edit`}
      seed={(client) => {
        requests = []
        seed([], { running: true, songLevel: WAITING_PARTS })(client)
      }}
    >
      <EditPage songId={SONG_ID} fetchAudio={audio} />
      <Path />
    </AppStory>
  ),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await waitFor(() =>
      expect(canvas.getByTestId('path')).toHaveTextContent(`/songs/${SONG_ID}/practice`),
    )
    await expect(canvas.queryByRole('region', { name: 'Tab' })).toBeNull()
    await expect(canvas.queryByRole('toolbar', { name: 'Editing tools' })).toBeNull()
    await noPractice(canvasElement)
  },
}
