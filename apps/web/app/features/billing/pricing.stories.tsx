import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { meQuery } from '@/lib/session'
import { contrastRatio, sameColour, tokenColour } from '@/ui/fixtures'
import { AppStory } from '../../../.storybook/app.tsx'
import {
  arrive,
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  noSidewaysScroll,
  PHONE,
  TABLET,
  VIEWPORTS,
} from '../marketing/story-checks'
import { MarketingShell } from '../shell/marketing-shell'
import { ME, ME_PLUS, ME_ULTRA, PLANS } from '../story-fixtures'
import { plansQuery } from './plans'
import { PricingPage, PricingUnavailable } from './pricing-page'

// Pricing (27 §3.2; 23 §5): the billing period as one two-way switch, Free, Plus and Ultra as
// three tiles side by side, then the comparison and the questions before paying.
// Signed out (Dark, Light, tablet, phone), on Free, Plus and Ultra, and prices that failed to load. No
// card fields anywhere (25 §2).
const meta = {
  title: 'Screens/Pricing',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const seed = (me: typeof ME | null) => (client: QueryClient) => {
  client.setQueryData(meQuery.queryKey, me)
  client.setQueryData(plansQuery.queryKey, PLANS)
}

async function noCardFields(canvasElement: HTMLElement) {
  const root = canvasElement.ownerDocument.body
  await expect(root.querySelectorAll('input:not([type=radio]):not([type=hidden])')).toHaveLength(0)
}

const pricing = (me: typeof ME | null) => () => (
  <AppStory path="/pricing" seed={seed(me)}>
    <MarketingShell signedIn={me !== null}>
      <PricingPage me={me} plans={PLANS} />
    </MarketingShell>
  </AppStory>
)

const playSignedOut: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(
    await canvas.findByRole('heading', { level: 1, name: 'Every practice tool is free.' }),
  ).toBeVisible()
  await expect(canvas.getByRole('region', { name: 'Free' })).toBeVisible()
  // The comparison and the questions arrive as they are scrolled to (reveal.tsx).
  await arrive(canvasElement)
  const plus = within(canvas.getByRole('region', { name: 'Plus' }))
  const ultra = within(canvas.getByRole('region', { name: 'Ultra' }))
  // Monthly or yearly for both paid plans, monthly chosen (23 §5); the prices follow the choice,
  // rising in when it changes. The chosen
  // half is filled with ink, its words in the paper colour at 4.5:1 or more; the other is bare.
  const period = within(canvas.getByRole('group', { name: 'Billing' }))
  const monthly = period.getByRole('radio', { name: 'Monthly' })
  const yearly = period.getByRole('radio', { name: 'Yearly' })
  await expect(monthly).toBeChecked()
  await waitFor(() => expect(plus.getByText('$9.99')).toBeVisible())
  await expect(plus.getByText('a month')).toBeVisible()
  await expect(ultra.getByText('$19.99')).toBeVisible()
  await userEvent.click(yearly)
  await expect(yearly).toBeChecked()
  await waitFor(() => expect(plus.getByText('$79.99')).toBeVisible())
  await expect(plus.getByText('a year')).toBeVisible()
  await expect(plus.queryByText('$9.99')).toBeNull()
  await expect(ultra.getByText('$159.99')).toBeVisible()
  await expect(ultra.queryByText('$19.99')).toBeNull()
  const half = (radio: HTMLElement) => getComputedStyle(radio.closest('label') as HTMLElement)
  const ink = tokenColour('--primary', yearly)
  await waitFor(() => expect(sameColour(half(yearly).backgroundColor, ink)).toBe(true))
  await expect(contrastRatio(half(yearly).color, ink)).toBeGreaterThanOrEqual(4.5)
  await expect(sameColour(half(monthly).backgroundColor, ink)).toBe(false)
  // The switch works from the keyboard: the arrows move the choice back.
  await userEvent.keyboard('{ArrowLeft}')
  await waitFor(() => expect(monthly).toBeChecked())
  await waitFor(() => expect(plus.getByText('$9.99')).toBeVisible())
  await expect(canvas.getByRole('rowheader', { name: /Slow down to 50/ })).toBeVisible()
  // One action on the page: Get Plus, the next plan up; Free's way in and Get Ultra are outline
  // pills.
  await expectOneAction(canvasElement, 'Get Plus')
  await expect(ultra.getByRole('link', { name: 'Get Ultra' })).toBeVisible()
  await expect(ultra.getByText('Every instrument on a song')).toBeVisible()
  const main = within(canvas.getByRole('main'))
  const free = main.getByRole('link', { name: 'Try an example song' })
  await expect(free).toBeVisible()
  // Side by side, the three tiles end on their action, on one line; Plus is marked by nothing but
  // its filled control: the tiles are one grey, with no line and no shadow.
  if (window.innerWidth >= 1024) {
    for (const action of [
      plus.getByRole('link', { name: 'Get Plus' }),
      ultra.getByRole('link', { name: 'Get Ultra' }),
    ]) {
      await expect(
        Math.abs(free.getBoundingClientRect().top - action.getBoundingClientRect().top),
      ).toBeLessThanOrEqual(1)
    }
  }
  const surface = (name: string) =>
    getComputedStyle(canvas.getByRole('region', { name })).backgroundColor
  await expect(surface('Plus')).toBe(surface('Free'))
  await expect(surface('Ultra')).toBe(surface('Free'))
  for (const name of ['Free', 'Plus', 'Ultra']) {
    const tile = getComputedStyle(canvas.getByRole('region', { name }))
    await expect(tile.borderWidth).toBe('0px')
    await expect(tile.boxShadow).toBe('none')
  }
  // The comparison's head names the three plans and is held under the bar while its rows scroll:
  // with a row scrolled to, the table's top is above the bar and the head is still at its foot.
  await expect(canvas.getByRole('columnheader', { name: 'Ultra' })).toBeVisible()
  const head = canvas.getByRole('columnheader', { name: 'Plus' })
  canvas.getByRole('rowheader', { name: /^Keyboard/ }).scrollIntoView({ block: 'start' })
  const bar = (canvasElement.querySelector('header') as HTMLElement).getBoundingClientRect()
  const table = head.closest('table') as HTMLElement
  await waitFor(() => expect(table.getBoundingClientRect().top).toBeLessThan(bar.bottom - 1))
  await expect(Math.abs(head.getBoundingClientRect().top - bar.bottom)).toBeLessThanOrEqual(1)
  await expect(head).toBeVisible()
  // The questions before paying open in place, one at a time as asked.
  const question = main.getByText('Will I be charged?')
  const answer = question.closest('details') as HTMLDetailsElement
  await expect(answer.open).toBe(false)
  await userEvent.click(question)
  await expect(answer.open).toBe(true)
  await expect(canvas.queryByText(/most popular/i)).toBeNull()
  // Honesty gates (27 §3.2): nothing promised before its step ships.
  await expect(canvas.queryByText(/speed ladder|beat lights|Stand view|every stem/i)).toBeNull()
  await noCardFields(canvasElement)
  await noSidewaysScroll(canvasElement)
}

