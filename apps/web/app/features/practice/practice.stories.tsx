import type { Analysis } from '@splitune/contracts'
import chords from '@splitune/contracts/fixtures/chords.json'
import summary from '@splitune/contracts/fixtures/summary.json'
import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test'
import type { z } from 'zod'
import { answerLocally, orpc } from '@/lib/api'
import { useDisplay, usePracticeDefaults } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { rgbOf, tokenColour } from '@/ui/fixtures'
import { appears, settles } from '@/ui/story-kit'
import { Toaster } from '@/ui/toast'
import { AppStory } from '../../../.storybook/app.tsx'
import { ME_PLUS } from '../story-fixtures'
import { FixPage, type FixSearch } from './fix-page'
import { GlanceView } from './glance-view'
import { useKeys } from './keys-store'
import { ACTIONS } from './model/keymap'
import { PracticeProvider, type PracticeSearch } from './practice-context'
import { PracticeError, PracticeLoading } from './practice-loading'
import { PracticePage } from './practice-page'
import type { FetchAudio } from './practice-sound'
import { usePracticeUi } from './practice-store'
import {
  ALL,
  ALL_BASS,
  artefactId,
  BASS_LINE,
  CROWDED_BAR,
  coarse,
  DROP_D_NOTES,
  DRUM_NOTES_SWING,
  DRUM_STEMS,
  DRUM_SUMMARY,
  GUITAR_SHIFTS,
  GUITAR_STRUMS,
  type Kind,
  type Patch,
  PIANO_CHORDS,
  PIANO_SUMMARY,
  PIANO_SUMMARY_BELOW_GATE,
  PIANO_WAIT_NOTES,
  SONG_ID,
  type StoryClip,
  seed,
  storyClip,
  storyLadder,
  TWO_STEMS,
  tone,
  touchingDigits,
  VOCAL_LINE,
  VOCAL_LINE_MEASURED,
  VOCAL_PHRASE_COUNT,
  VOCAL_STEMS,
  VOCAL_SUMMARY,
  WAIT_STOPS,
} from './practice-story-data'

// The practice screen (27 §3.7) on the contracts' 8-bar Am–F–C–G fixture: the desktop regions at
// 1200 px (the story runner's default) and at 1440 / 1180 / below 1180 / below 1024 (Main.dc.html),
// the tool dialogs, the progressive states as artefacts land (§3.7.3), failures, follow modes,
// playhead styles, reduced motion, the keymap, the chords-only fallback, Light and Stage, the
// tablet and phone arrangements and every instrument's views. Audio is a generated tone; nothing
// reaches the network.
const VIEWPORTS = {
  desktop1600: {
    name: 'Desktop 1600',
    styles: { width: '1600px', height: '900px' },
    type: 'desktop',
  },
  desktop1440: {
    name: 'Desktop 1440',
    styles: { width: '1440px', height: '900px' },
    type: 'desktop',
  },
  desktop1280: {
    name: 'Desktop 1280',
    styles: { width: '1280px', height: '720px' },
    type: 'desktop',
  },
  desktop1180: {
    name: 'Desktop 1180',
    styles: { width: '1180px', height: '820px' },
    type: 'desktop',
  },
  desktop1100: {
    name: 'Desktop 1100',
    styles: { width: '1100px', height: '820px' },
    type: 'desktop',
  },
  desktop1000: {
    name: 'Desktop 1000',
    styles: { width: '1000px', height: '760px' },
    type: 'desktop',
  },
  tablet768: {
    name: 'Tablet 768',
    styles: { width: '768px', height: '1024px' },
    type: 'tablet',
  },
  phone375: {
    name: 'Phone 375',
    styles: { width: '375px', height: '812px' },
    type: 'mobile',
  },
}
const meta = {
  title: 'Screens/Practice',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

// Practice at its address; what opens the Fix page (a chord tapped, E) moves the story's router to
// `/edit`, where the Fix page is, as the app's routes do (12 §4).
const screen =
  (kinds: Kind[], patch: Patch = {}, search: PracticeSearch = {}) =>
  () => (
    <AppStory
      path={`/songs/${SONG_ID}/practice`}
      seed={seed(kinds, patch)}
      pages={({ pathname, search: fix }) =>
        pathname.endsWith('/edit') ? (
          <FixPage songId={SONG_ID} search={fix as FixSearch} fetchAudio={tone} />
        ) : (
          <PracticePage songId={SONG_ID} search={search} fetchAudio={tone} />
        )
      }
    />
  )

const playable = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  // Hidden too: a dialog opened from the address hides the screen behind it from roles.
  await waitFor(
    () => expect(canvas.getByRole('button', { name: 'Play', hidden: true })).toBeEnabled(),
    { timeout: 20_000 },
  )
  return canvas
}

/** The transport's Loop says the loop's bars as its value ("Loop: Bars 5–6"); Off when none. It
 * is found in the document: behind an open dialog the screen is hidden from roles. */
const loopIsOn = async (canvasElement: HTMLElement) => {
  const transport = within(canvasElement).queryByRole('toolbar', { name: 'Playback' })
  const loop = await waitFor(
    () => {
      const found = (transport ?? canvasElement).querySelector<HTMLElement>(
        '[data-slot=transport-tools] [data-slot=transport-button]',
      )
      expect(found).toHaveAccessibleName(/^Loop: (Bars? )?\d/)
      return found as HTMLElement
    },
    { timeout: 10_000 },
  )
  await expect(loop).toHaveAttribute('data-active')
  return loop
}

// A chord every half bar from 12 names (like the "Stitch Up" example): more chips than fit.
const NAMES = [
  'E:min7',
  'A:7',
  'D:maj7',
  'B:hdim7',
  'G:sus4',
  'C:maj7',
  'F#:min7',
  'Bb:maj',
  'Eb:dim',
  'Ab:aug',
  'Db:maj7',
  'C:min7',
]
const MANY_CHORDS = {
  ...chords,
  segments: Array.from({ length: 16 }, (_, i) => {
    const label = NAMES[i % NAMES.length] as string
    const confidence = [0.92, 0.7, 0.2][i % 3] as number
    return {
      id: `c${String(i).padStart(4, '0')}`,
      confidence,
      confidence_raw: confidence,
      t0: 0.5 + i * 1.2,
      t1: 0.5 + (i + 1) * 1.2,
      label,
      top_k: [{ label, prob: confidence }],
      beat_aligned: true,
    }
  }),
}

// A phone held upright (26 §7): the story runner has no touch, so the feature queries answer as a
// 375 px phone would, at that viewport.
const phone = () => coarse({ '(max-width: 640px)': true, '(orientation: landscape)': false })
const PHONE_375 = { viewport: { value: 'phone375', isRotated: false } }
const TABLET_768 = { viewport: { value: 'tablet768', isRotated: false } }

/** The transport's Mix button: named "Mix", with the mix in play as its value (brief §3). */
const MIXED = /^Mix/
const toolsButton = (canvas: {
  getByRole: (role: 'toolbar', o: { name: string; hidden: boolean }) => HTMLElement
}) =>
  canvas
    .getByRole('toolbar', { name: 'Playback', hidden: true })
    .querySelector('[aria-keyshortcuts=X]') as HTMLElement

/** What a canvas view has drawn. */
const pixelsOf = (canvas: HTMLCanvasElement) =>
  (canvas.getContext('2d') as CanvasRenderingContext2D).getImageData(
    0,
    0,
    canvas.width,
    canvas.height,
  )

/** How many of the canvas's pixel columns differ between two drawings. */
const changedColumns = (a: ImageData, b: ImageData) => {
  if (a.data.length !== b.data.length) return b.width
  const from = new Uint32Array(a.data.buffer)
  const to = new Uint32Array(b.data.buffer)
  const columns = new Set<number>()
  for (let i = 0; i < to.length; i++) if (from[i] !== to[i]) columns.add(i % b.width)
  return columns.size
}

/** The canvas once it has drawn and two looks 200 ms apart are the same. */
const standsStill = async (canvas: HTMLCanvasElement) => {
  let last = pixelsOf(canvas)
  for (let look = 0; look < 40; look++) {
    await new Promise((resolve) => setTimeout(resolve, 200))
    const now = pixelsOf(canvas)
    if (now.data.some((value) => value !== 0) && changedColumns(last, now) === 0) return now
    last = now
  }
  throw new Error('the canvas never stood still')
}

/** The loop's bars are shaded on a canvas view, once the clock has stepped to where they show:
 * nothing else there is painted in the loop's fill. */
const loopIsShaded = async (canvas: HTMLCanvasElement) => {
  const [r, g, b] = rgbOf(tokenColour('--score-loop-fill', canvas))
  const shaded = () => {
    const { data } = pixelsOf(canvas)
    let count = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === r && data[i + 1] === g && data[i + 2] === b && data[i + 3] === 255) count++
    }
    return count / (data.length / 4)
  }
  ;(canvas.ownerDocument.activeElement as HTMLElement | null)?.blur()
  for (let bar = 0; bar < 4 && shaded() < 0.1; bar++) {
    await userEvent.keyboard('{ArrowRight}')
    await standsStill(canvas)
  }
  await expect(shaded()).toBeGreaterThanOrEqual(0.1)
}

/** Whether a control has a fill, measured against a quiet control beside it that has none: Play
 * is the screen's one filled control (26 §1.2). */
const isFilled = (control: HTMLElement, quiet: HTMLElement) =>
  getComputedStyle(control).backgroundColor !== getComputedStyle(quiet).backgroundColor

/** The speed readout's printed number (its name says the speed at once; the number counts). */
const shownSpeed = (readout: HTMLElement) =>
  readout.querySelector('[aria-hidden] > span') as HTMLElement

/** The Fix page's question, under the music and never over it (27 §3.8, WCAG 2.4.11). */
const fixPage = async (canvasElement: HTMLElement) => {
  const panel = await waitFor(
    () => {
      const found = canvasElement.querySelector<HTMLElement>('[data-slot=fix-panel]')
      if (!found) throw new Error('no question yet')
      return found
    },
    { timeout: 10_000 },
  )
  await waitFor(() => expect(panel).toBeVisible())
  const music = panel.previousElementSibling as HTMLElement
  await waitFor(() =>
    expect(music.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      panel.getBoundingClientRect().top + 1,
    ),
  )
  return within(panel)
}

/** The Loop or Mix dialog (12 §1.1): a layer of its own, found in the document, once its body is
 * there. */
const toolDialog = async (canvasElement: HTMLElement, name: 'Loop' | 'Mix') => {
  const dialog = (await within(canvasElement.ownerDocument.body).findByRole(
    'dialog',
    { name },
    { timeout: 15_000 },
  )) as HTMLElement
  await waitFor(() => expect(dialog).toBeVisible())
  await within(dialog).findByRole('group', { name: m['practice.listen']() }, { timeout: 15_000 })
  await settles(dialog)
  return dialog
}

const summaryOf = (dialog: HTMLElement) =>
  dialog.querySelector('[data-slot=tool-summary]')?.textContent ?? ''

/** Aa opens Display as its popover beside the music (12 §1.1). */
const displayTab = async (canvasElement: HTMLElement) => {
  const canvas = await playable(canvasElement)
  await userEvent.click(await canvas.findByRole('button', { name: 'Display and reading' }))
  const popup = await within(canvasElement.ownerDocument.body).findByRole(
    'dialog',
    { name: m['nav.display_reading']() },
    { timeout: 10_000 },
  )
  await waitFor(() => expect(popup).toBeVisible())
  return within(popup)
}

/** The unsure chip in the top bar ("? 6 unsure"; none with nothing flagged). */
const legendChip = (canvasElement: HTMLElement) =>
  canvasElement.querySelector('[data-slot=confidence-legend-chip]') as HTMLElement

/** The transport keeps every control whole: side by side, inside its own edge and the viewport,
 * and at least 44 px each way. */
const transportWhole = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  const view = canvasElement.ownerDocument.defaultView as Window
  const transport = canvas.getByRole('toolbar', { name: 'Playback' })
  await expect(transport.scrollWidth).toBeLessThanOrEqual(transport.clientWidth)
  const edge = transport.getBoundingClientRect()
  const controls = [...transport.querySelectorAll<HTMLElement>('button, [role=slider]')]
    .filter((control) => control.offsetParent !== null)
    .map((control) => ({
      name: control.getAttribute('aria-label') ?? control.textContent ?? '',
      box: control.getBoundingClientRect(),
    }))
  await expect(controls.length).toBeGreaterThan(4)
  for (const { name, box } of controls) {
    await expect(Math.round(box.width), name).toBeGreaterThanOrEqual(44)
    await expect(Math.round(box.height), name).toBeGreaterThanOrEqual(44)
    await expect(box.left, name).toBeGreaterThanOrEqual(edge.left - 0.5)
    await expect(box.right, name).toBeLessThanOrEqual(Math.min(edge.right, view.innerWidth) + 0.5)
  }
  for (const [i, a] of controls.entries()) {
    for (const b of controls.slice(i + 1)) {
      const overlap =
        Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 1 &&
        Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 1
      await expect(overlap, `${a.name} / ${b.name}`).toBe(false)
    }
  }
}

/**
 * The music leads (26 §1.2, s47 direction §2): the notation takes at least `share` of the
 * viewport's height, and the transport keeps every control whole, side by side, inside its own
 * edge and the viewport, and at least 44 px each way.
 */
const layoutHolds = async (canvasElement: HTMLElement, share: number | null, bars: number) => {
  const canvas = await playable(canvasElement)
  const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
  await appears(tab)
  const view = canvasElement.ownerDocument.defaultView as Window
  if (share !== null) {
    const notation = canvasElement.querySelector('[data-slot=notation]') as HTMLElement
    await waitFor(() =>
      expect(notation.getBoundingClientRect().height / view.innerHeight).toBeGreaterThanOrEqual(
        share,
      ),
    )
  }
  // As many bars a system as fit legibly: each is wide enough that rests and digits stay apart.
  // alphaTab draws the systems after the tab region shows, which takes seconds under a full run.
  await waitFor(
    () => {
      const targets = [...tab.querySelectorAll<HTMLElement>('[data-slot=bar-target]')].map(
        (target) => target.getBoundingClientRect(),
      )
      const first = targets.filter((box) => Math.abs(box.top - (targets[0]?.top ?? 0)) < 1)
      expect(first).toHaveLength(bars)
      for (const box of first) expect(box.width).toBeGreaterThanOrEqual(240)
    },
    { timeout: 10_000 },
  )
  await transportWhole(canvasElement)
}

/** A ready song at 1440 × 900: the notation takes at least 70 % of the height; the transport
 * fits, every control at least 44 px. */
export const LayoutDesktop: Story = {
  render: screen(ALL, {}, { loop: '5-6' }),
  globals: { viewport: { value: 'desktop1440' } },
  play: ({ canvasElement }) => layoutHolds(canvasElement, 0.7, 4),
}

export const LayoutDesktopDaylight: Story = {
  render: screen(ALL, {}, { loop: '5-6' }),
  globals: { appearance: 'light', viewport: { value: 'desktop1440' } },
  play: ({ canvasElement }) => layoutHolds(canvasElement, 0.7, 4),
}

/** 1280 px, the narrowest row where Play is centred: with a loop, its range stands alone and the
 * helpers keep their width, so speed never slides under Play (the onboarding run's axe failure). */
const wholeAt1280 = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const canvas = await playable(canvasElement)
  await appears(await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 }))
  await transportWhole(canvasElement)
}

export const LayoutDesktop1280: Story = {
  render: screen(ALL, {}, { loop: '5-6' }),
  globals: { viewport: { value: 'desktop1280' } },
  play: wholeAt1280,
}

/** A ready song on a 375 × 812 phone: the tab at one bar a line takes at least 55 % of the
 * height; the status row and two transport rows fit with nothing overlapping. */
export const LayoutPhone: Story = {
  beforeEach: phone,
  render: screen(ALL, {}, { loop: '5-6' }),
  globals: { ...PHONE_375 },
  play: ({ canvasElement }) => layoutHolds(canvasElement, 0.55, 1),
}

/** A bar of 22 notes on a 375 px phone (26 §6.3): no row holds it even at the smallest digits, so
 * the tab is one line at the reading size that scrolls sideways. Every note is drawn and no fret
 * digit runs into its neighbour. */
export const CrowdedBarPhone: Story = {
  beforeEach: phone,
  render: screen(ALL, { notes: CROWDED_BAR }),
  globals: { ...PHONE_375 },
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    await waitFor(() => expect(tab).toHaveAttribute('data-line'), { timeout: 10_000 })
    await waitFor(() => expect(tab.scrollWidth).toBeGreaterThan(tab.clientWidth))
    const bar = await waitFor(() => {
      const target = tab.querySelector<HTMLElement>('[data-slot=bar-target][data-bar="3"]')
      expect(target).not.toBeNull()
      return target as HTMLElement
    })
    bar.scrollIntoView({ inline: 'start' })
    await waitFor(() => expect(tab.querySelectorAll('text').length).toBeGreaterThan(22))
    await expect(touchingDigits(tab)).toEqual([])
  },
}

/** An upright 768 px tablet: two bars a line, and the stacked transport fits with 44 px targets. */
export const LayoutTablet: Story = {
  beforeEach: () => coarse({ '(orientation: landscape)': false }),
  render: screen(ALL, {}, { loop: '5-6' }),
  globals: { ...TABLET_768 },
  play: ({ canvasElement }) => layoutHolds(canvasElement, null, 2),
}

/** Loading (27 §4): the screen's own regions as skeletons (the paper with its staff lines and the
 * transport with the song map and its controls, saying "Loading"), so nothing moves when the song
 * arrives; "Loading your song…" after 1 s. */
export const Loading: Story = {
  render: () => (
    <AppStory path={`/songs/${SONG_ID}/practice`}>
      <PracticeLoading slowText={m['practice.loading']()} />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
    for (const slot of ['loading-map', 'loading-paper', 'loading-transport']) {
      const region = canvasElement.querySelector(`[data-slot=${slot}]`)
      // The deck rises in with the screen.
      await waitFor(() => expect(region).toBeVisible())
    }
    // The deck's skeleton stands where the deck will: flat across the screen's foot, the map over
    // a 72 px row of controls.
    const deck = canvasElement.querySelector('[data-slot=loading-deck]') as HTMLElement
    const transport = canvasElement.querySelector('[data-slot=loading-transport]') as HTMLElement
    const view = canvasElement.ownerDocument.defaultView as Window
    await waitFor(() =>
      expect(Math.round(view.innerHeight - deck.getBoundingClientRect().bottom)).toBe(0),
    )
    await expect(Math.round(deck.getBoundingClientRect().left)).toBe(0)
    await expect(Math.round(transport.getBoundingClientRect().height)).toBe(72)
    await appears(await canvas.findByText('Loading your song…', undefined, { timeout: 3_000 }))
  },
}

/** Loading on a phone: the status row over two rows of controls, as the transport will be. */
export const LoadingPhone: Story = {
  render: () => (
    <AppStory path={`/songs/${SONG_ID}/practice`}>
      <PracticeLoading slowText={m['practice.loading']()} />
    </AppStory>
  ),
  globals: PHONE_375,
  play: async ({ canvasElement }) => {
    const transport = canvasElement.querySelector('[data-slot=loading-transport]') as HTMLElement
    await expect(transport.getBoundingClientRect().height).toBeGreaterThan(100)
    await appears(
      await within(canvasElement).findByText('Loading your song…', undefined, { timeout: 3_000 }),
    )
  },
}

/** The song couldn't be fetched (27 §5.4): what happened, that it is usually the connection,
 * Try again and the way back, inside the focus shell. */
