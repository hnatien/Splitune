import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { useRouterState } from '@tanstack/react-router'
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test'
import { orpc } from '@/lib/api'
import { meQuery } from '@/lib/session'
import { appears, expectSegment, expectTargets } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import { memoryOutbox } from '../practice/model/outbox-memory'
import { configurePracticeSync } from '../practice/model/practice-sync'
import { progressQuery } from '../practice/progress-data'
import { climb, type StorySession, storyProgress } from '../practice/progress-story-data'
import { AppShell } from '../shell/app-shell'
import {
  analysis,
  detail,
  LIBRARY,
  ME,
  STATS,
  WORKER_OFFLINE,
  WORKER_ONLINE,
} from '../story-fixtures'
import { LibraryPage, type LibrarySearch } from './library-page'
import { LibrarySkeleton } from './library-skeleton'
import { libraryQuery, statsQuery, workerStatusQuery } from './queries'
import { RevisitList } from './revisit-list'
import { WeekStrip } from './week-strip'

// Library screen states (27 §3.5, §4), each in Dark, the full library also in Light.
const meta = {
  title: 'Screens/Library',
  parameters: { layout: 'fullscreen' },
  // Progress reads the practice outbox: an empty one per story, not what other stories left.
  beforeEach: () => configurePracticeSync({ db: memoryOutbox() }),
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const PHONE = { viewport: { value: 'mobile2', isRotated: false } }
const TABLET = { viewport: { value: 'tablet', isRotated: false } }
const DAYLIGHT = { appearance: 'light' }

// Covers and empty states rise in (26 §10), each a moment after the one before: wait for the
// entrance rather than sampling mid-way.
const settled = (element: HTMLElement) => waitFor(() => expect(element).toBeVisible())

// Progress (s39): "Chorus riff" (bars 17–20 of Riff in A minor) climbed from 60 to 85 % over nine
// sessions, the last yesterday; Bridge bends 6 days ago, an unnamed loop 9 days ago and two clips
// 12 and 20 days ago (only three are worth a revisit). Practised on 4 of the last 7 days.
const songId = (n: number) => LIBRARY[n - 1]?.id ?? ''
const loop = (n: number, song: number, name: string | null, from: number, to: number) => ({
  id: `00000000-0000-4000-c000-${String(n).padStart(12, '0')}`,
  song_id: songId(song),
  name,
  start_bar: from - 1,
  start_beat: 1,
  end_bar: to - 1,
  end_beat: 4,
  start_s: 2 * (from - 1),
  end_s: 2 * to,
  rest_between: 'none' as const,
  count_in_bars: 1,
  trainer: null,
  best_clean_tempo_pct: null,
  created_at: '2026-10-22T10:00:00Z',
})
const CHORUS = {
  ...loop(1, 1, 'Chorus riff', 17, 20),
  best_clean_tempo_pct: 85,
  trainer: {
    start_pct: 60,
    end_pct: 100,
    step_pct: 5,
    plays_per_step: 3,
    count_in_each_pass: false,
    drop_after_misses: 2,
    on_goal: 'keep' as const,
    current_pct: 75,
  },
}
const BRIDGE = { ...loop(2, 4, 'Bridge bends', 3, 4), best_clean_tempo_pct: 65 }
const LOOSE = { ...loop(3, 5, null, 9, 12), best_clean_tempo_pct: 90 }
const SOLO = { ...loop(4, 6, 'Solo run', 25, 28), best_clean_tempo_pct: 55 }
const INTRO = { ...loop(5, 6, 'Intro', 1, 4), best_clean_tempo_pct: 50 }
const LOOPS = [CHORUS, BRIDGE, LOOSE, SOLO, INTRO]
const on = (clip: (typeof LOOPS)[number]) => ({
  id: clip.id,
  song_id: clip.song_id,
  name: clip.name,
})
const SESSIONS: StorySession[] = [
  { daysAgo: 27, minutes: 18, passes: climb(55, 60), clip: on(CHORUS) },
  { daysAgo: 24, minutes: 20, passes: climb(60, 65), clip: on(CHORUS) },
  { daysAgo: 20, minutes: 15, passes: climb(45, 50, 1), clip: on(INTRO) },
  { daysAgo: 20, minutes: 22, passes: climb(60, 70), clip: on(CHORUS) },
  { daysAgo: 16, minutes: 12, passes: climb(65, 70), clip: on(CHORUS) },
  { daysAgo: 13, minutes: 25, passes: climb(65, 75), clip: on(CHORUS) },
  { daysAgo: 12, minutes: 14, passes: climb(50, 55), clip: on(SOLO) },
  { daysAgo: 9, minutes: 16, passes: climb(70, 75), clip: on(CHORUS) },
  { daysAgo: 9, minutes: 10, passes: climb(85, 90), clip: on(LOOSE) },
  { daysAgo: 6, minutes: 7, passes: climb(60, 65), clip: on(BRIDGE) },
  { daysAgo: 5, minutes: 12, passes: climb(70, 80), clip: on(CHORUS) },
  { daysAgo: 3, minutes: 31, passes: climb(70, 80), clip: on(CHORUS) },
  { daysAgo: 1, minutes: 24, passes: climb(70, 85), clip: on(CHORUS) },
]
const LIBRARY_PROGRESS = storyProgress(SESSIONS)

/** A waveform for a fixture song: a quiet start, two fuller passages and a tail. */
const waveform = (n: number) =>
  Array.from({ length: 96 }, (_, slice) => {
    const x = slice / 95
    const shape =
      0.3 + 0.35 * Math.sin(Math.PI * x) + (x > 0.3 && x < 0.45 ? 0.2 : 0) + (x > 0.7 ? 0.25 : 0)
    const grain = 0.75 + 0.25 * Math.sin(slice * (1.7 + n * 0.37))
    return Math.round(Math.min(1, x > 0.96 ? 0.08 : shape * grain) * 100)
  })

// What the library's covers need, on top of the shared fixtures: the songs that were opened have a
// waveform and the place the learner stopped; the rest have the bare groove.
const STOPPED_AT = [71, 0, 0, 150, 30, 190]
const SONGS = LIBRARY.map((entry, index) =>
  entry.last_opened_at === null
    ? entry
    : {
        ...entry,
        waveform: waveform(index),
        player_state: { position_s: STOPPED_AT[index] ?? 0 },
      },
)
// A song added by a video link: its cover is the video's still.
const LINKED = {
  ...(SONGS[3] as (typeof SONGS)[number]),
  id: '00000000-0000-4000-8000-000000000099',
  title: 'Big Buck Bunny theme',
  source_kind: 'url' as const,
  source_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
}

function seed(songs = SONGS, worker = WORKER_ONLINE, filters: LibrarySearch = {}) {
  return (client: QueryClient) => {
    client.setQueryData(
      progressQuery.queryKey,
      songs.length > 0 ? LIBRARY_PROGRESS : { clips: [], sessions: [] },
    )
    client.setQueryData(['practice-outbox'], { sessions: [], attempts: [] })
    for (const n of [1, 4, 5, 6]) {
      client.setQueryData(orpc.loops.list.queryKey({ input: { id: songId(n) } }), {
        items: LOOPS.filter((l) => l.song_id === songId(n)),
      })
      client.setQueryData(orpc.songs.get.queryKey({ input: { id: songId(n) } }), detail(n, null))
    }
    const pages = { pages: [{ items: songs, next_cursor: null }], pageParams: [undefined] }
    client.setQueryData(libraryQuery(filters).queryKey, pages)
    client.setQueryData(libraryQuery({}).queryKey, {
      pages: [{ items: filters.q || filters.instrument ? SONGS : songs, next_cursor: null }],
      pageParams: [undefined],
    })
    client.setQueryData(workerStatusQuery.queryKey, worker)
    client.setQueryData(statsQuery.queryKey, STATS)
    client.setQueryData(meQuery.queryKey, ME)
    // A failure another run can get past, so the row offers one.
    const lost = {
      ...analysis(7, 'failed'),
      stages: { decode: { status: 'failed' as const, error_code: 'worker_lost' } },
    }
    for (const run of [analysis(2, 'running'), analysis(3, 'queued'), lost]) {
      client.setQueryData(orpc.analyses.get.queryKey({ input: { id: run.id } }), run)
    }
  }
}

const Screen = ({ search = {} }: { search?: LibrarySearch }) => (
  <AppShell me={ME}>
    <LibraryPage search={search} />
  </AppShell>
)

const populated = () => (
  <AppStory path="/library" seed={seed()}>
    <Screen />
  </AppStory>
)

const main = (canvasElement: HTMLElement) =>
  within(canvasElement.querySelector('main') as HTMLElement)

/** The titles of the songs in one group, by its name. */
const groupTitles = (canvasElement: HTMLElement, name: string) =>
  [
    ...within(canvasElement)
      .getByRole('region', { name })
      .querySelectorAll('[data-slot=song-tile-title]'),
  ].map((title) => title.textContent)

/** A song's entry, on the shelf or in a queue, by the start of its title. */
const entry = (canvas: ReturnType<typeof within>, title: RegExp) =>
  canvas.getByRole('link', { name: title }).closest('[data-song]') as HTMLElement

/** The line that explains a song's state is shown whole: it wraps under the title, never cut off. */
const linesWhole = async (canvasElement: HTMLElement) => {
  const lines = [...canvasElement.querySelectorAll<HTMLElement>('[data-slot=song-status-line]')]
  await expect(lines.length).toBeGreaterThan(2)
  for (const line of lines) {
    await expect(line.scrollWidth, line.textContent ?? '').toBeLessThanOrEqual(line.clientWidth)
    await expect(getComputedStyle(line).textOverflow).not.toBe('ellipsis')
  }
}

const playPopulated: Story['play'] = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await appears(await canvas.findByRole('heading', { level: 1, name: 'Library' }))
  // Every state is a glyph and words (26 §12.2), never a tinted pill.
  for (const label of [
    'Isolating your part',
    'Queued',
    'Chords only',
    'Partial',
    'Stems expired',
    'Failed',
    'Upload not finished',
  ]) {
    const words = await canvas.findByText(label)
    await expect(words.closest('[data-slot=status]')?.querySelector('svg')).not.toBeNull()
  }
  await expect(canvasElement.querySelector('[data-slot=badge]')).toBeNull()
  // A song that is simply ready says nothing: being on the shelf in colour is how it says so.
  await expect(canvas.queryByText('Ready')).toBeNull()
  // What can't be played yet is a row, what can is a cover, each in the list's order. The song on
  // the stand would be the shelf's first, so the shelf leaves it out.
  await expect(groupTitles(canvasElement, 'Needs you')).toEqual([
    'Old practice take',
    'Corrupted voice memo',
    'Song from the bus',
  ])
  await expect(groupTitles(canvasElement, 'Getting ready')).toEqual([
    'Walking bass in F',
    'Campfire strumming',
  ])
  await expect(groupTitles(canvasElement, 'Ready to practise')).toEqual([
    'Ballad with a capo',
    expect.stringMatching(/^Indie Rock/),
  ])
  // The song on the stand: the one opened last, with its clip and what it works towards.
  const stand = canvas.getByRole('region', { name: 'Pick up where you left off' })
  const lead = within(stand)
  await expect(lead.getByRole('heading', { level: 2, name: 'Riff in A minor' })).toBeVisible()
  await expect(lead.getByText(/^Guitar · yesterday, 24\smin$/)).toBeVisible()
  await expect(lead.getByText('Chorus riff, bars 17–20')).toBeVisible()
  await expect(lead.getByText(/^Ladder at 75\s% → 100\s%$/)).toBeVisible()
  await expect(lead.getByText(/^Best clean 85\s%$/)).toBeVisible()
  await expect(lead.getByText(/^Yesterday's first clean pass: 70\s%$/)).toBeVisible()
  // Its waveform opens at the place the learner stopped, the clip marked over it.
  await expect(lead.getByRole('slider', { name: 'Where to start' })).toHaveAttribute(
    'aria-valuetext',
    '1:11 of 3:34',
  )
  await expect(stand.querySelector('[data-slot=start-point-clip]')).not.toBeNull()
  // This week: the time, what it came to and seven day bars, never a streak or a missed day.
  const week = within(canvas.getByRole('region', { name: 'This week' }))
  await expect(week.getByRole('img', { name: 'Practised on 4 of the last 7 days' })).toBeVisible()
  await expect(week.getByText(/^1\sh 14 this week$/)).toBeVisible()
  await expect(week.getByText(/clean passes · \+10\s% on Chorus riff$/)).toBeVisible()
  await expect(canvasElement.textContent).not.toMatch(/streak|missed|in a row/i)
  // Worth a revisit: three clips, the newest first, each opening Practice on its bars.
  const revisit = within(canvas.getByRole('region', { name: 'Worth a revisit' }))
  const links = revisit.getAllByRole('link')
  await expect(links.map((link) => link.textContent)).toEqual([
    'Bridge bends',
    'Bars 9–12',
    'Solo run',
  ])
  await expect(revisit.getByText(/^Ballad with a capo · 6 days ago · best 65\s%$/)).toBeVisible()
  await expect(links[0]).toHaveAttribute(
    'href',
    `/songs/${songId(4)}/practice?loop=3-4&tab=progress`,
  )
  // What each state means and what to do, beside it.
  await settled(await canvas.findByText('Opens when the analysis has finished'))
  await settled(await canvas.findByText('Add stems + tab with a Full analysis'))
  await settled(await canvas.findByText(/^About \d+(–\d+)?\smin left$/))
  await settled(await canvas.findByText(/This didn't use an analysis\./))
  await linesWhole(canvasElement)
  await expect(
    canvas.getByRole('button', { name: 'Try again: Corrupted voice memo' }),
  ).toBeVisible()
  await expect(
    canvas.getByRole('button', { name: 'Re-create stems: Old practice take' }),
  ).toBeVisible()
  // A cover: the waveform once the song has been opened, and grey while it can't be played.
  const cover = (title: RegExp) =>
    entry(canvas, title).querySelector('[data-slot=song-cover]') as HTMLElement
  await expect(cover(/^Ballad with a capo/)).toHaveAttribute('data-shows', 'groove')
  await expect(cover(/^Ballad with a capo/)).not.toHaveAttribute('data-waiting')
  await expect(cover(/^Walking bass in F/)).toHaveAttribute('data-waiting')
  const box = cover(/^Ballad with a capo/).getBoundingClientRect()
  await expect(Math.abs(box.width - box.height)).toBeLessThan(1)
  // The shelf closes with the place for the next song, which is not a second filled control.
  const add = canvas.getByRole('button', { name: /^Add a song/ })
  await expect(add).toHaveAttribute('aria-keyshortcuts', 'A')
  await expect(add.closest('ul')).toBe(entry(canvas, /^Indie Rock/).closest('ul'))
  // A whole entry opens Practice; its menu is a 44 px target above it.
  await expect(canvas.getByRole('link', { name: /^Ballad with a capo/ })).toHaveAttribute(
    'href',
    `/songs/${songId(4)}/practice?ask=part`,
  )
  await expectTargets(canvas.getAllByRole('button', { name: /^More for / }))
  // Resume is the page's one filled control (the play disc on a cover is only its hover).
  const resume = canvas.getByRole('link', { name: 'Resume at 1:11' })
  await expect(resume).toHaveAttribute('href', `/songs/${songId(1)}/practice?ask=part`)
  const ink = document.createElement('span')
  ink.className = 'bg-primary'
  canvasElement.append(ink)
  const fill = getComputedStyle(ink).backgroundColor
  ink.remove()
  const filled = [...canvasElement.querySelectorAll('main a, main button')].filter(
    (control) => getComputedStyle(control).backgroundColor === fill,
  )
  await expect(filled).toEqual([resume])
}

export const Populated: Story = { render: populated, play: playPopulated }
export const PopulatedDaylight: Story = {
  render: populated,
  play: playPopulated,
  globals: DAYLIGHT,
}
export const PopulatedIncreasedContrast: Story = {
  render: populated,
  play: playPopulated,
  globals: { contrast: 'more' },
}

// Phones (27 §3.5 Phone): two covers to a row; an action takes its own line under a row's words; no
// revisit rows.
const playPhone: Story['play'] = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  const walking = await canvas.findByRole('link', { name: /^Walking bass in F/ })
  const row = walking.closest('[data-slot=song-row]') as HTMLElement
  await settled(await within(row).findByText('Isolating your part'))
  await expect(row.getBoundingClientRect().width).toBeGreaterThan(window.innerWidth - 40)
  await expect(walking.scrollWidth).toBeLessThanOrEqual(walking.clientWidth)
  const reason = await canvas.findByText(/This didn't use an analysis\./)
  await settled(reason)
  await expect(
    canvas.getByRole('button', { name: 'Try again: Corrupted voice memo' }).getBoundingClientRect()
      .top,
  ).toBeGreaterThanOrEqual(reason.getBoundingClientRect().bottom)
  await linesWhole(canvasElement)
  await expect(canvas.getByRole('region', { name: 'Pick up where you left off' })).toBeVisible()
  // Resume takes the panel's width on a phone.
  const resume = canvas.getByRole('link', { name: 'Resume at 1:11' })
  await expect(resume.getBoundingClientRect().width).toBeGreaterThan(window.innerWidth - 80)
  await expect(canvas.getByRole('img', { name: 'Practised on 4 of the last 7 days' })).toBeVisible()
  await expect(canvas.queryByRole('region', { name: 'Worth a revisit' })).toBeNull()
  await expect(canvas.getByRole('group', { name: 'Instrument' })).toBeVisible()
  await expect(canvas.getByRole('searchbox', { name: 'Filter by title' })).toBeVisible()
  const tops = [entry(canvas, /^Ballad with a capo/), entry(canvas, /^Indie Rock/)].map(
    (tile) => tile.offsetTop,
  )
  await expect(tops[0]).toBe(tops[1])
  // Nothing is wider than the screen.
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth)
}
export const PopulatedPhone: Story = { render: populated, play: playPhone, globals: PHONE }

// Tablet: three covers to a row.
export const PopulatedTablet: Story = {
  render: populated,
  globals: TABLET,
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await canvas.findByRole('link', { name: /^Walking bass in F/ })
    const shelf = entry(canvas, /^Ballad with a capo/).parentElement as HTMLElement
    const tops = [...shelf.children].map((item) => (item as HTMLElement).offsetTop)
    await expect(tops).toHaveLength(3)
    await expect(new Set(tops).size).toBe(1)
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth)
  },
}

// The waveform is where to start from (27 §3.5): a slider that opens at the place the learner
// stopped. The button says where practice will begin, and its link carries that place.
const playStartPoint: Story['play'] = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  const slider = await canvas.findByRole<HTMLInputElement>('slider', { name: 'Where to start' })
  await expect(canvas.getByRole('link', { name: 'Resume at 1:11' })).toBeVisible()
  const move = (seconds: number) => fireEvent.change(slider, { target: { value: String(seconds) } })
  await move(120)
  const start = await canvas.findByRole('link', { name: 'Start from 2:00' })
  await expect(start).toHaveAttribute('href', `/songs/${songId(1)}/practice?ask=part&at=120`)
  await expect(slider).toHaveAttribute('aria-valuetext', '2:00 of 3:34')
  // Back near the place the learner stopped means exactly that place.
  await move(72)
  await expect(await canvas.findByRole('link', { name: 'Resume at 1:11' })).toHaveAttribute(
    'href',
    `/songs/${songId(1)}/practice?ask=part`,
  )
  // The keyboard: arrows move it, and Enter starts.
  await move(150)
  slider.focus()
  await userEvent.keyboard('{Enter}')
  await waitFor(() =>
    expect(canvasElement.querySelector('[data-testid=search]')).toHaveTextContent('150'),
  )
}
const startPoint = () => (
  <AppStory path="/library" seed={seed()}>
    <Screen />
    <SearchProbe />
  </AppStory>
)
export const StartPoint: Story = { render: startPoint, play: playStartPoint }

