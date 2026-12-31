import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { Accuracy } from './accuracy'
import { EXAMPLE } from './accuracy/pictures'
import { EXTRA, PARTS, range, score, setsOf } from './accuracy-data'
import {
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  fits,
  LAPTOP,
  NARROW,
  noSidewaysScroll,
  PHONE,
  TABLET,
  VIEWPORTS,
} from './story-checks'

// Accuracy (27 §3.2) in the marketing shell: Dark at 1440, Light at 375, that it fits at 1024, 768 and
// 320, and signed in. The checks hold the page to its data: every set, weak ones included.
const meta = {
  title: 'Screens/Accuracy',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const page =
  (signedIn = false) =>
  () => (
    <AppStory path="/accuracy">
      <MarketingShell signedIn={signedIn}>
        <Accuracy signedIn={signedIn} />
      </MarketingShell>
    </AppStory>
  )
const TITLE = 'How close does it get?'
const NAMES = ['Guitar', 'Bass', 'Piano', 'Drums', 'Vocals']
/** The last cell of each row: its score. */
const lastCells = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => Number(within(row).getAllByRole('cell').at(-1)?.textContent))

const playPage: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(await canvas.findByRole('heading', { level: 1, name: TITLE })).toBeVisible()
  const main = within(canvas.getByRole('main'))
  const root = canvasElement.querySelector('main') as HTMLElement
  await expect(root.getAnimations({ subtree: true })).toHaveLength(0)

  // Each link in the opening leads to its instrument, whose table has every set in the data.
  const links = within(main.getByRole('navigation', { name: 'Find your instrument' })).getAllByRole(
    'link',
  )
  await expect(links.map((link) => link.textContent)).toEqual(NAMES)
  for (const [i, part] of PARTS.entries()) {
    await expect(links[i]).toHaveAttribute('href', `#${part}`)
    const chapter = within(main.getByRole('article', { name: NAMES[i] as string }))
    const { low, high } = range(part)
    await expect(chapter.getByText(`${low} to ${high}`)).toBeVisible()
    const table = chapter.getAllByRole('table')[0] as HTMLElement
    await expect(within(table).getAllByRole('columnheader').at(-1)).toHaveTextContent('Note score')
    await expect(lastCells(table)).toEqual(setsOf(part).map((set) => score(set.f1)))
    await expect(
      within(table)
        .getAllByRole('rowheader')
        .map((head) => head.lastElementChild?.textContent),
    ).toEqual(setsOf(part).map((set) => `${set.recordings} recordings`))
    // A bar is as long as its score, from 0.
    for (const [row, bar] of [...table.querySelectorAll<HTMLElement>('[style]')].entries()) {
      const track = (bar.parentElement as HTMLElement).getBoundingClientRect()
      const drawn = bar.getBoundingClientRect()
      await expect(Math.abs(drawn.left - track.left)).toBeLessThan(1)
      await expect(
        Math.abs((drawn.width / track.width) * 100 - score(setsOf(part)[row]?.f1 ?? 0)),
      ).toBeLessThan(1)
    }
  }
  const drums = main.getByRole('table', { name: 'By drum, across all 21 recordings' })
  await expect(
    within(drums)
      .getAllByRole('cell')
      .map((cell) => Number(cell.textContent)),
  ).toEqual(EXTRA.drums.pieces.map((piece) => score(piece.f1)))

  // No row of the comparison is left out, one that didn't improve included.
  const better = within(main.getByRole('region', { name: 'Better than the version before' }))
  const compared = PARTS.flatMap((part) => setsOf(part)).filter((set) => set.before !== undefined)
  await expect(lastCells(better.getByRole('table'))).toEqual(compared.map((set) => score(set.f1)))
  await expect(better.getByRole('row', { name: /^Pop songs, vocals/ })).toHaveTextContent(/64.*64/)

  // The marks' figures are piano's, and say so.
  const marks = within(main.getByRole('region', { name: 'It marks the notes it doubts' }))
  await expect(marks.getByRole('columnheader', { name: /^On piano/ })).toBeVisible()
  await expect(marks.getByRole('row', { name: /Sure About 97 times in 100/ })).toBeVisible()

  // A score is never a share: no per cent sign on the page (27 §3.2).
  await expect(root.textContent).not.toContain('%')
  await expect(main.getByText(String(EXAMPLE.score), { selector: 'dd' })).toBeVisible()

  // Every word in a drawing is 11 px or more (26 §6.2).
  for (const text of root.querySelectorAll('svg text')) {
    const drawn = (text as SVGTextElement).ownerSVGElement as SVGSVGElement
    if (!drawn.checkVisibility()) continue
    const scale = drawn.getBoundingClientRect().width / drawn.viewBox.baseVal.width
    await expect(Number.parseFloat(getComputedStyle(text).fontSize) * scale).toBeGreaterThanOrEqual(
      11,
    )
  }
  for (const picture of root.querySelectorAll('img')) {
    picture.scrollIntoView()
    await waitFor(() => expect(picture.naturalWidth).toBeGreaterThan(0), { timeout: 5_000 })
    await expect(picture).toHaveAttribute('alt', '')
  }
  await expect(await expectOneAction(canvasElement, 'Try an example song', '/start')).toHaveLength(
    1,
  )
  await noSidewaysScroll(canvasElement)
}

export const SignedOut: Story = { render: page(), globals: DESKTOP, play: playPage }
export const PhoneDaylight: Story = {
  render: page(),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playPage,
}
export const Laptop: Story = { render: page(), globals: LAPTOP, play: playPage }
export const Tablet: Story = { render: page(), globals: TABLET, play: playPage }
export const Narrow: Story = { render: page(), globals: NARROW, play: fits }

export const SignedIn: Story = {
  render: page(true),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByRole('heading', { level: 1, name: TITLE })
    await expectOneAction(canvasElement, 'Open your library', '/library')
    await expect(canvas.queryByText('No account needed.')).toBeNull()
  },
}