export const LoadFailed: Story = {
  render: () => (
    <AppStory path={`/songs/${SONG_ID}/practice`}>
      <PracticePage songId={SONG_ID} search={{}} fetchAudio={tone} />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const error = await canvas.findByRole('alert', undefined, { timeout: 20_000 })
    await expect(within(error).getByText(m['practice.load_failed']())).toBeVisible()
    await expect(within(error).getByText(m['practice.load_failed_hint']())).toBeVisible()
    await expect(within(error).getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(within(error).getByRole('link', { name: 'Back to the library' })).toBeVisible()
  },
}

export const LoadFailedPhone: Story = {
  ...LoadFailed,
  globals: PHONE_375,
}

/** The song is gone: no Try again (it can't help), the way back to the library. */
export const SongGone: Story = {
  render: () => (
    <AppStory path={`/songs/${SONG_ID}/practice`}>
      <PracticeError
        title={m['error.not_found']()}
        retryLabel={m['common.try_again']()}
        backLabel={m['practice.back_to_library']()}
      />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const error = canvas.getByRole('alert')
    await expect(within(error).queryByRole('button', { name: 'Try again' })).toBeNull()
    await expect(within(error).getByRole('link', { name: 'Back to the library' })).toBeVisible()
  },
}

/** A failed run whose decode stage ends with `code` (the fixture's failure is unsupported_media). */
const failedWith = (code: string) => (client: QueryClient) => {
  seed([], { analysisFailed: true })(client)
  const song = client.getQueryData<{ latest_analysis?: { id: string } | null }>(
    orpc.songs.get.queryKey({ input: { id: SONG_ID } }),
  )
  const key = orpc.analyses.get.queryKey({ input: { id: song?.latest_analysis?.id ?? '' } })
  client.setQueryData(
    key,
    (run: z.infer<typeof Analysis> | undefined) =>
      run && {
        ...run,
        stages: { ...run.stages, decode: { status: 'failed' as const, error_code: code } },
      },
  )
}

/** A failed analysis (27 §3.11): what happened as the title, and below it why and that it used no
 * analysis, in one unboxed message; Try again and the way back. Play stays the screen's one filled
 * control. */
const analysisFailed: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const failure = await canvas.findByRole('alert', undefined, { timeout: 20_000 })
  await expect(within(failure).getByText(m['analysis.failed_title']())).toBeVisible()
  await expect(within(failure).getByText(m['library.didnt_use']())).toBeVisible()
  const retry = within(failure).getByRole('button', { name: m['common.try_again']() })
  await expect(retry).toBeVisible()
  await expect(
    isFilled(retry, within(failure).getByRole('link', { name: 'Back to the library' })),
  ).toBe(false)
  await expect(
    within(failure).getByRole('link', { name: m['practice.back_to_library']() }),
  ).toBeVisible()
  await expect(getComputedStyle(failure).borderTopWidth).toBe('0px')
}

export const AnalysisFailed: Story = {
  render: () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={failedWith('worker_lost')}>
      <PracticePage songId={SONG_ID} search={{}} fetchAudio={tone} />
    </AppStory>
  ),
  play: analysisFailed,
}

/** A file that can't be decoded or isn't a supported format: running it again can't help, so the
 * failure leads with Choose another file, back into Add song's File tab; the title says what
 * happened and the description why, and that it used no analysis. */
const fileUnreadable: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const failure = await canvas.findByRole('alert', undefined, { timeout: 20_000 })
  const title = within(failure).getByText(m['analysis.failed_title']())
  await expect(title).not.toHaveTextContent(m['library.didnt_use']())
  await expect(
    within(failure).getByText(`${m['import.unreadable']()} ${m['library.didnt_use']()}`),
  ).toBeVisible()
  const links = within(failure).getAllByRole('link')
  await expect(links[0]).toHaveAccessibleName(m['import.choose_another']())
  await expect(links[0]).toHaveAttribute('href', '/library?add=file')
  await expect(within(failure).queryByRole('button', { name: m['common.try_again']() })).toBeNull()
  await expect(
    within(failure).getByRole('link', { name: m['practice.back_to_library']() }),
  ).toBeVisible()
}

/** Refused for its length (27 §3.11): the same song would be refused again, so another file is the
 * way on, never "Try again". */
export const AnalysisTooLong: Story = {
  render: () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={failedWith('too_long')}>
      <PracticePage songId={SONG_ID} search={{}} fetchAudio={tone} />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const failure = within(
      await within(canvasElement).findByRole('alert', undefined, { timeout: 20_000 }),
    )
    await expect(failure.getByRole('link', { name: m['import.choose_another']() })).toBeVisible()
    await expect(failure.queryByRole('button', { name: m['common.try_again']() })).toBeNull()
  },
}

/** One stem never arrives (11 §4): the song plays without it, the screen names the part that is
 * missing, and asking again brings it. */
const stemMissing = () => {
  let refused = true
  const fetchAudio: FetchAudio = async (request, signal) => {
    if (refused && request.kind === 'stem' && request.stemId === 'mix_minus_guitar') {
      throw new Error('HTTP 503')
    }
    return tone(request, signal)
  }
  return {
    fetchAudio,
    arrive: () => {
      refused = false
    },
  }
}
let missing = stemMissing()
export const StemMissing: Story = {
  beforeEach: () => {
    missing = stemMissing()
  },
  render: () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={seed(ALL, { stems: TWO_STEMS })}>
      <PracticePage songId={SONG_ID} search={{}} fetchAudio={missing.fetchAudio} />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const line = m['practice.stems_missing']({ parts: m['mixer.backing']() })
    await appears(await canvas.findByText(line))
    await expect(canvas.queryByText(m['practice.audio_failed']())).toBeNull()
    missing.arrive()
    await userEvent.click(canvas.getByRole('button', { name: m['common.try_again']() }))
    await waitFor(() => expect(canvas.queryByText(line)).toBeNull())
    await playable(canvasElement)
  },
}

/** The list of the stems can't be read: the song's own audio plays, and the screen says why there
 * is only one track. */
export const StemsUnlisted: Story = {
  render: () => (
    <AppStory
      path={`/songs/${SONG_ID}/practice`}
      seed={(client) => {
        seed(ALL)(client)
        client.removeQueries({ queryKey: ['artefact-doc', artefactId('stems')] })
      }}
    >
      <PracticePage songId={SONG_ID} search={{}} fetchAudio={tone} />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await appears(await canvas.findByText(m['practice.parts_unlisted']()))
    await expect(canvas.getByRole('button', { name: m['common.try_again']() })).toBeVisible()
  },
}

/** An old song's sections couldn't be found: nothing in the app shows them, so nothing is said,
 * and never that the song could not be analysed. */
export const FallbackWithoutWords: Story = {
  render: screen(ALL, { failedStage: 'sections' }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await expect(canvas.queryByText(m['analysis.failed']())).toBeNull()
    await expect(canvasElement.querySelector('[data-slot=banner]')).toBeNull()
  },
}

export const AnalysisFileUnreadable: Story = {
  render: screen([], { analysisFailed: true }),
  play: fileUnreadable,
}

/** The failure on a phone: the same message in the paper, above the transport. */
const analysisFailedPhone: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const failure = await canvas.findByRole('alert', undefined, { timeout: 20_000 })
  await expect(
    within(failure).getByRole('link', { name: m['import.choose_another']() }),
  ).toBeVisible()
  const transport = canvas.getByRole('toolbar', { name: 'Playback' }).getBoundingClientRect()
  await expect(failure.getBoundingClientRect().bottom).toBeLessThanOrEqual(transport.top)
}

export const AnalysisFailedPhone: Story = {
  beforeEach: phone,
  render: screen([], { analysisFailed: true }),
  globals: { appearance: 'dark', ...PHONE_375 },
  play: analysisFailedPhone,
}

/** Pedal presses that can't act yet still answer in the PedalHud (12 §8): no loop, no stems. */
export const PedalBeforeLoop: Story = {
  render: screen(['beats', 'chords'], { failedStage: 'separate' }),
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    const hud = () => canvasElement.ownerDocument.querySelector('[data-slot=pedal-hud]')
    await userEvent.keyboard('c')
    await waitFor(() => expect(hud()).toHaveTextContent('No loop — tap two bars'))
    await userEvent.keyboard('m')
    await waitFor(() => expect(hud()).toHaveTextContent("Stems aren't ready yet"))
  },
}

/** Stems and chords without notes: the chord strip over the chord sheet, and the mix named on
 * Tools. */
export const Chords: Story = {
  render: screen(['beats', 'stems', 'chords']),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    // The chord sheet's code loads on demand.
    const sheet = await canvas.findByRole('region', { name: 'Chord sheet' }, { timeout: 10_000 })
    // Layers fade in (200 ms, 27 §3.7.3).
    await waitFor(() => expect(sheet).toBeVisible())
    await expect(canvasElement.querySelector('[data-slot=chord-strip]')).toBeVisible()
    await waitFor(() => expect(toolsButton(canvas)).toHaveAccessibleName(MIXED))
  },
}

/** The chord sheet's marks (26 §5): every name in ink; a probable chord has a dotted edge, an
 * unsure one a dashed edge and a "?", named for screen readers; the playing bar has a 2 px ink
 * line under it, and the loop an ink line along its top. Sharps are set as ♯, as on the strip. */
const chordSheetMarks: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = await playable(canvasElement)
  const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
  await userEvent.click(within(view).getByRole('button', { name: 'Chords' }))
  const sheet = await canvas.findByRole('region', { name: 'Chord sheet' }, { timeout: 10_000 })
  await waitFor(() => expect(sheet).toBeVisible())
  const chords = [...sheet.querySelectorAll<HTMLElement>('[data-slot=sheet-chord]')]
  const ink = getComputedStyle(
    chords.find((c) => c.getAttribute('data-confidence') === 'high') as HTMLElement,
  ).color
  const marked = chords.filter((c) => c.getAttribute('data-confidence') !== 'high')
  await expect(marked.length).toBeGreaterThan(0)
  for (const element of marked) {
    const low = element.getAttribute('data-confidence') === 'low'
    await expect(getComputedStyle(element).borderTopStyle).toBe(low ? 'dashed' : 'dotted')
    if (low) await expect(element).toHaveTextContent(/\?, Unsure$/)
    // The name stays ink: the edge carries the confidence, never the hue.
    await expect(getComputedStyle(element).color).toBe(ink)
  }
  await expect(sheet).toHaveTextContent(/F♯m/)
  await expect(sheet).not.toHaveTextContent(/F#/)
  const looped = sheet.querySelector<HTMLElement>('[data-slot=bar-target][aria-pressed=true]')
  await expect(looped && getComputedStyle(looped).borderTopWidth).toBe('2px')
}

export const ChordSheetMarks: Story = {
  render: screen(ALL, { chords: MANY_CHORDS }, { loop: '3-4' }),
  play: chordSheetMarks,
}

/** Separation failed (27 §3.7.3): one plain line says what's ready, with Try again (a re-run, which
 * uses no allowance), and no allowance jargon. */
export const StemsUnavailable: Story = {
  render: screen(['beats', 'chords'], { failedStage: 'separate' }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const line = await canvas.findByText(m['practice.stems_unavailable']())
    // The banner fades in (200 ms, 27 §3.7.3): WebKit finds the line before it can be seen.
    await waitFor(() => expect(line).toBeVisible())
    await expect(canvas.queryByText(/didn't use an analysis/)).toBeNull()
    const banner = line.closest('[data-slot=banner]') as HTMLElement
    await expect(
      within(banner).getByRole('button', { name: m['common.try_again']() }),
    ).toBeVisible()
  },
}

/** Master volume (this device) in the bar (12 §7): the fader by keyboard, wheel and press, the
 * speaker mutes, and unmuting goes back to the level before. */
const volume: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = await playable(canvasElement)
  const fader = await canvas.findByRole('slider', { name: 'Volume' }, { timeout: 10_000 })
  const row = fader.closest('[data-slot=volume-row]') as HTMLElement
  fader.focus()
  await userEvent.keyboard('{PageDown}')
  await expect(fader).toHaveAttribute('aria-valuenow', '90')
  const mute = within(row).getByRole('button', { name: 'Mute' })
  await userEvent.click(mute)
  await expect(mute).toHaveAttribute('aria-pressed', 'true')
  await expect(fader).toHaveAttribute('aria-valuenow', '0')
  // Muted, the fill is gone: the knob sits on the track's start (slider.tsx).
  await expect(row.querySelector<HTMLElement>('[data-slot=slider-range]')?.offsetWidth).toBe(0)
  await userEvent.click(mute)
  await expect(fader).toHaveAttribute('aria-valuenow', '90')

  // The wheel steps by 5, and the page doesn't scroll under it.
  const wheel = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })
  row.dispatchEvent(wheel)
  await expect(wheel.defaultPrevented).toBe(true)
  await waitFor(() => expect(fader).toHaveAttribute('aria-valuenow', '85'))

  // Dragged down to silence, it comes back at the level before the drag, and the fader keeps no
  // focus, so Space is Play again.
  const track = row.querySelector('[data-slot=slider-track]') as HTMLElement
  const box = track.getBoundingClientRect()
  const at = { clientX: box.left, clientY: box.top + box.height / 2 }
  const half = { ...at, clientX: box.left + box.width / 2 }
  // One held drag: userEvent forgets the button between calls.
  await fireEvent.pointerDown(track, { ...half, button: 0, buttons: 1 })
  await waitFor(() => expect(fader).toHaveAttribute('aria-valuenow', '50'))
  await fireEvent.pointerMove(track, { ...at, buttons: 1 })
  await fireEvent.pointerUp(track, at)
  await waitFor(() => expect(fader).toHaveAttribute('aria-valuenow', '0'))
  await waitFor(() => expect(row.contains(row.ownerDocument.activeElement)).toBe(false))
  await userEvent.click(mute)
  await expect(fader).toHaveAttribute('aria-valuenow', '85')

  // The level is stored per device: leave the next story at full volume.
  fader.focus()
  await userEvent.keyboard('{End}')
  await expect(fader).toHaveAttribute('aria-valuenow', '100')
}

export const Volume: Story = {
  render: screen(ALL),
  globals: { viewport: { value: 'desktop1440' } },
  play: volume,
}
/** A loop on bars 5–6 from the URL (`?loop=5-6`): the wash beneath the looped bars, the bracket
 * with its badge on the score, the band on the song map, the loop pill. */
const loopActive: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = await playable(canvasElement)
  await loopIsOn(canvasElement)
  await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
  // The bracket comes after alphaTab's layout, which once took longer than waitFor's 1 s default
  // on CI (Chromium, 2026-12-07).
  await waitFor(
    () => expect(canvasElement.querySelectorAll('[data-slot=loop-bracket]')).toHaveLength(1),
    { timeout: 10_000 },
  )
  await expect(canvasElement.querySelector('[data-slot=loop-badge]')).toHaveTextContent(
    'Loop · bars 5–6',
  )
  const shade = canvasElement.querySelector<HTMLElement>('[data-slot=loop-shade]')
  await expect(shade && getComputedStyle(shade).borderTopWidth).toBe('0px')
}

export const LoopActive: Story = { render: screen(ALL, {}, { loop: '5-6' }), play: loopActive }

/** The transport's Loop opens the Loop dialog (it is the one loop control on the transport); with
 * no loop the dialog offers 1, 2, 4 and 8 bars from the bar that is playing, as the number keys
 * do. 2 makes bars 1–2 the loop and turns it on. */
const loopFromHere: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = await playable(canvasElement)
  const dock = within(canvas.getByRole('toolbar', { name: 'Playback' }))
  await expect(canvasElement.querySelector('[data-slot=loop-lengths]')).toBeNull()
  await expect(canvasElement.querySelector('[data-slot=loop-range]')).toBeNull()
  const loop = dock.getByRole('button', { name: 'Loop: Off' })
  await atLeast(loop, 48)
  await userEvent.click(loop)
  const dialog = await toolDialog(canvasElement, 'Loop')
  const lengths = within(
    await within(dialog).findByRole('group', { name: m['practice.loop_new']() }),
  )
  await userEvent.click(lengths.getByRole('button', { name: '2 bars' }))
  await waitFor(() => expect(summaryOf(dialog)).toMatch(/^Bars 1–2 · 2 bars/))
  await userEvent.click(within(dialog).getByRole('button', { name: m['practice.tool_done']() }))
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
  await loopIsOn(canvasElement)
}

export const LoopFromHere: Story = {
  render: screen(ALL),
  globals: { viewport: { value: 'desktop1600' } },
  play: loopFromHere,
}

/** The deck says where the song is on both sides of the map, at once: bar and beat of the bar
 * count on the left, the time of the song's length on the right. Neither is a control. */
export const DeckReadouts: Story = {
  render: screen(ALL),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    const deck = canvasElement.querySelector('[data-slot=deck]') as HTMLElement
    const bars = deck.querySelector('[data-slot=position]') as HTMLElement
    const time = deck.querySelector('[data-slot=position-time]') as HTMLElement
    const map = deck.querySelector('section') as HTMLElement
    // "Bar 1", the beat pips, "of 8": words and shape, not "1.1 / 8" (brief §3).
    await waitFor(() => expect(bars).toHaveTextContent(/of \d+$/))
    await waitFor(() => expect(time).toHaveTextContent(/0:00\s*\/ \d:\d\d/))
    await expect(bars.closest('button')).toBeNull()
    await expect(time.closest('button')).toBeNull()
    await expect(bars.getBoundingClientRect().right).toBeLessThanOrEqual(
      map.getBoundingClientRect().left,
    )
    await expect(time.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      map.getBoundingClientRect().right,
    )
    // A flat bar edge to edge under one hairline, no island (brief §3), the transport inside it.
    const view = canvasElement.ownerDocument.defaultView as Window
    const box = deck.getBoundingClientRect()
    await expect(Math.round(box.left)).toBe(0)
    await expect(Math.round(view.innerWidth - box.right)).toBe(0)
    await expect(Math.round(view.innerHeight - box.bottom)).toBe(0)
    await expect(getComputedStyle(deck).borderTopWidth).toBe('1px')
    await expect(deck).toContainElement(within(canvasElement).getByRole('toolbar'))
  },
}

/** Playing untouched, the chrome steps back so the music is what is seen: after a moment the top
 * bar and the deck's helpers leave the screen (never Play, the loop or the speed), and any
 * movement of the pointer, a key or a touch brings them straight back. Paused, nothing leaves. */
export const QuietWhilePlaying: Story = {
  render: screen(ALL),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const shell = canvasElement.querySelector('[data-slot=focus-shell]') as HTMLElement
    const receding = Array.from(canvasElement.querySelectorAll<HTMLElement>('[data-recede]'))
    await expect(receding.length).toBeGreaterThanOrEqual(2)
    await expect(shell).not.toHaveAttribute('data-quiet')
    await userEvent.click(canvas.getByRole('button', { name: 'Play' }))
    const pause = await canvas.findByRole('button', { name: 'Pause' })
    // The pointer leaves the screen, as a hand goes back to the instrument.
    await userEvent.unhover(pause)
    await waitFor(() => expect(shell).toHaveAttribute('data-quiet'), { timeout: 6_000 })
    // What has left is gone, not dimmed: a half-seen label would be under 4.5:1. Only a part under
    // the real pointer stays whole (styles.css), and Chromium on Linux (CI) starts with its pointer
    // at 0,0, over the top bar; no story event moves it.
    for (const part of receding) {
      await waitFor(
        () =>
          expect(Number(getComputedStyle(part).opacity), part.outerHTML.slice(0, 80)).toBe(
            part.matches(':hover') ? 1 : 0,
          ),
        { timeout: 4_000 },
      )
      await expect(part).not.toContainElement(pause)
    }
    await expect(receding.some((part) => getComputedStyle(part).opacity === '0')).toBe(true)
    await expect(Number(getComputedStyle(pause).opacity)).toBe(1)
    // Any sign of the player wakes it.
    await userEvent.keyboard('{Shift}')
    await waitFor(() => expect(shell).not.toHaveAttribute('data-quiet'))
    for (const part of receding) {
      await waitFor(() => expect(Number(getComputedStyle(part).opacity)).toBe(1))
    }
    await userEvent.click(pause)
    await canvas.findByRole('button', { name: 'Play' })
    await expect(shell).not.toHaveAttribute('data-quiet')
  },
}

