import summary from '@splitune/contracts/fixtures/summary.json'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import type * as React from 'react'
import { useEffect, useState } from 'react'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { answerLocally, orpc } from '@/lib/api'
import { m } from '@/lib/i18n'
import { appears } from '@/ui/story-kit'
import { Toaster } from '@/ui/toast'
import { AppStory } from '../../../.storybook/app.tsx'
import { type UploadItem, useUploads } from '../import/upload-store'
import type { PracticeSearch } from './model/resume'
import { PracticePage } from './practice-page'
import type { AudioRequest, FetchAudio } from './practice-sound'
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
// band analysed once: guitar, bass and vocals found, no piano and no drums. Audio is a generated
// tone; nothing reaches the network.

const VIEWPORTS = {
  desktop1440: {
    name: 'Desktop 1440',
    styles: { width: '1440px', height: '900px' },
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

const screen = (kinds: Kind[], patch: Patch, search: PracticeSearch = {}) =>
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

// Ready to practise, with the bar's centre controls loaded: the part switcher and the view tabs,
// or on a phone the one Part and view button (27 §3.7.7). They arrive in their own chunk, on a
// slow machine seconds after Play is enabled.
const playable = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  await waitFor(
    () => {
      expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled()
      expect(
        canvas.queryByRole('group', { name: 'View' }) ??
          canvas.getByRole('button', { name: /^Part and view: / }),
      ).toBeVisible()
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
    // The check is the cue, not a colour (every part has its instrument's drawing).
    const check = '[data-slot=dropdown-menu-radio-item-indicator] svg'
    await expect(items[0]?.querySelector(check)).not.toBeNull()
    await expect(items[1]?.querySelector(check)).toBeNull()
    for (const item of items) await expect(item.querySelector(':scope > svg')).not.toBeNull()
    await waitFor(() =>
      expect(within(menu).getByText('No piano or drums in this song')).toBeVisible(),
    )
    const title = within(canvasElement).getByText('Riff in A minor')
    await expect(title.parentElement).not.toHaveTextContent('Guitar')
  },
}

/** The menu opens on the part being practised: first, checked and lit, until the pointer goes to
 * another; the others keep their order. */
export const MenuOpensOnCurrent: Story = {
  render: screen(BAND_KINDS, band()),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await canvas.findByRole('button', { name: 'Part: Guitar' })
    await userEvent.keyboard('b')
    await canvas.findByRole('button', { name: 'Part: Bass' })
    const menu = await openMenu(canvasElement, 'Bass')
    const items = within(menu).getAllByRole('menuitemradio')
    await expect(items.map((item) => item.textContent)).toEqual(['Bass', 'Guitar', 'Vocals'])
    await expect(items[0]).toHaveAttribute('aria-checked', 'true')
    await waitFor(() => expect(items[0]).toHaveAttribute('data-highlighted'))
    await userEvent.hover(items[2] as HTMLElement)
    await waitFor(() => expect(items[2]).toHaveAttribute('data-highlighted'))
    await expect(items[0]).not.toHaveAttribute('data-highlighted')
  },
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
    // The loop's range is the transport's text button (brief §3).
    await expect(canvasElement).toHaveTextContent('Bars 3–4')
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
    await playable(canvasElement)
    await userEvent.keyboard('x')
    const panel = await page(canvasElement).findByRole('dialog', { name: 'Mix' })
    const yours = () => within(panel).getByText(m['mixer.your_part']()).closest('[data-slot]')
    await waitFor(() => expect(yours()).toHaveTextContent('Guitar'))
    await userEvent.keyboard('b')
    await waitFor(() => expect(yours()).toHaveTextContent('Bass'))
  },
}

// What each part was left on, before this visit.
const mixed = (gain_db: number) =>
  Object.fromEntries(
    ['bass', 'guitar', 'other', 'vocals'].map((stem) => [
      stem,
      { gain_db, muted: stem === 'other', solo: false },
    ]),
  )
