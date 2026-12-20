import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { meQuery } from '@/lib/session'
import { appears } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import { BillingSettings } from '../billing/billing-settings'
import { billingOrpc, plansQuery } from '../billing/plans'
import {
  DAYLIGHT,
  DESKTOP,
  filledControls,
  noSidewaysScroll,
  PHONE,
  STILL,
  TABLET,
  VIEWPORTS,
} from '../marketing/story-checks'
import { AppShell } from '../shell/app-shell'
import {
  HISTORY_CANCELLING,
  HISTORY_LAPSED,
  HISTORY_LONG,
  HISTORY_PAST_DUE,
  HISTORY_PLUS,
  HISTORY_REFUNDED,
  ME,
  ME_CAPPED,
  ME_LAPSED,
  ME_PLUS,
  ME_PLUS_CANCELLING,
  ME_PLUS_PAST_DUE,
  ME_PLUS_YEARLY,
  ME_ULTRA,
  PLANS,
} from '../story-fixtures'
import { SettingsLayout } from './settings-layout'
import { UsageSettings } from './usage-settings'

// Settings → Billing (27 §3.9, §3.10) in every state: Free, Plus monthly and yearly, Ultra,
// cancelling, past due, refunded, lapsed, the checkout returns, prices or history that fail to
// load, offline, and a failed action. Each in Dark and Light across 375, 768 and 1440 (the visual
// matrix shoots every one at all six). Then Settings → Usage, which links here.
const meta = {
  title: 'Screens/Settings/Billing',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>
type History = typeof HISTORY_PLUS | undefined

const seed =
  (me: typeof ME, history?: History, prices = true) =>
  (client: QueryClient) => {
    client.setQueryData(meQuery.queryKey, me)
    if (prices) client.setQueryData(plansQuery.queryKey, PLANS)
    if (history) client.setQueryData(billingOrpc.billing.history.queryKey(), history)
  }

const billing =
  (
    me: typeof ME,
    {
      history,
      prices = true,
      checkout,
    }: { history?: History; prices?: boolean; checkout?: 'success' | 'cancelled' } = {},
  ) =>
  () => (
    <AppStory path="/settings/billing" seed={seed(me, history, prices)}>
      <AppShell me={me}>
        <SettingsLayout>
          <BillingSettings me={me} checkout={checkout} />
        </SettingsLayout>
      </AppShell>
    </AppStory>
  )

const main = (canvasElement: HTMLElement) =>
  within(canvasElement.querySelector('main') ?? canvasElement)

/** No card field anywhere (25 §2), the one line that says so, and nothing wider than the screen. */
async function honest(canvasElement: HTMLElement) {
  const canvas = main(canvasElement)
  await expect(
    canvasElement.ownerDocument.body.querySelectorAll('input:not([type=radio]):not([type=hidden])'),
  ).toHaveLength(0)
  await expect(
    canvas.getByText("No card is charged: payments in Splitune aren't real."),
  ).toBeVisible()
  await noSidewaysScroll(canvasElement)
}

/** The page's filled controls, if any, inside the page (not the app bar). */
const filledInMain = (canvasElement: HTMLElement) =>
  filledControls(canvasElement.querySelector('main') ?? canvasElement)

const following = (a: Element, b: Element) =>
  a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING

/** Free: the plan, what it includes, See Plus as the page's one filled control, no history. */
const playFree: Play = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await appears(await canvas.findByRole('heading', { level: 1, name: 'Billing' }))
  await expect(canvas.getByRole('heading', { level: 2, name: 'Free' })).toBeVisible()
  await expect(canvas.getByText('Every practice tool, and 5 Lite analyses a month.')).toBeVisible()
  await expect(canvas.getByText('Your Welcome analysis is still unused.')).toBeVisible()
  const filled = filledInMain(canvasElement)
  await expect(filled).toHaveLength(1)
  await expect(filled[0]).toHaveAccessibleName('See Plus')
  // Usage owns the figures; nothing here repeats them.
  await expect(canvas.queryByRole('meter')).toBeNull()
  await expect(canvasElement.querySelector('[data-slot=stat]')).toBeNull()
  // Nothing to change, list or cancel on Free.
  await expect(canvas.queryByRole('heading', { name: 'History' })).toBeNull()
  await expect(canvas.queryByRole('heading', { name: 'Cancellation' })).toBeNull()
  await honest(canvasElement)
}
export const Free: Story = { render: billing(ME), globals: DESKTOP, play: playFree }
export const FreePhoneDaylight: Story = {
  render: billing(ME),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playFree,
}
/** The settings list names the section Billing, and it is the current one. */
export const FreeTablet: Story = {
  render: billing(ME),
  globals: TABLET,
  play: async (context) => {
    await playFree(context)
    const nav = within(context.canvasElement).getByRole('navigation', { name: 'Settings sections' })
    await expect(within(nav).getByRole('link', { name: 'Billing' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(within(nav).getByRole('link', { name: 'Billing' })).toHaveAttribute(
      'href',
      '/settings/billing',
    )
  },
}
/** Back from a checkout that was cancelled: said once, above the plan, nothing else changed. */
export const CheckoutCancelled: Story = {
  render: billing(ME_CAPPED, { checkout: 'cancelled' }),
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await appears(await canvas.findByText("Checkout cancelled. Your plan hasn't changed."))
    await expect(canvas.getByText("You've used your Welcome analysis.")).toBeVisible()
    await expect(filledInMain(canvasElement)).toHaveLength(1)
  },
}
export const CheckoutCancelledDaylight: Story = {
  ...CheckoutCancelled,
  globals: { ...DESKTOP, ...DAYLIGHT },
}

/**
 * Plus, monthly, back from checkout: the success line, the plan with its price and renewal, the
 * interval switch and Ultra as outlines, the history, and Cancel last and quiet. Nothing filled.
 */
const playPlus: Play = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await appears(await canvas.findByText("You're on Plus."))
  await expect(
    canvas.getByRole('heading', { level: 2, name: 'Splitune Plus, monthly' }),
  ).toBeVisible()
  await expect(canvas.getByText('Renews on 22 Nov · $9.99 a month')).toBeVisible()
  await expect(canvas.getByText('Billed monthly')).toBeVisible()
  await expect(
    canvas.getByText('Yearly: $79.99 a year, starting at your next renewal on 22 Nov.'),
  ).toBeVisible()
  await expect(filledInMain(canvasElement)).toHaveLength(0)
  const switcher = canvas.getByRole('button', { name: 'Switch to yearly' })
  const ultra = canvas.getByRole('button', { name: 'See Ultra' })
  const cancel = canvas.getByRole('button', { name: 'Cancel Plus' })
  await expect(switcher).toHaveAttribute('data-variant', 'outline')
  await expect(ultra).toHaveAttribute('data-variant', 'outline')
  // Outlined in the destructive ink: findable, never filled.
  await expect(cancel).toHaveAttribute('data-variant', 'destructive')
  // Changing comes first, the history next, and cancelling last in the page and in Tab order.
  const history = canvas.getByRole('heading', { name: 'History' })
  await expect(following(switcher, history)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  await expect(following(history, cancel)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  await expect(canvas.getByText('Started Splitune Plus, monthly')).toBeVisible()
  await expect(canvas.getByText('22 Sept')).toBeVisible()
  await honest(canvasElement)
}
export const PlusMonthly: Story = {
  render: billing(ME_PLUS, { history: HISTORY_PLUS, checkout: 'success' }),
  globals: DESKTOP,
  play: playPlus,
}
export const PlusMonthlyPhoneDaylight: Story = {
  ...PlusMonthly,
  globals: { ...PHONE, ...DAYLIGHT },
}
export const PlusMonthlyTablet: Story = { ...PlusMonthly, globals: TABLET }
/** Plus, yearly: the yearly price, and the switch goes the other way. */
const playYearly: Play = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await appears(await canvas.findByRole('heading', { level: 2, name: 'Splitune Plus, yearly' }))
  await expect(canvas.getByText('Renews on 22 Oct 2027 · $79.99 a year')).toBeVisible()
  await expect(canvas.getByText('Billed yearly')).toBeVisible()
  await expect(canvas.getByRole('button', { name: 'Switch to monthly' })).toBeVisible()
  await expect(filledInMain(canvasElement)).toHaveLength(0)
  await honest(canvasElement)
}
export const PlusYearly: Story = {
  render: billing(ME_PLUS_YEARLY, { history: HISTORY_PLUS }),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playYearly,
}
export const PlusYearlyPhone: Story = { ...PlusYearly, globals: PHONE }

/** Ultra: Ultra named on its plan and its cancel, no tier above to sell, a long history folded. */
const playUltra: Play = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await appears(await canvas.findByText("You're on Ultra."))
  await expect(
    canvas.getByRole('heading', { level: 2, name: 'Splitune Ultra, monthly' }),
  ).toBeVisible()
  await expect(canvas.getByText('Renews on 22 Nov · $19.99 a month')).toBeVisible()
  await expect(canvas.getByRole('button', { name: 'Cancel Ultra' })).toBeVisible()
  await expect(canvas.queryByRole('button', { name: /^See / })).toBeNull()
  // Five entries, then the rest behind Show all.
  const rows = () => canvasElement.querySelectorAll('#history-rows > li')
  await expect(rows()).toHaveLength(5)
  const more = canvas.getByRole('button', { name: 'Show all 9' })
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  await userEvent.click(more)
  await waitFor(() => expect(rows()).toHaveLength(9))
  await expect(canvas.getByRole('button', { name: 'Show fewer' })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  await honest(canvasElement)
}
export const Ultra: Story = {
  render: billing(ME_ULTRA, { history: HISTORY_LONG, checkout: 'success' }),
  globals: DESKTOP,
  play: playUltra,
}
export const UltraPhoneDaylight: Story = { ...Ultra, globals: { ...PHONE, ...DAYLIGHT } }
export const UltraTablet: Story = { ...Ultra, globals: TABLET }

/**
 * Cancelled at the period end: the plan says when it ends and what follows, Resume is the one
 * filled control, and there is nothing left to change or cancel.
 */
const playCancelling: Play = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await appears(
    await canvas.findByText(
      "Plus stays active until 22 Nov. Then you'll be on Free — nothing you've made is removed.",
    ),
  )
  const status = canvasElement.querySelector('main [data-slot=status]')
  await expect(status).toHaveAttribute('data-kind', 'expired')
  await expect(status).toHaveTextContent('Ending')
  const filled = filledInMain(canvasElement)
  await expect(filled).toHaveLength(1)
  await expect(filled[0]).toHaveAccessibleName('Resume Plus')
  await expect(canvas.queryByRole('heading', { name: 'Change plan' })).toBeNull()
  await expect(canvas.queryByRole('heading', { name: 'Cancellation' })).toBeNull()
  await expect(canvas.getByText('Cancelled Splitune Plus, monthly')).toBeVisible()
  await honest(canvasElement)
}
export const Cancelling: Story = {
  render: billing(ME_PLUS_CANCELLING, { history: HISTORY_CANCELLING }),
  globals: DESKTOP,
  play: playCancelling,
}
export const CancellingPhoneDaylight: Story = {
  ...Cancelling,
  globals: { ...PHONE, ...DAYLIGHT },
}
/** Reduced motion: the same page, with nothing that moves (the button press scale is off). */
export const CancellingStill: Story = { ...Cancelling, globals: { ...TABLET, ...STILL } }

/**
 * Past due: a failed glyph and words beside the plan (never the success check), what happens
 * next, and no filled control: there is no card to update, so nothing is pressed into service.
 */
const playPastDue: Play = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await appears(await canvas.findByText(/^The last payment didn't go through\./))
  await expect(
    canvas.getByText(
      "The last payment didn't go through. Plus stays on while it's retried; if it still fails, you'll move to Free on 22 Oct 2027.",
    ),
  ).toBeVisible()
  const status = canvasElement.querySelector('main [data-slot=status]')
  await expect(status).toHaveAttribute('data-kind', 'failed')
  await expect(status).toHaveTextContent('Payment failed')
  await expect(filledInMain(canvasElement)).toHaveLength(0)
  await expect(canvas.getByText("A payment didn't go through")).toBeVisible()
  // The renewal may not happen, so no switch is offered; Ultra and Cancel stay.
  await expect(canvas.queryByRole('button', { name: /^Switch to/ })).toBeNull()
  await expect(canvas.getByRole('button', { name: 'See Ultra' })).toBeVisible()
  await expect(canvas.getByRole('button', { name: 'Cancel Plus' })).toBeVisible()
  await honest(canvasElement)
}
export const PastDue: Story = {
  render: billing(ME_PLUS_PAST_DUE, { history: HISTORY_PAST_DUE }),
  globals: PHONE,
  play: playPastDue,
}
export const PastDueDaylight: Story = { ...PastDue, globals: { ...DESKTOP, ...DAYLIGHT } }
export const PastDueTablet: Story = { ...PastDue, globals: TABLET }

/** Refunded: the plan carries on, the refund is said under it and is the history's latest row. */
const playRefunded: Play = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await appears(await canvas.findByText('Your last payment was refunded on 22 Oct.'))
  await expect(canvas.getByText('A payment was refunded')).toBeVisible()
  await expect(canvas.getByText('Renews on 22 Nov · $9.99 a month')).toBeVisible()
  await expect(canvasElement.querySelector('main [data-slot=status]')).toBeNull()
  await expect(filledInMain(canvasElement)).toHaveLength(0)
  await honest(canvasElement)
}
export const Refunded: Story = {
  render: billing(ME_PLUS, { history: HISTORY_REFUNDED }),
  globals: TABLET,
  play: playRefunded,
}
export const RefundedPhoneDaylight: Story = {
  ...Refunded,
  globals: { ...PHONE, ...DAYLIGHT },
}
export const RefundedDesktop: Story = { ...Refunded, globals: DESKTOP }

/** Plus ran out: Free again with See Plus, and the history of the plan that ended. */
export const Lapsed: Story = {
  render: billing(ME_LAPSED, { history: HISTORY_LAPSED }),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await appears(await canvas.findByText('Moved to Free'))
    await expect(canvas.getByRole('heading', { level: 2, name: 'Free' })).toBeVisible()
    const filled = filledInMain(canvasElement)
    await expect(filled).toHaveLength(1)
    await expect(filled[0]).toHaveAccessibleName('See Plus')
    await expect(canvas.queryByRole('heading', { name: 'Cancellation' })).toBeNull()
    await honest(canvasElement)
  },
}
export const LapsedPhone: Story = { ...Lapsed, globals: PHONE }

