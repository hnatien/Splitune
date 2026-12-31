import type { Meta, StoryObj } from '@storybook/react-vite'
import type { QueryClient } from '@tanstack/react-query'
import { expect, spyOn, userEvent, waitFor, within } from 'storybook/test'
import { useDisplay } from '@/lib/display-store'
import { AppStory } from '../../../.storybook/app.tsx'
import { plansQuery } from '../billing/plans'
import { MarketingShell } from '../shell/marketing-shell'
import { PLANS } from '../story-fixtures'
import { PARTS, range } from './benchmarks-data'
import { Home } from './home'
import {
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  fits,
  LAPTOP,
  NARROW,
  noSidewaysScroll,
  PHONE,
  STILL,
  TABLET,
  VIEWPORTS,
} from './story-checks'

// Home (27 §3.1) in the marketing shell. Signed out in Dark at 1440 and Light at 375, that it fits
// at 1024, 768 and 320, signed in, without prices; the motion card: its pause by keyboard, and
// its finished frame under reduced motion; and the light on the close: the same two, and no WebGL. Every other story holds the card on that frame.
const meta = {
  title: 'Screens/Home',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const FINISHED = 13
const seed = (client: QueryClient) => client.setQueryData(plansQuery.queryKey, PLANS)
const home =
  ({ signedIn = false, prices = true, flowAt }: HomeStory = {}) =>
  () => (
    <AppStory {...(prices ? { seed } : {})}>
      <MarketingShell signedIn={signedIn}>
        <Home signedIn={signedIn} {...(flowAt === undefined ? {} : { flowAt })} />
      </MarketingShell>
    </AppStory>
  )
interface HomeStory {
  signedIn?: boolean
  prices?: boolean
  flowAt?: number
}

const HEADLINE = 'Put a song in. Get your part out.'
const card = (root: HTMLElement) => root.querySelector('[data-slot=song-flow]') as HTMLElement
const shownPicture = (root: HTMLElement) =>
  [...card(root).querySelectorAll('svg[viewBox]')].find((svg) => svg.checkVisibility()) as Element

const playSignedOut: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const headline = await canvas.findByRole('heading', { level: 1, name: HEADLINE })
  const main = within(canvas.getByRole('main'))
  // The headline and the intro never animate: one of them is the LCP element.
  for (const words of [headline, main.getByText(/^Splitune separates the instruments/)]) {
    await expect(words.getAnimations()).toHaveLength(0)
    await expect(words).toBeVisible()
  }
  // One filled action on the page, offered at its top, on the free plan and at its close.
  await expect(await expectOneAction(canvasElement, 'Try an example song', '/start')).toHaveLength(
    3,
  )
  // One moving picture, which says what it shows; every word in it is 11 px or more (26 §6.2).
  await expect(main.getByRole('img', { name: /^A song is dropped into Splitune/ })).toBeVisible()
  const drawn = shownPicture(canvasElement) as SVGSVGElement
  const scale = drawn.getBoundingClientRect().width / drawn.viewBox.baseVal.width
  for (const text of drawn.querySelectorAll(':scope > g text')) {
    await expect(Number.parseFloat(getComputedStyle(text).fontSize) * scale).toBeGreaterThanOrEqual(
      11,
    )
  }
  // No sound and no video anywhere.
  await expect(canvasElement.querySelectorAll('audio, video')).toHaveLength(0)

  // Every instrument opens its own example.
  const reads = within(main.getByRole('region', { name: 'Written the way you read it' }))
  await expect(reads.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(
    ['guitar', 'bass', 'piano', 'drums', 'vocals'].map((part) => `/start?instrument=${part}`),
  )
  // The scores are the benchmarks' own ranges.
  for (const { low, high } of PARTS.map(range)) {
    await expect(main.getByText(`${low}–${high}`)).toBeVisible()
  }
  // The plans say the provider's prices, and a paid one starts with an account.
  const plans = within(main.getByRole('region', { name: 'Practice is free' }))
  for (const text of ['$9.99', '$19.99', 'a month, or $79.99 a year', '15 full analyses a month']) {
    await expect(plans.getByText(text)).toBeVisible()
  }
  await expect(plans.getByRole('link', { name: 'Get Plus' })).toHaveAttribute(
    'href',
    '/auth/sign-up?next=%2Fplans',
  )
  await expect(plans.getByText(/up to 200 a month on Plus, and 1,000/)).toBeVisible()
  await expect(plans.getByText(/payments in Splitune aren’t real/)).toBeVisible()

  // A question opens its answer under it.
  const answer = main.getByText(/^No\. Guitar and bass come as tab/)
  await expect(answer).not.toBeVisible()
  await userEvent.click(main.getByText('Do I need to read music?'))
  await waitFor(() => expect(answer).toBeVisible())
  await userEvent.click(main.getByText('Do I need to read music?'))
  await waitFor(() => expect(answer).not.toBeVisible())
  await noSidewaysScroll(canvasElement)
}

export const SignedOut: Story = {
  render: home({ flowAt: FINISHED }),
  globals: DESKTOP,
  play: playSignedOut,
}
export const PhoneDaylight: Story = {
  render: home({ flowAt: FINISHED }),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playSignedOut,
}
export const Laptop: Story = {
  render: home({ flowAt: FINISHED }),
  globals: LAPTOP,
  play: playSignedOut,
}
export const Tablet: Story = {
  render: home({ flowAt: FINISHED }),
  globals: TABLET,
  play: playSignedOut,
}
export const Narrow: Story = { render: home({ flowAt: FINISHED }), globals: NARROW, play: fits }

/** Signed in, every way in is the library, and a paid plan opens the plans page. */
export const SignedIn: Story = {
  render: home({ signedIn: true, flowAt: FINISHED }),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByRole('heading', { level: 1, name: HEADLINE })
    await expectOneAction(canvasElement, 'Open your library', '/library')
    await expect(canvas.getByRole('link', { name: 'Get Ultra' })).toHaveAttribute('href', '/plans')
    await expect(canvas.queryByText('Free. No account needed.')).toBeNull()
  },
}