const LEFT_ON = {
  guitar: { view: 'tab' as const, mix: mixed(0), tuning_midi: [63, 58, 54, 49, 44, 39] },
  bass: { view: 'tab' as const, mix: mixed(-9), fingering: 'as_played' as const },
  vocals: { view: 'chords_only' as const, mix: mixed(3) },
}
/** The song as the screen last saved it. */
let savedSong: { instrument?: string; player_state?: { parts?: unknown } } | undefined
const keepSong = () => {
  savedSong = undefined
  answerLocally({
    handles: ([group, procedure], input) =>
      group === 'songs' && procedure === 'update' && (input as { id?: string }).id === SONG_ID,
    call: async (_path, input) => {
      savedSong = input as typeof savedSong
      return cache?.getQueryData(orpc.songs.get.queryKey({ input: { id: SONG_ID } }))
    },
  })
  return () => answerLocally(undefined)
}

/** Every part keeps its own view, mix, tuning and fingering (29 §5): each save holds all of them,
 * the ones the learner didn't open this time too, and a part comes back as it was left. */
export const EachPartKept: Story = {
  beforeEach: keepSong,
  render: screen(BAND_KINDS, { ...band(), savedParts: LEFT_ON }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const saved = (instrument: string, parts: unknown) =>
      waitFor(
        () => {
          expect(savedSong?.instrument).toBe(instrument)
          expect(savedSong?.player_state?.parts).toEqual(parts)
        },
        { timeout: 10_000 },
      )
    await userEvent.keyboard('b')
    await canvas.findByRole('button', { name: 'Part: Bass' })
    await saved('bass', LEFT_ON)
    await userEvent.click(within(canvas.getByRole('group', { name: 'View' })).getByText('Chords'))
    const changed = { ...LEFT_ON, bass: { ...LEFT_ON.bass, view: 'chords_only' } }
    await saved('bass', changed)
    await userEvent.keyboard('b')
    await canvas.findByRole('button', { name: 'Part: Vocals' })
    await saved('vocals', changed)
    await userEvent.keyboard('b')
    await canvas.findByRole('button', { name: 'Part: Guitar' })
    await saved('guitar', changed)
  },
}

/** A phone's bar has no room for the switcher and the view tabs: one button names both, and its
 * sheet holds the parts, then the views (27 §3.7.7). */
export const Phone: Story = {
  beforeEach: phone,
  render: screen(BAND_KINDS, band('chords_only')),
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await expect(canvas.queryByRole('button', { name: /^Part: / })).toBeNull()
    await expect(canvas.queryByRole('group', { name: 'View' })).toBeNull()
    const button = canvas.getByRole('button', { name: /^Part and view: / })
    await expect(button).toHaveTextContent(/Guitar · Tab/)
    await userEvent.click(button)
    const sheet = within(
      await page(canvasElement).findByRole('dialog', { name: m['practice.part_and_view']() }),
    )
    const rows = sheet.getByRole('radiogroup', { name: 'Parts in this song' })
    await expect(within(rows).getByRole('radio', { name: /Guitar/ })).toBeChecked()
    await expect(within(rows).getByRole('radio', { name: /Bass/ })).toHaveTextContent('Chords only')
    await expect(sheet.getByText('No piano or drums in this song')).toBeVisible()
    // Choosing a part closes the sheet; the button names the new part and its view.
    await userEvent.click(within(rows).getByRole('radio', { name: /Vocals/ }))
    await waitFor(() =>
      expect(
        page(canvasElement).queryByRole('dialog', { name: m['practice.part_and_view']() }),
      ).toBeNull(),
    )
    await waitFor(() =>
      expect(canvas.getByRole('button', { name: /^Part and view: / })).toHaveTextContent(
        /^Vocals · Melody/,
      ),
    )
    await userEvent.click(canvas.getByRole('button', { name: /^Part and view: / }))
    const views = await page(canvasElement).findByRole('group', { name: 'View' })
    await expect(
      within(views)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Melody', 'Chords'])
  },
}