/**
 * Prices and history that fail to load (both left unseeded: Storybook's server answers): the plan
 * still reads from /me, the price says it couldn't load with Try again, and the history offers
 * Try again in its place. The switch still works without a price.
 */
const playFailed: Play = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  await appears(
    await canvas.findByText("We couldn't load the price.", undefined, { timeout: 10_000 }),
  )
  await appears(
    await canvas.findByText("We couldn't load your billing history.", undefined, {
      timeout: 10_000,
    }),
  )
  await expect(canvas.getByText('Renews on 22 Nov')).toBeVisible()
  await expect(canvas.getByText('A switch starts at your next renewal on 22 Nov.')).toBeVisible()
  await expect(canvas.getAllByRole('button', { name: 'Try again' })).toHaveLength(2)
  await expect(canvas.getByRole('button', { name: 'Switch to yearly' })).toBeEnabled()
  await honest(canvasElement)
}
export const PricesFailed: Story = {
  render: billing(ME_PLUS, { prices: false }),
  globals: DESKTOP,
  play: playFailed,
}
export const PricesFailedPhoneDaylight: Story = {
  ...PricesFailed,
  globals: { ...PHONE, ...DAYLIGHT },
}

// Offline (27 §4): the page still shows the plan; changing it says it needs a connection.
const goOffline = () => {
  const online = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine')
  Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => false })
  return () => {
    if (online) Object.defineProperty(Navigator.prototype, 'onLine', online)
  }
}
/** Offline, then Cancel pressed: focus lands on the standing offline line, said once. */
const playOffline: Play = async ({ canvasElement }) => {
  const canvas = main(canvasElement)
  const notice = await canvas.findByText("You're offline. Changes to your plan need a connection.")
  await appears(notice)
  await expect(notice.closest('[data-slot=inline-error]')).toHaveAttribute('data-tone', 'warning')
  await expect(
    canvas.getByRole('heading', { level: 2, name: 'Splitune Plus, monthly' }),
  ).toBeVisible()
  await userEvent.click(canvas.getByRole('button', { name: 'Cancel Plus' }))
  await waitFor(() =>
    expect(notice.closest('[data-slot=inline-error]')?.parentElement).toHaveFocus(),
  )
  await expect(
    canvas.getAllByText("You're offline. Changes to your plan need a connection."),
  ).toHaveLength(1)
}
export const Offline: Story = {
  render: billing(ME_PLUS, { history: HISTORY_PLUS }),
  beforeEach: goOffline,
  globals: PHONE,
  play: playOffline,
}
export const OfflineDaylight: Story = { ...Offline, globals: { ...DESKTOP, ...DAYLIGHT } }

