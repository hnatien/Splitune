import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { AppStory } from '../../../.storybook/app.tsx'
import { plansQuery } from '../billing/plans'
import { MarketingShell } from '../shell/marketing-shell'
import { PLANS } from '../story-fixtures'
import { Pricing } from './pricing'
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

// Pricing (27 §3.2) in the marketing shell: Dark at 1440, Light at 375, that it fits at 1024, 768
// and 320, signed in, and without its prices.
const meta = {
  title: 'Screens/Pricing',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const seed = (client: QueryClient) => client.setQueryData(plansQuery.queryKey, PLANS)
const page =
  ({
    signedIn = false,
    data = seed,
  }: {
    signedIn?: boolean
    data?: (client: QueryClient) => void
  } = {}) =>
  () => (
    <AppStory path="/pricing" seed={data}>
      <MarketingShell signedIn={signedIn}>
        <Pricing signedIn={signedIn} />
      </MarketingShell>
    </AppStory>
  )
const TITLE = 'Practice is free. Pay for more songs.'

const playPage: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const title = await canvas.findByRole('heading', { level: 1, name: TITLE })
  const main = within(canvas.getByRole('main'))
  // Nothing on this page moves, its title and intro (the LCP element) least of all.
  await expect(title).toBeVisible()
  await expect(canvasElement.querySelector('main')?.getAnimations({ subtree: true })).toHaveLength(
    0,
  )

  // The cards: both prices of a paid plan at once, and a paid plan starts with an account.
  const cards = within(main.getByRole('region', { name: TITLE }))
  for (const text of ['$0', '$9.99', '$19.99', 'a month, or $79.99 a year']) {
    await expect(cards.getByText(text)).toBeVisible()
  }
  for (const plan of ['Get Plus', 'Get Ultra']) {
    await expect(cards.getByRole('link', { name: plan })).toHaveAttribute(
      'href',
      '/auth/sign-up?next=%2Fplans',
    )
  }
  await expect(cards.getByText('One record is one song, taken apart in full.')).toBeVisible()
  await expect(cards.getByText(/up to 200 a month on Plus, and 1,000/)).toBeVisible()
  for (const picture of canvasElement.querySelectorAll<HTMLImageElement>('main ul img')) {
    await waitFor(() => expect(picture.naturalWidth).toBeGreaterThan(0), { timeout: 5_000 })
    await expect(picture).toHaveAttribute('alt', '')
  }
  // One action: on Free's card and at the close.
  await expect(await expectOneAction(canvasElement, 'Try an example song', '/start')).toHaveLength(
    2,
  )

  // Every line has a name and a value for each plan, at every width.
  const table = within(main.getByRole('table', { name: 'Line by line' }))
  await expect(
    table.getAllByRole('columnheader').map((head) => head.firstElementChild?.textContent),
  ).toEqual(['Free', 'Plus', 'Ultra'])
  const values = (name: string) =>
    within(table.getByRole('rowheader', { name }).closest('[role=row]') as HTMLElement)
      .getAllByRole('cell')
      .map((cell) => cell.textContent)
  await expect(values('Full analyses')).toEqual(['1 in total', '15', 'No limit*'])
  await expect(values('Chords and beat')).toEqual(['5', 'No limit*', 'No limit*'])
  await expect(values('Piano that waits, over MIDI')).toEqual([
    'Not included',
    'Included',
    'Included',
  ])
  // What isn't built is never shown as included (27 §3.1, honesty gates).
  for (const name of [/^Scoring by/, /^Downloads/, /^Export/]) {
    const row = table.getByRole('rowheader', { name }).closest('[role=row]') as HTMLElement
    await expect(within(row).getAllByText('Coming soon')).toHaveLength(2)
  }

  // The two pictures say what they show, and every word in them is 11 px or more (26 §6.2).
  const pictures = main.getAllByRole('img')
  await expect(pictures).toHaveLength(2)
  for (const picture of pictures) {
    await expect(picture).toHaveAccessibleName(/\w+ .+\.$/)
    for (const text of picture.querySelectorAll('text')) {
      const drawn = text.ownerSVGElement as SVGSVGElement
      if (!drawn.checkVisibility()) continue
      const scale = drawn.getBoundingClientRect().width / drawn.viewBox.baseVal.width
      await expect(
        Number.parseFloat(getComputedStyle(text).fontSize) * scale,
      ).toBeGreaterThanOrEqual(11)
    }
  }

  const answer = main.getByText(/^No\. Payments in Splitune aren’t real/)
  await expect(answer).not.toBeVisible()
  await userEvent.click(main.getByText('Will I be charged?'))
  await waitFor(() => expect(answer).toBeVisible())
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

/** Signed in, the way in is the library, and a paid plan opens the plans page. */
export const SignedIn: Story = {
  render: page({ signedIn: true }),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByRole('heading', { level: 1, name: TITLE })
    await expectOneAction(canvasElement, 'Open your library', '/library')
    await expect(canvas.getByRole('link', { name: 'Get Plus' })).toHaveAttribute('href', '/plans')
  },
}

/** An allowance the picture doesn't show is stated in words alone, never miscounted by it. */
export const OtherAllowance: Story = {
  render: page({
    data: (client) =>
      client.setQueryData(plansQuery.queryKey, {
        ...PLANS,
        allowances: { ...PLANS.allowances, plus_full_per_period: 20 },
      }),
  }),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText('20 full analyses a month')).toBeVisible()
    await expect(canvas.queryByText(/^One record is one song/)).toBeNull()
  },
}

/** Without prices the page says so once, offers to ask again, and keeps what doesn't need them. */
export const PricesFailed: Story = {
  render: page({ data: () => {} }),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByText('The prices didn’t load.')).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    await expect(canvas.queryByRole('table')).toBeNull()
    await expect(canvas.queryByText(/\$/)).toBeNull()
    await expect(canvas.getByRole('heading', { name: 'What a plan counts' })).toBeVisible()
  },
}
