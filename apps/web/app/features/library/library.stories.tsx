import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { useRouterState } from '@tanstack/react-router'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { orpc } from '@/lib/api'
import { meQuery } from '@/lib/session'
import { expectTargets } from '@/ui/story-kit'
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

// Library screen states (27 §3.5, §4): Continue (the last song's waveform with the place the
// learner stopped, its clip, notes and sparkline), This week as a row across the page, Worth a
// revisit, and the songs as tiles grouped by what each needs, every status a glyph and words; a
// tile's picture (the video's still, the waveform, the instrument's drawing), the small library
// with no toolbar, phone and tablet, empty, no results, loading, load error, offline and the
// worker-offline line, in Dark and Light.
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

// Empty states rise in (26 §10); wait for the entrance rather than sampling mid-way.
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

// What the library's pictures need, on top of the shared fixtures: the songs that were opened
// have a waveform and the place the learner stopped; the rest show their instrument's drawing.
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
// A song added by a video link: its tile is the video's still.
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
    for (const run of [analysis(2, 'running'), analysis(3, 'queued'), analysis(7, 'failed')]) {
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

/** The titles of the tiles in one group, by its name. */
const groupTitles = (canvasElement: HTMLElement, name: string) =>
  [
    ...within(canvasElement)
      .getByRole('region', { name })
      .querySelectorAll('[data-slot=song-tile-title]'),
  ].map((title) => title.textContent)

/** Each tile's line that explains its state is shown whole: it wraps under the title, never cut off. */
const linesWhole = async (canvasElement: HTMLElement) => {
  const lines = [...canvasElement.querySelectorAll<HTMLElement>('[data-slot=song-status-line]')]
  await expect(lines.length).toBeGreaterThan(3)
  for (const line of lines) {
    await expect(line.scrollWidth, line.textContent ?? '').toBeLessThanOrEqual(line.clientWidth)
    await expect(getComputedStyle(line).textOverflow).not.toBe('ellipsis')
  }
}

const playPopulated: Story['play'] = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await expect(await canvas.findByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
  // Every status is a glyph and words (26 §12.2), never a tinted pill.
  for (const label of [
    'Ready',
    'Analysing 3/8',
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
  // Tiles are grouped by what each song needs (27 §3.5), each group in the list's order.
  await expect(groupTitles(canvasElement, 'Getting ready')).toEqual([
    'Walking bass in F',
    'Campfire strumming',
  ])
  await expect(groupTitles(canvasElement, 'Needs you')).toEqual([
    'Old practice take',
    'Corrupted voice memo',
    'Song from the bus',
  ])
  await expect(groupTitles(canvasElement, 'Ready to practise')).toEqual([
    'Riff in A minor',
    'Ballad with a capo',
    expect.stringMatching(/^Indie Rock/),
  ])
  // Continue: the most recently opened song, its waveform with the place the learner stopped,
  // its clip and bars, what it works towards and the 30-day sparkline (27 §3.5), with no box.
  const continueBlock = canvas.getByRole('region', { name: 'Pick up where you left off' })
  const lead = within(continueBlock)
  const map = continueBlock.querySelector('[data-slot=song-media]') as HTMLElement
  await expect(map).toHaveAttribute('data-shows', 'waveform')
  await expect(map.querySelectorAll('[data-slot=waveform-bars] > span')).toHaveLength(96)
  await expect(lead.getByText('1:11 · you stopped here')).toBeVisible()
  await expect(continueBlock.querySelector('img')).toBeNull()
  await expect(lead.getByRole('heading', { level: 2, name: 'Riff in A minor' })).toBeVisible()
  await expect(lead.getByText('Chorus riff', { selector: 'strong' })).toBeVisible()
  await expect(lead.getByText(/bars 17–20 · yesterday, 24\smin$/)).toBeVisible()
  await expect(lead.getByText(/^Ladder at 75\s% → 100\s%$/)).toBeVisible()
  await expect(lead.getByText('Best clean 85 %')).toBeVisible()
  await expect(lead.getByText("Yesterday's first clean pass: 70 %")).toBeVisible()
  await expect(
    lead.getByRole('img', { name: 'Best clean speed rose from 60 to 85 percent over 9 sessions' }),
  ).toBeVisible()
  // This week: figures and seven day bars, never a streak or a missed day.
  const week = within(canvas.getByRole('region', { name: 'This week' }))
  await expect(week.getByRole('img', { name: 'Practised on 4 of the last 7 days' })).toBeVisible()
  await expect(week.getByText('+10 %')).toBeVisible()
  await expect(week.getByText('on Chorus riff')).toBeVisible()
  await expect(week.getByText('1 h 14')).toBeVisible()
  await expect(canvasElement.textContent).not.toMatch(/streak|missed|in a row/i)
  // Worth a revisit: three clips, the newest first, each opening Practice on its bars.
  const revisit = within(canvas.getByRole('region', { name: 'Worth a revisit' }))
  const links = revisit.getAllByRole('link')
  await expect(links.map((link) => link.textContent)).toEqual([
    expect.stringMatching(/^Bridge bendsBallad with a capo · 6 days ago · best 65\s%$/),
    expect.stringMatching(/^Bars 9–12Indie Rock .* · best 90\s%$/),
    expect.stringMatching(/^Solo runOld practice take · .* · best 55\s%$/),
  ])
  await expect(links[0]).toHaveAttribute(
    'href',
    `/songs/${songId(4)}/practice?loop=3-4&tab=progress`,
  )
  // What each state means and what to do, beside it.
  await expect(canvas.getAllByText('Opens when the analysis has finished').length).toBeGreaterThan(
    0,
  )
  await expect(canvas.getByText('Add stems + tab with a Full analysis')).toBeVisible()
  await settled(await canvas.findByText(/Isolating your part · about \d+ min left/))
  await settled(await canvas.findByText(/This didn't use an analysis\./))
  await linesWhole(canvasElement)
  await expect(
    canvas.getByRole('button', { name: 'Try again: Corrupted voice memo' }),
  ).toBeVisible()
  await expect(
    canvas.getByRole('button', { name: 'Re-create stems: Old practice take' }),
  ).toBeVisible()
  // A tile's picture: the waveform once the song has been opened, with the length and how far
  // the learner got; the instrument's drawing before that. A song that isn't playable carries its
  // state on the picture.
  const tile = (title: RegExp) =>
    canvas.getByRole('link', { name: title }).closest('[data-slot=song-tile]') as HTMLElement
  const ballad = tile(/^Ballad with a capo/)
  const picture = ballad.querySelector('[data-slot=song-media]') as HTMLElement
  await expect(picture).toHaveAttribute('data-shows', 'waveform')
  await expect(within(picture).getByText('3:34')).toBeVisible()
  await expect(within(picture).queryByText('Chords only')).toBeNull()
  const walking = tile(/^Walking bass in F/)
  const waiting = walking.querySelector('[data-slot=song-media]') as HTMLElement
  await expect(waiting).toHaveAttribute('data-shows', 'drawing')
  await expect(within(waiting).getByText('Analysing 3/8')).toBeVisible()
  // Three tiles share a row from 1024 px.
  const ready = [
    ...canvas.getByRole('region', { name: 'Ready to practise' }).querySelectorAll('li'),
  ].map((item) => item.getBoundingClientRect().top)
  await expect(new Set(ready.slice(0, 3)).size).toBe(1)
  // The list closes with the tile that adds the next song, which is not a second filled control.
  const add = canvas.getByRole('button', { name: /^Add a song/ })
  await expect(add).toHaveAttribute('aria-keyshortcuts', 'A')
  await expect(add.closest('ul')).toBe(
    canvas.getByRole('link', { name: /^Indie Rock/ }).closest('ul'),
  )
  // The whole tile opens Practice; its own controls are 44 px targets above it.
  const riff = canvas.getByRole('link', { name: /^Riff in A minor/ })
  await expect(riff).toHaveAttribute('href', `/songs/${songId(1)}/practice`)
  await expectTargets(canvas.getAllByRole('button', { name: /^More for / }))
  // Resume practice is the page's one filled control.
  const resume = canvas.getByRole('link', { name: 'Resume practice' })
  await expect(resume).toHaveAttribute('href', `/songs/${songId(1)}/practice`)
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
export const PopulatedDaylightIncreasedContrast: Story = {
  render: populated,
  play: playPopulated,
  globals: { ...DAYLIGHT, contrast: 'more' },
}

// Phones (27 §3.5 Phone): one tile per row at the screen's width; the instrument filter is a menu;
// no revisit rows.
const playPhone: Story['play'] = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  const walking = await canvas.findByRole('link', { name: /^Walking bass in F/ })
  const row = walking.closest('[data-slot=song-tile]') as HTMLElement
  await expect(within(row).getByText('Analysing 3/8')).toBeVisible()
  await expect(row.getBoundingClientRect().width).toBeGreaterThan(window.innerWidth - 40)
  await expect(walking.scrollWidth).toBeLessThanOrEqual(walking.clientWidth)
  await settled(await canvas.findByText(/This didn't use an analysis\./))
  await linesWhole(canvasElement)
  await expect(canvas.getByRole('region', { name: 'Pick up where you left off' })).toBeVisible()
  // Resume practice takes the row's width on a phone.
  const resume = canvas.getByRole('link', { name: 'Resume practice' })
  await expect(resume.getBoundingClientRect().width).toBeGreaterThan(window.innerWidth - 40)
  await expect(canvas.getByRole('img', { name: 'Practised on 4 of the last 7 days' })).toBeVisible()
  await expect(canvas.queryByRole('region', { name: 'Worth a revisit' })).toBeNull()
  await expect(canvas.getByRole('combobox', { name: 'Instrument' })).toBeVisible()
  await expect(canvas.getByRole('searchbox', { name: 'Filter by title' })).toBeVisible()
  // Nothing is wider than the screen.
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth)
}
export const PopulatedPhone: Story = { render: populated, play: playPhone, globals: PHONE }
export const PopulatedPhoneDaylight: Story = {
  render: populated,
  play: playPhone,
  globals: { ...PHONE, ...DAYLIGHT },
}

// Tablet: no rail, two tiles to a row.
export const PopulatedTablet: Story = {
  render: populated,
  globals: TABLET,
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    const row = (await canvas.findByRole('link', { name: /^Walking bass in F/ })).closest(
      '[data-slot=song-tile]',
    ) as HTMLElement
    await expect(within(row).getByText('Analysing 3/8')).toBeVisible()
    const tops = [...(row.parentElement as HTMLElement).children].map(
      (item) => item.getBoundingClientRect().top,
    )
    await expect(tops[0]).toBe(tops[1])
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth)
  },
}
export const PopulatedTabletDaylight: Story = {
  ...PopulatedTablet,
  globals: { ...TABLET, ...DAYLIGHT },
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
    // The chosen pill is the ink edge, not a fill (26 §4.5).
    await expect(getComputedStyle(all).boxShadow).toContain('1.5px')
    await userEvent.click(within(chips).getByRole('button', { name: 'Bass' }))
    await waitFor(() => expect(canvas.getByTestId('search').textContent).toContain('"bass"'))
    // What is shown is its own control, and its trigger names the filter that is on.
    await userEvent.click(canvas.getByRole('button', { name: 'Show: All' }))
    const show = within(await within(document.body).findByRole('menu'))
    await userEvent.click(await show.findByRole('menuitemradio', { name: 'Failed' }))
    await waitFor(() => expect(canvas.getByTestId('search').textContent).toContain('"failed"'))
    await expect(await canvas.findByRole('button', { name: 'Show: Failed' })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: /^Sort by: / }))
    // Looked for in the page, not in "the" menu: the Show menu is still there while it fades
    // out, and was sometimes taken for the Sort menu.
    await userEvent.click(
      await within(document.body).findByRole('menuitemradio', { name: 'Title' }),
    )
    await waitFor(() => expect(canvas.getByTestId('search').textContent).toContain('"title"'))
  },
}

// Parts (29 §5, §6): what an analysis found is on the tile and in the filter. The shared fixture's
// songs have no part list, so the story adds one here.
const first = SONGS[0] as (typeof SONGS)[number]
const fourth = SONGS[3] as (typeof SONGS)[number]
const BAND_SONGS = [
  { ...first, parts: ['guitar' as const, 'bass' as const, 'vocals' as const] },
  ...SONGS.slice(1),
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
    const tile = (await canvas.findByRole('link', { name: /^Riff in A minor/ })).closest(
      '[data-slot=song-tile]',
    ) as HTMLElement
    await expect(within(tile).getByText('Guitar · 3 parts')).toBeVisible()
    // A song with no part list keeps "{part}" alone.
    const ballad = canvas
      .getByRole('link', { name: /^Ballad with a capo/ })
      .closest('[data-slot=song-tile]') as HTMLElement
    await expect(ballad).not.toHaveTextContent(/parts/)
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
export const PartsDaylight: Story = { ...Parts, globals: DAYLIGHT }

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

/** Being analysed again is not "Getting ready": the tile stays with the songs to practise, with
 * its picture and "Ready", and one line says what is being worked out. */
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
      'Riff in A minor',
      'Ballad with a capo',
      expect.stringMatching(/^Indie Rock/),
    ])
    await expect(groupTitles(canvasElement, 'Getting ready')).toEqual([
      'Walking bass in F',
      'Campfire strumming',
    ])
    const tile = (title: RegExp) =>
      canvas.getByRole('link', { name: title }).closest('[data-slot=song-tile]') as HTMLElement
    const riff = tile(/^Riff in A minor/)
    await expect(
      within(riff).getByText('Finding the other parts. You can keep practising.'),
    ).toBeVisible()
    // The state is a glyph and words under the title, and the picture is the song's own.
    const state = within(riff).getByText('Ready').closest('[data-slot=status]') as HTMLElement
    await expect(state.querySelector('svg')).not.toBeNull()
    const picture = riff.querySelector('[data-slot=song-media]') as HTMLElement
    await expect(picture).toHaveAttribute('data-shows', 'waveform')
    await expect(picture.contains(state)).toBe(false)
    await expect(
      within(tile(/^Ballad with a capo/)).getByText('Analysing again. You can keep practising.'),
    ).toBeVisible()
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
export const AnalysedAgainDaylight: Story = { ...AnalysedAgain, globals: DAYLIGHT }