// A song's menu opens from its ⋯ button, and under the pointer on a right-click anywhere on it.
export const SongMenu: Story = {
  render: populated,
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await canvas.findByRole('link', { name: /^Ballad with a capo/ })
    const tile = entry(canvas, /^Ballad with a capo/)
    const box = tile.getBoundingClientRect()
    const at = { clientX: box.left + 40, clientY: box.top + 60 }
    fireEvent.contextMenu(tile, at)
    const menu = await within(document.body).findByRole('menu')
    const item = within(menu).getByRole('menuitem', { name: 'Practise from the start' })
    await waitFor(() => expect(item).toBeVisible())
    await expect(item).toHaveAttribute('href', `/songs/${songId(4)}/practice?at=0&ask=part`)
    await expect(Math.abs(menu.getBoundingClientRect().left - at.clientX)).toBeLessThan(24)
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(within(document.body).queryByRole('menu')).toBeNull())
    await userEvent.click(canvas.getByRole('button', { name: 'More for Ballad with a capo' }))
    await expect(
      await within(document.body).findByRole('menuitem', { name: 'Delete song' }),
    ).toBeInTheDocument()
  },
}

// The filters come from the router here, so the instrument pills and the Show and sort menus
// navigate like the app; each control names its current value.
function RoutedScreen() {
  const search = useRouterState({ select: (state) => state.location.search as LibrarySearch })
  return <Screen search={search} />
}