/** The narrowest phone (320 px): the bar keeps the screen's width with Part and view, Aa and ⋯
 * whole, and its sheet's view tabs fit without moving the page sideways. */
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
    const button = canvas.getByRole('button', { name: /^Part and view: / })
    await expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
      more.getBoundingClientRect().left,
    )
    await userEvent.click(button)
    const sheet = await page(canvasElement).findByRole('dialog', {
      name: m['practice.part_and_view'](),
    })
    const views = within(sheet).getByRole('group', { name: 'View' })
    await waitFor(() =>
      expect(views.getBoundingClientRect().right).toBeLessThanOrEqual(
        sheet.getBoundingClientRect().right,
      ),
    )
    await held()
    await userEvent.keyboard('{Escape}')
    await waitFor(() =>
      expect(
        page(canvasElement).queryByRole('dialog', { name: m['practice.part_and_view']() }),
      ).toBeNull(),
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
    await appears(await page(canvasElement).findByText('The other parts are ready.'))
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

/** The newer analysis failed: the song stays as it was, the words say so instead of announcing new
 * parts, and it can be tried again. */
export const AnalysingAgainFailed: Story = {
  render: screen(BAND_KINDS, { ...band(), finding: true }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    // Every part is there already: this run is not looking for others.
    await expect(canvas.getByText(m['practice.analysing_again_banner']())).toBeVisible()
    const key = orpc.songs.get.queryKey({ input: { id: SONG_ID } })
    const song = cache?.getQueryData(key)
    if (!song?.latest_analysis) throw new Error('no newer analysis')
    cache?.setQueryData(key, {
      ...song,
      latest_analysis: { ...song.latest_analysis, status: 'failed' },
    })
    await appears(await page(canvasElement).findByText(m['analysis.again_failed']()))
    await expect(page(canvasElement).queryByText(m['practice.parts_found']())).toBeNull()
    await waitFor(() =>
      expect(canvas.queryByText(m['practice.analysing_again_banner']())).toBeNull(),
    )
    await expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled()
  },
}

/** The song was saved on piano and has none: it opens on the first part it has, and says so. */
export const AbsentPart: Story = {
  render: screen(BAND_KINDS, { ...band(), instrument: 'piano' }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await appears(await canvas.findByRole('button', { name: 'Part: Guitar' }))
    await appears(await page(canvasElement).findByText('No piano in this song. Showing guitar.'))
  },
}

// A song-level run still going: every part's transcription is to come.
const WAITING_PARTS: NonNullable<Patch['songLevel']> = {
  'notes.bass': { status: 'pending' },
  'notes.piano': { status: 'pending' },
  'notes.drums': { status: 'pending' },
  'notes.vocals': { status: 'pending' },
}
// Earlier: the beat is being found and nothing has been taken apart.
const LISTENING: NonNullable<Patch['songLevel']> = {
  ...WAITING_PARTS,
  beats: { status: 'running' },
  separate: { status: 'pending' },
}
// Later: the stems exist, the guitar is written down, the bass is being transcribed, the voice
// waits and the song has no piano.
const WRITING: NonNullable<Patch['songLevel']> = {
  separate: { status: 'done' },
  stem_post: { status: 'done' },
  chords: { status: 'done' },
  'notes.guitar': { status: 'done' },
  'notes.bass': { status: 'running' },
  'notes.piano': { status: 'skipped', error_code: 'part_absent' },
  'notes.drums': { status: 'pending' },
  'notes.vocals': { status: 'pending' },
}
const ONLY_GUITAR: NonNullable<Patch['songLevel']> = {
  'notes.bass': { status: 'skipped', error_code: 'part_absent' },
  'notes.piano': { status: 'skipped', error_code: 'part_absent' },
  'notes.drums': { status: 'skipped', error_code: 'part_absent' },
  'notes.vocals': { status: 'skipped', error_code: 'part_absent' },
}
const FOUND: Kind[] = ['beats', 'chords', 'presence']
/** The band song opened for the first time: every artefact, and where each instrument plays. */
const FRESH_BAND: Kind[] = [...BAND_KINDS, 'presence']
const fresh = (): Patch => ({ ...band('chords_only'), fresh: true })

const noPractice = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  await expect(canvas.queryByRole('toolbar', { name: 'Playback' })).toBeNull()
  await expect(canvas.queryByRole('button', { name: 'Play' })).toBeNull()
  await expect(canvasElement.querySelector('[data-slot=notation-placeholder]')).toBeNull()
  await expect(canvas.queryByRole('group', { name: 'View' })).toBeNull()
  await expect(requests).toEqual([])
}
const lanesOf = (canvasElement: HTMLElement) =>
  Array.from(canvasElement.querySelectorAll<HTMLElement>('[data-slot=lane]'))

