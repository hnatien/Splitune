import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { useDisplay } from '@/lib/display-store'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { PARTS, range } from './benchmarks-data'
import { Instruments } from './instruments'
import {
  DAYLIGHT,
  DESKTOP,
  entrancesDone,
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

// Instruments (27 §3.2) in the marketing shell: Dark at 1440, Light at 375, that it fits at 1024,
// 768 and 320, signed in, and that its five columns arrive once, or not at all when asked.
const meta = {
  title: 'Screens/Instruments',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const page =
  (signedIn = false) =>
  () => (
    <AppStory path="/instruments">
      <MarketingShell signedIn={signedIn}>
        <Instruments signedIn={signedIn} />
      </MarketingShell>
    </AppStory>
  )
const TITLE = 'Five instruments. One is yours.'
const NAMES = ['Guitar', 'Bass', 'Piano', 'Drums', 'Vocals']
const columns = (root: HTMLElement) => [...root.querySelectorAll('nav .arrive')]

const playPage: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const title = await canvas.findByRole('heading', { level: 1, name: TITLE })
  const main = within(canvas.getByRole('main'))
  // The title and the intro never animate: one of them is the LCP element.
  for (const words of [title, main.getByText(/^Add a song once\./)]) {
    await expect(words.getAnimations()).toHaveLength(0)
    await expect(words).toBeVisible()
  }
  // Each column leads to its instrument's chapter, which opens that instrument's own example.
  const nav = within(main.getByRole('navigation', { name: 'The five instruments' }))
  await expect(nav.getAllByRole('link').map((link) => link.textContent)).toEqual(NAMES)
  for (const [i, link] of nav.getAllByRole('link').entries()) {
    const chapter = canvasElement.querySelector(link.getAttribute('href') as string)
    await expect(
      within(chapter as HTMLElement).getByRole('heading', { level: 2, name: NAMES[i] as string }),
    ).toBeVisible()
    await expect(
      within(chapter as HTMLElement).getByRole('link', { name: /^Open a .+ example$/ }),
    ).toHaveAttribute('href', `/start?instrument=${link.getAttribute('href')?.slice(1)}`)
  }
  // Every column's picture is there, and the link is named by its words alone.
  for (const picture of columns(canvasElement) as HTMLImageElement[]) {
    await waitFor(() => expect(picture.naturalWidth).toBeGreaterThan(0), { timeout: 5_000 })
    await expect(picture).toHaveAttribute('alt', '')
  }
  // One action, at the top and at the close.
  await expect(await expectOneAction(canvasElement, 'Try an example song', '/start')).toHaveLength(
    2,
  )
  // Six pictures say what they show, and every word in them is 11 px or more (26 §6.2).
  const pictures = main.getAllByRole('img')
  await expect(pictures).toHaveLength(6)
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
  await expect(canvasElement.querySelectorAll('audio, video')).toHaveLength(0)
  // Each part's note score is the measured one, once in the layout on show.
  for (const part of PARTS) {
    const { low, high } = range(part)
    await expect(
      main.getAllByText(`${low}–${high}`).filter((score) => score.checkVisibility()),
    ).toHaveLength(1)
  }

  const answer = main.getByText(/^They come out as one track and one tab/)
  await expect(answer).not.toBeVisible()
  await userEvent.click(main.getByText('What if a song has two guitars?'))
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

/** The five pictures rise once as the page opens, in under five seconds, and then rest (26 §10). */
export const Motion: Story = {
  render: page(),
  globals: { ...DESKTOP, motion: 'full' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1, name: TITLE })
    const rising = columns(canvasElement).flatMap((column) => column.getAnimations())
    await expect(rising.length).toBeGreaterThan(0)
    for (const animation of rising) {
      await expect(Number(animation.effect?.getComputedTiming().endTime)).toBeLessThan(5_000)
    }
    await entrancesDone(rising)
  },
}

/** Asked for less motion, the pictures are in place from the first frame and a column opens at once. */
export const MotionReduced: Story = {
  render: page(),
  globals: { ...DESKTOP, ...STILL },
  beforeEach: () => {
    useDisplay.getState().update({ motion: 'reduce' })
    return () => useDisplay.getState().update({ motion: 'system' })
  },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1, name: TITLE })
    const pictures = columns(canvasElement)
    await expect(pictures).toHaveLength(5)
    for (const picture of pictures) await expect(getComputedStyle(picture).opacity).toBe('1')
    const column = canvasElement.querySelector('nav li:has(.arrive)') as HTMLElement
    await expect(Number.parseFloat(getComputedStyle(column).transitionDuration)).toBe(0)
  },
}