function SearchProbe() {
  const search = useRouterState({ select: (state) => state.location.search })
  return (
    <output data-testid="search" hidden>
      {JSON.stringify(search)}
    </output>
  )
}

export const Filters: Story = {
  render: () => (
    <AppStory path="/library" seed={seed()}>
      <RoutedScreen />
      <SearchProbe />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const chips = await canvas.findByRole('group', { name: 'Instrument' })
    const all = within(chips).getByRole('button', { name: 'All' })
    await expect(all).toHaveAttribute('aria-pressed', 'true')
    // The chosen one is the filled segment (26 §12.1).
    await expectSegment(all)
    await userEvent.click(within(chips).getByRole('button', { name: 'Bass' }))
    await waitFor(() => expect(canvas.getByTestId('search').textContent).toContain('"bass"'))
    // What is shown is its own control, and its trigger names the filter that is on.
    await userEvent.click(canvas.getByRole('button', { name: 'Show: All' }))
    const show = within(await within(document.body).findByRole('menu'))
    await userEvent.click(await show.findByRole('menuitemradio', { name: 'Failed' }))
    await waitFor(() => expect(canvas.getByTestId('search').textContent).toContain('"failed"'))
    await appears(await canvas.findByRole('button', { name: 'Show: Failed' }))
    await userEvent.click(canvas.getByRole('button', { name: /^Sort by: / }))
    // Looked for in the page, not in "the" menu: the Show menu is still there while it fades out.
    await userEvent.click(
      await within(document.body).findByRole('menuitemradio', { name: 'Title' }),
    )
    await waitFor(() => expect(canvas.getByTestId('search').textContent).toContain('"title"'))
  },
}