/** The arrival screen while the instruments are separated: the song with what is known of it,
 * the step in words with a time over the one bar, and a lane per instrument, come apart from the
 * one line and still moving. Every step is behind "Show every step", the five transcriptions as
 * one row. Nothing to play, and no audio asked for. */
export const Waiting: Story = {
  render: screen(['beats'], { running: true, songLevel: WAITING_PARTS, fresh: true }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const title = await canvas.findByRole('heading', { level: 1 }, { timeout: 10_000 })
    await expect(title).toHaveTextContent('Riff in A minor')
    await expect(
      canvas.getByRole('heading', { level: 2, name: 'Separating the instruments' }),
    ).toBeVisible()
    await expect(canvas.getByRole('progressbar')).toBeVisible()
    await expect(canvas.getByText(/min left/)).toBeVisible()
    await expect(canvas.getByText('Every instrument on its own')).toBeVisible()
    // The beat is found already: the tempo stands with the song.
    await appears(await canvas.findByText(/^\d+ BPM$/))
    const lanes = lanesOf(canvasElement)
    await expect(lanes.map((lane) => lane.getAttribute('data-instrument'))).toEqual([
      'guitar',
      'bass',
      'piano',
      'drums',
      'vocals',
    ])
    for (const lane of lanes) await expect(lane).toHaveAttribute('data-state', 'separating')
    await expect(canvasElement.querySelector('[data-slot=lanes]')).not.toHaveAttribute(
      'data-merged',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Show every step' }))
    const steps = within(
      canvasElement.querySelector('[data-slot=stage-list]') as HTMLElement,
    ).getAllByRole('listitem')
    await expect(steps).toHaveLength(7)
    // The list rises in.
    await waitFor(() => expect(canvas.getByText('Transcribing the parts')).toBeVisible())
    await expect(canvas.getAllByRole('link', { name: /library/i }).length).toBeGreaterThan(0)
    await noPractice(canvasElement)
  },
}

/** Before anything is taken apart the song is one line: every lane lies on it, unnamed. */
export const WaitingListening: Story = {
  render: screen([], { running: true, songLevel: LISTENING, fresh: true }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(
      await canvas.findByRole(
        'heading',
        { level: 2, name: 'Finding the beat' },
        { timeout: 10_000 },
      ),
    )
    await expect(canvasElement.querySelector('[data-slot=lanes]')).toHaveAttribute('data-merged')
    // The instruments aren't known yet, so none is named to assistive tech either.
    await expect(canvas.queryByRole('list')).toBeNull()
    await noPractice(canvasElement)
  },
}

// A song added by a link: the download is its first step, and the step says where the audio
// comes from (27 §3.7.3). Taken over from e2e's journey, where the mock workers' second-long
// download left the step on screen for moments (18 §1).
const DOWNLOADING: NonNullable<Patch['songLevel']> = {
  ...LISTENING,
  url_import: { status: 'running' },
  decode: { status: 'pending' },
  beats: { status: 'pending' },
}

export const WaitingDownloading: Story = {
  render: screen([], { running: true, songLevel: DOWNLOADING, fresh: true }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(
      await canvas.findByRole(
        'heading',
        { level: 2, name: m['stage.url_import']() },
        { timeout: 10_000 },
      ),
    )
    await expect(canvas.getByText(m['stage.detail.url_import']())).toBeVisible()
    await noPractice(canvasElement)
  },
}

/** While the parts are written down each lane says how far its own is: the guitar ready and
 * drawn where it plays, the bass being transcribed, the voice waiting, and no piano. */
export const WaitingWriting: Story = {
  render: screen(FOUND, { running: true, songLevel: WRITING, fresh: true }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(
      await canvas.findByRole(
        'heading',
        { level: 2, name: 'Transcribing the parts' },
        { timeout: 10_000 },
      ),
    )
    // The guitar is written down and the piano has nothing to write.
    await expect(canvas.getByText('2 of 5 parts done')).toBeVisible()
    const state = (instrument: string) =>
      canvasElement.querySelector(`[data-slot=lane][data-instrument=${instrument}]`)
    await expect(state('guitar')).toHaveAttribute('data-state', 'ready')
    await expect(state('bass')).toHaveAttribute('data-state', 'writing')
    await expect(state('piano')).toHaveAttribute('data-state', 'absent')
    await expect(state('vocals')).toHaveAttribute('data-state', 'found')
    await expect(within(state('guitar') as HTMLElement).getByText('Ready')).toBeVisible()
    await expect(within(state('bass') as HTMLElement).getByText('Transcribing')).toBeVisible()
    await expect(within(state('piano') as HTMLElement).getByText('Not in this song')).toBeVisible()
    // Where the guitar plays is a picture with its words.
    await waitFor(() =>
      expect(
        within(state('guitar') as HTMLElement).getByRole('img', {
          name: 'Plays through most of the song',
        }),
      ).toBeVisible(),
    )
    // The key came with the chords.
    await expect(canvas.getByText('A minor')).toBeVisible()
    await noPractice(canvasElement)
  },
}

/** The processing machine is offline: the queued line, and no time promised. */
export const WaitingOffline: Story = {
  render: screen([], { workerOffline: true, songLevel: WAITING_PARTS, fresh: true }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(
      await canvas.findByText(m['analysis.queued_offline'](), undefined, { timeout: 10_000 }),
    )
    await expect(canvas.queryByText(/min left/)).toBeNull()
    // Nothing is being worked on, so no line moves.
    await expect(canvasElement.querySelectorAll('.lane-wave[data-on]')).toHaveLength(0)
    await noPractice(canvasElement)
  },
}

/** Nothing has moved for half an hour (13 §4): no time is promised any more, and the song can be
 * analysed again. */
export const WaitingStalled: Story = {
  render: screen(['beats'], {
    running: true,
    songLevel: WAITING_PARTS,
    fresh: true,
    quietMinutes: 31,
  }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(await canvas.findByText(m['analysis.stalled'](), undefined, { timeout: 10_000 }))
    await expect(canvas.getByRole('button', { name: m['library.analyse_again']() })).toBeVisible()
    await expect(canvas.queryByText(/min left/)).toBeNull()
  },
}

/** Two polls apart, several stages can finish: they are announced together, once, and the end
 * says only that it is done (26 §13). */
export const WaitingAnnounces: Story = {
  render: screen(['beats'], { running: true, songLevel: WAITING_PARTS, fresh: true }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByRole('heading', { level: 1 }, { timeout: 10_000 })
    const live = canvasElement.querySelector('[aria-live=polite]')
    // What was done when the page opened is not news.
    await expect(live).toBeEmptyDOMElement()
    if (!cache) throw new Error('no cache')
    seed(FOUND, { running: true, songLevel: WRITING, fresh: true })(cache)
    await waitFor(() =>
      expect(live).toHaveTextContent(
        `${m['stage.separate']()}: ${m['stage.status.done']()}. ${m['stage.stem_post']()}: ${m['stage.status.done']()}`,
      ),
    )
  },
}

const upload = (item: Partial<UploadItem>) => () => {
  useUploads.getState().upsert(SONG_ID, {
    title: 'Riff in A minor',
    bytesUploaded: 21,
    bytesTotal: 50,
    ...item,
  })
  return () => useUploads.getState().remove(SONG_ID)
}
/** The song before it has an analysis: its file is all there will be. */
const sending = () =>
  function Render() {
    return (
      <AppStory
        path={`/songs/${SONG_ID}/practice`}
        seed={(client) => {
          requests = []
          seed([], { fresh: true })(client)
          client.setQueryData(
            orpc.songs.get.queryKey({ input: { id: SONG_ID } }),
            (song) => song && { ...song, latest_analysis: null, finished_analysis: null },
          )
        }}
      >
        <PracticePage songId={SONG_ID} search={{}} fetchAudio={audio} />
      </AppStory>
    )
  }
const cancelButton = (canvasElement: HTMLElement) =>
  within(canvasElement).findByRole('button', { name: m['upload.cancel']() }, { timeout: 10_000 })

/** The file is on its way: how far, and the way to stop it. */
export const Uploading: Story = {
  beforeEach: upload({ phase: 'uploading' }),
  render: sending(),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    await appears(await cancelButton(canvasElement))
    // The header's pill says it too.
    const main = within(canvasElement.querySelector('main') as HTMLElement)
    await expect(main.getByText(/^Uploading 42/)).toBeVisible()
  },
}