/** No tool is open by default, so the music has the room; Mix opens its dialog over the music,
 * which keeps its size behind it, and the learner plays and pauses from the dialog's foot
 * without closing it (12 §1.1). Done gives the screen back. */
const mixOverMusic: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = await playable(canvasElement)
  const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
  const width = tab.getBoundingClientRect().width
  await expect(within(canvasElement.ownerDocument.body).queryByRole('dialog')).toBeNull()
  // The button names the mix in play, and reads as open behind its dialog.
  await waitFor(() => expect(toolsButton(canvas)).toHaveAccessibleName(MIXED))
  await userEvent.click(toolsButton(canvas))
  const dialog = await toolDialog(canvasElement, 'Mix')
  await expect(toolsButton(canvas)).toHaveAttribute('data-active')
  await expect(Math.abs(tab.getBoundingClientRect().width - width)).toBeLessThanOrEqual(1)
  const listen = within(within(dialog).getByRole('group', { name: m['practice.listen']() }))
  await userEvent.click(listen.getByRole('button', { name: 'Play' }))
  await userEvent.click(await listen.findByRole('button', { name: 'Pause' }))
  await listen.findByRole('button', { name: 'Play' })
  await expect(dialog).toBeVisible()
  await userEvent.click(within(dialog).getByRole('button', { name: m['practice.tool_done']() }))
  await waitFor(() => expect(dialog).not.toBeInTheDocument())
}

export const LoopActive1180: Story = {
  render: screen(ALL, {}, { loop: '5-6' }),
  globals: { viewport: { value: 'desktop1180' } },
  play: async (context) => {
    await loopActive(context)
    await mixOverMusic(context)
  },
}

/** At 1000 px the tab still runs edge to edge with no strip over it: it prints its chord names
 * over the staff; below 1024 px the level is in the Aa popover (12 §1.1; the key row is gone). */
export const TabEdgeToEdge: Story = {
  render: screen(ALL),
  globals: { viewport: { value: 'desktop1000' } },
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    await waitFor(() => expect(tab).toBeVisible())
    await expect(canvasElement.querySelector('[data-slot=chord-strip]')).toBeNull()
    await expect(canvasElement.querySelector('[data-slot=key-row]')).toBeNull()
    // Under 1024 px the level is in the Aa popover, which has the marks' key at every width.
    const display = await displayTab(canvasElement)
    await appears(await display.findByRole('group', { name: m['practice.level']() }))
    await expect(display.getByText(/^Auto-transcribed — may contain errors/)).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    const view = canvasElement.ownerDocument.defaultView as Window
    await expect(tab.getBoundingClientRect().width).toBeGreaterThan(view.innerWidth - 40)
  },
}

/** The status bar's Tab / Chords switch: the chord sheet, then back to the tab. */
export const ChordsView: Story = {
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    // The status bar's controls load with the bar.
    const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
    await userEvent.click(within(view).getByRole('button', { name: 'Chords' }))
    const sheet = await canvas.findByRole('region', { name: 'Chord sheet' }, { timeout: 10_000 })
    await waitFor(() => expect(sheet).toBeVisible())
    await expect(canvas.queryByRole('region', { name: 'Tab' })).toBeNull()
    await userEvent.click(within(view).getByRole('button', { name: 'Tab' }))
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    // Layers fade in (200 ms, 27 §3.7.3).
    await waitFor(() => expect(tab).toBeVisible())
  },
}

/** A URL import's video: closed by default, a floating player opened from ⋯ that grows, shrinks
 * and closes (27 §3.7.2). */
export const WithVideo: Story = {
  render: screen(ALL, { video: true }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const pane = () => canvasElement.querySelector<HTMLElement>('[data-slot=video-pane]')
    await expect(pane()).toBeNull()
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await canvas.findByRole('button', { name: 'More' }))
    await userEvent.click(await body.findByRole('button', { name: 'Video' }, { timeout: 10_000 }))
    await userEvent.keyboard('{Escape}')
    // The player's code loads on first open.
    await waitFor(() => expect(pane()).toBeVisible(), { timeout: 10_000 })
    const small = pane()?.getBoundingClientRect().width ?? 0
    await userEvent.click(canvas.getByRole('button', { name: 'Larger video' }))
    await waitFor(() => expect(pane()?.getBoundingClientRect().width ?? 0).toBeGreaterThan(small))
    await userEvent.click(canvas.getByRole('button', { name: 'Hide video' }))
    await waitFor(() => expect(pane()).toBeNull())
  },
}

/** Stems removed after 180 days unused: the song's own audio plays, "Re-create stems" (27 §5.6). */
export const StemsExpired: Story = {
  render: screen(ALL, { stemsPurged: true }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await appears(
      await canvas.findByText(
        'The stems for this song were removed after 180 days unused. Your loops and edits are safe.',
      ),
    )
    await expect(canvas.getByRole('button', { name: 'Re-create stems' })).toBeVisible()
  },
}

/** No Screen Wake Lock (24 §3): from the first play, once per device, the "keep screen on" tip. */
export const ScreenMayLock: Story = {
  beforeEach: () => {
    Object.defineProperty(navigator, 'wakeLock', { value: undefined, configurable: true })
    localStorage.removeItem('splitune.screen-tip')
    return () => {
      Reflect.deleteProperty(navigator, 'wakeLock')
    }
  },
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await expect(canvas.queryByText(m['practice.screen_tip']())).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: 'Play' }))
    const tip = await canvas.findByText(m['practice.screen_tip'](), undefined, { timeout: 10_000 })
    await waitFor(() => expect(tip).toBeVisible())
    await userEvent.click(canvas.getByRole('button', { name: 'Pause' }))
    await expect(tip).toBeVisible()
    // Close puts it away for good on this device.
    await userEvent.click(canvas.getByRole('button', { name: 'Close' }))
    await expect(canvas.queryByText(m['practice.screen_tip']())).toBeNull()
    await expect(localStorage.getItem('splitune.screen-tip')).toBe('shown')
  },
}

/** Storage blocked (privacy modes): Close still closes the tip on this page. */
export const ScreenMayLockNoStorage: Story = {
  beforeEach: () => {
    Object.defineProperty(navigator, 'wakeLock', { value: undefined, configurable: true })
    localStorage.removeItem('splitune.screen-tip')
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
    return () => {
      Storage.prototype.setItem = setItem
      Reflect.deleteProperty(navigator, 'wakeLock')
    }
  },
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Play' }))
    await canvas.findByText(m['practice.screen_tip'](), undefined, { timeout: 10_000 })
    await userEvent.click(canvas.getByRole('button', { name: 'Close' }))
    await expect(canvas.queryByText(m['practice.screen_tip']())).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: 'Pause' }))
  },
}

/** Offline with a song whose audio this device never stored (27 §4). */
export const NotSavedOffline: Story = {
  beforeEach: () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    return () => {
      Reflect.deleteProperty(navigator, 'onLine')
    }
  },
  render: () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={seed(ALL)}>
      <PracticePage
        songId={SONG_ID}
        search={{}}
        fetchAudio={() => Promise.reject(new TypeError('Failed to fetch'))}
      />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const notice = await canvas.findByText("This song isn't saved for offline yet.", undefined, {
      timeout: 10_000,
    })
    await waitFor(() => expect(notice).toBeVisible())
  },
}

/** A stored `stage` (26 §2): Dark at no less than Music-stand sizes, × 1.25. */
export const ReadyStage: Story = { render: screen(ALL), globals: { appearance: 'stage' } }

/**
 * At the music stand's reading size fewer bars fit a system, and fewer again beside the docked
 * tools panel. Each count is a new alphaTab layout, and each draws the score: the bar buttons of
 * the layout before stay over an empty pane otherwise, so the drawn systems are what is checked.
 */
export const ReadyAtTheStand: Story = {
  render: screen(ALL),
  globals: { distance: 'stand', viewport: { value: 'desktop1280' } },
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    const drawn = () => tab.querySelectorAll('[data-slot=alphatab-view] svg').length
    const barsInFirstSystem = () => {
      const tops = [...tab.querySelectorAll<HTMLElement>('[data-slot=bar-target]')].map(
        (target) => target.getBoundingClientRect().top,
      )
      return tops.filter((top) => Math.abs(top - (tops[0] ?? 0)) < 1).length
    }
    await waitFor(() => expect(drawn()).toBeGreaterThan(0), { timeout: 10_000 })
    const wide = barsInFirstSystem()
    await userEvent.click(toolsButton(canvas))
    await toolDialog(canvasElement, 'Mix')
    // The dialog lies over the music, which keeps its layout: the systems keep their bars.
    await waitFor(
      () => {
        expect(barsInFirstSystem()).toBe(wide)
        expect(drawn()).toBeGreaterThan(0)
      },
      { timeout: 10_000 },
    )
  },
}

/** Many chords on the Chords view: the strip over the sheet holds the next six, fading out at its
 * end, and clips to its own width. */
export const ManyChords: Story = {
  render: screen(ALL, { chords: MANY_CHORDS }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
    await userEvent.click(within(view).getByRole('button', { name: 'Chords' }))
    const strip = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>('[data-slot=chord-strip]')
      if (!found) throw new Error('no strip yet')
      return found
    })
    const list = await within(strip).findByRole('list', { name: 'Chords' })
    // Six of the song's sixteen, beside the one playing.
    await waitFor(() =>
      expect(list.querySelectorAll('[data-chord]:not([data-chord-now])')).toHaveLength(6),
    )
    await expect(getComputedStyle(list).maskImage).not.toBe('none')
    await expect(getComputedStyle(strip).overflowX).toBe('hidden')
    const win = canvasElement.ownerDocument.defaultView as Window
    await expect(strip.getBoundingClientRect().right).toBeLessThanOrEqual(win.innerWidth)
  },
}

const CHORDS_ONLY = {
  ...summary,
  per_instrument: [
    {
      instrument: 'guitar',
      note_confidence_mean: 0.4,
      fraction_low_conf: 0.6,
      recommended_view: 'chords_only',
      reasons: ['low_confidence'],
    },
  ],
}

/** Choosing Chords after "Show tab anyway" takes it back: the banner returns, and the chords are
 * what the song saves for next time. */
export const ChordsTakesBackShowTab: Story = {
  render: screen(ALL, { summary: CHORDS_ONLY }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await userEvent.click(await canvas.findByRole('button', { name: 'Show tab anyway' }))
    await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
    await userEvent.click(within(view).getByRole('button', { name: 'Chords' }))
    await canvas.findByRole('region', { name: 'Chord sheet' }, { timeout: 10_000 })
    const show = await canvas.findByRole('button', { name: 'Show tab anyway' })
    // Banners fade in (26 §10).
    await waitFor(() => expect(show).toBeVisible())
  },
}

/** Resume (13 §5): the song opens on the Chords the learner chose last time. */
export const ResumeOnChords: Story = {
  render: screen(ALL, { savedView: 'chords_only' }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const sheet = await canvas.findByRole('region', { name: 'Chord sheet' }, { timeout: 10_000 })
    await waitFor(() => expect(sheet).toBeVisible())
    const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
    await expect(within(view).getByRole('button', { name: 'Chords' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  },
}

/** Resume: "Show tab anyway" was saved, so a chords-only song opens on its tab, no banner. */
export const ResumeShowTabAnyway: Story = {
  render: screen(ALL, { summary: CHORDS_ONLY, savedView: 'tab' }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    await waitFor(() => expect(tab).toBeVisible())
    await expect(canvas.queryByRole('button', { name: 'Show tab anyway' })).toBeNull()
  },
}

/** A tab without chords on a phone: no strip over the tab, and the level and capo stay reachable
 * in the Aa popover (12 §1.1; the audit found them unreachable). */
export const TabWithoutChordsPhone: Story = {
  beforeEach: () => coarse({ '(max-height: 640px)': true }),
  render: screen(['beats', 'stems', 'notes.guitar', 'summary']),
  globals: { viewport: { value: 'mobile2', isRotated: true } },
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    await waitFor(() => expect(tab).toBeVisible())
    await expect(canvasElement.querySelector('[data-slot=chord-strip]')).toBeNull()
    const display = await displayTab(canvasElement)
    await appears(await display.findByRole('group', { name: m['practice.level']() }))
  },
}

/** On the Chords view, tap a chord in the strip: the Fix page asks about it (12 §4). */
export const Editor: Story = {
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
    await userEvent.click(within(view).getByRole('button', { name: 'Chords' }))
    const chips = await canvas.findByRole('list', { name: 'Chords' }, { timeout: 10_000 })
    await userEvent.click(within(chips).getAllByRole('button')[0] as HTMLElement)
    const panel = await fixPage(canvasElement)
    await appears(await panel.findByRole('heading', { name: m['fix.q_change_chord']() }))
  },
}

/** On a tablet a chord in the Chords view's strip opens the same Fix page as anywhere else. */
export const EditorTablet: Story = {
  beforeEach: () => coarse(),
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
    await userEvent.click(within(view).getByRole('button', { name: 'Chords' }))
    const strip = await canvas.findByRole('list', { name: 'Chords' }, { timeout: 10_000 })
    await userEvent.click(await within(strip).findByRole('button', { name: /^G/ }))
    const panel = await fixPage(canvasElement)
    await appears(await panel.findByText(/We wrote G in/))
  },
}

/** A phone's Chords view is the glance view, read from the stand: the current chord over the next
 * one a size down, with nothing past its own region (the audit saw it run into the transport). */
export const GlancePhone: Story = {
  beforeEach: phone,
  render: screen(ALL, {}, { view: 'chords', loop: '5-6' }),
  globals: { ...PHONE_375 },
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const glance = await canvas.findByRole('region', { name: 'Current chord' }, { timeout: 10_000 })
    await expect(glance).toBeVisible()
    const now = glance.querySelector('[data-slot=glance-now]') as HTMLElement
    const next = glance.querySelector('[data-slot=glance-next] p:last-child') as HTMLElement | null
    if (next) {
      await expect(Number.parseFloat(getComputedStyle(now).fontSize)).toBeGreaterThan(
        Number.parseFloat(getComputedStyle(next).fontSize),
      )
    }
    await expect(glance.scrollWidth).toBeLessThanOrEqual(glance.clientWidth)
    const box = glance.getBoundingClientRect()
    const transport = canvas.getByRole('toolbar', { name: 'Playback' }).getBoundingClientRect()
    await expect(box.bottom).toBeLessThanOrEqual(transport.top + 1)
    // The tab is two taps away: Part and view, then Tab.
    await userEvent.click(canvas.getByRole('button', { name: /^Part and view: / }))
    const view = await within(canvasElement.ownerDocument.body).findByRole('group', {
      name: 'View',
    })
    await userEvent.click(within(view).getByRole('button', { name: 'Tab' }))
    await expect(
      await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 }),
    ).toBeInTheDocument()
  },
}

export const GlancePhoneDaylight: Story = {
  beforeEach: phone,
  render: screen(ALL, {}, { view: 'chords' }),
  globals: { appearance: 'light', ...PHONE_375 },
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await appears(await canvas.findByRole('region', { name: 'Current chord' }, { timeout: 10_000 }))
    await expect(canvas.getByRole('button', { name: 'Loop this bar' })).toBeVisible()
  },
}

/** The glance view alone at the Floor distance (26 §6.3): current and next chord, bar.beat, speed. */
export const Glance: Story = {
  render: () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={seed(ALL)}>
      <PracticeProvider songId={SONG_ID} search={{}} fetchAudio={tone}>
        <div data-density="practice" className="flex h-[40rem] flex-col">
          <GlanceView />
        </div>
      </PracticeProvider>
    </AppStory>
  ),
  globals: { distance: 'floor' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(await canvas.findByRole('region', { name: 'Current chord' }))
  },
}

const PIANO: Patch = { instrument: 'piano', chords: PIANO_CHORDS }
const PIANO_KINDS: Kind[] = ['beats', 'stems', 'chords', 'summary']

const pianoChart = async (canvasElement: HTMLElement) => {
  const canvas = await playable(canvasElement)
  // The chart's code loads on demand.
  const chart = await canvas.findByRole('region', { name: 'Chord chart' }, { timeout: 10_000 })
  // Layers fade in (200 ms, 27 §3.7.3).
  await waitFor(() => expect(chart).toBeVisible())
  return { canvas, chart: within(chart), element: chart }
}

/** Piano (V13): the chord chart, spelled in the song's key (E♭ major, though the model says
 * D#), four bars to a line, each chord once where it changes; the strip's keyboard voicing. */
export const Piano: Story = {
  render: screen(PIANO_KINDS, PIANO),
  // The strip's keyboards show once it's wide enough.
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const { canvas, chart, element } = await pianoChart(canvasElement)
    await expect(chart.getByRole('button', { name: /^Bar 1\s*,\s*No chord$/ })).toBeVisible()
    await expect(
      chart.getByRole('button', { name: /^Bar 3\s*,\s*A♭maj7\s*,\s*B♭7\s*,\s*Unsure$/ }),
    ).toBeVisible()
    // Bar 5 carries bar 4's E♭maj7 on: named for screen readers, only slashes on the paper.
    await expect(chart.getByRole('button', { name: /^Bar 5\s*,\s*E♭maj7$/ })).toBeVisible()
    const written = [
      ...element.querySelectorAll('[data-slot=chart-chord] [data-slot=chord-symbol]'),
    ]
    await expect(written.map((c) => c.textContent)).toEqual([
      'E♭maj7',
      'A♭maj7',
      'B♭7',
      'E♭maj7',
      'A♭m7',
      'Bmaj7',
      'Fm7',
      'A♭',
    ])
    // A late chord ends at its barline rather than being clipped by it.
    for (const chord of element.querySelectorAll('[data-slot=chart-chord]')) {
      const barline = (
        chord.closest('[data-slot=bar-target]') as HTMLElement
      ).getBoundingClientRect()
      await expect(chord.getBoundingClientRect().right).toBeLessThanOrEqual(barline.right)
    }
    await expect(element.querySelectorAll('ol[data-line]')).toHaveLength(2)
    await expect(canvas.getByText(/E♭ major/)).toBeVisible()
    // The strip's keyboards: now (empty under N.C.) and the next chord's voicing (wide strips).
    await appears(await canvas.findByRole('img', { name: 'No chord' }))
    // The strip fills in on its first animation frame.
    await expect(
      await canvas.findByRole('img', {
        name: 'E♭maj7: left hand E♭, right hand G B♭ D',
        hidden: true,
      }),
    ).toBeInTheDocument()
  },
}

/** Piano with a loop on bars 3–4 from the URL: those bars pressed, shaded and railed. */
export const PianoLoop: Story = {
  render: screen(PIANO_KINDS, PIANO, { loop: '3-4' }),
  play: async ({ canvasElement }) => {
    const { chart } = await pianoChart(canvasElement)
    const pressed = chart
      .getAllByRole('button')
      .filter((bar) => bar.getAttribute('aria-pressed') === 'true')
      .map((bar) => bar.getAttribute('data-bar'))
    await expect(pressed).toEqual(['2', '3'])
  },
}