// Parts (29 §5, §6): what an analysis found is said with the song and in the filter. The shared fixture's
// songs have no part list, so the story adds one here.
const first = SONGS[0] as (typeof SONGS)[number]
const fourth = SONGS[3] as (typeof SONGS)[number]
const BAND_SONGS = [
  ...SONGS.slice(0, 3),
  { ...fourth, parts: ['guitar' as const, 'bass' as const, 'vocals' as const] },
  ...SONGS.slice(4),
]

/** A song analysed once says how many parts it has, and the filter lists every part a song has:
 * no song here is on vocals, and Vocals can still be chosen. */
export const Parts: Story = {
  render: () => (
    <AppStory path="/library" seed={seed(BAND_SONGS)}>
      <Screen />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await canvas.findByRole('link', { name: /^Ballad with a capo/ })
    await settled(within(entry(canvas, /^Ballad with a capo/)).getByText(/^Guitar · 3 parts/))
    // A song with no part list keeps "{part}" alone.
    await expect(entry(canvas, /^Indie Rock/)).not.toHaveTextContent(/parts/)
    const pills = within(canvas.getByRole('group', { name: 'Instrument' }))
    await expect(pills.getAllByRole('button').map((pill) => pill.textContent)).toEqual([
      'All',
      'Guitar',
      'Bass',
      'Vocals',
    ])
    await expect(BAND_SONGS.some((song) => song.instrument === 'vocals')).toBe(false)
  },
}

