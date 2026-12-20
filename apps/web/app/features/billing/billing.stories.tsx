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
  TABLET,
  VIEWPORTS,
} from '../marketing/story-checks'
import { AppShell } from '../shell/app-shell'
import { BareShell } from '../shell/bare-shell'
import { ME, ME_CAPPED, ME_PLUS, PLANS } from '../story-fixtures'
import { MockCheckout } from './mock-checkout'
import { billingOrpc, plansQuery } from './plans'
import { UpgradeSheet } from './upgrade-sheet'

// Billing (27 §3.10; 23 §5): the upgrade sheet and the mock checkout, in Dark and Light at 1440,
// 768 and 375. Pricing is in pricing.stories.tsx and Settings → Billing (which is also the mock's
// portal) in settings/billing-settings.stories.tsx. No card fields anywhere (25 §2): every story
// checks there is no text input at all.
const meta = {
  title: 'Screens/Billing',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const SESSION = 'story-session'

const seed =
  (me: typeof ME | null, plan: 'paid_monthly' | 'ultra_monthly' = 'paid_monthly') =>
  (client: QueryClient) => {
    client.setQueryData(meQuery.queryKey, me)
    client.setQueryData(plansQuery.queryKey, PLANS)
    client.setQueryData(billingOrpc.billing.mockSession.queryKey({ input: { session: SESSION } }), {
      kind: 'checkout',
      plan,
      return_url: '/settings/billing?checkout=success',
    })
  }

async function noCardFields(canvasElement: HTMLElement) {
  const root = canvasElement.ownerDocument.body
  await expect(root.querySelectorAll('input:not([type=radio]):not([type=hidden])')).toHaveLength(0)
}

const sheet =
  (seedWith: (client: QueryClient) => void, tier: 'plus' | 'ultra' = 'plus') =>
  () => (
    <AppStory path="/import" seed={seedWith}>
      <AppShell me={tier === 'ultra' ? ME_PLUS : ME_CAPPED}>
        <UpgradeSheet
          open
          onClose={() => undefined}
          trigger="cap_full"
          tier={tier}
          returnPath="/import"
        />
      </AppShell>
    </AppStory>
  )

/** What Plus adds, the two prices as equal rows, then Continue with Not now after it. */
const playUpgrade =
  (layer: 'dialog-content' | 'drawer-popup'): Play =>
  async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    const dialog = await body.findByRole('dialog', { name: 'Plus gives you' })
    // The sheet fades in; in CI WebKit that outlasted Testing Library's 1 s default (s56).
    await waitFor(() => expect(dialog).toBeVisible(), { timeout: 10_000 })
    await expect(dialog).toHaveAttribute('data-slot', layer)
    const inside = within(dialog)
    await expect(inside.getByText(/15 full analyses a month/)).toBeVisible()
    await expect(inside.getByRole('radio', { name: /Monthly/ })).toBeChecked()
    await expect(inside.getByRole('radio', { name: /Yearly/ })).not.toBeChecked()
    await expect(inside.getByText('Cancel anytime in one tap.')).toBeVisible()
    // Only Plus' prices are offered here; Ultra is a link away.
    await expect(inside.getAllByRole('radio')).toHaveLength(2)
    await expect(inside.getByRole('link', { name: /Compare with Ultra/ })).toHaveAttribute(
      'href',
      '/pricing',
    )
    // A visible way to close, and the choice is followed by the action, then Not now.
    await expect(inside.getByRole('button', { name: 'Close' })).toBeVisible()
    const order = inside
      .getAllByRole('button')
      .map((button) => button.textContent?.trim())
      .filter((text) => text === 'Continue to checkout' || text === 'Not now')
    await expect(order).toEqual(['Continue to checkout', 'Not now'])
    await expect(filledControls(dialog)).toHaveLength(1)
    await noCardFields(canvasElement)
  }