/** Piano options: the level (as played, or simple: triads on the chart), the voicing and the hands. */
export const PianoOptions: Story = {
  render: screen(PIANO_KINDS, PIANO),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await userEvent.click(
      await canvas.findByRole('button', { name: /^Piano options/ }, { timeout: 10_000 }),
    )
    const body = within(canvasElement.ownerDocument.body)
    const popup = await body.findByRole('dialog', { name: 'Piano options' }, { timeout: 10_000 })
    // Piano's levels in its profile's order, simplest first like every instrument's.
    const level = within(popup).getByRole('group', { name: m['practice.level']() })
    await expect(
      within(level)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Simple (triads)', 'As played'])
    await userEvent.click(within(popup).getByRole('button', { name: 'Root position' }))
    await userEvent.click(within(popup).getByRole('button', { name: 'Right' }))
    await expect(
      await canvas.findByRole('img', { name: 'E♭maj7: right hand G B♭ D', hidden: true }),
    ).toBeInTheDocument()
    await userEvent.click(within(popup).getByRole('button', { name: 'Simple (triads)' }))
    await waitFor(() =>
      expect(
        canvas.getByRole('button', { name: /^Piano options: Root position · Simple/ }),
      ).toBeVisible(),
    )
  },
}

const PIANO_NOTES: Patch = { ...PIANO, summary: PIANO_SUMMARY }
const PIANO_NOTES_KINDS: Kind[] = ['beats', 'stems', 'chords', 'notes.piano', 'summary']

const pianoNotes = async (canvasElement: HTMLElement) => {
  const canvas = await playable(canvasElement)
  // The roll's code loads on demand, through the chord chart's chunk.
  const region = await canvas.findByRole('region', { name: 'Notes' }, { timeout: 10_000 })
  await waitFor(() => expect(region).toBeVisible())
  return { canvas, notes: within(region), element: region }
}

/** Piano notes (21 V4): the transcribed notes fall onto a keyboard the width of the roll, hands
 * by lightness and L/R; the status bar's Chart / Notes / Staff switch, Notes by default once the notes
 * pass the quality gate. The view switch, the chord line's now-line and Play share the screen's
 * centre, the chords ahead stand on the beat ruler, and the chart brings its keyboards back. */
export const PianoNotes: Story = {
  render: screen(PIANO_NOTES_KINDS, PIANO_NOTES),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const { canvas, notes, element } = await pianoNotes(canvasElement)
    await appears(await notes.findByRole('img', { name: /^Falling notes/ }))
    const roll = element.querySelector('[data-slot=piano-roll]') as HTMLElement
    const keys = element.querySelector('[data-slot=keyboard-diagram]') as SVGElement
    // Notes land on their keys: the roll and the keyboard share their left edge and width.
    const r = roll.getBoundingClientRect()
    const k = keys.getBoundingClientRect()
    await expect(Math.abs(r.left - k.left)).toBeLessThan(1)
    await expect(Math.abs(r.width - k.width)).toBeLessThan(1)
    await expect(r.height).toBeGreaterThan(k.height)
    await expect(notes.getByRole('img', { name: 'Nothing sounding', hidden: true })).toBeVisible()
    const slot = (name: string) => canvasElement.querySelector(`[data-slot=${name}]`)
    await expect(slot('piano-strip')).toBeNull()

    const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
    await canvas.findByRole('group', { name: m['practice.hands']() }, { timeout: 10_000 })
    const middle = (box: Element | null) => {
      const { left, right } = (box as Element).getBoundingClientRect()
      return (left + right) / 2
    }
    const centre = (canvasElement.ownerDocument.defaultView as Window).innerWidth / 2
    const play = canvas.getByRole('button', { name: 'Play' })
    // The lane's code loads on demand, and the waveform has a now-line of its own.
    const nowLine = await waitFor(
      () => {
        const line = slot('piano-lane')?.querySelector('[data-slot=now-line]')
        expect(line).toBeVisible()
        return line as Element
      },
      { timeout: 10_000 },
    )
    for (const box of [view, nowLine, play])
      await expect(Math.abs(middle(box) - centre)).toBeLessThan(2)
    // Later chords stand further along the ruler, and only the next one is a control.
    // They come a frame after the lane, once it has read the clock and its width.
    const ahead = await waitFor(() => {
      const chords = [...canvasElement.querySelectorAll<HTMLElement>('[data-slot=chord-ahead]')]
      expect(chords.length).toBeGreaterThan(1)
      return chords
    })
    const beats = ahead.map((chord) => Number(chord.getAttribute('data-ahead')))
    await expect(beats).toEqual([...beats].sort((a, b) => a - b))
    await expect(ahead.map((chord) => chord.inert)).toEqual(ahead.map((_, i) => i > 0))
    await expect(canvas.getByText(/Auto-transcribed$/)).toBeVisible()
    const buttons = within(view).getAllByRole('button')
    await expect(buttons.map((b) => b.textContent)).toEqual(['Chart', 'Notes', 'Staff'])
    await expect(within(view).getByRole('button', { name: 'Notes' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await userEvent.click(within(view).getByRole('button', { name: 'Chart' }))
    const chart = await canvas.findByRole('region', { name: 'Chord chart' }, { timeout: 10_000 })
    await waitFor(() => expect(chart).toBeVisible())
    await expect(canvas.queryByRole('region', { name: 'Notes' })).toBeNull()
    await waitFor(
      () =>
        expect(slot('piano-strip')?.querySelector('[data-slot=keyboard-diagram]')).toBeVisible(),
      { timeout: 10_000 },
    )
    await userEvent.click(within(view).getByRole('button', { name: 'Notes' }))
    // It fades in (26 §10).
    const region = await canvas.findByRole('region', { name: 'Notes' }, { timeout: 10_000 })
    await waitFor(() => expect(region).toBeVisible())
  },
}

/** Piano notes without chords: no chord line; the level is in Piano options and the hands stand by
 * themselves (the voicing needs chords). */
export const PianoNotesWithoutChords: Story = {
  // Hands are a device default, which the Piano options story changes.
  beforeEach: () => usePracticeDefaults.getState().update({ pianoHands: 'both' }),
  render: screen(['beats', 'stems', 'notes.piano', 'summary'], PIANO_NOTES),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const { canvas } = await pianoNotes(canvasElement)
    await expect(canvasElement.querySelector('[data-slot=chord-strip]')).not.toBeVisible()
    const hands = await canvas.findByRole('group', { name: m['practice.hands']() })
    await userEvent.click(within(hands).getByRole('button', { name: 'Right' }))
    await waitFor(() => expect(usePracticeDefaults.getState().pianoHands).toBe('right'))
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Piano options: As played' }, { timeout: 10_000 }),
    )
    const body = within(canvasElement.ownerDocument.body)
    const popup = await body.findByRole('dialog', { name: 'Piano options' }, { timeout: 10_000 })
    await expect(within(popup).queryByRole('button', { name: 'Root position' })).toBeNull()
    await expect(within(popup).queryByRole('button', { name: 'Right' })).toBeNull()
    await expect(within(popup).getByRole('button', { name: 'Simple (triads)' })).toBeInTheDocument()
  },
}

// "Simple" on the notes (21 V13): the melody over block chords, so other notes fall than as played
// (not always fewer: sparse comping becomes a steady chord every two beats).
const pianoSimple = async (canvasElement: HTMLElement) => {
  const { canvas, element } = await pianoNotes(canvasElement)
  const played = Number(element.getAttribute('data-notes'))
  await userEvent.click(
    await canvas.findByRole('button', { name: /^Piano options/ }, { timeout: 10_000 }),
  )
  const body = within(canvasElement.ownerDocument.body)
  const popup = await body.findByRole('dialog', { name: 'Piano options' }, { timeout: 10_000 })
  await userEvent.click(within(popup).getByRole('button', { name: 'Simple (triads)' }))
  await waitFor(() => {
    const simple = Number(element.getAttribute('data-notes'))
    expect(simple).toBeGreaterThan(0)
    expect(simple).not.toBe(played)
  })
  await userEvent.keyboard('{Escape}')
  return { canvas, element, played }
}

/** Piano's level on the falling notes: "Simple" keeps the right hand's melody on quarter and half
 * notes over block chords from the chord names; "As played" brings every note back. */
export const PianoNotesSimple: Story = {
  render: screen(PIANO_NOTES_KINDS, PIANO_NOTES),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const { canvas, element, played } = await pianoSimple(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: /^Piano options/ }))
    const body = within(canvasElement.ownerDocument.body)
    const popup = await body.findByRole('dialog', { name: 'Piano options' }, { timeout: 10_000 })
    await userEvent.click(within(popup).getByRole('button', { name: 'As played' }))
    await waitFor(() => expect(Number(element.getAttribute('data-notes'))).toBe(played))
  },
}

// Chromium has no virtual MIDI device to drive, so the
// browser's own `requestMIDIAccess` is replaced.
function storyKeyboard() {
  const input = Object.assign(new EventTarget(), { name: 'Story keys', state: 'connected' })
  const access = Object.assign(new EventTarget(), { inputs: new Map([['story', input]]) })
  const original = Object.getOwnPropertyDescriptor(Navigator.prototype, 'requestMIDIAccess')
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    configurable: true,
    value: async () => access,
  })
  const send = (bytes: number[]) =>
    input.dispatchEvent(Object.assign(new Event('midimessage'), { data: new Uint8Array(bytes) }))
  return {
    press: (pitch: number) => send([0x90, pitch, 80]),
    // A note-on at velocity 0 and a note-off both lift a key: keyboards send either.
    lift: (pitch: number) => send(pitch % 2 === 0 ? [0x80, pitch, 0] : [0x90, pitch, 0]),
    restore: () => {
      delete (navigator as { requestMIDIAccess?: unknown }).requestMIDIAccess
      if (original) Object.defineProperty(Navigator.prototype, 'requestMIDIAccess', original)
    },
  }
}
let keyboard: ReturnType<typeof storyKeyboard> | undefined

const waitStatus = (canvasElement: HTMLElement) =>
  canvasElement.querySelector('[data-slot=wait-status]') as HTMLElement

/** Piano's wait mode (21 V5) on a paid plan, with a MIDI keyboard: "Wait for me" stops the song
 * at each of the part's stops until its keys are held. The scripted player tries wrong keys and a
 * chord short of a key first; none of those moves the song on. Ten stops show the wiring: ten
 * advances, no false one, each key press restarting the song in under 30 ms. The 21 V5 acceptance
 * over 100 is model/wait-mode.test.ts. */
export const PianoWaitMode: Story = {
  beforeEach: () => {
    keyboard = storyKeyboard()
    usePracticeDefaults.getState().update({ pianoHands: 'both', waitAnyOctave: false })
    return () => keyboard?.restore()
  },
  render: screen(PIANO_NOTES_KINDS, { ...PIANO_NOTES, me: ME_PLUS, notes: PIANO_WAIT_NOTES }),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const { canvas } = await pianoNotes(canvasElement)
    const keys = keyboard as NonNullable<typeof keyboard>
    const { waitStats } = await import('./wait-for-me')
    Object.assign(waitStats, { advances: 0, lastMs: 0, maxMs: 0 })
    await userEvent.click(
      await canvas.findByRole('button', { name: 'Wait for me' }, { timeout: 10_000 }),
    )
    const status = waitStatus(canvasElement)
    await waitFor(() => expect(status).toHaveTextContent('Listening to Story keys'))
    // Following the song needs audio that starts without a user gesture: the story runner's
    // Chromium allows it (vitest.config.ts); WebKit does not, and has no Web MIDI to offer anyway.
    const probe = new AudioContext()
    await new Promise((resolve) => setTimeout(resolve, 200))
    const audible = probe.state === 'running'
    await probe.close()
    if (!audible) return
    await userEvent.click(canvas.getByRole('button', { name: 'Play' }))
    const at = () => Number(status.getAttribute('data-next'))
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const stops = WAIT_STOPS.slice(0, 10)
    for (const [index, pitches] of stops.entries()) {
      // The song stops at the next stop and names its keys.
      await waitFor(() => expect(status.getAttribute('data-expected')).toBe(pitches.join(' ')), {
        timeout: 10_000,
        interval: 5,
      })
      await expect(at()).toBe(index)
      // A wrong key, the right keys an octave up, and a chord short of a key: the song stays.
      const wrong = (pitches[0] ?? 0) + 1
      keys.press(wrong)
      keys.lift(wrong)
      for (const pitch of pitches) keys.press(pitch + 12)
      for (const pitch of pitches) keys.lift(pitch + 12)
      for (const pitch of pitches.slice(1)) keys.press(pitch)
      await frame()
      for (const pitch of pitches.slice(1)) keys.lift(pitch)
      await expect(at()).toBe(index)
      // Its own keys: the song goes on.
      for (const pitch of pitches) keys.press(pitch)
      await waitFor(() => expect(at()).toBe(index + 1), { interval: 5 })
      for (const pitch of pitches) keys.lift(pitch)
    }
    await expect(waitStats.advances).toBe(stops.length)
    await expect(waitStats.maxMs).toBeLessThan(30)
    // The measurement, for the run's report (21 V5).
    status.setAttribute('data-slowest-ms', waitStats.maxMs.toFixed(2))
  },
}

/** On Free the button is there, locked: it opens the upgrade sheet. */
export const PianoWaitModeLocked: Story = {
  beforeEach: () => {
    keyboard = storyKeyboard()
    return () => keyboard?.restore()
  },
  render: screen(PIANO_NOTES_KINDS, PIANO_NOTES),
  globals: { appearance: 'light', viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const { canvas } = await pianoNotes(canvasElement)
    await userEvent.click(
      await canvas.findByRole(
        'button',
        { name: 'Wait for me · on Plus and Ultra' },
        { timeout: 10_000 },
      ),
    )
    const body = within(canvasElement.ownerDocument.body)
    const sheet = await body.findByRole('dialog', undefined, { timeout: 10_000 })
    await waitFor(() => expect(sheet).toBeVisible())
  },
}

/** A loop over bars 3–4 shades their stretch of the roll. */
export const PianoNotesLoop: Story = {
  render: screen(PIANO_NOTES_KINDS, PIANO_NOTES, { loop: '3-4' }),
  play: async ({ canvasElement }) => {
    const { element } = await pianoNotes(canvasElement)
    await loopIsShaded(element.querySelector('[data-slot=piano-roll]') as HTMLCanvasElement)
  },
}

/** The view switch: in the status bar, or behind Part and view on a phone (27 §3.7.7). */
const viewSwitch = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  const phoneButton = await waitFor(
    () => {
      const inBar = canvas.queryByRole('group', { name: 'View' })
      if (inBar) return null
      return canvas.getByRole('button', { name: /^Part and view: / })
    },
    { timeout: 10_000 },
  )
  if (!phoneButton) return canvas.getByRole('group', { name: 'View' })
  await userEvent.click(phoneButton)
  return within(canvasElement.ownerDocument.body).findByRole(
    'group',
    { name: 'View' },
    { timeout: 10_000 },
  )
}

const pianoStaff = async (canvasElement: HTMLElement) => {
  const { canvas } = await pianoNotes(canvasElement)
  const view = await viewSwitch(canvasElement)
  await userEvent.click(within(view).getByRole('button', { name: 'Staff' }))
  // The staff's code and alphaTab load on demand.
  const region = await canvas.findByRole('region', { name: 'Staff' }, { timeout: 20_000 })
  await waitFor(() => expect(region).toBeVisible())
  // Bars become buttons once alphaTab has drawn the score.
  await waitFor(() => expect(region.querySelectorAll('[data-slot=bar-target]')).toHaveLength(8), {
    timeout: 20_000,
  })
  return { canvas, view, region }
}

/** Piano's Staff (21 V4): the notes on a grand staff, right hand on the treble and left on the
 * bass, spelled in E♭ under its key signature; bars named with their chords and notes, unsure
 * notes marked as on the tab; the cursor follows the audio clock; Notes goes back to the roll. */