// A song that is practised on its finished analysis while a newer one runs (29 §6): an older song
// whose other parts are being found, and a song analysed again.
const RUNNING = { status: 'running' as const, stages_done: 3, stages_total: 12 }
const AGAIN_SONGS = [
  {
    ...first,
    status: 'analysing' as const,
    latest_analysis: { ...(first.latest_analysis as Run), ...RUNNING },
  },
  ...SONGS.slice(1, 3),
  {
    ...fourth,
    status: 'analysing' as const,
    parts: ['guitar' as const, 'bass' as const],
    latest_analysis: { ...(fourth.latest_analysis as Run), ...RUNNING, recommended_view: null },
  },
  ...SONGS.slice(4),
]
type Run = NonNullable<(typeof SONGS)[number]['latest_analysis']>

/** Being analysed again is not "Getting ready": the song stays where it is played from, with its own
 * cover, and one line says what is being worked out. */
export const AnalysedAgain: Story = {
  render: () => (
    <AppStory path="/library" seed={seed(AGAIN_SONGS)}>
      <Screen />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await canvas.findByRole('heading', { level: 1, name: 'Library' })
    await expect(groupTitles(canvasElement, 'Ready to practise')).toEqual([
      'Ballad with a capo',
      expect.stringMatching(/^Indie Rock/),
    ])
    await expect(groupTitles(canvasElement, 'Getting ready')).toEqual([
      'Walking bass in F',
      'Campfire strumming',
    ])
    const stand = canvas.getByRole('region', { name: 'Pick up where you left off' })
    await settled(
      await within(stand).findByText('Finding the other parts. You can keep practising.'),
    )
    await expect(within(stand).getByRole('link', { name: 'Resume at 1:11' })).toBeVisible()
    const ballad = entry(canvas, /^Ballad with a capo/)
    await settled(await within(ballad).findByText('Analysing again. You can keep practising.'))
    await expect(ballad.querySelector('[data-slot=song-cover]')).not.toHaveAttribute('data-waiting')
    // Nothing offers a second analysis while one runs.
    await userEvent.click(canvas.getByRole('button', { name: 'More for Riff in A minor' }))
    const menu = within(await within(document.body).findByRole('menu'))
    // The menu fades in.
    await waitFor(() => expect(menu.getByRole('menuitem', { name: 'Rename' })).toBeVisible())
    await expect(menu.queryByRole('menuitem', { name: 'Analyse again' })).toBeNull()
    await userEvent.keyboard('{Escape}')
    await linesWhole(canvasElement)
  },
}

