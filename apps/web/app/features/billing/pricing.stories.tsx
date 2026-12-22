import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'
import { meQuery } from '@/lib/session'
import { sameColour, tokenColour } from '@/ui/fixtures'
import { expectSegment, isSegmentClear } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import {
  arrive,
  DAYLIGHT,
  DESKTOP,
  expectReadablePictures,
  filledControls,
  noSidewaysScroll,
  PHONE,
  TABLET,
  VIEWPORTS,
} from '../marketing/story-checks'
import { MarketingShell } from '../shell/marketing-shell'
import { ME, ME_PLUS, ME_ULTRA, PLANS } from '../story-fixtures'
import { plansQuery } from './plans'
import { PricingPage, PricingUnavailable } from './pricing-page'

// Pricing (27 §3.2; 23 §5), in the bands of the public pages: a plain title and one sentence, the
// billing period as one choice of two, Free, Plus and Ultra as three cards of one anatomy side by
// side (each paid plan listing only what it adds, every "unlimited" with its footnote), the two
// kinds of analysis as pictures on plates, the comparison in its two groups and the questions
// before paying.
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

/** The period choice, the cards and the footnotes rise in on arrival: wait until they are there. */
async function entered(canvasElement: HTMLElement) {
  const arriving = [...canvasElement.querySelectorAll('.arrive')]
  await Promise.all(arriving.flatMap((part) => part.getAnimations().map((a) => a.finished)))
}