/** Prices that don't load cost the page only its plans, and can be asked for again. */
export const WithoutPrices: Story = {
  render: home({ prices: false, flowAt: FINISHED }),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByRole('heading', { level: 1, name: HEADLINE })
    const plans = within(canvas.getByRole('region', { name: 'Practice is free' }))
    await expect(await plans.findByText('The prices didn’t load.')).toBeVisible()
    await expect(plans.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    await expect(plans.queryByText(/\$/)).toBeNull()
    await expect(canvas.getByRole('heading', { name: 'Questions' })).toBeVisible()
  },
}

/** The card's drawing now, to compare with its drawing a moment later. */
const picture = (root: HTMLElement) => shownPicture(root).innerHTML
const later = () => new Promise((resolve) => setTimeout(resolve, 250))

/** The card runs by itself, stops where it is on Pause, and goes on from there (WCAG 2.2.2). */
export const MotionPause: Story = {
  render: home(),
  globals: { ...DESKTOP, motion: 'full' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const pause = await canvas.findByRole('button', { name: 'Pause the animation' })
    const before = picture(canvasElement)
    await waitFor(() => expect(picture(canvasElement)).not.toBe(before))
    pause.focus()
    await userEvent.keyboard('{Enter}')
    const play = await canvas.findByRole('button', { name: 'Play the animation' })
    await expect(play).toHaveFocus()
    await later()
    const held = picture(canvasElement)
    await later()
    await expect(picture(canvasElement)).toBe(held)
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(picture(canvasElement)).not.toBe(held))
  },
}

/** The light's canvas, scrolled to, and how many frames it draws in a quarter of a second. */
async function light(root: HTMLElement) {
  const canvas = await waitFor(() => {
    const found = root.querySelector<HTMLCanvasElement>('[data-slot=light] canvas')
    if (!found) throw new Error('no light')
    return found
  })
  canvas.scrollIntoView({ block: 'center' })
  // 300 × 150 is a canvas nobody has drawn on yet.
  await waitFor(() => expect(canvas.width).toBeGreaterThan(300), { timeout: 5_000 })
  const frames = async () => {
    const gl = canvas.getContext('webgl') as WebGLRenderingContext
    const draws = spyOn(gl, 'drawArrays')
    await later()
    const count = draws.mock.calls.length
    draws.mockRestore()
    return count
  }
  return { frames }
}

/** The light on the close runs by itself and has a pause of its own (WCAG 2.2.2). */
export const LightPause: Story = {
  render: home({}),
  globals: { ...DESKTOP, motion: 'full' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByRole('heading', { level: 1, name: HEADLINE })
    const { frames } = await light(canvasElement)
    await waitFor(async () => expect(await frames()).toBeGreaterThan(0))
    canvas.getByRole('button', { name: 'Pause the light' }).focus()
    await userEvent.keyboard('{Enter}')
    await expect(await canvas.findByRole('button', { name: 'Play the light' })).toHaveFocus()
    await later()
    await expect(await frames()).toBe(0)
    await userEvent.keyboard('{Enter}')
    await waitFor(async () => expect(await frames()).toBeGreaterThan(0))
  },
}

/** Without WebGL the close keeps the house drawing, and there is nothing to pause. */
export const LightWithoutWebGL: Story = {
  render: home({ flowAt: FINISHED }),
  globals: DESKTOP,
  beforeEach: () => {
    const getContext = spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    return () => getContext.mockRestore()
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const close = await canvas.findByRole('region', { name: 'What do you want to play?' })
    close.scrollIntoView({ block: 'center' })
    await waitFor(() => expect(close.querySelectorAll('svg path')).toHaveLength(5))
    await expect(close.querySelector('canvas')).toBeNull()
    await expect(within(close).queryByRole('button')).toBeNull()
  },
}

/** With motion reduced the card is its finished frame and stays still, unless Play is pressed. */
export const MotionReduced: Story = {
  render: home(),
  globals: { ...PHONE, ...STILL },
  beforeEach: () => {
    useDisplay.getState().update({ motion: 'reduce' })
    return () => useDisplay.getState().update({ motion: 'system' })
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await canvas.findByRole('button', { name: 'Play the animation' })
    await waitFor(() => expect(shownPicture(canvasElement)).toHaveTextContent('Your part · Guitar'))
    const held = picture(canvasElement)
    await later()
    await expect(picture(canvasElement)).toBe(held)
    await expect(
      canvasElement.getAnimations({ subtree: true }).filter((a) => a.playState === 'running'),
    ).toHaveLength(0)
    // The light is one frame too.
    const { frames } = await light(canvasElement)
    await expect(canvas.getByRole('button', { name: 'Play the light' })).toBeVisible()
    await expect(await frames()).toBe(0)
  },
}