/** Songs whose state nobody here caused (13 §2, §4): one another device is sending, one whose
 * analysis has stopped moving, one refused for its length and one whose new analysis failed. */
const quiet = analysis(2, 'running')
const HALF_HOUR_AGO = new Date(Date.now() - 31 * 60_000).toISOString()
const STUCK = {
  ...quiet,
  created_at: HALF_HOUR_AGO,
  stages: Object.fromEntries(
    Object.entries(quiet.stages).map(([stage, { status }]) => [
      stage,
      { status, ...(status === 'pending' ? {} : { started_at: HALF_HOUR_AGO }) },
    ]),
  ),
}
const TOO_LONG = {
  ...analysis(7, 'failed'),
  stages: { decode: { status: 'failed' as const, error_code: 'too_long' } },
}
export const Unusual: Story = {
  render: () => (
    <AppStory
      path="/library"
      seed={(client) => {
        seed([
          {
            ...first,
            latest_analysis: { ...(first.latest_analysis as Run), status: 'failed' as const },
          },
          SONGS[1] as (typeof SONGS)[number],
          SONGS[6] as (typeof SONGS)[number],
          { ...(SONGS[7] as (typeof SONGS)[number]), uploading: true },
        ])(client)
        for (const run of [STUCK, TOO_LONG]) {
          client.setQueryData(orpc.analyses.get.queryKey({ input: { id: run.id } }), run)
        }
      }}
    >
      <Screen />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await canvas.findByRole('heading', { level: 1, name: 'Library' })
    const bus = entry(canvas, /^Song from the bus/)
    await settled(await within(bus).findByText('Uploading in another tab or on another device'))
    const bass = entry(canvas, /^Walking bass in F/)
    await settled(await within(bass).findByText('Taking longer than usual'))
    await expect(
      within(bass).getByRole('button', { name: 'Analyse again: Walking bass in F' }),
    ).toBeVisible()
    const memo = entry(canvas, /^Corrupted voice memo/)
    await settled(await within(memo).findByText(/20.minutes/))
    await expect(within(memo).queryByRole('button', { name: /^Try again/ })).toBeNull()
    // The song that was practised before still is.
    const stand = canvas.getByRole('region', { name: 'Pick up where you left off' })
    await expect(within(stand).getByRole('link', { name: /^Resume/ })).toBeVisible()
    await expect(within(stand).getByText(/The new analysis didn't work/)).toBeVisible()
  },
}

export const WorkerOffline: Story = {
  render: () => (
    <AppStory path="/library" seed={seed(SONGS, WORKER_OFFLINE)}>
      <Screen />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await appears(
      await canvas.findByText(
        'Processing machine offline. Your song is queued and starts automatically.',
      ),
    )
    await settled(await canvas.findByText('Processing machine offline. Starts automatically.'))
  },
}

const empty = () => (
  <AppStory path="/library" seed={seed([])}>
    <Screen />
  </AppStory>
)
const playEmpty: Story['play'] = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await settled(
    await canvas.findByRole('heading', { name: 'Bring the first song you want to learn' }),
  )
  const phone = window.innerWidth < 640
  // A phone has no page to drop a file on: it says what it can do instead.
  await expect(
    canvas.getByText(
      phone
        ? 'Choose a file, paste a link, or record it.'
        : 'Drop a file anywhere on this page, paste a link, or record it.',
    ),
  ).toBeVisible()
  // One filled control: Add song. Its key works but is not printed on it.
  const add = canvas.getByRole('button', { name: 'Add song' })
  await expect(add).toHaveAttribute('aria-keyshortcuts', 'A')
  await expect(add.querySelector('[data-slot=kbd]')).toBeNull()
  await expect(add).toHaveAttribute('data-variant', 'primary')
  await expect(canvas.getByRole('link', { name: 'Try an example' })).toHaveAttribute(
    'href',
    '/start',
  )
  await expect(canvasElement.querySelectorAll('[data-variant=primary]')).toHaveLength(1)
}
export const Empty: Story = { render: empty, play: playEmpty }
export const EmptyPhone: Story = { render: empty, play: playEmpty, globals: PHONE }

export const NoResults: Story = {
  render: () => (
    <AppStory path="/library?q=zzz" seed={seed([], WORKER_ONLINE, { q: 'zzz' })}>
      <Screen search={{ q: 'zzz' }} />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await settled(await canvas.findByRole('heading', { name: 'No matching songs' }))
    await expect(canvas.getByText('No songs match. Try another search or filter.')).toBeVisible()
    // One way out, and it isn't a filled control competing with the page's.
    const clear = canvas.getAllByRole('button', { name: 'Clear filters' })
    await expect(clear).toHaveLength(1)
    await expect(clear[0]).not.toHaveAttribute('data-variant', 'primary')
  },
}

// The skeleton is the final layout: the title, the song on the stand, a heading and the shelf's
// covers.
const loading = () => (
  <AppStory path="/library">
    <AppShell me={ME}>
      <LibrarySkeleton />
    </AppShell>
  </AppStory>
)
const playLoading: Story['play'] = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await expect(canvas.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
  const list = canvas.getByRole('list', { name: 'Loading your library' })
  await expect(list).toHaveAttribute('aria-busy', 'true')
  const root = canvasElement.querySelector('main') as HTMLElement
  await expect(root.querySelector('[data-slot=lead-skeleton]')).not.toBeNull()
  // A heading over the covers, as the loaded list has, and the grid's columns for this width.
  await expect(list.previousElementSibling?.querySelector('[data-slot=skeleton]')).not.toBeNull()
  // offsetTop: the covers rise in (26 §10), and a transform under way moves their rectangles.
  const tops = [...list.children].map((item) => (item as HTMLElement).offsetTop)
  const columns =
    window.innerWidth >= 1280 ? 5 : window.innerWidth >= 1024 ? 4 : window.innerWidth >= 640 ? 3 : 2
  await expect(new Set(tops.slice(0, columns)).size).toBe(1)
  await expect(tops[columns]).toBeGreaterThan(tops[0] as number)
}
export const Loading: Story = { render: loading, play: playLoading }
export const LoadingPhone: Story = { render: loading, play: playLoading, globals: PHONE }

// A library that fits on one screen (27 §3.5): no toolbar, since there is nothing to find. Its one
// song is on the stand, so the shelf is the place for the next one, across the page.
const few = () => (
  <AppStory path="/library" seed={seed(SONGS.slice(0, 1))}>
    <Screen />
  </AppStory>
)
const playFew: Story['play'] = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await appears(await canvas.findByRole('heading', { name: 'Riff in A minor' }))
  await expect(canvas.queryByRole('search')).toBeNull()
  await expect(canvas.queryByRole('searchbox')).toBeNull()
  await expect(canvas.queryByRole('group', { name: 'Instrument' })).toBeNull()
  await expect(canvas.getByRole('region', { name: 'Pick up where you left off' })).toBeVisible()
  await expect(canvas.getByRole('region', { name: 'This week' })).toBeVisible()
  const add = canvas.getByRole('button', { name: /^Add a song/ })
  await settled(add)
  await expect(within(add).getByText(/paste a link, or record it\.$/)).toBeVisible()
  const list = add.closest('ul') as HTMLElement
  await expect(add.getBoundingClientRect().width).toBeCloseTo(list.getBoundingClientRect().width, 0)
  await expect(canvas.getByRole('link', { name: 'Resume at 1:11' })).toBeVisible()
}
export const Few: Story = { render: few, play: playFew }
export const FewPhone: Story = { render: few, play: playFew, globals: PHONE }