export const WorkerOffline: Story = {
  render: () => (
    <AppStory path="/library" seed={seed(SONGS, WORKER_OFFLINE)}>
      <Screen />
    </AppStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await expect(
      await canvas.findByText(
        'Processing machine offline. Your song is queued and starts automatically.',
      ),
    ).toBeVisible()
    await expect(
      canvas.getByText('Processing machine offline. Starts automatically.'),
    ).toBeVisible()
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
  // One filled control: Add song, with its key printed on it from 640 px (its key works at any
  // width).
  const add = canvas.getByRole('button', { name: 'Add song' })
  await expect(add).toHaveAttribute('aria-keyshortcuts', 'A')
  await expect(add.querySelector('[data-slot=kbd]') === null).toBe(phone)
  await expect(add).toHaveAttribute('data-variant', 'primary')
  await expect(canvas.getByRole('link', { name: 'Try an example' })).toHaveAttribute(
    'href',
    '/start',
  )
  await expect(canvasElement.querySelectorAll('[data-variant=primary]')).toHaveLength(1)
}
export const Empty: Story = { render: empty, play: playEmpty }
export const EmptyDaylight: Story = { render: empty, play: playEmpty, globals: DAYLIGHT }
export const EmptyPhone: Story = { render: empty, play: playEmpty, globals: PHONE }
export const EmptyPhoneDaylight: Story = {
  render: empty,
  play: playEmpty,
  globals: { ...PHONE, ...DAYLIGHT },
}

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

// The skeleton is the final layout: the title, Continue (the waveform well beside its words),
// This week as its row, a group head and tiles in the songs' grid.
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
  const week = root.querySelector('[data-slot=week-skeleton]') as HTMLElement
  await expect(week.querySelectorAll('[data-slot=skeleton]').length).toBeGreaterThan(7)
  await expect(root.querySelector('[data-slot=continue-skeleton]')).not.toBeNull()
  // A group head over the tiles, as the loaded list has, and the grid's columns for this width.
  await expect(list.previousElementSibling?.querySelector('[data-slot=skeleton]')).not.toBeNull()
  // offsetTop: the tiles rise in (26 §10), and a transform under way moves their rectangles.
  const tops = [...list.children].map((item) => (item as HTMLElement).offsetTop)
  const columns = window.innerWidth >= 1024 ? 3 : window.innerWidth >= 640 ? 2 : 1
  await expect(new Set(tops.slice(0, columns)).size).toBe(1)
  await expect(tops[columns]).toBeGreaterThan(tops[0] as number)
}
export const Loading: Story = { render: loading, play: playLoading }
export const LoadingDaylight: Story = { render: loading, play: playLoading, globals: DAYLIGHT }
export const LoadingPhone: Story = { render: loading, play: playLoading, globals: PHONE }

