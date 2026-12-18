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

  const table = within(main.getByRole('table', { name: 'Every number' }))
  const wide = canvasElement.ownerDocument.documentElement.clientWidth >= 640
  for (const part of PARTS) {
    const sets = setsOf(part)
    const { low, high } = range(part)
    // The overview draws a part's test sets on the one scale and says their range in words.
    const strip = main.getByRole('img', {
      name: `${LABELS[part]}: ${low} to ${high} out of 100, across ${sets.length} test sets.`,
    })
    await expect(strip.querySelectorAll('.bg-foreground')).toHaveLength(sets.length)
    // The part's tile lists every one of them, each with its score in words and its bar.
    const tile = main.getByRole('article', { name: LABELS[part] })
    const scores = sets.map((set) => `${score(set.f1)} out of 100`)
    for (const text of new Set(scores)) {
      await expect(within(tile).getAllByText(text).length).toBeGreaterThanOrEqual(
        scores.filter((other) => other === text).length,
      )
    }
    // A score that changed says what it was.
    for (const set of sets) {
      if (set.before !== undefined) {
        await expect(within(tile).getByText(`was ${score(set.before)}`)).toBeVisible()
      }
    }
  }
  // The table holds the same rows: a head, a row per part, a row per test set.
  await expect(table.getAllByRole('row')).toHaveLength(1 + PARTS.length + TOTAL_SETS)
  const [first] = setsOf('guitar')
  const row = within(table.getByRole('row', { name: /^Acoustic guitar/ }))
  await expect(row.getAllByRole('cell', { hidden: true }).map((cell) => cell.textContent)).toEqual(
    [first?.f1, first?.recall, first?.precision, first?.before].map((value) =>
      String(score(value ?? 0)),
    ),
  )
  // A phone leaves the score before out of the table; the tiles say it.
  await expect(table.getByText('Before').checkVisibility()).toBe(wide)
  // A row without a change says so in words, not with an empty cell.
  await expect(table.getAllByText('Unchanged').length).toBeGreaterThan(0)

  const sections = within(main.getByRole('navigation', { name: 'Sections' })).getAllByRole('link')
  await expect(sections.map((link) => link.getAttribute('href'))).toEqual([
    '#overview',
    ...PARTS.map((part) => `#${part}`),
    '#changes',
    '#method',
  ])
  for (const link of sections) {
    const id = (link.getAttribute('href') ?? '').slice(1)
    await expect(canvasElement.ownerDocument.getElementById(id)).not.toBeNull()
  }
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