/** The upload stopped: go on with it, or let it go. */
export const UploadFailed: Story = {
  beforeEach: upload({ phase: 'failed', errorCode: 'upload_failed' }),
  render: sending(),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    await appears(await cancelButton(canvasElement))
    const failure = within(within(canvasElement).getByRole('alert'))
    await expect(failure.getByText(m['upload.failed']())).toBeVisible()
    // No analysis keeps going behind this page.
    await expect(within(canvasElement).queryByText(m['practice.waiting_leave']())).toBeNull()
    await expect(failure.getByRole('button', { name: m['common.retry']() })).toBeVisible()
  },
}

/** Older than the 7 days parts are kept (13 §2): it says why, and asks for the file again. */
export const UploadExpired: Story = {
  beforeEach: upload({ phase: 'expired', bytesUploaded: 0 }),
  render: sending(),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    await appears(await cancelButton(canvasElement))
    const canvas = within(canvasElement)
    await expect(canvas.getByText(m['upload.expired']({ title: 'Riff in A minor' }))).toBeVisible()
    await expect(canvas.getByRole('button', { name: m['upload.choose_file']() })).toBeVisible()
  },
}

/** Another tab or device is sending the file: nothing to do here, and it is not "never uploaded". */
export const UploadingElsewhere: Story = {
  beforeEach: upload({ phase: 'elsewhere' }),
  render: sending(),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(await canvas.findByText(m['upload.elsewhere'](), undefined, { timeout: 10_000 }))
    await expect(canvas.queryByRole('button', { name: m['upload.cancel']() })).toBeNull()
  },
}