export const Upgrade: Story = {
  render: sheet(seed(ME_CAPPED)),
  globals: DESKTOP,
  play: playUpgrade('dialog-content'),
}
export const UpgradeDaylight: Story = {
  render: sheet(seed(ME_CAPPED)),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playUpgrade('dialog-content'),
}
export const UpgradePhone: Story = {
  render: sheet(seed(ME_CAPPED)),
  globals: PHONE,
  play: playUpgrade('drawer-popup'),
}
/** From Plus the sheet sells Ultra: what it gives, its two prices, and that it replaces Plus. */
const playUpgradeUltra: Play = async ({ canvasElement }) => {
  const body = within(canvasElement.ownerDocument.body)
  const dialog = await body.findByRole('dialog', { name: 'Ultra gives you' })
  await waitFor(() => expect(dialog).toBeVisible(), { timeout: 10_000 })
  const inside = within(dialog)
  await expect(
    inside.getByText('Ultra starts today on a new billing period, in place of Plus.'),
  ).toBeVisible()
  await expect(inside.getByText('Every instrument on a song')).toBeVisible()
  await expect(inside.getByRole('radio', { name: /Monthly.*\$19\.99 a month/ })).toBeChecked()
  await expect(inside.getByRole('radio', { name: /Yearly.*\$159\.99 a year/ })).not.toBeChecked()
  await expect(inside.queryByRole('link', { name: /Compare with Ultra/ })).toBeNull()
  await expect(filledControls(dialog)).toHaveLength(1)
  await noCardFields(canvasElement)
}
export const UpgradeUltra: Story = {
  render: sheet(seed(ME_PLUS), 'ultra'),
  globals: DESKTOP,
  play: playUpgradeUltra,
}
export const UpgradeUltraPhoneDaylight: Story = {
  render: sheet(seed(ME_PLUS), 'ultra'),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playUpgradeUltra,
}
export const UpgradePricesFailed: Story = {
  // Plans left unseeded: the request fails against Storybook's own server.
  render: sheet((client) => client.setQueryData(meQuery.queryKey, ME_CAPPED)),
  globals: { ...DESKTOP, appearance: 'dark' },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    // The failure is Storybook's server answering; under load that takes longer than the 1 s default.
    const failed = await body.findByText("We couldn't load the prices.", undefined, {
      timeout: 10_000,
    })
    // It can land while the dialog is still fading in (seen in WebKit).
    await waitFor(() => expect(failed).toBeVisible())
    // What Plus adds stays, and Continue says why it can't be used yet.
    await expect(body.getByText('Priority processing')).toBeVisible()
    await expect(body.getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(
      body.getByRole('button', {
        name: /^Continue to checkout.*Unavailable until the prices load$/,
      }),
    ).toBeDisabled()
  },
}
export const UpgradePricesFailedDaylight: Story = {
  ...UpgradePricesFailed,
  globals: { ...DESKTOP, ...DAYLIGHT },
}

const bare = (children: React.ReactNode, seedWith: (client: QueryClient) => void) => () => (
  <AppStory path="/billing/mock-checkout" seed={seedWith}>
    <BareShell>{children}</BareShell>
  </AppStory>
)

/** The plan and its price, then one way on (filled) and one way back, and that no card is charged. */
const playCheckout: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await appears(await canvas.findByText('Splitune Plus, monthly'))
  await expect(canvas.getByText('$9.99 a month')).toBeVisible()
  const filled = filledControls(canvasElement)
  await expect(filled).toHaveLength(1)
  await expect(filled[0]).toHaveAccessibleName('Start Plus')
  await expect(canvas.getByRole('button', { name: 'Cancel' })).toHaveAttribute(
    'data-variant',
    'quiet',
  )
  await expect(canvas.getAllByRole('button')).toHaveLength(2)
  await expect(canvas.queryByText(/simulat/i)).toBeNull()
  await expect(
    canvas.getByText("No card is charged: payments in Splitune aren't real."),
  ).toBeVisible()
  // Space between the parts, not a rule under every one of them.
  await expect(canvasElement.querySelectorAll('main .border-t')).toHaveLength(0)
  await noCardFields(canvasElement)
  await noSidewaysScroll(canvasElement)
}