/** The filled pills in the page's body are exactly the cards' actions, in the cards' order. */
async function expectFilledActions(canvasElement: HTMLElement, names: string[]) {
  const main = canvasElement.querySelector('main') as HTMLElement
  const filled = filledControls(main)
  await expect(filled).toHaveLength(names.length)
  for (const [i, control] of filled.entries()) {
    await expect(control).toHaveAccessibleName(names[i])
  }
  const banner = canvasElement.querySelector('header') as HTMLElement
  await expect(filledControls(banner)).toHaveLength(1)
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
  // A plain title and one sentence under it, neither animated in (one of them is the LCP).
  const title = await canvas.findByRole('heading', { level: 1, name: 'Pricing' })
  await expect(title).toBeVisible()
  const intro = canvas.getByText(
    'Every practice tool is free on every plan. A paid plan adds more analyses each month.',
  )
  await expect(intro).toBeVisible()
  for (const line of [title, intro]) {
    await expect(getComputedStyle(line).animationName).toBe('none')
  }
  // The page stands on the theme's own ground, its bands alternating with the other grey. It has
  // no black close: the three cards are its actions.
  const ground = canvasElement.querySelector('.site') as HTMLElement
  await expect(
    sameColour(getComputedStyle(ground).backgroundColor, tokenColour('--background', ground)),
  ).toBe(true)
  await expect(
    [...canvasElement.querySelectorAll('main [data-ground]')].map((band) =>
      band.getAttribute('data-ground'),
    ),
  ).toEqual(['alt', 'base', 'alt'])
  await entered(canvasElement)
  await expect(canvas.getByRole('region', { name: 'Free' })).toBeVisible()
  // The sections below arrive as they are scrolled to (reveal.tsx).
  await arrive(canvasElement)
  const plus = within(canvas.getByRole('region', { name: 'Plus' }))
  const ultra = within(canvas.getByRole('region', { name: 'Ultra' }))
  // Monthly or yearly for both paid plans, monthly chosen (23 §5); the prices follow the choice,
  // rising in when it changes. The chosen one is the filled segment with ink words, never
  // the primary fill, which is left to the cards' actions.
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
  const ink = tokenColour('--foreground', yearly)
  await waitFor(() => expect(sameColour(half(yearly).color, ink)).toBe(true))
  await waitFor(() => expectSegment(yearly.closest('label') as HTMLElement))
  await expect(isSegmentClear(monthly.closest('label') as HTMLElement)).toBe(true)
  await expect(sameColour(half(monthly).color, ink)).toBe(false)
  for (const radio of [monthly, yearly]) {
    await expect(sameColour(half(radio).backgroundColor, tokenColour('--primary', radio))).toBe(
      false,
    )
  }
  // The switch works from the keyboard: the arrows move the choice back.
  await userEvent.keyboard('{ArrowLeft}')
  await waitFor(() => expect(monthly).toBeChecked())
  await waitFor(() => expect(plus.getByText('$9.99')).toBeVisible())
  await expect(canvas.getByRole('rowheader', { name: /Slow down to 50/ })).toBeVisible()
  // Every card's action is the same filled pill (the owner's call): the plans are ranked by what
  // they list, not by their buttons. The bar keeps the site's way in as its one filled control.
  await expectFilledActions(canvasElement, ['Try an example song', 'Get Plus', 'Get Ultra'])
  await expect(ultra.getByRole('link', { name: 'Get Ultra' })).toBeVisible()
  await expect(ultra.getByText('Every instrument on a song')).toBeVisible()
  // Each paid plan lists only what it adds to the plan under it; each tile carries its mark, a
  // picture with no name of its own, since the plan's name says it.
  await expect(plus.getByText('Everything in Free, plus:')).toBeVisible()
  await expect(ultra.getByText('Everything in Plus, plus:')).toBeVisible()
  await expect(plus.getByText('Cancel anytime in one tap.')).toBeVisible()
  // The limits are said where the claim is: an asterisk on every "no monthly limit" (the cards,
  // the two kinds and the table), and the plans' own numbers under each of the three.
  await expect(plus.getByText('Lite without a monthly limit*')).toBeVisible()
  await expect(ultra.getByText('No monthly limit on full or Lite analyses*')).toBeVisible()
  await expect(
    canvas.getAllByText(
      '*Fair use applies: up to 200 Lite analyses a month on Plus, and 1,000 of each kind on Ultra.',
    ),
  ).toHaveLength(3)
  const limitless = canvas.getAllByRole('cell', { name: 'No monthly limit*' })
  await expect(limitless).toHaveLength(3)
  for (const name of ['Free', 'Plus', 'Ultra']) {
    const mark = canvas.getByRole('region', { name }).querySelector('svg')
    await expect(mark).toHaveAttribute('aria-hidden', 'true')
    await expect(mark?.getBoundingClientRect().width).toBeGreaterThanOrEqual(40)
  }
  // Fine print is said once, under the cards, not in each of them.
  await expect(canvas.getAllByText('Failed analyses never count towards a plan.')).toHaveLength(1)
  const main = within(canvas.getByRole('main'))
  const free = main.getByRole('link', { name: 'Try an example song' })
  await expect(free).toBeVisible()
  // Side by side, the three cards reach their action on one line, and no card is marked out: one
  // grey a step from the page's, no edge, no shadow. What a plan gives is words alone.
  if (window.innerWidth >= 768) {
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
  await expect(sameColour(surface('Free'), getComputedStyle(ground).backgroundColor)).toBe(false)
  for (const name of ['Free', 'Plus', 'Ultra']) {
    const card = canvas.getByRole('region', { name })
    const tile = getComputedStyle(card)
    await expect(tile.borderTopWidth).toBe('0px')
    await expect(tile.boxShadow).toBe('none')
    await expect(card.querySelectorAll('li').length).toBeGreaterThan(2)
    await expect(card.querySelector('li svg')).toBeNull()
  }
  // The unit the plans are counted in, shown: a Lite and a full analysis, each a picture of the
  // app on its plate (the app's own UI in Light, whatever the page's theme), with how many each
  // plan gets under it.
  const kinds = canvas.getByRole('region', { name: 'Two kinds of analysis.' })
  for (const [name, plate, plans] of [
    [
      "A song's waveform split into four bars, each with its chord over it.",
      'sand',
      '5 a month on Free. No monthly limit* on Plus and Ultra.',
    ],
    [
      "The guitar's own track over two bars of its tab.",
      'teal',
      '1 Welcome analysis on Free. 15 a month on Plus. No monthly limit* on Ultra.',
    ],
  ] as const) {
    const picture = within(kinds).getByRole('img', { name })
    const stage = picture.closest('[data-slot=stage]') as HTMLElement
    await expect(stage).toHaveAttribute('data-plate', plate)
    await expect(stage).toHaveAttribute('data-appearance', 'light')
    await expect(within(kinds).getByText(plans)).toBeVisible()
  }
  await expectReadablePictures(kinds)
  // Both are the example song's, and say so; each kind's words stand on its plate's centre.
  await expect(within(kinds).getAllByText('Example song')).toHaveLength(2)
  const middle = (element: Element) => {
    const box = element.getBoundingClientRect()
    return Math.round(box.left + box.width / 2)
  }
  for (const name of ['Lite analysis', 'Full analysis']) {
    const heading = within(kinds).getByRole('heading', { level: 3, name })
    const stage = heading.parentElement?.previousElementSibling as HTMLElement
    await expect(stage).toHaveAttribute('data-slot', 'stage')
    await expect(Math.abs(middle(heading) - middle(stage))).toBeLessThanOrEqual(1)
  }
  await expect(canvas.getByRole('heading', { level: 2, name: 'Compare plans.' })).toBeVisible()
  // The comparison's head names the three plans (and their prices from 640 px) and is held under
  // the bar while its rows scroll: with a row scrolled to, the table's top is above the bar and
  // the head is still at its foot. Its rows come in two named groups, the analyses first.
  await expect(canvas.getByRole('columnheader', { name: /^Ultra/ })).toBeVisible()
  if (window.innerWidth >= 640) {
    await expect(canvas.getByRole('columnheader', { name: /^Plus/ })).toHaveTextContent(
      'Plus$9.99 a month',
    )
  }
  const groups = canvas.getAllByRole('rowheader', { name: /^(Analyses|Practice tools)$/ })
  await expect(groups.map((group) => group.textContent)).toEqual(['Analyses', 'Practice tools'])
  const head = canvas.getByRole('columnheader', { name: /^Plus/ })
  canvas.getByRole('rowheader', { name: /^Keyboard/ }).scrollIntoView({ block: 'start' })
  const bar = (canvasElement.querySelector('header') as HTMLElement).getBoundingClientRect()
  const table = head.closest('table') as HTMLElement
  await waitFor(() => expect(table.getBoundingClientRect().top).toBeLessThan(bar.bottom - 1))
  await expect(Math.abs(head.getBoundingClientRect().top - bar.bottom)).toBeLessThanOrEqual(1)
  await expect(head).toBeVisible()
  // The questions before paying, on the other grey in one column and on one leading edge, open
  // in place as asked; the help is one link under them.
  const asked = canvas.getByRole('region', { name: 'Before you pay.' })
  const questions = within(asked)
  const left = (element: Element) => Math.round(element.getBoundingClientRect().left)
  await expect(left(questions.getByRole('heading', { level: 2 }))).toBe(
    left(asked.querySelector('ul') as HTMLElement),
  )
  const question = questions.getByText('Will I be charged?')
  const answer = question.closest('details') as HTMLDetailsElement
  await expect(answer.open).toBe(false)
  await userEvent.click(question)
  await expect(answer.open).toBe(true)
  await waitFor(() => expect(questions.getByText(/payments are simulated/)).toBeVisible())
  await expect(questions.getByRole('link', { name: 'Read the help' })).toHaveAttribute(
    'href',
    '/help',
  )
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
export const TabletDaylight: Story = {
  render: pricing(null),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playSignedOut,
}
export const Phone: Story = { render: pricing(null), globals: PHONE, play: playSignedOut }
export const PhoneDaylight: Story = {
  render: pricing(null),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playSignedOut,
}

/** On Free: Free is marked as your plan (a glyph and words) with the way to the library. */
const playOnFree: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const get = await canvas.findByRole('button', { name: 'Get Plus' })
  await entered(canvasElement)
  await expect(get).toBeVisible()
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
/** On Plus: Plus is managed, and Ultra is the way up. */
const playOnPlus: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const manage = await canvas.findByRole('link', { name: 'Manage your plan' })
  await entered(canvasElement)
  await expect(manage).toBeVisible()
  await expect(
    within(canvas.getByRole('region', { name: /^Plus/ })).getByText('Your plan'),
  ).toBeVisible()
  // Free has nothing to offer someone on Plus: it says so in words, with no button.
  await expect(
    within(canvas.getByRole('region', { name: 'Free' })).getByText(
      'Everything in Free is part of Plus.',
    ),
  ).toBeVisible()
  await expectFilledActions(canvasElement, ['Manage your plan', 'Get Ultra'])
  await expect(
    within(canvas.getByRole('region', { name: 'Ultra' })).getByText(
      'Ultra starts today on a new billing period, in place of Plus.',
    ),
  ).toBeVisible()
  await noSidewaysScroll(canvasElement)
}
export const OnPlus: Story = { render: pricing(ME_PLUS), globals: DESKTOP, play: playOnPlus }
export const OnPlusDaylight: Story = {
  render: pricing(ME_PLUS),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playOnPlus,
}

/** On Ultra: Ultra is managed, Free and Plus say they are part of it, and nothing is left to buy. */
const playOnUltra: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const ultra = within(await canvas.findByRole('region', { name: /^Ultra/ }))
  await entered(canvasElement)
  await expect(ultra.getByText('Your plan')).toBeVisible()
  await expect(ultra.getByRole('link', { name: 'Manage your plan' })).toHaveAttribute(
    'href',
    '/settings/billing',
  )
  await expect(
    within(canvas.getByRole('region', { name: 'Plus' })).getByText(
      'Everything in Plus is part of Ultra.',
    ),
  ).toBeVisible()
  await expect(
    within(canvas.getByRole('region', { name: 'Free' })).getByText(
      'Everything in Free is part of Ultra.',
    ),
  ).toBeVisible()
  await expectFilledActions(canvasElement, ['Manage your plan'])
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