// Added while the machine is off: nothing has started.
const QUEUED: NonNullable<Patch['songLevel']> = {
  ...WAITING_PARTS,
  decode: { status: 'pending' },
  beats: { status: 'pending' },
  separate: { status: 'pending' },
  stem_post: { status: 'pending' },
  chords: { status: 'pending' },
}

/** A song added while the processing machine is off: the song, the queued line, the first step
 * with an empty bar, and the song as one still line. */
export const WaitingQueued: Story = {
  render: screen([], { workerOffline: true, songLevel: QUEUED, fresh: true }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(
      await canvas.findByText(m['analysis.queued_offline'](), undefined, { timeout: 10_000 }),
    )
    await expect(canvas.queryByText(/min left/)).toBeNull()
    const stack = canvasElement.querySelector('[data-slot=lanes]') as HTMLElement
    await expect(stack).toHaveAttribute('data-merged')
    await expect(stack.querySelectorAll('.lane-wave[data-on]')).toHaveLength(0)
    // One line's room, not five lanes of it.
    await expect(stack.getBoundingClientRect().height).toBeLessThan(160)
    await noPractice(canvasElement)
  },
}

const picker = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  const group = await canvas.findByRole(
    'radiogroup',
    { name: 'Choose your part' },
    { timeout: 10_000 },
  )
  return { canvas, group, radios: within(group).getAllByRole('radio') }
}