export const PianoStaff: Story = {
  render: screen(PIANO_NOTES_KINDS, PIANO_NOTES),
  play: async ({ canvasElement }) => {
    const { canvas, view, region } = await pianoStaff(canvasElement)
    await expect(within(view).getByRole('button', { name: 'Staff' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    const staff = within(region)
    await expect(
      staff.getByRole('button', { name: 'Bar 1: No chord; notes G4, B♭4, E♭5, D5' }),
    ).toBeVisible()
    await expect(
      staff.getByRole('button', { name: /^Bar 3: A♭maj7, B♭7; notes A♭2, / }),
    ).toBeVisible()
    // The B♭7 half bar is unsure and the G♯m7 one probable: dashed outlines, "?" on the unsure.
    await expect(
      region.querySelectorAll('[data-slot=note-mark][data-confidence=low]'),
    ).toHaveLength(4)
    await expect(
      region.querySelectorAll('[data-slot=note-mark][data-confidence=medium]'),
    ).toHaveLength(4)

    // The cursor follows the audio clock: → twice (to bar 1, then bar 2, 2.9 s) puts it on bar 2's
    // first notes.
    const cursor = region.querySelector('[data-slot=notation-cursor]') as HTMLElement
    const start = cursor.getBoundingClientRect().left
    ;(canvasElement.ownerDocument.activeElement as HTMLElement | null)?.blur()
    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    await waitFor(() => expect(Number(cursor.getAttribute('data-time'))).toBeCloseTo(2.9, 2))
    const bar2 = staff.getByRole('button', { name: /^Bar 2:/ }).getBoundingClientRect()
    const at = cursor.getBoundingClientRect().left
    await expect(at).toBeGreaterThan(start)
    // The cursor's rule is centred on the note (-ml-px), so its box starts a pixel before the bar.
    await expect(at).toBeGreaterThanOrEqual(bar2.left - 1.5)
    await expect(at).toBeLessThan(bar2.left + bar2.width / 2)

    await userEvent.click(within(view).getByRole('button', { name: 'Notes' }))
    const roll = await canvas.findByRole('region', { name: 'Notes' }, { timeout: 10_000 })
    await waitFor(() => expect(roll).toBeVisible())
    await expect(canvas.queryByRole('region', { name: 'Staff' })).toBeNull()
  },
}

/** A loop over bars 3–4: those staff bars pressed, shaded and railed, A and B at its ends. */
export const PianoStaffLoop: Story = {
  render: screen(PIANO_NOTES_KINDS, PIANO_NOTES, { loop: '3-4' }),
  play: async ({ canvasElement }) => {
    const { region } = await pianoStaff(canvasElement)
    const pressed = [...region.querySelectorAll('[data-slot=bar-target][aria-pressed=true]')].map(
      (bar) => bar.getAttribute('data-bar'),
    )
    await expect(pressed).toEqual(['2', '3'])
    await waitFor(() => expect(region.querySelectorAll('[data-slot=loop-bracket]')).toHaveLength(1))
  },
}

/** Below the quality gate: Staff, like Notes, shows the transcription anyway. */
export const PianoStaffBelowGate: Story = {
  render: screen(PIANO_NOTES_KINDS, { ...PIANO, summary: PIANO_SUMMARY_BELOW_GATE }),
  play: async ({ canvasElement }) => {
    const { canvas } = await pianoChart(canvasElement)
    const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
    await userEvent.click(within(view).getByRole('button', { name: 'Staff' }))
    const region = await canvas.findByRole('region', { name: 'Staff' }, { timeout: 20_000 })
    await waitFor(() => expect(region).toBeVisible())
    await expect(canvas.queryByText(m['practice.chords_only_piano']())).toBeNull()
  },
}

// Bars of the staff never share room: each bar's box ends before the next one in its row starts.
const barsApart = (region: HTMLElement) => {
  const boxes = Array.from(region.querySelectorAll<HTMLElement>('[data-slot=bar-target]')).map(
    (bar) => bar.getBoundingClientRect(),
  )
  for (const [i, box] of boxes.entries()) {
    const next = boxes[i + 1]
    if (next && Math.abs(next.top - box.top) < 4)
      expect(next.left).toBeGreaterThanOrEqual(box.right - 1)
  }
  return boxes
}

/** On a phone the staff gives each bar a system of its own, like the tab (27 §3.7.1): four bars a
 * row were drawn on top of each other at this width. */
export const PianoStaffPhone: Story = {
  beforeEach: phone,
  render: screen(PIANO_NOTES_KINDS, PIANO_NOTES),
  globals: { ...PHONE_375 },
  play: async ({ canvasElement }) => {
    const { region } = await pianoStaff(canvasElement)
    const boxes = barsApart(region)
    // One bar a system: every bar starts its own row and is wide enough to read.
    const rows = new Set(boxes.map((box) => Math.round(box.top)))
    await expect(rows.size).toBe(boxes.length)
    // The first bar's box starts after the clef and the key signature.
    for (const box of boxes) await expect(box.width).toBeGreaterThan(140)
  },
}

/** Piano on a phone (glance view): the current chord, its voicing on a keyboard, the next chord. */
export const PianoGlance: Story = {
  render: () => (
    <AppStory path={`/songs/${SONG_ID}/practice`} seed={seed(PIANO_KINDS, PIANO)}>
      <PracticeProvider songId={SONG_ID} search={{}} fetchAudio={tone}>
        <div data-density="practice" className="flex h-[40rem] flex-col">
          <GlanceView />
        </div>
      </PracticeProvider>
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(await canvas.findByRole('region', { name: 'Current chord' }))
    await appears(await canvas.findByRole('img', { name: 'No chord' }))
  },
}

// The status bar's and transport's popovers (27 §3.7.4): each opens from its own control.
const opens =
  (control: RegExp, expectText: string | RegExp): NonNullable<Story['play']> =>
  async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await userEvent.click(await canvas.findByRole('button', { name: control }))
    const body = within(canvasElement.ownerDocument.body)
    // Popover contents load on first open.
    const popup = await body.findByRole('dialog', undefined, { timeout: 10_000 })
    const shown = (await within(popup).findAllByText(expectText))[0]
    // Popups fade in (26 §10).
    await waitFor(() => expect(shown).toBeVisible())
  }

/** The unsure chip in the top bar ("? n unsure"): the key, how often notes are
 * unsure in words, and the "Show uncertainty" switch (26 §5). */
export const LegendChip: Story = {
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    await userEvent.click(legendChip(canvasElement))
    const body = within(canvasElement.ownerDocument.body)
    const popup = await body.findByRole('dialog', undefined, { timeout: 10_000 })
    await appears(
      (
        await within(popup).findAllByText(/^Auto-transcribed — may contain errors/)
      )[0] as HTMLElement,
    )
  },
}

/** Level, capo, tuning and fingering beside the view switch (27 §3.7.1). */
export const LevelAndCapo: Story = {
  render: screen(ALL),
  play: opens(/^Level, capo and tuning: As played$/, m['practice.level_capo_tuning']()),
}

/** The recording sounds like drop D (07 §6.1): the button asks, and the tab stays in standard tuning
 * until the learner takes it. */
export const TuningSuggestion: Story = {
  render: screen(ALL, { notes: DROP_D_NOTES }),
  play: opens(/^Level, capo and tuning: As played · Drop D\?$/, 'Sounds like Drop D'),
}

/** The suggestion taken: the tab is written again with a low D string, and the question is gone. */
export const TuningSuggestionUsed: Story = {
  render: screen(ALL, { notes: DROP_D_NOTES }),
  play: async (context) => {
    await TuningSuggestion.play?.(context)
    const doc = context.canvasElement.ownerDocument
    const popup = within(within(doc.body).getByRole('dialog'))
    await expect(popup.getByRole('combobox', { name: 'Tuning' })).toHaveTextContent('Standard')
    await userEvent.click(popup.getByRole('button', { name: 'Use Drop D' }))
    await waitFor(() =>
      expect(popup.getByRole('combobox', { name: 'Tuning' })).toHaveTextContent('Drop D'),
    )
    await expect(popup.queryByText('Sounds like Drop D')).toBeNull()
    // Both fingerings are there, and a choice stays chosen.
    const recorded = popup.getByRole('button', { name: 'Like the recording' })
    await userEvent.click(recorded)
    await waitFor(() => expect(recorded).toHaveAttribute('aria-pressed', 'true'))
    // The button states the tuning once the tab is written in it.
    await within(context.canvasElement).findByRole('button', {
      name: 'Level, capo and tuning: As played · Drop D',
      hidden: true,
    })
  },
}

/** The tuning and the fingering come back as the part was left (29 §5). */
export const TuningRestored: Story = {
  render: screen(ALL, {
    savedParts: {
      guitar: { view: 'tab', tuning_midi: [63, 58, 54, 49, 44, 39], fingering: 'as_played' },
    },
  }),
  play: opens(
    /^Level, capo and tuning: As played · Half step down$/,
    m['practice.fingering_recorded'](),
  ),
}

/** Choices that can't be written out (07 §6): the learner is told and the tab stands as it came. A
 * half semitone stands in for whatever the notation can't write. */
export const TabNotWritten: Story = {
  render: () => (
    <Toaster closeLabel={m['system.close']()}>
      {screen(ALL, {
        savedParts: { guitar: { view: 'tab', tuning_midi: [64.5, 59, 55, 50, 45, 40] } },
      })()}
    </Toaster>
  ),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    await appears((await body.findAllByText(/^That couldn't be written out/))[0] as HTMLElement)
    await canvas.findByRole('button', { name: 'Level, capo and tuning: As played' })
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot=alphatab-view] svg')).not.toBeNull(),
    )
  },
}

/** Bass: level, tuning and fingering, and no capo. Five strings are one of its tunings. */
export const BassLevel: Story = {
  render: screen(ALL_BASS, { instrument: 'bass', notes: BASS_LINE }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await userEvent.click(
      await canvas.findByRole('button', { name: /^Level and tuning: As played$/ }),
    )
    const body = within(canvasElement.ownerDocument.body)
    const popup = await body.findByRole(
      'dialog',
      { name: m['practice.level_and_tuning']() },
      { timeout: 10_000 },
    )
    await waitFor(() =>
      expect(within(popup).getByRole('button', { name: 'Root notes' })).toBeVisible(),
    )
    await expect(within(popup).queryByLabelText(m['practice.capo']())).toBeNull()
    await userEvent.click(within(popup).getByRole('combobox', { name: 'Tuning' }))
    await userEvent.click(await body.findByRole('option', { name: /^Five strings/ }))
    await canvas.findByRole('button', {
      name: 'Level and tuning: As played · Five strings',
      hidden: true,
    })
  },
}

/** The transport's Loop opens the Loop dialog (27 §3.7.4), where its switch turns the loop off
 * and on again without losing its bars; Esc closes it and focus is back on Loop. */
const loopOptions: NonNullable<Story['play']> = async ({ canvasElement }) => {
  await playable(canvasElement)
  const loop = await loopIsOn(canvasElement)
  await userEvent.click(loop)
  const dialog = within(await toolDialog(canvasElement, 'Loop'))
  const repeat = await dialog.findByRole('switch', { name: 'Repeat bars 5–6' })
  await expect(repeat).toBeChecked()
  await userEvent.click(repeat)
  await waitFor(() => expect(loop).toHaveAccessibleName('Loop: Off'))
  await userEvent.click(repeat)
  await loopIsOn(canvasElement)
  await userEvent.keyboard('{Escape}')
  await waitFor(() =>
    expect(canvasElement.ownerDocument.querySelector('[data-slot=tool-dialog]')).toBeNull(),
  )
  await waitFor(() => expect(loop).toHaveFocus())
}

export const LoopOptions: Story = {
  render: screen(ALL, {}, { loop: '5-6' }),
  play: loopOptions,
}

/** On a phone the transport's Loop ("25–28" under its name) opens the dialog over the whole
 * screen. */
export const LoopOptionsPhone: Story = {
  beforeEach: phone,
  render: screen(ALL, {}, { loop: '5-6' }),
  globals: { ...PHONE_375 },
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    const loop = await loopIsOn(canvasElement)
    await expect(loop).toHaveAccessibleName('Loop: 5–6')
    await userEvent.click(loop)
    const dialog = await toolDialog(canvasElement, 'Loop')
    await expect(Math.round(dialog.getBoundingClientRect().width)).toBe(375)
  },
}

/** `?`: the shortcuts overlay lists every practice key, grouped, as caps beside the action in
 * words, with one way to set up a pedal rather than a button per row. */
const shortcutsList: NonNullable<Story['play']> = async ({ canvasElement }) => {
  await playable(canvasElement)
  ;(canvasElement.ownerDocument.activeElement as HTMLElement | null)?.blur()
  await userEvent.keyboard('?')
  const body = within(canvasElement.ownerDocument.body)
  const dialog = await body.findByRole('dialog', undefined, { timeout: 10_000 })
  await waitFor(() => expect(dialog).toBeVisible())
  const rows = dialog.querySelectorAll('[data-slot=shortcut-row]')
  // Practice's keys: Y and Delete are the Fix page's (its list is in fix.stories.tsx), and the
  // three for a sung part show with one. The digits and the 1 % steps add 3 rows, the app 5.
  await expect(rows.length).toBe(ACTIONS.length - 1 - 3 + 3 + 5)
  for (const row of rows) await expect(row.querySelector('kbd')).not.toBeNull()
  await expect(within(dialog).queryByRole('button', { name: /^Learn this pedal/ })).toBeNull()
  await expect(within(dialog).getByRole('link', { name: 'Set up a pedal' })).toBeVisible()
  for (const key of ['1', '2', '4', '8', 'X', 'V', 'U', 'J', 'I', 'R']) {
    await expect(within(dialog).getAllByText(key, { selector: 'kbd' }).length).toBeGreaterThan(0)
  }
}

export const ShortcutsOverlay: Story = { render: screen(ALL), play: shortcutsList }

/** On a phone the list is reached from ⋯ More (the audit found it desktop-only). */
export const ShortcutsOverlayPhone: Story = {
  beforeEach: phone,
  render: screen(ALL),
  globals: { ...PHONE_375 },
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'More' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(
      await body.findByRole('button', { name: 'Keyboard shortcuts' }, { timeout: 10_000 }),
    )
    const dialog = await body.findByRole(
      'dialog',
      { name: 'Keyboard shortcuts' },
      { timeout: 10_000 },
    )
    await waitFor(() => expect(dialog).toBeVisible())
    const view = canvasElement.ownerDocument.defaultView as Window
    await expect(dialog.getBoundingClientRect().right).toBeLessThanOrEqual(view.innerWidth)
    // The ⋯ popover gets out of the way of what it opened.
    await waitFor(() => expect(body.queryByRole('dialog', { name: 'More' })).toBeNull())
  },
}

/** ⋯ More on a phone: Keyboard shortcuts, Progress, Video and Fix, the same four rows as everywhere;
 * Search is the top bar's own button on touch, and the pedal settings are in Settings. */
export const MorePanelPhone: Story = {
  beforeEach: phone,
  render: screen(ALL, { video: true }),
  globals: PHONE_375,
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'More' }))
    const body = within(canvasElement.ownerDocument.body)
    const more = await body.findByRole('dialog', { name: 'More' }, { timeout: 10_000 })
    // Popups fade in (26 §10).
    for (const name of ['Keyboard shortcuts', m['practice.tab_progress'](), 'Video', /^Fix/]) {
      await waitFor(() => expect(within(more).getByRole('button', { name })).toBeVisible())
    }
    await expect(within(more).getAllByRole('button')).toHaveLength(4)
    await expect(within(more).queryByRole('link', { name: 'Keyboard & pedal' })).toBeNull()
    // Search is the top bar's own button on a touch screen: the pointer query that shows it is
    // CSS, which a story's stubbed media queries do not reach, so it is checked as present.
    await expect(
      canvasElement.querySelector(`header button[aria-label="${m['nav.search']()}"]`),
    ).not.toBeNull()
  },
}

/** Display and reading on a phone: the popover fits the width and scrolls inside itself. */
export const DisplayPopoverPhone: Story = {
  beforeEach: phone,
  render: screen(ALL),
  globals: PHONE_375,
  play: async ({ canvasElement }) => {
    await displayTab(canvasElement)
    const canvas = within(canvasElement)
    const popup = canvasElement.ownerDocument.querySelector(
      '[data-slot=display-panel]',
    ) as HTMLElement
    const view = canvasElement.ownerDocument.defaultView as Window
    const box = popup.getBoundingClientRect()
    await expect(box.left).toBeGreaterThanOrEqual(0)
    await expect(box.right).toBeLessThanOrEqual(view.innerWidth)
    // It ends above the transport and scrolls inside itself, so Play stays in reach.
    const transport = canvas.getByRole('toolbar', { name: 'Playback' })
    await expect(box.bottom).toBeLessThanOrEqual(transport.getBoundingClientRect().top)
    await expect(within(popup).getByRole('switch', { name: 'Show uncertainty' })).toHaveAttribute(
      'aria-keyshortcuts',
      'U',
    )
  },
}

// Guitar and bass Notes (step 18b). The clock is scripted with → (a bar at a time), so what the
// neck shows is checked against the bar it should be on.
const guitarNotes = async (canvasElement: HTMLElement) => {
  const canvas = await playable(canvasElement)
  const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 20_000 })
  // The tab draws first: leaving it while alphaTab's worker script loads leaves that request open
  // in Chromium for good, and the visual rows' network-quiet wait never ends.
  await waitFor(
    () => expect(canvasElement.querySelector('[data-slot=alphatab-view] svg')).not.toBeNull(),
    { timeout: 20_000 },
  )
  await userEvent.click(within(view).getByRole('button', { name: 'Notes' }))
  // The Notes code loads on demand.
  const region = await canvas.findByRole('region', { name: 'Notes' }, { timeout: 20_000 })
  await waitFor(() => expect(region).toBeVisible())
  const neck = await waitFor(
    () => {
      const svg = region.querySelector('[data-slot=fretboard-diagram]')
      expect(svg).not.toBeNull()
      return svg as SVGElement
    },
    { timeout: 10_000 },
  )
  const lanes = region.querySelector('[data-slot=guitar-roll]') as HTMLCanvasElement
  return { canvas, view, region, neck, lanes }
}

/** Steps the clock `bars` bars on (from the pickup the first → lands on bar 1) and waits for the
 * neck to describe that bar. The keys go to the page, not the view switch. */
const stepTo = async (neck: SVGElement, bars: number, label: RegExp) => {
  ;(neck.ownerDocument.activeElement as HTMLElement | null)?.blur()
  for (let i = 0; i < bars; i++) await userEvent.keyboard('{ArrowRight}')
  await waitFor(() => expect(neck.getAttribute('aria-label')).toMatch(label), { timeout: 5_000 })
}

/** Guitar's Notes (21 V4, step 18b): Tab / Notes / Chords; the lanes and the neck share their
 * rows; the neck follows the clock bar by bar; two taps on the lanes loop bars, as on the tab. */
