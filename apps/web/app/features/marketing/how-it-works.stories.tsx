import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { useDisplay } from '@/lib/display-store'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { HowItWorks } from './how-it-works'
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

// How it works (27 §3.2) in the marketing shell: Dark at 1440, Light at 375, that it fits at 1024,
// 768 and 320, signed in, and that its opening picture parts once, or not at all when asked.
const meta = {
  title: 'Screens/How it works',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const page =
  (signedIn = false) =>
  () => (
    <AppStory path="/how-it-works">
      <MarketingShell signedIn={signedIn}>
        <HowItWorks signedIn={signedIn} />
      </MarketingShell>
    </AppStory>
  )
const TITLE = 'What happens to your song'
const sheets = (root: HTMLElement) => [...root.querySelectorAll('[data-slot=stack] .layer')]

const playPage: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const title = await canvas.findByRole('heading', { level: 1, name: TITLE })
  const main = within(canvas.getByRole('main'))
  // The title and the intro never animate: one of them is the LCP element.
  for (const words of [title, main.getByText(/^You add a recording\. Splitune takes it apart/)]) {
    await expect(words.getAnimations()).toHaveLength(0)
    await expect(words).toBeVisible()
  }
  // The steps are numbered and come in the order things happen.
  await expect(main.getAllByText(/^Step \d$/).map((step) => step.textContent)).toEqual([
    'Step 1',
    'Step 2',
    'Step 3',
    'Step 4',
  ])
  // One action, at the top and at the close.
  await expect(await expectOneAction(canvasElement, 'Try an example song', '/start')).toHaveLength(
    2,
  )
  // Five pictures say what they show, and every word in them is 11 px or more (26 §6.2). The words
  // lying on the sheets are part of the drawing; each sheet's name stands beside it.
  const pictures = main.getAllByRole('img')
  await expect(pictures).toHaveLength(5)
  for (const picture of pictures) {
    await expect(picture).toHaveAccessibleName(/\w+ .+\.$/)
    if (picture.matches('[data-slot=stack]')) continue
    for (const text of picture.querySelectorAll('text')) {
      const drawn = text.ownerSVGElement as SVGSVGElement
      if (!drawn.checkVisibility()) continue
      const scale = drawn.getBoundingClientRect().width / drawn.viewBox.baseVal.width
      await expect(
        Number.parseFloat(getComputedStyle(text).fontSize) * scale,
      ).toBeGreaterThanOrEqual(11)
    }
  }
  await expect(canvasElement.querySelectorAll('audio, video')).toHaveLength(0)
  // It states no accuracy figure.
  await expect(canvas.getByRole('main').textContent).not.toMatch(/accura|out of 100/i)

  const answer = main.getByText(/^Not yet\. You read it in Splitune/)
  await expect(answer).not.toBeVisible()
  await userEvent.click(main.getByText('Can I print or download the tab?'))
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

export const SignedIn: Story = {
  render: page(true),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1, name: TITLE })
    await expectOneAction(canvasElement, 'Open your library', '/library')
  },
}

/** The sheets part once as the page opens, in under five seconds, and then rest (26 §10). */
export const Motion: Story = {
  render: page(),
  globals: { ...DESKTOP, motion: 'full' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1, name: TITLE })
    const parting = sheets(canvasElement).flatMap((sheet) => sheet.getAnimations({ subtree: true }))
    await expect(parting.length).toBeGreaterThan(0)
    for (const animation of parting) {
      await expect(Number(animation.effect?.getComputedTiming().endTime)).toBeLessThan(5_000)
    }
    await Promise.all(parting.map((animation) => animation.finished))
    await expect(
      canvasElement.querySelector('[data-slot=stack]')?.getAnimations({ subtree: true }),
    ).toHaveLength(0)
  },
}

/** Asked for less motion, the sheets are apart from the first frame. */
export const MotionReduced: Story = {
  render: page(),
  globals: { ...DESKTOP, ...STILL },
  beforeEach: () => {
    useDisplay.getState().update({ motion: 'reduce' })
    return () => useDisplay.getState().update({ motion: 'system' })
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1, name: TITLE })
    const tops = () => sheets(canvasElement).map((sheet) => sheet.getBoundingClientRect().top)
    const first = tops()
    await expect((first[1] as number) - (first[0] as number)).toBeGreaterThan(100)
    await new Promise((resolve) => setTimeout(resolve, 250))
    await expect(tops()).toEqual(first)
  },
}