// A library that fits on one screen (27 §3.5): no toolbar, since there is nothing to find, and
// the tile that adds the next song right beside the songs.
const few = () => (
  <AppStory path="/library" seed={seed(SONGS.slice(0, 1))}>
    <Screen />
  </AppStory>
)
const playFew: Story['play'] = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await expect(await canvas.findByRole('link', { name: 'Riff in A minor' })).toBeVisible()
  await expect(canvas.queryByRole('search')).toBeNull()
  await expect(canvas.queryByRole('searchbox')).toBeNull()
  await expect(canvas.queryByRole('group', { name: 'Instrument' })).toBeNull()
  await expect(canvas.getByRole('region', { name: 'Pick up where you left off' })).toBeVisible()
  await expect(canvas.getByRole('region', { name: 'This week' })).toBeVisible()
  const add = canvas.getByRole('button', { name: /^Add a song/ })
  await expect(add).toBeVisible()
  await expect(within(add).getByText(/paste a link, or record it\.$/)).toBeVisible()
  await expect(canvas.getByRole('link', { name: 'Resume practice' })).toBeVisible()
}
export const Few: Story = { render: few, play: playFew }
export const FewDaylight: Story = { render: few, play: playFew, globals: DAYLIGHT }
export const FewPhone: Story = { render: few, play: playFew, globals: PHONE }