/** A song with several parts, opened for the first time, asks which one the learner plays: the
 * present parts as rows, each with what it opens on and where it plays, the learner's own
 * instrument chosen, the absent ones in one quiet line, and one ink button that names the part.
 * Nothing of practice is mounted and no audio is asked for until a part is heard or chosen. */
export const Choose: Story = {
  render: screen(FRESH_BAND, fresh()),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const { canvas, radios } = await picker(canvasElement)
    await expect(radios.map((radio) => radio.getAttribute('value'))).toEqual([
      'guitar',
      'bass',
      'vocals',
    ])
    await expect(radios[0]).toBeChecked()
    await expect(radios[0]).toHaveAccessibleDescription(/Tab and chords/)
    await expect(radios[1]).toHaveAccessibleDescription('Chords only')
    await expect(canvas.getByText('Your instrument')).toBeVisible()
    await expect(canvas.getByText('No piano or drums in this song')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Practise guitar' })).toBeEnabled()
    await expect(canvas.queryByRole('progressbar')).toBeNull()
    // The whole row chooses: the lane is not in the pointer's way.
    const track = canvasElement.querySelector(
      '[data-instrument=bass] [data-slot=lane-track]',
    ) as HTMLElement
    const box = track.getBoundingClientRect()
    await expect(
      canvasElement.ownerDocument.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      ),
    ).toBe(radios[1])
    await noPractice(canvasElement)
  },
}

export const ChooseLight: Story = { ...Choose, globals: { ...WIDE, ...LIGHT } }
/** A part is heard on its own before it is chosen: only then is its stem asked for, the button
 * turns to Stop and a line moves along the lane. Hearing a part doesn't choose it. */
export const ChooseListen: Story = {
  render: screen(FRESH_BAND, fresh()),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const { canvas, radios } = await picker(canvasElement)
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Listen to the bass on its own' }),
    )
    await waitFor(() =>
      expect(requests).toEqual([{ kind: 'stem', artefactId: expect.any(String), stemId: 'bass' }]),
    )
    await expect(await canvas.findByRole('button', { name: 'Stop the bass' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(radios[0]).toBeChecked()
    await userEvent.click(canvas.getByRole('button', { name: 'Stop the bass' }))
    await expect(
      await canvas.findByRole('button', { name: 'Listen to the bass on its own' }),
    ).toHaveAttribute('aria-pressed', 'false')
  },
}

/** Another part is chosen with the arrow keys and Enter starts it: the practice screen opens on
 * the bass, with the part in the bar to switch, and the song is saved on it. */
export const ChooseThenPractice: Story = {
  render: screen(FRESH_BAND, fresh()),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const { canvas, radios } = await picker(canvasElement)
    radios[0]?.focus()
    await userEvent.keyboard('{ArrowDown}')
    await expect(radios[1]).toBeChecked()
    await expect(canvas.getByRole('button', { name: 'Practise bass' })).toBeVisible()
    await userEvent.keyboard('{Enter}')
    await playable(canvasElement)
    await expect(canvas.queryByRole('radiogroup', { name: 'Choose your part' })).toBeNull()
    await appears(await canvas.findByRole('button', { name: 'Part: Bass' }))
    if (!cache) throw new Error('no cache')
    const saved = cache.getQueryData(orpc.songs.get.queryKey({ input: { id: SONG_ID } }))
    await expect(saved?.instrument).toBe('bass')
  },
}

// The library's way in: the address asks for the part, and the screen reads the address.
const fromLibrary = (kinds: Kind[], patch: Patch) =>
  function Render() {
    return (
      <AppStory
        path={`/songs/${SONG_ID}/practice?ask=part`}
        seed={(client) => {
          requests = []
          cache = client
          seed(kinds, patch)(client)
        }}
        pages={({ search }) => (
          <>
            <output data-testid="address" className="sr-only">
              {JSON.stringify(search)}
            </output>
            <PracticePage songId={SONG_ID} search={search as PracticeSearch} fetchAudio={audio} />
          </>
        )}
      />
    )
  }