// A song added by a video link has the video's still for its cover, and on the stand the still also
// lights the panel. When it can't be had (offline, a video that has gone), the cover falls back to
// the song's waveform.
const linked = () => (
  <AppStory path="/library" seed={seed([SONGS[0] as (typeof SONGS)[number], LINKED])}>
    <Screen />
  </AppStory>
)
const linkedCover = async (canvasElement: HTMLElement) => {
  const canvas = main(canvasElement)
  await canvas.findByRole('link', { name: 'Big Buck Bunny theme' })
  return entry(canvas, /^Big Buck Bunny theme/).querySelector(
    '[data-slot=song-cover]',
  ) as HTMLElement
}
/** Keeps the still as asked for: the app hears neither that it came nor that it failed, so the story
 * checks the same thing with a network and without one. */
const holdStills = () => {
  const hold = (event: Event) => {
    const { target } = event
    if (target instanceof HTMLImageElement && target.src.includes('i.ytimg.com')) {
      event.stopImmediatePropagation()
    }
  }
  for (const type of ['load', 'error']) document.addEventListener(type, hold, true)
  return () => {
    for (const type of ['load', 'error']) document.removeEventListener(type, hold, true)
  }
}
export const VideoStill: Story = {
  render: linked,
  beforeEach: holdStills,
  play: async ({ canvasElement }) => {
    const cover = await linkedCover(canvasElement)
    await expect(cover).toHaveAttribute('data-shows', 'still')
    // The still is decorative, and it comes from the one image host the CSP allows.
    const still = cover.querySelector('img')
    await expect(still).toHaveAttribute('alt', '')
    await expect(still).toHaveAttribute('src', 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg')
  },
}
const linkedLead = () => (
  <AppStory path="/library" seed={seed([LINKED])}>
    <Screen />
  </AppStory>
)
const playLinkedLead: Story['play'] = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await appears(await canvas.findByRole('heading', { name: 'Big Buck Bunny theme' }))
  const stand = canvas.getByRole('region', { name: 'Pick up where you left off' })
  // The light is the picture's colour alone: a blend that keeps the panel's own lightness, so no
  // picture can take the words' contrast away. It is there whether or not the picture has come.
  const light = stand.querySelector<HTMLElement>('.song-light') as HTMLElement
  await expect(light).toHaveAttribute('src', 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg')
  await expect(getComputedStyle(light).mixBlendMode).toBe('color')
}
export const VideoStillLead: Story = { render: linkedLead, play: playLinkedLead }
export const VideoStillGone: Story = {
  render: linked,
  play: async ({ canvasElement }) => {
    const cover = await linkedCover(canvasElement)
    cover.querySelector('img')?.dispatchEvent(new Event('error'))
    await waitFor(() => expect(cover).toHaveAttribute('data-shows', 'groove'))
    await expect(cover.querySelector('img')).toBeNull()
  },
}

// Nothing seeded: the list request fails against Storybook's server.
export const LoadError: Story = {
  render: () => (
    <AppStory path="/library" seed={(client) => client.setQueryData(meQuery.queryKey, ME)}>
      <Screen />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    // The failing request goes to Storybook's server; give it time under a busy test run.
    await appears(
      await canvas.findByText("We couldn't load your library.", undefined, { timeout: 5_000 }),
    )
    await expect(canvas.getByText(/Songs you've opened on this device still play/)).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible()
  },
}

// Offline (27 §4): cached songs stay; the ones that need the server say so.
const goOffline = () => {
  const online = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine')
  Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => false })
  return () => {
    if (online) Object.defineProperty(Navigator.prototype, 'onLine', online)
  }
}
export const Offline: Story = {
  render: populated,
  beforeEach: goOffline,
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    const needs = await canvas.findAllByText('Needs connection')
    await expect(needs[0]?.closest('[data-slot=status]')?.getAttribute('data-kind')).toBe('offline')
    await expect(canvasElement.querySelectorAll('[data-unavailable]').length).toBe(needs.length)
  },
}