// A song added by a video link shows the video's still. When the still can't be had (offline, a
// video that has gone), the tile falls back to the song's waveform.
const linked = () => (
  <AppStory path="/library" seed={seed([SONGS[0] as (typeof SONGS)[number], LINKED])}>
    <Screen />
  </AppStory>
)
const linkedPicture = async (canvasElement: HTMLElement) => {
  const tile = (
    await main(canvasElement).findByRole('link', { name: 'Big Buck Bunny theme' })
  ).closest('[data-slot=song-tile]') as HTMLElement
  return tile.querySelector('[data-slot=song-media]') as HTMLElement
}
export const VideoStill: Story = {
  render: linked,
  play: async ({ canvasElement }) => {
    const picture = await linkedPicture(canvasElement)
    const still = picture.querySelector('img')
    // The still is decorative, and it comes from the one image host the CSP allows. Without a
    // network (the test run) it has already given way to the waveform.
    if (still) {
      await expect(still).toHaveAttribute('alt', '')
      await expect(still).toHaveAttribute('src', 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg')
    } else await expect(picture).toHaveAttribute('data-shows', 'waveform')
    await expect(within(picture).getByText('3:34')).toBeVisible()
  },
}
export const VideoStillDaylight: Story = { ...VideoStill, globals: DAYLIGHT }
export const VideoStillGone: Story = {
  render: linked,
  play: async ({ canvasElement }) => {
    const picture = await linkedPicture(canvasElement)
    picture.querySelector('img')?.dispatchEvent(new Event('error'))
    await waitFor(() => expect(picture).toHaveAttribute('data-shows', 'waveform'))
    await expect(picture.querySelector('img')).toBeNull()
    await expect(within(picture).getByText('3:34')).toBeVisible()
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
    await expect(
      await canvas.findByText("We couldn't load your library.", undefined, { timeout: 5_000 }),
    ).toBeVisible()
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
const CLIPS = [
  {
    id: 'c1',
    instrument: 'guitar' as const,
    clip: 'Bridge bends',
    meta: 'Northbound Lights · 6 days ago · best 65 %',
  },
  {
    id: 'c2',
    instrument: 'bass' as const,
    clip: 'Walking line',
    meta: 'Low Tide Waltz · 9 days ago · best 90 %',
  },
  {
    id: 'c3',
    instrument: 'piano' as const,
    clip: 'Left hand intro',
    meta: 'Copper Sky · 12 days ago · best 55 %',
  },
]
const progressSections = () => (
  <AppStory>
    <div className="flex max-w-library flex-col gap-10 p-6">
      <WeekStrip
        days={WEEK}
        stats={[
          { value: '1 h 20', label: 'practised' },
          { value: '23', label: 'clean passes' },
          { value: '+10 %', label: 'on Chorus riff' },
        ]}
      />
      <RevisitList
        clips={CLIPS}
        // biome-ignore lint/a11y/useAnchorContent: the row fills the link with its title and meta
        renderLink={(clip) => <a href={`#${clip.id}`} />}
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
export const ProgressSectionsDaylight: Story = {
  render: progressSections,
  play: playProgress,
  globals: DAYLIGHT,
}