const LEFT = {
  position_s: 8,
  speed_pct: 80,
  view: 'chords_only' as const,
  parts: { guitar: { view: 'chords_only' as const } },
}
const savedSongNow = () => cache?.getQueryData(orpc.songs.get.queryKey({ input: { id: SONG_ID } }))

/** A song practised before asks again when it is opened from the library, with the part it was
 * left on chosen. Another part opens at the place and speed the song was left at, on its own view,
 * and the question leaves the address, so a reload doesn't ask. */
export const ChooseAgain: Story = {
  render: fromLibrary(FRESH_BAND, { ...band(), saved: LEFT }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const { canvas, radios } = await picker(canvasElement)
    await expect(radios[0]).toBeChecked()
    await noPractice(canvasElement)
    await userEvent.click(radios[1] as HTMLElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Practise bass' }))
    await playable(canvasElement)
    await appears(await canvas.findByRole('button', { name: 'Part: Bass' }))
    await waitFor(() => expect(canvas.getByTestId('address')).toHaveTextContent('{}'))
    await expect(canvas.queryByRole('radiogroup', { name: 'Choose your part' })).toBeNull()
    await expect(savedSongNow()).toMatchObject({
      instrument: 'bass',
      player_state: { position_s: 8, speed_pct: 80, parts: LEFT.parts },
    })
    await expect(savedSongNow()?.player_state.view).toBeUndefined()
  },
}

/** The same song at its own address (a reload, a bookmark) opens as it was left. */
export const PractisedOpens: Story = {
  render: screen(FRESH_BAND, { ...band(), saved: LEFT }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await expect(canvas.queryByRole('radiogroup', { name: 'Choose your part' })).toBeNull()
  },
}

/** A song with one part is not asked about from the library either, and the question goes. */
export const OnePartFromLibrary: Story = {
  render: fromLibrary(ALL, { saved: LEFT, songLevel: ONLY_GUITAR }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await waitFor(() => expect(canvas.getByTestId('address')).toHaveTextContent('{}'))
    await expect(canvas.queryByRole('radiogroup', { name: 'Choose your part' })).toBeNull()
  },
}

/** The analysis finishes while the learner watches: the lanes they watched become the parts to
 * choose from, the bar gives way to the question, and nothing is played until they choose. */
export const WaitingThenChoose: Story = {
  render: screen(FOUND, { running: true, songLevel: WRITING, fresh: true }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByRole('heading', { level: 1 }, { timeout: 10_000 })
    await noPractice(canvasElement)
    const guitar = canvasElement.querySelector('[data-slot=lane][data-instrument=guitar]')
    if (!cache) throw new Error('no cache')
    // What the song and its analysis read as once finalize has ended.
    seed(FRESH_BAND, fresh())(cache)
    const { radios } = await picker(canvasElement)
    await expect(radios).toHaveLength(3)
    // The same lane, not a new screen.
    await expect(canvasElement.querySelector('[data-slot=lane][data-instrument=guitar]')).toBe(
      guitar,
    )
    await noPractice(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Practise guitar' }))
    await playable(canvasElement)
    await appears(await canvas.findByRole('button', { name: 'Part: Guitar' }))
    await expect(requests.filter((request) => request.kind === 'stem')).toHaveLength(4)
  },
}

/** Reading the song again fails (a dropped connection): the learner keeps practising. */
export const RereadFails: Story = {
  render: screen(BAND_KINDS, band()),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const key = orpc.songs.get.queryKey({ input: { id: SONG_ID } })
    // No server answers a story, so the read fails.
    await cache?.invalidateQueries({ queryKey: key })
    await waitFor(() => expect(cache?.getQueryState(key)?.status).toBe('error'))
    await expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled()
    await expect(canvas.queryByText(m['practice.load_failed']())).toBeNull()
  },
}

/** A song with one part has nothing to choose: opened for the first time it goes straight to
 * practice. */
export const OnePartOpens: Story = {
  render: screen(ALL, {
    fresh: true,
    songLevel: ONLY_GUITAR,
  }),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await expect(canvas.queryByRole('radiogroup', { name: 'Choose your part' })).toBeNull()
  },
}