// This week and Worth a revisit on their own, with fixture data: a day's bar grows with its
// minutes (height, not lightness), and a day without practice is a dash.
const WEEK = [
  { letter: 'M', minutes: 0 },
  { letter: 'T', minutes: 18 },
  { letter: 'W', minutes: 0 },
  { letter: 'T', minutes: 31 },
  { letter: 'F', minutes: 7 },
  { letter: 'S', minutes: 0 },
  { letter: 'S', minutes: 24 },
]
const coverOf = (instrument: (typeof SONGS)[number]['instrument']) => ({
  instrument,
  source_url: null,
  duration_s: null,
  player_state: {},
})
const CLIPS = [
  {
    id: 'c1',
    song: coverOf('guitar'),
    clip: 'Bridge bends',
    meta: 'Northbound Lights · 6 days ago · best 65 %',
  },
  {
    id: 'c2',
    song: coverOf('bass'),
    clip: 'Walking line',
    meta: 'Low Tide Waltz · 9 days ago · best 90 %',
  },
  {
    id: 'c3',
    song: coverOf('piano'),
    clip: 'Left hand intro',
    meta: 'Copper Sky · 12 days ago · best 55 %',
  },
]
const progressSections = () => (
  <AppStory>
    <div className="flex max-w-library flex-col gap-10 p-6">
      <WeekStrip days={WEEK} total="1 h 20" notes={['23 clean passes', '+10 % on Chorus riff']} />
      <RevisitList
        clips={CLIPS}
        renderLink={(clip, { className, children }) => (
          <a href={`#${clip.id}`} className={className}>
            {children}
          </a>
        )}
      />
    </div>
  </AppStory>
)
const playProgress: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(canvas.getByRole('img', { name: 'Practised on 4 of the last 7 days' })).toBeVisible()
  const bars = [...canvasElement.querySelectorAll<HTMLElement>('[data-minutes]')]
  const height = (minutes: number) =>
    bars.find((bar) => bar.dataset['minutes'] === String(minutes))?.getBoundingClientRect()
      .height ?? 0
  await expect(bars).toHaveLength(4)
  await expect(height(31)).toBeGreaterThan(height(24))
  await expect(height(24)).toBeGreaterThan(height(18))
  await expect(height(18)).toBeGreaterThan(height(7))
  await expect(canvas.getByRole('heading', { name: 'Worth a revisit' })).toBeVisible()
  await expect(canvas.getAllByRole('link')).toHaveLength(3)
}
export const ProgressSections: Story = { render: progressSections, play: playProgress }
