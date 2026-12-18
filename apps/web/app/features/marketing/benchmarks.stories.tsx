import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { Benchmarks } from './benchmarks'
import { PARTS, range, score, setsOf, TOTAL_RECORDINGS, TOTAL_SETS } from './benchmarks-data'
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

// Benchmarks (27 §3.2), in the marketing shell, in Dark and Light, at 1440, 1024, 768 and 375.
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
  await expect(
    await canvas.findByRole('heading', { level: 1, name: /^Measured, not promised\./ }),
  ).toBeVisible()
  const main = within(canvas.getByRole('main'))
  // What was measured, and when, is said under the title.
  await expect(
    main.getByText(
      `Last measured 18 Dec 2026: ${TOTAL_RECORDINGS} recordings in ${TOTAL_SETS} test sets.`,
    ),
  ).toBeVisible()
  await arrive(canvasElement)

  // Four answers, each a heading on the content edge: no section bar, no notes at the foot.
  await expect(
    main.getAllByRole('heading', { level: 2 }).map((heading) => heading.firstChild?.textContent),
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
  const wide = canvasElement.ownerDocument.documentElement.clientWidth >= 640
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
    await expect(table.getByRole('columnheader', { name: LABELS[part] })).toBeVisible()
    for (const set of sets) {
      await expect(table.getAllByText(`${score(set.f1)} out of 100`).length).toBeGreaterThan(0)
    }
  }
  // A head, a row per part, a row per test set.
  await expect(table.getAllByRole('row')).toHaveLength(1 + PARTS.length + TOTAL_SETS)
  const [first] = setsOf('guitar')
  const row = within(table.getByRole('row', { name: /^Acoustic guitar/ }))
  await expect(row.getByText(`${score(first?.f1 ?? 0)} out of 100`)).toBeInTheDocument()
  await expect(row.getByText(String(score(first?.before ?? 0))).checkVisibility()).toBe(wide)
  // A phone leaves the score before out; a row without a change says so in words.
  await expect(table.getByText('Before').checkVisibility()).toBe(wide)
  await expect(table.getAllByText('Unchanged').length).toBeGreaterThan(0)
  // The notes the marks point to sit under the table.
  const mark = main.getAllByRole('link', { name: 'Note 1' })[0]
  await expect(mark).toHaveAttribute('href', '#note-1')
  await expect(canvasElement.ownerDocument.getElementById('note-1')).toHaveTextContent(
    /^Drums alone is scored on kick, snare and hi-hat only/,
  )
  // What else a player would notice: a table of figures and the drum score by drum.
  const more = within(main.getByRole('table', { name: /^Beyond the note score\./ }))
  await expect(
    more.getByRole('row', { name: /^Notes marked Sure that are right/ }),
  ).toHaveTextContent('19 in 20')
  // Drums are a group of the same table, a row a drum.
  await expect(more.getByText('Note score by drum, over all 21 recordings')).toBeVisible()
  await expect(more.getByRole('row', { name: /^Toms/ })).toHaveTextContent('32')
  // The overview is a bar chart: a frame titled with what it counts, the bars hidden from a
  // screen reader, which reads the ranges instead.
  await expect(main.getByText('Note score by test set')).toBeVisible()
  await expect(
    main.getByText(
      /^Each bar is one test set, best to worst\. Piano is the steadiest part \(86–97\)/,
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