export const GuitarNotes: Story = {
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    const { canvas, view, neck, lanes } = await guitarNotes(canvasElement)
    const buttons = within(view).getAllByRole('button')
    await expect(buttons.map((b) => b.textContent)).toEqual(['Tab', 'Notes', 'Chords'])
    await expect(within(view).getByRole('button', { name: 'Notes' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // The canvas is hidden from screen readers; the neck says what sounds.
    await expect(lanes).toHaveAttribute('aria-hidden', 'true')
    const n = neck.getBoundingClientRect()
    const l = lanes.getBoundingClientRect()
    await expect(Math.abs(n.height - l.height)).toBeLessThan(1)
    await expect(Math.abs(n.right - l.left)).toBeLessThan(1)
    await expect(within(neck as unknown as HTMLElement).getByText('e')).toBeInTheDocument()
    // Bar 3 opens on the F chord's low F: string 6, fret 1.
    await stepTo(neck, 3, /^Bar 3: F; string 6 fret 1$/)
    await expect(neck.querySelectorAll('[data-slot=fret-now]')).toHaveLength(1)
    // The note that just landed rings once (reduced motion: never).
    await expect(neck.querySelectorAll('[data-slot=fret-ring]')).toHaveLength(1)
    // A tap on the lanes arms bar 3; a bar on, a second tap makes it a loop of bars 3–4.
    const tap = () => {
      const box = lanes.getBoundingClientRect()
      return userEvent.pointer({
        keys: '[MouseLeft]',
        target: lanes,
        coords: { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 },
      })
    }
    await tap()
    await stepTo(neck, 1, /^Bar 4: F; /)
    await tap()
    await loopIsOn(canvasElement)
    // Back to the tab.
    await userEvent.click(within(view).getByRole('button', { name: 'Tab' }))
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    // Layers fade in (200 ms, 27 §3.7.3).
    await waitFor(() => expect(tab).toBeVisible())
    await expect(canvas.queryByRole('region', { name: 'Notes' })).toBeNull()
  },
}

/** A loop on bars 3–4: shaded on the lanes, its next pass drawn past its end. */
export const GuitarNotesLoop: Story = {
  render: screen(ALL, {}, { loop: '3-4' }),
  play: async ({ canvasElement }) => {
    const { lanes } = await guitarNotes(canvasElement)
    await loopIsOn(canvasElement)
    await loopIsShaded(lanes)
  },
}

/** Strummed shapes: one stacked shape per strum, all its fingers lit at once. */
export const GuitarNotesChords: Story = {
  render: screen(ALL, { notes: GUITAR_STRUMS }),
  play: async ({ canvasElement }) => {
    const { neck } = await guitarNotes(canvasElement)
    // Bar 3's Fmaj7 (x x 3 2 1 0): three fingers and the open top string.
    await stepTo(
      neck,
      3,
      /^Bar 3: F; string 1 fret 0, string 2 fret 1, string 3 fret 2, string 4 fret 3$/,
    )
    await expect(neck.querySelectorAll('[data-slot=fret-now]')).toHaveLength(4)
  },
}

/** A position shift: a whole bar in open position, then a line at the 7th–12th frets. The next
 * note is off the neck's window, so a cue names its fret; on the bar the neck has moved there. */
export const GuitarNotesShift: Story = {
  render: screen(ALL, { notes: GUITAR_SHIFTS }),
  play: async ({ canvasElement }) => {
    const { neck } = await guitarNotes(canvasElement)
    await stepTo(neck, 2, /^Bar 2: Am; /)
    const cue = await waitFor(() => {
      const shift = neck.querySelector('[data-slot=fret-shift]')
      expect(shift).not.toBeNull()
      return shift as SVGElement
    })
    await expect(cue).toHaveTextContent(/^Fret \d+ →$/)
    await stepTo(neck, 1, /^Bar 3: F; string \d fret \d+$/)
    await waitFor(() => expect(neck.querySelector('[data-slot=fret-shift]')).toBeNull())
    await expect(neck.querySelectorAll('[data-slot=fret-now]')).toHaveLength(1)
  },
}

/** Unsure notes keep the tab's marks: dashed outlines, "?" on the low ones; "Show uncertainty"
 * off drops them. */
export const GuitarNotesUncertain: Story = {
  render: screen(ALL, { notes: GUITAR_STRUMS }),
  play: async ({ canvasElement }) => {
    const { lanes } = await guitarNotes(canvasElement)
    // Bar 6's second strum is probable (5 notes), bar 7's first unsure (6).
    await expect(lanes).toHaveAttribute('data-medium', '5')
    await expect(lanes).toHaveAttribute('data-low', '6')
    await userEvent.click(legendChip(canvasElement))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('switch', { name: 'Show uncertainty' }))
    await waitFor(() => expect(lanes).toHaveAttribute('data-low', '0'))
    await expect(lanes).toHaveAttribute('data-medium', '0')
  },
}

/** Left-handed (Settings → Profile): the neck is mirrored, its numbers aren't. */
export const GuitarNotesLeftHanded: Story = {
  render: screen(ALL, { notes: GUITAR_STRUMS, leftHanded: true }),
  play: async ({ canvasElement }) => {
    const { neck } = await guitarNotes(canvasElement)
    await expect(neck).toHaveAttribute('data-mirrored', 'true')
    await stepTo(neck, 3, /^Bar 3: F; /)
    // The first fret's dot sits right of the third's: the nut is on the right.
    const dots = [...neck.querySelectorAll('[data-slot=fret-now]')]
    const x = (fret: string) =>
      dots.find((d) => d.textContent === fret)?.getBoundingClientRect().left ?? 0
    await expect(x('1')).toBeGreaterThan(x('3'))
  },
}

/** Reduced motion: the lanes turn a bar at a time and only the playhead moves; no landing ring. */
export const GuitarNotesReducedMotion: Story = {
  render: screen(ALL, { notes: GUITAR_STRUMS }),
  globals: { motion: 'reduce' },
  play: async ({ canvasElement }) => {
    const { neck } = await guitarNotes(canvasElement)
    await stepTo(neck, 3, /^Bar 3: F; /)
    await expect(neck.querySelectorAll('[data-slot=fret-ring]')).toHaveLength(0)
  },
}

/** A 4-string bass: four lanes and strings named G D A E; roots and fifths. */
export const BassNotes: Story = {
  render: screen(ALL_BASS, { instrument: 'bass', notes: BASS_LINE }),
  play: async ({ canvasElement }) => {
    const { view, neck } = await guitarNotes(canvasElement)
    await expect(
      within(view)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Tab', 'Notes', 'Chords'])
    const names = [...neck.querySelectorAll('text')].slice(0, 4).map((t) => t.textContent)
    await expect(names).toEqual(['G', 'D', 'A', 'E'])
    await stepTo(neck, 3, /^Bar 3: F; string 4 fret 1$/)
  },
}

/** A capo on the 2nd fret: the tab recomputes in the Worker and the neck shows the capo at the
 * nut, frets counted from it. */
export const GuitarNotesCapo: Story = {
  render: screen(ALL, { notes: GUITAR_STRUMS }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await userEvent.click(await canvas.findByRole('button', { name: /^Level, capo and tuning:/ }))
    const body = within(canvasElement.ownerDocument.body)
    const up = await body.findByRole('button', { name: m['practice.capo_up']() })
    await userEvent.click(up)
    await userEvent.click(up)
    await userEvent.keyboard('{Escape}')
    const { neck } = await guitarNotes(canvasElement)
    await waitFor(() => expect(neck).toHaveAttribute('data-capo', '2'))
  },
}

const VOCALS: Patch = {
  instrument: 'vocals',
  notes: VOCAL_LINE,
  stems: VOCAL_STEMS,
  summary: VOCAL_SUMMARY,
}
const VOCAL_KINDS: Kind[] = ['beats', 'stems', 'chords', 'notes.vocals', 'summary']

const vocalMelody = async (canvasElement: HTMLElement) => {
  const canvas = await playable(canvasElement)
  // The melody's code loads on demand.
  const region = await canvas.findByRole('region', { name: 'Melody' }, { timeout: 20_000 })
  // Layers fade in (200 ms, 27 §3.7.3).
  await waitFor(() => expect(region).toBeVisible())
  const roll = region.querySelector('[data-slot=melody-roll]') as HTMLCanvasElement
  const strip = await waitFor(() => {
    const found = canvasElement.querySelector<HTMLElement>('[data-slot=phrase-strip]')
    if (!found) throw new Error('no phrase strip yet')
    return found
  })
  const text = (slot: string) => strip.querySelector(`[data-slot=${slot}]`)?.textContent ?? ''
  const hud = () => canvasElement.ownerDocument.querySelector('[data-slot=pedal-hud]')
  // Practice keys reach the page, not a focused button.
  ;(canvasElement.ownerDocument.activeElement as HTMLElement | null)?.blur()
  return { canvas, region, roll, strip, text, hud }
}

/** Vocals' Melody (step 18c): Melody / Chords; the roll under the phrase strip; phrase by phrase
 * from the keyboard ([ and ]), L loops the phrase, P plays the note it starts on. */
export const VocalMelody: Story = {
  render: screen(VOCAL_KINDS, VOCALS),
  play: async ({ canvasElement }) => {
    const { canvas, region, roll, text, hud } = await vocalMelody(canvasElement)
    const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
    await expect(
      within(view)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Melody', 'Chords'])
    await expect(within(view).getByRole('button', { name: 'Melody' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // The canvas is hidden from screen readers; the picture around it says what is sung.
    await expect(roll).toHaveAttribute('aria-hidden', 'true')
    await expect(roll).toHaveAttribute('data-phrases', '4')
    await expect(within(region).getByRole('img', { name: /^Rest, / })).toBeInTheDocument()
    // The phrase strip replaces the chord strip: before the first phrase, it shows the next one.
    await expect(canvasElement.querySelector('[data-slot=chord-strip] ol')).toBeNull()
    await expect(text('phrase-now')).toBe('—')
    await expect(text('phrase-start')).toBe('E4 (5)')
    await expect(text('phrase-next')).toBe('1 · A on E4')

    // Two bars on, the first phrase's G4 is being sung.
    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    await waitFor(() => expect(roll).toHaveAttribute('data-sung', '67'))
    await waitFor(() =>
      expect(
        within(region).getByRole('img', { name: 'Phrase 1, A, Bar 2: singing G4' }),
      ).toBeInTheDocument(),
    )
    await expect(text('phrase-now')).toBe('Abars 1–2')

    // The next phrase: entered a beat early, B starts on C5 (♭3 in A minor).
    await userEvent.keyboard(']')
    await waitFor(() => expect(hud()).toHaveTextContent('Phrase 2'))
    // In the rest before it, the strip points at it.
    await waitFor(() => expect(text('phrase-now')).toBe('—'))
    await expect(text('phrase-start')).toBe('C5 (♭3)')
    await expect(text('phrase-next')).toBe('2 · B on C5')
    // L loops it (its bars), P plays its first note.
    await userEvent.keyboard('l')
    await waitFor(() => expect(hud()).toHaveTextContent('3–4'))
    // The strip has no loop switch of its own now (brief §5): the transport's Loop is on.
    await loopIsOn(canvasElement)
    await userEvent.keyboard('p')
    await waitFor(() => expect(hud()).toHaveTextContent('C5'))
    // Back a phrase ("[[" types "["): the loop moves with it.
    await userEvent.keyboard('[[')
    await waitFor(() => expect(hud()).toHaveTextContent('Phrase 1'))
    await loopIsOn(canvasElement)

    // Chords, and back.
    await userEvent.click(within(view).getByRole('button', { name: 'Chords' }))
    const sheet = await canvas.findByRole('region', { name: 'Chord sheet' }, { timeout: 10_000 })
    await waitFor(() => expect(sheet).toBeVisible())
    await expect(canvasElement.querySelector('[data-slot=phrase-strip]')).toBeNull()
    await userEvent.click(within(view).getByRole('button', { name: 'Melody' }))
    await vocalMelody(canvasElement)
  },
}

/** A loop on bars 3–4 (the second phrase's) from the URL: the transport names it and its Loop
 * is on; the strip carries no loop switch (brief §5). */
export const VocalMelodyLoop: Story = {
  render: screen(VOCAL_KINDS, VOCALS, { loop: '3-4' }),
  play: async ({ canvasElement }) => {
    const { strip } = await vocalMelody(canvasElement)
    await loopIsOn(canvasElement)
    await expect(within(strip).queryByRole('button', { name: /loop/i })).toBeNull()
  },
}

/** The guide vocal: the vocal stem on, quiet or off, from the strip; M (mute part) turns it off. */
export const VocalMelodyGuide: Story = {
  render: screen(VOCAL_KINDS, VOCALS),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const { canvas } = await vocalMelody(canvasElement)
    const body = within(canvasElement.ownerDocument.body)
    // The guide's levels are a view option now (brief §5), not a switch in the strip.
    const guide = async () => {
      await userEvent.click(canvas.getByRole('button', { name: m['practice.melody_options']() }))
      const popup = await body.findByRole('dialog', { name: m['practice.melody_options']() })
      return within(await within(popup).findByRole('group', { name: 'Guide vocal' }))
    }
    let levels = await guide()
    await waitFor(() =>
      expect(levels.getByRole('button', { name: 'On' })).toHaveAttribute('aria-pressed', 'true'),
    )
    await userEvent.click(levels.getByRole('button', { name: 'Quiet' }))
    await expect(levels.getByRole('button', { name: 'Quiet' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await userEvent.keyboard('{Escape}')
    ;(canvasElement.ownerDocument.activeElement as HTMLElement | null)?.blur()
    await userEvent.keyboard('m')
    levels = await guide()
    await waitFor(() =>
      expect(levels.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true'),
    )
  },
}

/** Melody options: scale degrees instead of names, and the whole song's pitches instead of the
 * phrase's. */
export const VocalMelodyOptions: Story = {
  render: screen(VOCAL_KINDS, VOCALS),
  play: async ({ canvasElement }) => {
    const { strip, roll } = await vocalMelody(canvasElement)
    // Following the first phrases: E4–C5 with room, an octave and more.
    await waitFor(() => expect(roll).toHaveAttribute('data-window', '62-74'))
    await userEvent.click(within(strip).getByRole('button', { name: 'Melody options' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('button', { name: 'Scale degrees' }))
    await waitFor(() => expect(roll).toHaveAttribute('data-labels', 'degrees'))
    await userEvent.click(body.getByRole('button', { name: 'Whole song' }))
    // The whole song, without the low-confidence octave slip.
    await waitFor(() => expect(roll).toHaveAttribute('data-window', '62-76'))
    // The options are this device's: put them back for the stories after this one.
    await userEvent.click(body.getByRole('button', { name: 'Names' }))
    await userEvent.click(body.getByRole('button', { name: 'Follow the phrase' }))
    await waitFor(() => expect(roll).toHaveAttribute('data-labels', 'names'))
    await userEvent.keyboard('{Escape}')
  },
}

const VOCALS_MEASURED: Patch = { ...VOCALS, notes: VOCAL_LINE_MEASURED }

/** The sung chain's melody (step 23): the measured voice is drawn behind the notes, solid where
 * the tracker is sure and dashed where it is not, and the level control sits at the strip's end. */
export const VocalMelodyMeasured: Story = {
  render: screen(VOCAL_KINDS, VOCALS_MEASURED),
  play: async ({ canvasElement }) => {
    const { canvas, roll } = await vocalMelody(canvasElement)
    await expect(roll).toHaveAttribute('data-curve', 'measured')
    await expect(roll).toHaveAttribute('data-notes', String(VOCAL_LINE.notes.length))
    await appears(await canvas.findByRole('button', { name: 'Level: As sung' }))
  },
}

/** An analysis from before the sung chain has no curve: the notes are joined by straight lines. */
export const VocalMelodyWithoutCurve: Story = {
  render: screen(VOCAL_KINDS, VOCALS),
  play: async ({ canvasElement }) => {
    const { roll } = await vocalMelody(canvasElement)
    await expect(roll).toHaveAttribute('data-curve', 'none')
  },
}

/** Vocals' levels (step 23): As sung, Simplified (ornaments join their notes, a repeated
 * syllable is one note) and Chords only (no notes: the chords, the phrases and the measured
 * voice stay). The level is the song's, so it is put back at the end. */
export const VocalMelodyLevels: Story = {
  render: screen(VOCAL_KINDS, VOCALS_MEASURED),
  play: async ({ canvasElement }) => {
    const { canvas, roll, strip } = await vocalMelody(canvasElement)
    const all = String(VOCAL_LINE.notes.length)
    await expect(roll).toHaveAttribute('data-notes', all)
    const body = within(canvasElement.ownerDocument.body)
    const choose = async (from: string, level: string) => {
      await userEvent.click(await canvas.findByRole('button', { name: `Level: ${from}` }))
      const group = await body.findByRole('group', { name: 'Level' })
      await expect(
        within(group)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['Chords only', 'Simplified', 'As sung'])
      await userEvent.click(within(group).getByRole('button', { name: level }))
      await userEvent.keyboard('{Escape}')
    }
    await choose('As sung', 'Chords only')
    await waitFor(() => expect(roll).toHaveAttribute('data-notes', '0'))
    // The page is still the melody's: its phrases and the measured voice, without notes.
    await expect(roll).toHaveAttribute('data-curve', 'measured')
    await expect(roll).toHaveAttribute('data-phrases', String(VOCAL_PHRASE_COUNT))
    await expect(strip).toBeVisible()
    await choose('Chords only', 'Simplified')
    await waitFor(() => expect(roll).not.toHaveAttribute('data-notes', '0'))
    await choose('Simplified', 'As sung')
    await waitFor(() => expect(roll).toHaveAttribute('data-notes', all))
  },
}

/** Uncertain notes: one medium, one low (the octave slip), dashed on the roll. */
export const VocalMelodyUncertain: Story = {
  render: screen(VOCAL_KINDS, VOCALS),
  play: async ({ canvasElement }) => {
    // A device default: an earlier story may have turned it off.
    usePracticeDefaults.getState().update({ showUncertainty: true })
    const { roll } = await vocalMelody(canvasElement)
    await expect(roll).toHaveAttribute('data-medium', '1')
    await expect(roll).toHaveAttribute('data-low', '1')
  },
}

/** Below the gate with no chords to fall back on: the melody and its phrases show anyway, under a
 * plain notice with no "Show notes anyway". */
export const VocalMelodyWithoutChords: Story = {
  render: screen(['beats', 'stems', 'notes.vocals', 'summary'], {
    ...VOCALS,
    summary: {
      ...VOCAL_SUMMARY,
      per_instrument: VOCAL_SUMMARY.per_instrument.map((entry) => ({
        ...entry,
        recommended_view: 'chords_only',
        reasons: ['quality_gate_failed'],
      })),
    },
  }),
  play: async ({ canvasElement }) => {
    const { canvas, strip } = await vocalMelody(canvasElement)
    await expect(strip).toBeVisible()
    await appears(
      await canvas.findByText(m['practice.notes_unsure'](), undefined, { timeout: 10_000 }),
    )
    await expect(canvas.queryByRole('button', { name: 'Show notes anyway' })).toBeNull()
  },
}

export const VocalMelodyStage: Story = {
  render: screen(VOCAL_KINDS, VOCALS, { loop: '3-4' }),
  globals: { appearance: 'stage' },
  play: async ({ canvasElement }) => {
    const { strip } = await vocalMelody(canvasElement)
    // Stage keeps the options out, as for piano.
    await expect(within(strip).queryByRole('button', { name: 'Melody options' })).toBeNull()
  },
}

const DRUMS: Patch = { instrument: 'drums', stems: DRUM_STEMS, summary: DRUM_SUMMARY }
const DRUM_KINDS: Kind[] = ['beats', 'stems', 'chords', 'notes.drums', 'summary']
const PHONE = { viewport: { value: 'mobile2', isRotated: false } }
const drumGrid = async (canvasElement: HTMLElement) => {
  const canvas = await playable(canvasElement)
  // The grid's code loads on demand, through the chord sheet's chunk.
  const region = await canvas.findByRole('region', { name: 'Grid' }, { timeout: 10_000 })
  await waitFor(() => expect(region).toBeVisible())
  return { canvas, grid: within(region), element: region }
}

/** Drums (step 25): the hits in lanes on the beat grid, named down the left as on a drum staff
 * (cymbals at the top, kick at the bottom), with the key to the kit-piece letters; the status bar's
 * Grid / Staff / Chords switch, Grid by default once the hits pass the quality gate; the level
 * button names the level and has no capo. Hi-hats, toms and cymbals are kit-piece guesses: hollow
 * and dashed. */
export const Drums: Story = {
  render: screen(DRUM_KINDS, DRUMS),
  play: async ({ canvasElement }) => {
    const { canvas, grid, element } = await drumGrid(canvasElement)
    await appears(await grid.findByRole('img', { name: /^Drum grid/ }))
    const lanes = grid.getByRole('list', { name: 'Drum kit, top to bottom' })
    await expect(
      within(lanes)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Cymbals', 'Hi-hat', 'Toms', 'Snare', 'Kick'])
    await expect(grid.getByText(m['practice.drum_key']())).toBeVisible()
    // The lane names sit beside the grid, which takes the rest of the width.
    const drawn = element.querySelector('[data-slot=drum-grid]') as HTMLElement
    await expect(drawn.getBoundingClientRect().left).toBeGreaterThan(
      lanes.getBoundingClientRect().right - 1,
    )

    const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
    await expect(
      within(view)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Grid', 'Staff', 'Chords'])
    await expect(within(view).getByRole('button', { name: 'Grid' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(canvas.getByRole('button', { name: 'Level: As played' })).toBeVisible()
  },
}

/** The levels (V13): Main groove (kick, snare, hi-hat; fills become the groove), Simplified
 * (hi-hat in eighths) and As played; the level button follows the choice. */
export const DrumsLevels: Story = {
  render: screen(DRUM_KINDS, DRUMS),
  play: async ({ canvasElement }) => {
    const { canvas } = await drumGrid(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Level: As played' }))
    const body = within(canvasElement.ownerDocument.body)
    const popup = await body.findByRole('dialog', { name: 'Level' }, { timeout: 10_000 })
    const levels = within(popup).getByRole('group', { name: 'Level' })
    await expect(
      within(levels)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Main groove', 'Simplified', 'As played'])
    await userEvent.click(within(levels).getByRole('button', { name: 'Main groove' }))
    await appears(
      await canvas.findByRole('button', { name: 'Level: Main groove' }, { timeout: 10_000 }),
    )
  },
}

/** A song that swings bars 5–6, opened at the main groove from the URL. */
export const DrumsSwing: Story = {
  render: screen(DRUM_KINDS, { ...DRUMS, notes: DRUM_NOTES_SWING }, { level: 'core_groove' }),
  play: async ({ canvasElement }) => {
    const { canvas } = await drumGrid(canvasElement)
    await expect(canvas.getByRole('button', { name: 'Level: Main groove' })).toBeVisible()
  },
}

/** Drums' Staff: the hits on a drum staff (hands up, feet down, the flam as a grace note), bars as
 * buttons; guesses and unsure hits marked as on the tab; Grid goes back. */
export const DrumsStaff: Story = {
  render: screen(DRUM_KINDS, DRUMS),
  play: async ({ canvasElement }) => {
    const { canvas } = await drumGrid(canvasElement)
    const view = await canvas.findByRole('group', { name: 'View' }, { timeout: 10_000 })
    await userEvent.click(within(view).getByRole('button', { name: 'Staff' }))
    const region = await canvas.findByRole('region', { name: 'Staff' }, { timeout: 20_000 })
    await waitFor(() => expect(region).toBeVisible())
    await waitFor(() => expect(region.querySelectorAll('[data-slot=bar-target]')).toHaveLength(8), {
      timeout: 20_000,
    })
    await expect(
      region.querySelectorAll('[data-slot=note-mark][data-confidence=low]').length,
    ).toBeGreaterThan(0)
    await expect(
      region.querySelectorAll('[data-slot=note-mark][data-confidence=medium]').length,
    ).toBeGreaterThan(0)
    await userEvent.click(within(view).getByRole('button', { name: 'Grid' }))
    await drumGrid(canvasElement)
  },
}

export const DrumsLoop: Story = {
  render: screen(DRUM_KINDS, DRUMS, { loop: '3-4' }),
  play: async ({ canvasElement }) => {
    const { element } = await drumGrid(canvasElement)
    await loopIsShaded(element.querySelector('[data-slot=drum-grid]') as HTMLCanvasElement)
  },
}

/** Reduced motion: the grid turns two bars at a time and only the playhead moves. */
export const DrumsReducedMotion: Story = {
  beforeEach: () => {
    useDisplay.getState().update({ motion: 'reduce' })
    return () => useDisplay.getState().update({ motion: 'system' })
  },
  render: screen(DRUM_KINDS, DRUMS),
  globals: { motion: 'reduce' },
  play: async ({ canvasElement }) => {
    const { element } = await drumGrid(canvasElement)
    const grid = element.querySelector('[data-slot=drum-grid]') as HTMLCanvasElement
    ;(canvasElement.ownerDocument.activeElement as HTMLElement | null)?.blur()
    // Off the pickup first; then of two bars in a row, one stays on its page.
    await userEvent.keyboard('{ArrowRight}')
    const moved: number[] = []
    let before = await standsStill(grid)
    for (let i = 0; i < 2; i++) {
      await userEvent.keyboard('{ArrowRight}')
      await waitFor(() => expect(changedColumns(before, pixelsOf(grid))).toBeGreaterThan(0))
      const after = await standsStill(grid)
      moved.push(changedColumns(before, after))
      before = after
    }
    // On the page only the 2 px playhead is redrawn; turning it redraws the hits.
    await expect(Math.min(...moved)).toBeLessThanOrEqual(8)
    await expect(Math.max(...moved)).toBeGreaterThan(40)
  },
}

/** Phone portrait opens on the glance view; the grid is in Part and view's sheet. */
export const DrumsPhone: Story = {
  render: screen(DRUM_KINDS, DRUMS),
  globals: { ...PHONE },
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    const view = await viewSwitch(canvasElement)
    await userEvent.click(within(view).getByRole('button', { name: 'Grid' }))
    await drumGrid(canvasElement)
  },
}

// --- s35: Loop, Mix and Progress opened from the address, the pass prompt, the keymap, follow modes and playhead styles ---

/** ?tab=mix opens the Mix dialog (27 §1): wide, centred over the music; Esc closes it. */
export const InspectorMix: Story = {
  render: screen(ALL, {}, { tab: 'mix' }),
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    const dialog = await toolDialog(canvasElement, 'Mix')
    const view = canvasElement.ownerDocument.defaultView as Window
    const box = dialog.getBoundingClientRect()
    await expect(Math.round(box.left)).toBe(Math.round(view.innerWidth - box.right))
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
  },
}

/** Mix without stems (separation failed): the dialog still opens, with the helpers. */
export const InspectorMixBeforeStems: Story = {
  render: screen(['beats', 'chords'], { failedStage: 'separate' }, { tab: 'mix' }),
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    const dialog = await toolDialog(canvasElement, 'Mix')
    await expect(summaryOf(dialog)).toBe(m['practice.mix_summary_none']())
  },
}

/** E opens the Fix page on the bar playing, and it counts the unsure spots (its own stories are
 * in fix.stories.tsx). */
export const FixFromHere: Story = {
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    ;(canvasElement.ownerDocument.activeElement as HTMLElement | null)?.blur()
    await userEvent.keyboard('e')
    const panel = await fixPage(canvasElement)
    await appears(await panel.findByRole('heading', { name: "What's wrong in bar 1?" }))
    await waitFor(() =>
      expect(panel.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '1'),
    )
  },
}

/** ?tab=loop with no loop yet opens the Loop dialog, which says so. */
export const InspectorLoopEmpty: Story = {
  render: screen(ALL, {}, { tab: 'loop' }),
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    const dialog = await toolDialog(canvasElement, 'Loop')
    await expect(summaryOf(dialog)).toBe(m['practice.loop_none']())
  },
}

/** Without a beat (the analysis failed) Mix still opens its dialog; it says "Mix" alone while
 * there is no mix to name. */
export const InspectorLoopBeforeBeats: Story = {
  render: screen([], { analysisFailed: true }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    await expect(toolsButton(canvas)).toHaveAccessibleName('Mix')
    await userEvent.click(toolsButton(canvas))
    await toolDialog(canvasElement, 'Mix')
  },
}

// Every control of the dock and the pass prompt at its target (26 §8, 28 §3): main practice
// controls 64 × 64, secondary 48, nothing under 44.
const atLeast = async (element: Element, size: number) => {
  const box = element.getBoundingClientRect()
  await expect(
    Math.round(box.width),
    element.getAttribute('aria-label') ?? '',
  ).toBeGreaterThanOrEqual(size)
  await expect(
    Math.round(box.height),
    element.getAttribute('aria-label') ?? '',
  ).toBeGreaterThanOrEqual(size)
}

/** The pass question fits the transport at every desktop width: the readouts step aside for it,
 * and its two answers never sit under (or over) the controls beside them. */
const passQuestionFits: NonNullable<Story['play']> = async ({ canvasElement }) => {
  const canvas = await playable(canvasElement)
  usePracticeUi.setState({ promptPass: 2 })
  const prompt = await canvas.findByRole('group', { name: /^Pass 2 at 70\s% — how was it\?$/ })
  await waitFor(() =>
    expect(within(prompt).getByRole('button', { name: /^Felt clean/ })).toBeVisible(),
  )
  await transportWhole(canvasElement)
  // Both answers can be reached by a pointer: nothing lies over their centres.
  const doc = canvasElement.ownerDocument
  for (const name of [/^Not yet/, /^Felt clean/]) {
    const answer = within(prompt).getByRole('button', { name })
    const box = answer.getBoundingClientRect()
    const hit = doc.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    await expect(hit !== null && answer.contains(hit), String(name)).toBe(true)
  }
}
const passQuestionAt = (viewport: keyof typeof VIEWPORTS): Story => ({
  beforeEach: () => () => usePracticeUi.setState({ promptPass: 0 }),
  render: screen(ALL, {}, { loop: '5-6', speed: 70 }),
  globals: { viewport: { value: viewport } },
  play: passQuestionFits,
})
export const PassQuestion1440: Story = passQuestionAt('desktop1440')
export const PassQuestion1100: Story = passQuestionAt('desktop1100')

/** The pass prompt in the transport after a pass (27 §3.7.1): "Pass 2 at 70 % — how was it?",
 * Felt clean and Not yet at the 48 px practice target, in the loop line's place; it never covers
 * a focused control (2.4.11). */
export const PassPrompt: Story = {
  render: screen(ALL, {}, { loop: '5-6', speed: 70 }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    usePracticeUi.setState({ promptPass: 2 })
    const prompt = await canvas.findByRole('group', { name: /^Pass 2 at 70\s% — how was it\?$/ })
    // It fades in (26 §10).
    await waitFor(() =>
      expect(prompt.querySelector('[data-slot=pass-question]')).toHaveTextContent(
        /^Pass 2 at 70\s% — how was it\?$/,
      ),
    )
    const clean = within(prompt).getByRole('button', { name: /^Felt clean/ })
    await atLeast(clean, 48)
    await atLeast(within(prompt).getByRole('button', { name: /^Not yet/ }), 48)
    const transport = canvas.getByRole('toolbar', { name: 'Playback' })
    await expect(transport).toContainElement(prompt)
    // Focus not obscured: tab through the dock; no focused control is fully under the prompt.
    const doc = canvasElement.ownerDocument
    const dock = canvas.getByRole('toolbar', { name: 'Playback' })
    // The prompt's own answers are measured above; every other control stays uncovered by it.
    for (const control of within(dock)
      .getAllByRole('button')
      .filter((b) => !prompt.contains(b))) {
      control.focus()
      const box = control.getBoundingClientRect()
      const points = [
        [box.left + 2, box.top + 2],
        [box.right - 2, box.top + 2],
        [box.left + 2, box.bottom - 2],
        [box.right - 2, box.bottom - 2],
        [box.left + box.width / 2, box.top + box.height / 2],
      ]
      const visible = points.some(([x, y]) => {
        const hit = doc.elementFromPoint(x as number, y as number)
        return hit !== null && (hit === control || control.contains(hit))
      })
      await expect(visible, control.textContent ?? '').toBe(true)
    }
    await userEvent.click(clean)
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot=pass-control][data-prompting]')).toBeNull(),
    )
  },
}

/** The transport's targets (26 §8): Play at 64, every other control at the 48 px practice
 * target; the top bar's icon buttons at the 44 px floor. */
export const DockTargets: Story = {
  render: screen(ALL, {}, { loop: '5-6' }),
  globals: { viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const dock = within(canvas.getByRole('toolbar', { name: 'Playback' }))
    const play = dock.getByRole('button', { name: 'Play' })
    await atLeast(play, 64)
    const buttons = dock.getAllByRole('button').filter((b) => b !== play && b.offsetParent)
    await expect(buttons.length).toBeGreaterThan(9)
    for (const button of buttons) await atLeast(button, 48)
    await atLeast(toolsButton(canvas), 48)
    // One filled control: Play. An "on" (the loop here) is an ink edge, never a fill.
    await expect(isFilled(play, toolsButton(canvas))).toBe(true)
    for (const button of buttons) {
      await expect(isFilled(button, toolsButton(canvas)), button.textContent ?? '').toBe(false)
    }
    await atLeast(canvas.getByRole('button', { name: 'Display and reading' }), 44)
  },
}

/** ↑ and ↓ never change speed (12 §8): before any pedal is set up they say "Pedal detected? Set
 * it up"; , and . step 5 %, with Shift 1 %. */
export const SpeedKeys: Story = {
  beforeEach: () => {
    useKeys.setState({ learned: {}, singleKeys: true })
  },
  render: screen(ALL, {}, { speed: 70 }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const readout = () => canvas.getByRole('img', { name: /^Speed:/ })
    const hud = () => canvasElement.ownerDocument.querySelector('[data-slot=pedal-hud]')
    ;(canvasElement.ownerDocument.activeElement as HTMLElement | null)?.blur()
    await userEvent.keyboard('{ArrowUp}')
    await waitFor(() => expect(hud()).toHaveTextContent('Pedal detected? Set it up'))
    await userEvent.keyboard('{ArrowDown}')
    await expect(readout()).toHaveAccessibleName(/^Speed: 70\s%/)
    await userEvent.keyboard('.')
    await waitFor(() => expect(readout()).toHaveAccessibleName(/^Speed: 75\s%/))
    await waitFor(() => expect(hud()).toHaveTextContent(/Key \..*Speed 75/))
    await userEvent.keyboard(',,')
    await waitFor(() => expect(readout()).toHaveAccessibleName(/^Speed: 65\s%/))
    await userEvent.keyboard('{Shift>}>{/Shift}')
    await waitFor(() => expect(readout()).toHaveAccessibleName(/^Speed: 66\s%/))
    // The readout counts to the new speed (26 §10) before its label and text agree again.
    await waitFor(() => expect(shownSpeed(readout())).toHaveTextContent(/^66/))
  },
}

/** Notation follows the music: Scrolling — one line under a fixed now-line (12 §3). */
export const FollowScroll: Story = {
  beforeEach: () => {
    usePracticeDefaults.getState().update({ notationLayout: 'scroll' })
    return () => usePracticeDefaults.getState().update({ notationLayout: 'page' })
  },
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    await expect(tab).toHaveAttribute('data-layout', 'scroll')
    // Off: the notation stays where the learner put it (reading and fixing).
    usePracticeDefaults.getState().update({ notationLayout: 'off' })
    await waitFor(() => expect(tab).toHaveAttribute('data-layout', 'off'))
  },
}

/** Reduced motion (26 §10): Scrolling falls back to page turns and the playhead steps by beat. */
export const ReducedMotion: Story = {
  beforeEach: () => {
    usePracticeDefaults.getState().update({ notationLayout: 'scroll' })
    useDisplay.getState().update({ motion: 'reduce' })
    return () => {
      usePracticeDefaults.getState().update({ notationLayout: 'page' })
      useDisplay.getState().update({ motion: 'system' })
    }
  },
  globals: { motion: 'reduce' },
  render: screen(ALL, {}, { loop: '5-6' }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    await expect(tab).toHaveAttribute('data-layout', 'page')
  },
}

/** Reduced motion while the loop plays and the mixer is open: every CSS animation and transition
 * ends at once (26 §10); the cursor moves by script, not CSS. Taken over from e2e's a11y spec
 * (18 §1). */
export const ReducedMotionPlaying: Story = {
  beforeEach: () => {
    useDisplay.getState().update({ motion: 'reduce' })
    return () => useDisplay.getState().update({ motion: 'system' })
  },
  globals: { motion: 'reduce' },
  render: screen(ALL, {}, { loop: '5-6', tab: 'mix' }),
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    const doc = canvasElement.ownerDocument
    await expect(doc.documentElement).toHaveAttribute('data-motion', 'reduce')
    // Played from the Mix dialog's foot, with the dialog open over the music.
    const dialog = await toolDialog(canvasElement, 'Mix')
    const listen = within(within(dialog).getByRole('group', { name: m['practice.listen']() }))
    await userEvent.click(listen.getByRole('button', { name: 'Play' }))
    await listen.findByRole('button', { name: 'Pause' })
    await appears(
      await within(dialog).findByRole('radiogroup', { name: 'Start from' }, { timeout: 20_000 }),
    )
    const running = doc
      .getAnimations()
      .filter((animation) => animation.playState === 'running')
      .map(
        (animation) =>
          `${animation.constructor.name} ${(animation as CSSAnimation).animationName ?? ''}`,
      )
    await expect(running).toEqual([])
    await userEvent.click(listen.getByRole('button', { name: 'Pause' }))
  },
}

/** Playhead style Bar: only the current bar is shaded. */
export const PlayheadBar: Story = {
  beforeEach: () => {
    usePracticeDefaults.getState().update({ playhead: 'bar' })
    return () => usePracticeDefaults.getState().update({ playhead: 'line' })
  },
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    await expect(tab).toHaveAttribute('data-playhead', 'bar')
    await expect(tab.querySelector('[data-slot=notation-cursor]')).not.toBeVisible()
    // Block: a small block on the beat, for anyone who finds the line glaring.
    usePracticeDefaults.getState().update({ playhead: 'block' })
    await waitFor(() => expect(tab).toHaveAttribute('data-playhead', 'block'))
  },
}

/** Show uncertainty off (26 §5): no outlines or "?" on the tab, the legend chip stays. */
export const UncertaintyOff: Story = {
  beforeEach: () => {
    usePracticeDefaults.getState().update({ showUncertainty: false })
    return () => usePracticeDefaults.getState().update({ showUncertainty: true })
  },
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
    await waitFor(
      () => expect(tab.querySelectorAll('[data-slot=bar-target]').length).toBeGreaterThan(0),
      { timeout: 20_000 },
    )
    await expect(tab.querySelectorAll('[data-slot=note-mark]')).toHaveLength(0)
    await expect(legendChip(canvasElement)).toBeVisible()
  },
}

/** A stored `stage` in the Display tab: Dark is chosen and the distance it resolved
 * to; the next change stores `dark` (26 §2). */
export const DisplayFromStage: Story = {
  beforeEach: () => {
    useDisplay.setState({ appearance: 'stage' })
    return () => useDisplay.setState({ appearance: 'dark', distance: undefined })
  },
  globals: { appearance: 'stage' },
  render: screen(ALL),
  play: async ({ canvasElement }) => {
    const popup = await displayTab(canvasElement)
    const night = await popup.findByRole('button', { name: 'Dark' })
    await expect(night).toHaveAttribute('aria-pressed', 'true')
    const distance = popup.getByRole('combobox', { name: 'Where is your screen?' })
    await userEvent.click(distance)
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('option', { name: 'Floor' }))
    await waitFor(() => expect(useDisplay.getState().appearance).toBe('dark'))
    await expect(useDisplay.getState().distance).toBe('floor')
    await expect(distance).toHaveTextContent('Floor')
    await waitFor(() => expect(body.queryByRole('listbox')).toBeNull())
    // Choosing leaves the popover open, and the list opens on the choice.
    await userEvent.click(distance)
    await expect(await body.findByRole('option', { name: 'Floor' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  },
}

/** Piano Hands (27 §3.7.5): Left draws the right hand at 45 %, audio unchanged. */
export const PianoHandsLeft: Story = {
  beforeEach: () => {
    usePracticeDefaults.getState().update({ pianoHands: 'both' })
    return () => usePracticeDefaults.getState().update({ pianoHands: 'both' })
  },
  render: screen(PIANO_NOTES_KINDS, PIANO_NOTES),
  play: async ({ canvasElement }) => {
    const { canvas } = await pianoNotes(canvasElement)
    const hands = await canvas.findByRole('group', { name: m['practice.hands']() })
    await userEvent.click(within(hands).getByRole('button', { name: 'Left' }))
    await waitFor(() => expect(usePracticeDefaults.getState().pianoHands).toBe('left'))
  },
}

// ── The speed ladder and saved clips (27 §3.7.4, 12 §5, Main.dc.html; s37) ──────────────────────
type Trainer = NonNullable<StoryClip['trainer']>
const BRIDGE = storyClip(2, 'Bridge bends', 3, 4, { best_clean_tempo_pct: 65 })
const ladderScreen = (trainer: Trainer | null, patch: Patch = {}) =>
  screen(
    ALL,
    {
      clips: [storyClip(1, 'Chorus riff', 5, 6, { trainer, best_clean_tempo_pct: 80 }), BRIDGE],
      ...patch,
    },
    { tab: 'loop' },
  )

/** The screen behind an open dialog: hidden from roles while the dialog is up, so its queries
 * take hidden elements too. */
const behind = (element: HTMLElement) => {
  const base = within(element)
  type Role = Parameters<typeof base.getByRole>[0]
  type Options = Parameters<typeof base.getByRole>[1]
  type Wait = Parameters<typeof base.findByRole>[2]
  return {
    ...base,
    getByRole: (role: Role, options?: Options) =>
      base.getByRole(role, { ...options, hidden: true }),
    queryByRole: (role: Role, options?: Options) =>
      base.queryByRole(role, { ...options, hidden: true }),
    findByRole: (role: Role, options?: Options, wait?: Wait) =>
      base.findByRole(role, { ...options, hidden: true }, wait),
  }
}

/** The Loop dialog, opened from the address, and its speed ladder column. */
const ladderCard = async (canvasElement: HTMLElement) => {
  await playable(canvasElement)
  const canvas = behind(canvasElement)
  const panel = await toolDialog(canvasElement, 'Loop')
  const card = await within(panel).findByRole(
    'region',
    { name: m['ladder.title']() },
    { timeout: 10_000 },
  )
  // The tab lays itself out once: wait for its bars to be buttons before the story is checked.
  const tab = await canvas.findByRole('region', { name: 'Tab' }, { timeout: 20_000 })
  await waitFor(
    () => expect(tab.querySelectorAll('[data-slot=bar-target]').length).toBeGreaterThan(0),
    { timeout: 20_000 },
  )
  const hud = () => canvasElement.ownerDocument.querySelector('[data-slot=pedal-hud]')
  /** The dock's readout once its number has counted to the new speed (26 §10). */
  const speedIs = (pct: number) =>
    waitFor(() =>
      expect(shownSpeed(canvas.getByRole('img', { name: /^Speed: / }))).toHaveTextContent(
        new RegExp(`^${pct}\\s%`),
      ),
    )
  return { canvas, panel, card: within(card), hud, speedIs }
}

/** Ladder off: the card keeps its switch and says what the ladder does. Switching it on starts
 * from the clip's best clean pass (80 %) and says so in the PedalHud. */
export const LadderOff: Story = {
  render: ladderScreen(null),
  play: async ({ canvasElement }) => {
    const { canvas, card, hud, speedIs } = await ladderCard(canvasElement)
    const toggle = card.getByRole('switch', { name: m['ladder.title']() })
    await expect(toggle).not.toBeChecked()
    await expect(card.getByText(m['ladder.off_hint']())).toBeVisible()
    await expect(card.queryByRole('img')).toBeNull()
    await userEvent.click(toggle)
    await appears(await card.findByRole('img', { name: '80 percent now, 85 percent next' }))
    await waitFor(() => expect(hud()).toHaveTextContent(/Speed 80\s% · ladder/))
    await appears(await canvas.findByRole('img', { name: /^Speed: 80\s%.*→ 100/ }))
    await speedIs(80)
  },
}

/** 'On for new loops' in Settings (off by default): a new loop starts on the ladder at 70 %, and
 * a learner already slower than that keeps their speed as the first rung. */
export const LadderOnForNewLoops: Story = {
  beforeEach: () => {
    usePracticeDefaults.getState().update({ ladderNewLoops: true })
    return () => usePracticeDefaults.getState().update({ ladderNewLoops: false })
  },
  render: screen(ALL, {}, { loop: '5-6', tab: 'loop' }),
  play: async ({ canvasElement }) => {
    const { canvas, card, hud, speedIs } = await ladderCard(canvasElement)
    await appears(await card.findByRole('img', { name: '70 percent now, 75 percent next' }))
    await waitFor(() => expect(hud()).toHaveTextContent(/Speed 70\s% · ladder/))
    await appears(await canvas.findByRole('img', { name: /^Speed: 70\s%.*→ 100/ }))
    await speedIs(70)
  },
}

/** A new loop with the setting off (the default): the card is there, the ladder is off and the
 * speed stays where it was. */
export const LadderOffForNewLoops: Story = {
  render: screen(ALL, {}, { loop: '5-6', tab: 'loop' }),
  play: async ({ canvasElement }) => {
    const { canvas, card } = await ladderCard(canvasElement)
    await expect(card.getByRole('switch', { name: m['ladder.title']() })).not.toBeChecked()
    await expect(canvas.getByRole('img', { name: /^Speed: 100\s%/ })).toBeVisible()
    await expect(canvas.queryByRole('img', { name: /→ 100/ })).toBeNull()
  },
}

/** On, at the first rung: nothing done yet, the summary names the pass that moves up. */
export const LadderAtStart: Story = {
  render: ladderScreen(storyLadder()),
  play: async ({ canvasElement }) => {
    const { canvas, card, speedIs } = await ladderCard(canvasElement)
    await expect(card.getByRole('switch', { name: m['ladder.title']() })).toBeChecked()
    await expect(card.getByRole('img', { name: '70 percent now, 75 percent next' })).toBeVisible()
    await expect(
      card.getByText(
        /^Up 5\s% after 3 clean passes\. Clean pass 1 of 3 at 70\s%\. Pass 3 moves you to 75\s%\.$/,
      ),
    ).toBeVisible()
    // The loop's badge on the music names the pass, the readout the goal (27 §3.7.1).
    await waitFor(
      () =>
        expect(canvasElement.querySelector('[data-slot=loop-badge]')).toHaveTextContent(
          /^Loop · bars 5–6 · pass 1 of 3 at 70\s%/,
        ),
      { timeout: 10_000 },
    )
    await appears(
      await canvas.findByRole('img', {
        name: /^Speed: 70\s% · 70\sBPM · → 100, ladder goal 100\s%$/,
      }),
    )
    await speedIs(70)
  },
}

/** Climbing (Main.dc.html): 70 done, 75 current. Two more clean passes (C) move it to 80 %: the
 * rungs, the summary, the loop bracket and the PedalHud all say so. */
export const LadderClimbing: Story = {
  render: ladderScreen(storyLadder({ current_pct: 75, clean_count: 1 })),
  play: async ({ canvasElement }) => {
    const { canvas, card, hud, speedIs } = await ladderCard(canvasElement)
    await expect(
      card.getByRole('img', { name: '70 percent done, 75 percent now, 80 percent next' }),
    ).toBeVisible()
    await expect(
      card.getByText(/Clean pass 2 of 3 at 75\s%\. Pass 3 moves you to 80\s%\.$/),
    ).toBeVisible()
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot=loop-badge]')).toHaveTextContent(
        /Loop · bars 5–6 · pass 2 of 3 at 75\s%/,
      ),
    )
    await userEvent.keyboard('c')
    await appears(await card.findByText(/Clean pass 3 of 3 at 75\s% moves you to 80\s%\.$/))
    await userEvent.keyboard('c')
    await appears(
      await card.findByRole('img', {
        name: '70 and 75 percent done, 80 percent now, 85 percent next',
      }),
    )
    await waitFor(() => expect(hud()).toHaveTextContent(/Speed 80\s% · ladder/))
    await appears(await canvas.findByRole('img', { name: /^Speed: 80\s%/ }))
    await speedIs(80)
  },
}

/** Dropping back: two "Not yet" in a row (N) at 80 % go down one rung to 75 %. */
export const LadderDroppingBack: Story = {
  render: ladderScreen(storyLadder({ current_pct: 80, clean_count: 1 })),
  play: async ({ canvasElement }) => {
    const { card, hud, speedIs } = await ladderCard(canvasElement)
    await expect(
      card.getByRole('img', { name: '70 and 75 percent done, 80 percent now, 85 percent next' }),
    ).toBeVisible()
    await userEvent.keyboard('n')
    await expect(card.getByRole('img', { name: /80 percent now/ })).toBeVisible()
    await userEvent.keyboard('n')
    await appears(
      await card.findByRole('img', { name: '70 percent done, 75 percent now, 80 percent next' }),
    )
    await waitFor(() => expect(hud()).toHaveTextContent(/Speed 75\s% · ladder/))
    await expect(card.getByText(/Clean pass 1 of 3 at 75\s%/)).toBeVisible()
    await speedIs(75)
  },
}

/** At the goal, keep looping: every rung before it done, and the summary says it keeps going. */
export const LadderAtGoalKeep: Story = {
  render: ladderScreen(storyLadder({ current_pct: 100, clean_count: 3 })),
  play: async ({ canvasElement }) => {
    const { canvas, card, speedIs } = await ladderCard(canvasElement)
    await expect(
      card.getByRole('img', { name: '70 to 95 percent done, at the goal of 100 percent' }),
    ).toBeVisible()
    await expect(
      card.getByText(/You're at the goal: the loop keeps going at 100\s%\.$/),
    ).toBeVisible()
    await userEvent.keyboard('c')
    await appears(await canvas.findByRole('img', { name: /^Speed: 100\s%/ }))
    await speedIs(100)
  },
}

/** At the goal with Stop chosen: the last clean pass ends the loop. */
export const LadderAtGoalStop: Story = {
  render: ladderScreen(storyLadder({ current_pct: 100, clean_count: 2, on_goal: 'stop' })),
  play: async ({ canvasElement }) => {
    const { card, speedIs } = await ladderCard(canvasElement)
    await expect(card.getByText(/Clean pass 3 of 3 at 100\s% ends the loop\.$/)).toBeVisible()
    await speedIs(100)
  },
}

/** Long values: Goal 110 %, Step 1 %, 12 clean passes. 61 rungs show as the nine around the
 * current one, and nothing spills out of the column. */
export const LadderLongValues: Story = {
  render: ladderScreen(
    storyLadder({
      start_pct: 50,
      end_pct: 110,
      step_pct: 1,
      plays_per_step: 12,
      current_pct: 78,
      clean_count: 11,
    }),
  ),
  play: async ({ canvasElement }) => {
    const { canvas, panel, card, speedIs } = await ladderCard(canvasElement)
    await expect(
      card.getByRole('img', { name: '50 to 77 percent done, 78 percent now, 79 percent next' }),
    ).toBeVisible()
    await expect(card.getByRole('textbox', { name: m['ladder.goal']() })).toHaveValue('110')
    await expect(card.getByRole('textbox', { name: m['ladder.step']() })).toHaveValue('1')
    await expect(card.getByRole('textbox', { name: m['ladder.passes']() })).toHaveValue('12')
    await expect(canvas.getByRole('img', { name: /→ 110/ })).toBeInTheDocument()
    await expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth)
    await speedIs(78)
  },
}

/** Every ladder setting is a stepper in place, no chip or popover (12 §5): its − and + are 48 px
 * targets (26 §8), and a step changes the ladder at once. */
export const LadderSteppers: Story = {
  render: ladderScreen(storyLadder()),
  play: async ({ canvasElement }) => {
    const { card, speedIs } = await ladderCard(canvasElement)
    const fields = card.getAllByRole('textbox')
    await expect(fields.map((field) => field.getAttribute('aria-label'))).toEqual([
      m['ladder.start'](),
      m['ladder.goal'](),
      m['ladder.step'](),
      m['ladder.passes'](),
      m['ladder.back_down'](),
    ])
    const fewer = card.getByRole('button', { name: m['ladder.fewer_passes']() })
    await atLeast(fewer, 40)
    await userEvent.click(fewer)
    await appears(await card.findByText(/^Up 5\s% after 2 clean passes\./))
    // Raising the start past the speed moves the loop onto the new first rung.
    await userEvent.click(card.getByRole('button', { name: m['ladder.start_raise']() }))
    await appears(await card.findByRole('img', { name: '75 percent now, 80 percent next' }))
    await speedIs(75)
  },
}

/** Back down after misses (0 turns it off), count-in before each pass, at the goal: in view
 * beside the rest, nothing folded under More. */
export const LadderMore: Story = {
  render: ladderScreen(storyLadder()),
  play: async ({ canvasElement }) => {
    const { card, speedIs } = await ladderCard(canvasElement)
    const fewer = card.getByRole('button', { name: m['ladder.fewer_misses']() })
    await expect(card.getByText('After 2 misses in a row, one step down.')).toBeVisible()
    await userEvent.click(fewer)
    await userEvent.click(fewer)
    await waitFor(() => expect(card.getByText(m['ladder.back_down_off']())).toBeVisible())
    await expect(card.getByRole('switch', { name: m['ladder.count_in_each']() })).toBeChecked()
    await userEvent.click(card.getByRole('button', { name: m['ladder.on_goal_stop']() }))
    await waitFor(() =>
      expect(card.getByRole('button', { name: m['ladder.on_goal_stop']() })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    )
    await speedIs(70)
  },
}

/** The ladder in Light at 1440: done rungs carry the 1 px edge (V16). */
export const LadderDaylight: Story = {
  render: ladderScreen(storyLadder({ current_pct: 80 })),
  globals: { appearance: 'light', viewport: { value: 'desktop1440' } },
  play: async ({ canvasElement }) => {
    const { card, speedIs } = await ladderCard(canvasElement)
    const ladder = card.getByRole('img', { name: /80 percent now/ })
    const done = ladder.querySelector('[data-state=done]') as HTMLElement
    const upcoming = ladder.querySelector('[data-state=upcoming]') as HTMLElement
    await expect(getComputedStyle(done).boxShadow).not.toBe('none')
    await expect(getComputedStyle(upcoming).boxShadow).not.toBe(getComputedStyle(done).boxShadow)
    await speedIs(80)
  },
}

/** The ladder at 1180 (Main.dc.html's narrower frame). */
export const Ladder1180: Story = {
  render: ladderScreen(storyLadder({ current_pct: 75, clean_count: 1 })),
  globals: { viewport: { value: 'desktop1180' } },
  play: async ({ canvasElement }) => {
    const { panel, card, speedIs } = await ladderCard(canvasElement)
    await expect(card.getByRole('img', { name: /75 percent now/ })).toBeVisible()
    await expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth)
    await speedIs(75)
  },
}

/** `v1.speed_trainer` off: no ladder column, no goal in the readout; the rest of Loop stays. */
export const LadderFlagOff: Story = {
  render: ladderScreen(storyLadder(), { ladderFlagOff: true }),
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    const canvas = behind(canvasElement)
    const panel = await toolDialog(canvasElement, 'Loop')
    await waitFor(() => expect(summaryOf(panel)).toMatch(/^Bars 5–6/))
    await expect(within(panel).queryByRole('region', { name: m['ladder.title']() })).toBeNull()
    await expect(canvas.queryByRole('img', { name: /→ 100/ })).toBeNull()
    await expect(within(panel).getByText('Chorus riff')).toBeVisible()
  },
}

/** Saved clips: the ink dot on the one playing, "bars 5–6 · best 80 %", and a More menu per
 * row. Another clip's row loops it as it was left (no ladder on that one). */
export const SavedClips: Story = {
  render: ladderScreen(storyLadder()),
  play: async ({ canvasElement }) => {
    const { panel } = await ladderCard(canvasElement)
    const chorus = within(panel).getByRole('button', { name: /^Chorus riff/ })
    await expect(chorus).toHaveAttribute('aria-current', 'true')
    await expect(chorus).toHaveTextContent(/bars 5–6 · best 80\s%/)
    await atLeast(within(panel).getByRole('button', { name: 'More for Chorus riff' }), 48)
    await userEvent.click(within(panel).getByRole('button', { name: /^Bridge bends/ }))
    await waitFor(() => expect(summaryOf(panel)).toMatch(/^Bars 3–4/))
    await expect(within(panel).getByRole('switch', { name: m['ladder.title']() })).not.toBeChecked()
  },
}

/** Rename in progress: the row's name becomes a field holding the old name, selected. Escape
 * keeps the name. */
export const ClipRename: Story = {
  render: ladderScreen(storyLadder()),
  play: async ({ canvasElement }) => {
    const { panel } = await ladderCard(canvasElement)
    await userEvent.click(within(panel).getByRole('button', { name: 'More for Bridge bends' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('menuitem', { name: m['practice.clip_rename']() }))
    const field = await within(panel).findByRole('textbox', { name: 'New name for Bridge bends' })
    await waitFor(() => expect(field).toHaveFocus())
    await expect(field).toHaveValue('Bridge bends')
    await userEvent.keyboard('Bridge, slower')
    await expect(field).toHaveValue('Bridge, slower')
    await expect(
      within(panel).getByRole('button', { name: m['practice.clip_rename_save']() }),
    ).toBeEnabled()
  },
}

/** Delete with Undo (26 §8: undoable, no confirm): the row goes at once, the toast offers Undo,
 * and Undo brings the same clip back. */
export const ClipDeleteUndo: Story = {
  render: () => <Toaster closeLabel={m['system.close']()}>{ladderScreen(storyLadder())()}</Toaster>,
  play: async ({ canvasElement }) => {
    const { panel } = await ladderCard(canvasElement)
    await userEvent.click(within(panel).getByRole('button', { name: 'More for Bridge bends' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('menuitem', { name: m['practice.clip_delete']() }))
    await waitFor(() =>
      expect(within(panel).queryByRole('button', { name: /^Bridge bends/ })).toBeNull(),
    )
    await appears(await body.findByText('Deleted Bridge bends'))
    await userEvent.click(body.getByRole('button', { name: m['practice.clip_undo']() }))
    await appears(await within(panel).findByRole('button', { name: /^Bridge bends/ }))
    await expect(within(panel).getByRole('button', { name: /^Bridge bends/ })).toHaveTextContent(
      /bars 3–4 · best 65\s%/,
    )
  },
}

const OTHER_SONG = '00000000-0000-4000-8000-0000000000ff'
let openSong: (songId: string) => void = () => undefined
/** What the screen saved of its songs, oldest first. */
let songSaves: { id: string; speed: number | undefined; clip: string | null | undefined }[] = []
const keepSongs = () => {
  songSaves = []
  answerLocally({
    handles: ([group, procedure]) => group === 'songs' && procedure === 'update',
    call: async (_path, input) => {
      const { id, player_state } = input as {
        id: string
        player_state?: { speed_pct?: number; selected_loop_id?: string | null }
      }
      if (player_state) {
        const { speed_pct: speed, selected_loop_id: clip } = player_state
        songSaves.push({ id, speed, clip })
      }
      return {}
    },
  })
  return () => answerLocally(undefined)
}
function TwoSongs() {
  const [songId, setSongId] = useState<string>(SONG_ID)
  openSong = setSongId
  return <PracticePage songId={songId} search={{}} fetchAudio={tone} />
}

/** Straight from one song's practice to another that is already loaded (the command palette): it
 * opens as that song was left, and what changes there is saved on it (13 §5). */
export const AnotherSong: Story = {
  beforeEach: keepSongs,
  render: () => (
    <AppStory
      path={`/songs/${SONG_ID}/practice`}
      seed={(client) => {
        seed(ALL)(client)
        // The other song is the same one under its own id, left at 80 %.
        const other = (value: unknown) =>
          JSON.parse(JSON.stringify(value).replaceAll(SONG_ID, OTHER_SONG))
        for (const { queryKey, state } of client.getQueryCache().getAll()) {
          if (state.data === undefined || !JSON.stringify(queryKey).includes(SONG_ID)) continue
          client.setQueryData(other(queryKey), other(state.data))
        }
        client.setQueryData(
          orpc.songs.get.queryKey({ input: { id: OTHER_SONG } }),
          (song) => song && { ...song, player_state: { speed_pct: 80 } },
        )
      }}
    >
      <TwoSongs />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    await playable(canvasElement)
    const last = (save: { id: string; speed: number }) =>
      waitFor(() => expect(songSaves.at(-1)).toEqual({ ...save, clip: null }), { timeout: 10_000 })
    await last({ id: SONG_ID, speed: 100 })
    songSaves = []
    openSong(OTHER_SONG)
    await last({ id: OTHER_SONG, speed: 80 })
    await playable(canvasElement)
    await userEvent.keyboard(',')
    await last({ id: OTHER_SONG, speed: 75 })
    await expect(songSaves.filter(({ id }) => id === SONG_ID)).toEqual([])
  },
}

/** What is left unsaved is sent as the page goes, the Fix page saves nothing of its own over it, and
 * Practice comes back from there as it was: the clip looped and the speed (12 §4, 13 §5). */
export const ThereAndBack: Story = {
  beforeEach: keepSongs,
  render: screen(ALL, { clips: [storyClip(1, 'Riff', 2, 3)] }),
  play: async ({ canvasElement }) => {
    const canvas = await playable(canvasElement)
    const clip = storyClip(1, 'Riff', 2, 3).id
    await loopIsOn(canvasElement)
    await waitFor(() => expect(songSaves.at(-1)).toEqual({ id: SONG_ID, speed: 100, clip }), {
      timeout: 5_000,
    })
    await userEvent.keyboard(',')
    window.dispatchEvent(new Event('pagehide'))
    // At once: a change is otherwise sent a second after the last one.
    await waitFor(() => expect(songSaves.at(-1)).toEqual({ id: SONG_ID, speed: 95, clip }), {
      timeout: 500,
    })
    const saves = songSaves.length
    await userEvent.keyboard('e')
    const back = await canvas.findByRole(
      'button',
      { name: m['fix.back_to_practice']() },
      { timeout: 20_000 },
    )
    await new Promise((resolve) => setTimeout(resolve, 1_500))
    await expect(songSaves).toHaveLength(saves)
    await userEvent.click(back)
    await playable(canvasElement)
    await expect(await loopIsOn(canvasElement)).toHaveAccessibleName('Loop: Bars 2–3')
    await waitFor(() => expect(songSaves.length).toBeGreaterThan(saves), { timeout: 5_000 })
    await expect(songSaves.at(-1)).toEqual({ id: SONG_ID, speed: 95, clip })
  },
}