export const SignedOut: Story = { render: pricing(null), globals: DESKTOP, play: playSignedOut }
export const Daylight: Story = {
  render: pricing(null),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playSignedOut,
}
export const Tablet: Story = { render: pricing(null), globals: TABLET, play: playSignedOut }
export const Phone: Story = { render: pricing(null), globals: PHONE, play: playSignedOut }
export const PhoneDaylight: Story = {
  render: pricing(null),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playSignedOut,
}

/** On Free: Free is marked as your plan (a glyph and words) with the way to the library. */
const playOnFree: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(await canvas.findByRole('button', { name: 'Get Plus' })).toBeVisible()
  const free = within(canvas.getByRole('region', { name: /^Free/ }))
  await expect(free.getByText('Your plan')).toBeVisible()
  await expect(free.getByRole('link', { name: 'Go to library' })).toHaveAttribute(
    'href',
    '/library',
  )
}
export const OnFree: Story = { render: pricing(ME), globals: DESKTOP, play: playOnFree }
export const OnFreeDaylight: Story = {
  render: pricing(ME),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playOnFree,
}
/** On Plus: Plus is managed, and the one filled control is the way up to Ultra. */
export const OnPlus: Story = {
  render: pricing(ME_PLUS),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole('link', { name: 'Manage your plan' })).toBeVisible()
    await expect(
      within(canvas.getByRole('region', { name: /^Plus/ })).getByText('Your plan'),
    ).toBeVisible()
    await expectOneAction(canvasElement, 'Get Ultra')
    await expect(
      within(canvas.getByRole('region', { name: 'Ultra' })).getByText(
        'Ultra starts today on a new billing period, in place of Plus.',
      ),
    ).toBeVisible()
  },
}

/** On Ultra: Ultra is managed, Plus says it is part of it, and nothing is left to buy. */
const playOnUltra: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const ultra = within(await canvas.findByRole('region', { name: /^Ultra/ }))
  await expect(ultra.getByText('Your plan')).toBeVisible()
  await expect(ultra.getByRole('link', { name: 'Manage your plan' })).toHaveAttribute(
    'href',
    '/settings/plan',
  )
  await expect(
    within(canvas.getByRole('region', { name: 'Plus' })).getByText(
      'Everything in Plus is part of Ultra.',
    ),
  ).toBeVisible()
  await expect(canvas.queryByRole('button', { name: /^Get / })).toBeNull()
  await noSidewaysScroll(canvasElement)
}
export const OnUltra: Story = { render: pricing(ME_ULTRA), globals: DESKTOP, play: playOnUltra }
export const OnUltraDaylight: Story = {
  render: pricing(ME_ULTRA),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playOnUltra,
}

const retry = fn()
const unavailable = (signedIn: boolean) => () => (
  <AppStory path="/pricing">
    <MarketingShell signedIn={signedIn}>
      <PricingUnavailable signedIn={signedIn} failed onRetry={retry} />
    </MarketingShell>
  </AppStory>
)

/** Prices that failed stay in the marketing shell, with what to do next. */
const playUnavailable: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(await canvas.findByRole('alert')).toHaveTextContent("We couldn't load the prices.")
  await expect(canvas.getByRole('banner')).toBeInTheDocument()
  await userEvent.click(canvas.getByRole('button', { name: 'Try again' }))
  await expect(retry).toHaveBeenCalled()
  const main = within(canvas.getByRole('main'))
  await expect(main.getByRole('link', { name: 'Try an example song' })).toBeVisible()
  await expect(main.queryByRole('link', { name: 'Go to library' })).toBeNull()
}
export const PricesFailed: Story = {
  render: unavailable(false),
  globals: DESKTOP,
  play: playUnavailable,
}
export const PricesFailedPhone: Story = {
  render: unavailable(false),
  globals: { ...PHONE, appearance: 'dark' },
  play: playUnavailable,
}
export const PricesFailedPhoneDaylight: Story = {
  render: unavailable(false),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playUnavailable,
}