/** An action that fails online (Storybook's server answers): the error line takes focus. */
export const ActionFailed: Story = {
  render: billing(ME_PLUS, { history: HISTORY_PLUS }),
  globals: TABLET,
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await appears(await canvas.findByRole('button', { name: 'Switch to yearly' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Switch to yearly' }))
    const outcome = await canvas.findByRole('alert', undefined, { timeout: 10_000 })
    await expect(outcome).toHaveTextContent("That didn't work. Try again.")
    await waitFor(() => expect(outcome.parentElement).toHaveFocus())
    // The plan did not change.
    await expect(canvas.getByText('Billed monthly')).toBeVisible()
  },
}

/** Keyboard: from the page's top, Tab reaches the plan's action first and Cancel last. */
export const KeyboardOrder: Story = {
  render: billing(ME_PLUS, { history: HISTORY_PLUS }),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = main(canvasElement)
    await appears(await canvas.findByRole('button', { name: 'Switch to yearly' }))
    const order = [
      ...(canvasElement.querySelector('main')?.querySelectorAll<HTMLElement>('button, a[href]') ??
        []),
    ]
      .filter((el) => !el.closest('nav'))
      .map((el) => el.textContent?.trim())
    await expect(order).toEqual(['Switch to yearly', 'See Ultra', 'Cancel Plus'])
  },
}

const usage = (me: typeof ME) => () => (
  <AppStory path="/settings/usage" seed={seed(me)}>
    <AppShell me={me}>
      <SettingsLayout>
        <UsageSettings me={me} />
      </SettingsLayout>
    </AppShell>
  </AppStory>
)

/**
 * Free: Full is Plus', Lite has its bar and reset date, the Welcome analysis is unused; then when
 * the figures were read, with Refresh, and the way to Billing.
 */
export const UsageFree: Story = {
  render: usage(ME),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(await canvas.findByRole('heading', { level: 1, name: 'Usage' }))
    await expect(canvas.getByText('Part of Plus')).toBeVisible()
    const lite = canvas.getByRole('meter', { name: 'Lite analyses' })
    await expect(lite).toHaveAttribute('aria-valuetext', '1 of 5 used, Resets 1 Dec')
    await expect(canvas.getByText('1 of 5 used')).toBeVisible()
    await expect(canvas.getByRole('meter', { name: 'Welcome analysis' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    )
    await expect(canvas.getAllByText('Free', { exact: true })).toHaveLength(2)
    await expect(canvas.getByRole('link', { name: 'View billing' })).toHaveAttribute(
      'href',
      '/settings/billing',
    )
    await expect(canvas.getByRole('button', { name: 'See Plus' })).toBeVisible()
    // Under the bars: when these figures were read, and the way to read them again.
    await expect(canvas.getByText(/^Last updated /)).toHaveAttribute('role', 'status')
    // The plan is named beside the title, muted.
    await expect(
      canvas.getByRole('heading', { level: 1, name: 'Usage' }).nextElementSibling,
    ).toHaveTextContent('Free')
    await expect(canvas.getByRole('button', { name: 'Refresh usage' })).toBeVisible()
  },
}
export const UsageFreeDaylight: Story = { render: usage(ME), globals: { appearance: 'light' } }
/** Every Lite analysis of the month used: the bar is full and says so in words. */
export const UsageLiteUsedUp: Story = {
  render: usage(ME_CAPPED),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(await canvas.findByText('5 of 5 used'))
    await expect(canvas.getByRole('meter', { name: 'Welcome analysis' })).toHaveAttribute(
      'aria-valuenow',
      '1',
    )
  },
}
/** Plus: Full has its bar, Lite has no limit, no Welcome row, the renewal line and the way here. */
export const UsagePlus: Story = {
  render: usage(ME_PLUS),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await appears(await canvas.findByText('3 of 15 used'))
    await expect(canvas.getByText('12 used · no monthly limit')).toBeVisible()
    await expect(canvas.queryByRole('meter', { name: 'Welcome analysis' })).toBeNull()
    await expect(canvas.getByText('Renews on 22 Nov')).toBeVisible()
    await expect(canvas.queryByRole('button', { name: 'See Plus' })).toBeNull()
    await expect(canvas.getByRole('link', { name: 'View billing' })).toBeVisible()
  },
}
export const UsagePlusDaylight: Story = { render: usage(ME_PLUS), globals: { appearance: 'light' } }
/** Ultra: Full and Lite both say what's used with no limit, and neither has a bar. */
const playUsageUltra: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await appears(await canvas.findByText('41 used · no monthly limit'))
  await expect(canvas.getByText('12 used · no monthly limit')).toBeVisible()
  await expect(canvas.queryAllByRole('meter')).toHaveLength(0)
  await expect(canvas.getByText('Splitune Ultra, monthly')).toBeVisible()
}
export const UsageUltra: Story = { render: usage(ME_ULTRA), play: playUsageUltra }
export const UsageUltraDaylight: Story = {
  render: usage(ME_ULTRA),
  globals: { appearance: 'light' },
  play: playUsageUltra,
}
export const UsagePhone: Story = {
  render: usage(ME),
  globals: { viewport: { value: 'mobile2', isRotated: false } },
  play: async ({ canvasElement }) => {
    const root = canvasElement.ownerDocument.documentElement
    await appears(await within(canvasElement).findByText('1 of 5 used'))
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
  },
}