export const Checkout: Story = {
  render: bare(<MockCheckout session={SESSION} />, seed(ME)),
  globals: DESKTOP,
  play: playCheckout,
}
export const CheckoutDaylight: Story = {
  render: bare(<MockCheckout session={SESSION} />, seed(ME)),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playCheckout,
}
export const CheckoutPhone: Story = {
  render: bare(<MockCheckout session={SESSION} />, seed(ME)),
  globals: PHONE,
  play: playCheckout,
}
/** Ultra bought from Plus: its own name and price, and that it replaces Plus today. */
const playCheckoutUltra: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await appears(await canvas.findByText('Splitune Ultra, monthly'))
  await expect(canvas.getByText('$19.99 a month')).toBeVisible()
  await expect(canvas.getByText(/^Ultra renews automatically/)).toBeVisible()
  await expect(
    canvas.getByText('Ultra starts today on a new billing period, in place of Plus.'),
  ).toBeVisible()
  await expect(filledControls(canvasElement)).toHaveLength(1)
  await expect(canvas.getByRole('button', { name: 'Start Ultra' })).toBeVisible()
  await noCardFields(canvasElement)
  await noSidewaysScroll(canvasElement)
}
export const CheckoutUltra: Story = {
  render: bare(<MockCheckout session={SESSION} />, seed(ME_PLUS, 'ultra_monthly')),
  globals: DESKTOP,
  play: playCheckoutUltra,
}
export const CheckoutUltraPhoneDaylight: Story = {
  render: bare(<MockCheckout session={SESSION} />, seed(ME_PLUS, 'ultra_monthly')),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playCheckoutUltra,
}

const playExpired =
  (signedIn: boolean): Play =>
  async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // The failure is Storybook's server answering; under load that takes longer than the 1 s default.
    await appears(await canvas.findByText('This link has expired.', undefined, { timeout: 10_000 }))
    if (signedIn) {
      await expect(canvas.getByRole('link', { name: 'Go to Billing' })).toHaveAttribute(
        'href',
        '/settings/billing',
      )
    } else {
      // A visitor who isn't signed in is told to sign in, not bounced there unexplained.
      await expect(canvas.getByText(/^Sign in, then start again/)).toBeVisible()
      await expect(canvas.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
        'href',
        '/auth/sign-in?next=%2Fsettings%2Fbilling',
      )
    }
  }

export const CheckoutExpired: Story = {
  render: bare(<MockCheckout session="expired" />, seed(ME)),
  globals: DESKTOP,
  play: playExpired(true),
}
export const CheckoutExpiredSignedOut: Story = {
  render: bare(<MockCheckout session="expired" />, seed(null)),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playExpired(false),
}

/** The prices fail to load: the checkout says so with Try again, and offers nothing to press. */
export const CheckoutPricesFailed: Story = {
  render: bare(<MockCheckout session={SESSION} />, (client) => {
    client.setQueryData(meQuery.queryKey, ME)
    client.setQueryData(billingOrpc.billing.mockSession.queryKey({ input: { session: SESSION } }), {
      kind: 'checkout',
      plan: 'paid_monthly',
      return_url: '/settings/billing?checkout=success',
    })
  }),
  globals: { ...PHONE, ...DAYLIGHT },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(
      await canvas.findByText("We couldn't load the prices.", undefined, { timeout: 10_000 }),
    )
    await expect(canvas.getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(filledControls(canvasElement)).toHaveLength(0)
  },
}
/** Start pressed and the request fails (Storybook's server answers): said, and both stay usable. */
export const CheckoutFailed: Story = {
  render: bare(<MockCheckout session={SESSION} />, seed(ME)),
  globals: TABLET,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(await canvas.findByRole('button', { name: 'Start Plus' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Start Plus' }))
    await appears(
      await canvas.findByText("That didn't work. Try again.", undefined, { timeout: 10_000 }),
    )
    await expect(canvas.getByRole('button', { name: 'Start Plus' })).toBeEnabled()
    await expect(canvas.getByRole('button', { name: 'Cancel' })).toBeEnabled()
  },
}
