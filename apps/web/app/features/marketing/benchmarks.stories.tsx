import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
import { appears } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { Benchmarks } from './benchmarks'
import { EXTRA, PARTS, range, score, setsOf, TOTAL_RECORDINGS, TOTAL_SETS } from './benchmarks-data'
import {
  arrive,
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  LAPTOP,
  noSidewaysScroll,
  PHONE,
  TABLET,
  VIEWPORTS,
} from './story-checks'

// Benchmarks (27 §3.2) in the bands of the public pages, in the marketing shell, in Dark and
// Light, at 1440, 1024, 768 and 375.
const meta = {
  title: 'Screens/Marketing/Benchmarks',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const benchmarks =
  (signedIn = false) =>
  () => (
    <AppStory path="/benchmarks">
      <MarketingShell signedIn={signedIn} contact={null}>
        <Benchmarks signedIn={signedIn} />
      </MarketingShell>
    </AppStory>
  )

const LABELS = { guitar: 'Guitar', bass: 'Bass', piano: 'Piano', drums: 'Drums', vocals: 'Vocals' }

const playBenchmarks: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await appears(await canvas.findByRole('heading', { level: 1, name: /^Measured, not promised\./ }))
  const main = within(canvas.getByRole('main'))
  // What was measured, and when, is said under the title.
  await expect(
    main.getByText(
      `Last measured 18 Dec 2026: ${TOTAL_RECORDINGS} recordings in ${TOTAL_SETS} test sets.`,
    ),
  ).toBeVisible()
  await arrive(canvasElement)

  // The bands, in order: the title and its chart on the page's ground, then the other grey and
  // the ground in turn, then the black close.
  await expect(canvasElement.querySelector('.site')).not.toBeNull()
  await expect(
    [...canvasElement.querySelectorAll('main [data-ground]')].map((band) =>
      band.getAttribute('data-ground'),
    ),
  ).toEqual(['alt', 'base', 'alt', 'ink'])
  // Four answers and the close, each under its own heading: no section bar, no notes at the foot.
  await expect(
    main.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
  ).toEqual([
    'Every part, on one scale.',
    'Every test set.',
    'Beyond the note score.',
    'How it is measured.',
    'Hear it on a song.',
  ])
  await expect(main.queryByRole('navigation', { name: 'Sections' })).toBeNull()
  await expect(canvas.queryByRole('complementary', { name: 'Notes' })).toBeNull()

  const table = within(main.getByRole('table', { name: /^Every test set\./ }))
  for (const part of PARTS) {
    const sets = setsOf(part)
    const { low, high } = range(part)
    // The chart draws a part's test sets as bars on the one scale and says their range in words.
    await expect(
      main.getByText(
        `${LABELS[part]}: ${low} to ${high} out of 100, across ${sets.length} test sets.`,
      ),
    ).toBeInTheDocument()
    // The table groups a part's test sets under its name, each with its score in words.
    await expect(table.getByRole('rowheader', { name: LABELS[part] })).toBeVisible()
    for (const set of sets) {
      await expect(table.getAllByText(`${score(set.f1)} out of 100`).length).toBeGreaterThan(0)
    }
  }
  // A head, a row per part, a row per test set; the head stays under the bar as the rows scroll.
  await expect(table.getAllByRole('row')).toHaveLength(1 + PARTS.length + TOTAL_SETS)
  const column = table.getByRole('columnheader', { name: 'Test set' })
  table.getByRole('rowheader', { name: LABELS.vocals }).scrollIntoView({ block: 'start' })
  const bar = (canvasElement.querySelector('header') as HTMLElement).getBoundingClientRect()
  await waitFor(() =>
    expect(Math.abs(column.getBoundingClientRect().top - bar.bottom)).toBeLessThanOrEqual(1),
  )
  const [first] = setsOf('guitar')
  const row = within(table.getByRole('row', { name: /^Acoustic guitar/ }))
  await expect(row.getByText(`${score(first?.f1 ?? 0)} out of 100`)).toBeInTheDocument()
  // The score before is a column at every width, since the line under the table explains it; a
  // row without a change says so in words. The bars' column has no name of its own.
  await expect(row.getByText(String(score(first?.before ?? 0)))).toBeVisible()
  await expect(table.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
    'Test set',
    'Score',
    'Before',
  ])
  await expect(table.getByRole('columnheader', { name: 'Before' })).toBeVisible()
  await expect(table.getAllByText('Unchanged').length).toBeGreaterThan(0)
  await expect(main.getByText(/Piano and drums did not change\.$/)).toBeVisible()
  // The notes the marks point to sit under the table.
  const mark = main.getAllByRole('link', { name: 'Note 1' })[0]
  await expect(mark).toHaveAttribute('href', '#note-1')
  await expect(canvasElement.ownerDocument.getElementById('note-1')).toHaveTextContent(
    /^Drums alone is scored on kick, snare and hi-hat only/,
  )
  // What else a player would notice: a table of figures and the drum score by drum.
  const more = within(main.getByRole('table', { name: /^Beyond the note score\./ }))
  // Each figure as its report gives it, out of 100: none rounded to "9 in 10".
  await expect(
    more.getByRole('row', { name: /^Notes marked Sure that are right/ }),
  ).toHaveTextContent('96.5')
  await expect(
    more.getByRole('row', {
      name: /^Notes put on the staff the score has them on, over 231 classical pieces/,
    }),
  ).toHaveTextContent('88.1')
  // The tab score is a row a test set, named as the table above names it.
  for (const [i, set] of ['Acoustic guitar', 'Electric guitar, clean'].entries()) {
    await expect(
      more.getByRole('row', { name: new RegExp(`^${set}: string and fret right too`) }),
    ).toHaveTextContent(String(score(EXTRA.guitar.tab[i] ?? 0)))
  }
  await expect(more.getByRole('row', { name: /^Bends found/ })).toHaveTextContent('38 in 52')
  await expect(
    main.getByText('Every result is out of 100, except the bends, which are counted.'),
  ).toBeVisible()
  // Drums are a group of the same table, a row a drum.
  await expect(
    more.getByText('Note score by drum, over the recordings that have that drum (21 in all)'),
  ).toBeVisible()
  await expect(more.getByRole('row', { name: /^Toms/ })).toHaveTextContent('32')
  // The overview is a bar chart on a card of the other grey, with no edge: its heading, what it
  // counts, the bars hidden from a screen reader, which reads the ranges instead.
  const chart = main.getByRole('figure')
  await expect(within(chart).getByRole('heading', { level: 2 })).toHaveTextContent(
    'Every part, on one scale.',
  )
  await expect(
    within(chart).getByText(
      `${TOTAL_SETS} test sets · ${TOTAL_RECORDINGS} recordings · out of 100`,
    ),
  ).toBeVisible()
  // A plot wider than its card scrolls inside it: the card says so, and a keyboard reaches it.
  const plot = chart.querySelector('.overflow-x-auto') as HTMLElement
  const hint = within(chart).getByText('Scroll sideways to see every part.')
  const scrolls = plot.scrollWidth > plot.clientWidth
  await waitFor(() => expect(plot.tabIndex).toBe(scrolls ? 0 : -1))
  await expect(hint.checkVisibility()).toBe(scrolls)
  if (scrolls) {
    await expect(plot).toHaveAccessibleName('Every part, on one scale.')
    await expect(plot).toHaveAccessibleDescription('Scroll sideways to see every part.')
  } else {
    await expect(plot).not.toHaveAttribute('role')
  }
  await expect(getComputedStyle(chart).borderTopWidth).toBe('0px')
  await expect(getComputedStyle(chart).backgroundColor).not.toBe(
    getComputedStyle(canvasElement.querySelector('.site') as HTMLElement).backgroundColor,
  )
  // A page of facts stands on one leading edge: from 1024 px a band's heading is on the title's
  // edge with what it heads beside it; below that the heading is over it.
  const left = (element: Element) => Math.round(element.getBoundingClientRect().left)
  const title = canvas.getByRole('heading', { level: 1 })
  for (const name of ['Every test set.', 'Beyond the note score.']) {
    const heading = main.getByRole('heading', { level: 2, name })
    const figures = main.getByRole('table', { name: new RegExp(`^${name.replace('.', '\\.')}`) })
    await expect(left(heading)).toBe(left(title))
    if (window.innerWidth >= 1024) {
      await expect(left(figures)).toBeGreaterThan(Math.round(heading.getBoundingClientRect().right))
    } else {
      await expect(left(figures)).toBe(left(heading))
      await expect(figures.getBoundingClientRect().top).toBeGreaterThan(
        heading.getBoundingClientRect().bottom,
      )
    }
  }
  await expect(
    main.getByText(
      `Each bar is one test set, best to worst. Piano's weakest set (${range('piano').low}) scores above every other part's weakest. Guitar spreads the most, from ${range('guitar').low} through an amp to ${range('guitar').high} on acoustic guitar. Both vocal sets (${range('vocals').low}–${range('vocals').high}) score below every piano, bass and drum set.`,
    ),
  ).toBeVisible()
  await expect(
    main.getByRole('heading', { level: 3, name: 'What the numbers leave out' }),
  ).toBeVisible()
  await expectOneAction(canvasElement, 'Try an example song', '/start')
  await expect(main.getByRole('link', { name: 'See what each part gets' })).toHaveAttribute(
    'href',
    '/instruments',
  )
  await expect(
    within(canvas.getByRole('navigation', { name: 'Footer' })).getByRole('link', {
      name: 'Benchmarks',
    }),
  ).toHaveAttribute('aria-current', 'page')
  await noSidewaysScroll(canvasElement)
}

export const Page: Story = {
  render: benchmarks(),
  globals: DESKTOP,
  play: playBenchmarks,
}
export const Daylight: Story = {
  render: benchmarks(),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playBenchmarks,
}
export const Laptop: Story = {
  render: benchmarks(),
  globals: LAPTOP,
  play: playBenchmarks,
}
export const Tablet: Story = {
  render: benchmarks(),
  globals: TABLET,
  play: playBenchmarks,
}
export const TabletDaylight: Story = {
  render: benchmarks(),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playBenchmarks,
}
export const Phone: Story = {
  render: benchmarks(),
  globals: PHONE,
  play: playBenchmarks,
}
export const PhoneDaylight: Story = {
  render: benchmarks(),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playBenchmarks,
}

/** Signed in, the page's one filled control goes to the library. */
export const SignedIn: Story = {
  render: benchmarks(true),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1 })
    await arrive(canvasElement)
    await expectOneAction(canvasElement, 'Open your library', '/library')
  },
}
