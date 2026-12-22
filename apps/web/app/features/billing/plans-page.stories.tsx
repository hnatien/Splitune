import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { meQuery } from '@/lib/session'
import { appears } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import {
  DAYLIGHT,
  DESKTOP,
  filledControls,
  noSidewaysScroll,
  PHONE,
  VIEWPORTS,
} from '../marketing/story-checks'
import { BareShell } from '../shell/bare-shell'
import {
  ME,
  ME_PLUS,
  ME_PLUS_CANCELLING,
  ME_PLUS_PAST_DUE,
  ME_ULTRA,
  ME_ULTRA_MOVING,
  PLANS,
} from '../story-fixtures'
import { plansQuery } from './plans'
import { PlansPage } from './plans-page'

// The plans page (27 §3.10) for every plan an account can be on, and each move waiting to start.
const meta = {
  title: 'Screens/Plans',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const page =
  (me: typeof ME, { prices = true, checkout }: { prices?: boolean; checkout?: 'cancelled' } = {}) =>
  () => (
    <AppStory
      path="/plans"
      seed={(client: QueryClient) => {
        client.setQueryData(meQuery.queryKey, me)
        if (prices) client.setQueryData(plansQuery.queryKey, PLANS)
      }}
    >
      <BareShell wide back={{ to: '/settings/billing', label: 'Back to Billing' }}>
        <PlansPage me={me} checkout={checkout} />
      </BareShell>
    </AppStory>
  )

const card = async (canvasElement: HTMLElement, name: 'Plus' | 'Ultra') =>
  within(await within(canvasElement).findByRole('region', { name }))

/** The page's one filled control. */
async function leads(canvasElement: HTMLElement, name: string) {
  const filled = filledControls(canvasElement.querySelector('main') as HTMLElement)
  await expect(filled).toHaveLength(1)
  await expect(filled[0]).toHaveAccessibleName(name)
}

/** Free: Plus and Ultra only, no card for Free; Plus leads, Ultra is an outline; monthly first. */
const playFree: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await appears(await canvas.findByRole('heading', { level: 1, name: 'Plans' }))
  await expect(canvas.queryByRole('region', { name: 'Free' })).toBeNull()
  await expect(canvas.getByRole('radio', { name: 'Monthly' })).toBeChecked()
  await expect((await card(canvasElement, 'Plus')).getByText('$9.99')).toBeVisible()
  const ultra = await card(canvasElement, 'Ultra')
  await expect(ultra.getByText('$19.99')).toBeVisible()
  await expect(ultra.getByRole('button', { name: 'Get Ultra' })).toBeVisible()
  await leads(canvasElement, 'Get Plus')
  await expect(canvas.getByRole('link', { name: 'Back to Billing' })).toHaveAttribute(
    'href',
    '/settings/billing',
  )
  await noSidewaysScroll(canvasElement)
}
export const Free: Story = { render: page(ME), globals: DESKTOP, play: playFree }
export const FreePhoneDaylight: Story = {
  render: page(ME),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playFree,
}

/** Yearly changes the prices; a checkout that can't start says so, with focus. */
export const FreeYearly: Story = {
  render: page(ME),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(await canvas.findByRole('radio', { name: 'Yearly' }))
    await appears(await canvas.findByText('$79.99'))
    await expect(canvas.getByText('$159.99')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Get Ultra' }))
    const outcome = await canvas.findByRole('alert', undefined, { timeout: 10_000 })
    await expect(outcome).toHaveTextContent("That didn't work. Try again.")
    await waitFor(() => expect(outcome.parentElement).toHaveFocus())
  },
}

/** Plus: up to Ultra leads; the other period offers the switch. */
export const Plus: Story = {
  render: page(ME_PLUS, { checkout: 'cancelled' }),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(await canvas.findByText("Checkout cancelled. Your plan hasn't changed."))
    // Its tallest state still stands in the window: nothing to scroll.
    const root = canvasElement.ownerDocument.documentElement
    await expect(root.scrollHeight).toBeLessThanOrEqual(root.clientHeight)
    const plus = await card(canvasElement, 'Plus')
    await expect(plus.getByText('Your plan')).toBeVisible()
    await expect(plus.getByText('Renews on 22 Nov')).toBeVisible()
    await leads(canvasElement, 'Get Ultra')
    await userEvent.click(canvas.getByRole('radio', { name: 'Yearly' }))
    await expect(plus.getByRole('button', { name: 'Switch to yearly' })).toBeVisible()
  },
}

/** Ultra: nothing above it, so nothing is filled; Plus is the way down. */
export const Ultra: Story = {
  render: page(ME_ULTRA),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const plus = await card(canvasElement, 'Plus')
    await appears(plus.getByRole('button', { name: 'Downgrade to Plus' }))
    await expect(plus.getByText('Ultra stays active until 22 Nov.')).toBeVisible()
    await expect(filledControls(canvasElement.querySelector('main') as HTMLElement)).toHaveLength(0)
  },
}

/** Moving to Plus: Keep Ultra leads, and Plus says when it starts. */
export const Moving: Story = {
  render: page(ME_ULTRA_MOVING),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const plus = await card(canvasElement, 'Plus')
    await appears(plus.getByText('Starts on 22 Nov'))
    await expect(plus.queryByRole('button')).toBeNull()
    await expect((await card(canvasElement, 'Ultra')).getByText('Ends on 22 Nov')).toBeVisible()
    await leads(canvasElement, 'Keep Ultra')
  },
}

/** Cancelled: Plus says when it ends, and keeping it leads over buying Ultra. */
export const Cancelling: Story = {
  render: page(ME_PLUS_CANCELLING),
  globals: PHONE,
  play: async ({ canvasElement }) => {
    await appears((await card(canvasElement, 'Plus')).getByText('Ends on 22 Nov'))
    await leads(canvasElement, 'Keep Plus')
  },
}

/** Past due: said on the plan's own card, with no switch to a renewal that may not happen. */
export const PastDue: Story = {
  render: page(ME_PLUS_PAST_DUE),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const plus = await card(canvasElement, 'Plus')
    await appears(plus.getByText('Payment failed'))
    await userEvent.click(within(canvasElement).getByRole('radio', { name: 'Monthly' }))
    await expect(plus.queryByRole('button')).toBeNull()
  },
}

/** Prices that fail to load offer Try again in the cards' place. */
export const PricesFailed: Story = {
  render: page(ME, { prices: false }),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(
      await canvas.findByText("We couldn't load the prices.", undefined, { timeout: 10_000 }),
    )
    await expect(canvas.getByRole('button', { name: 'Try again' })).toBeVisible()
  },
}
