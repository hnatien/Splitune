import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { PARTS, range } from './benchmarks-data'
import { Home } from './home'
import {
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  filledControls,
  fits,
  NARROW,
  noSidewaysScroll,
  PHONE,
  STILL,
  TABLET,
  VIEWPORTS,
} from './story-checks'

// Home (27 §3.1) in the marketing shell: the claim over the song that comes apart, the tab that
// is written from it, the bar that slows down, the five parts, the questions and the close.
// Signed out in Dark at 1440 and Light at 375, and that it fits at 768 and 320; signed in; each
// picture driven by click and keys, with its sound; and reduced motion.
const meta = {
  title: 'Screens/Home',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const home = (signedIn: boolean) => () => (
  <AppStory>
    <MarketingShell signedIn={signedIn}>
      <Home signedIn={signedIn} />
    </MarketingShell>
  </AppStory>
)

const HEADLINE = 'Pull your part out of the song'
const slot = (root: HTMLElement, name: string) =>
  root.querySelector(`[data-slot=${name}]`) as HTMLElement
const left = (element: Element) => Math.round(element.getBoundingClientRect().left)

/** The song has come apart and guitar has stepped forward. */
const split = async (canvasElement: HTMLElement) => {
  await within(canvasElement).findByRole('heading', { level: 1, name: HEADLINE })
  const picture = slot(canvasElement, 'song-split')
  await waitFor(() => expect(picture).toHaveAttribute('data-settled'), { timeout: 10_000 })
  return picture
}

/** A picture that plays once has been scrolled to and is on its last frame. */
const played = async (canvasElement: HTMLElement, name: 'read' | 'practise') => {
  const picture = slot(canvasElement, name)
  picture.scrollIntoView({ block: 'center' })
  await waitFor(() => expect(picture).not.toHaveAttribute('data-play', 'wait'), { timeout: 5_000 })
  await waitFor(
    () =>
      expect(
        picture.getAnimations({ subtree: true }).filter((a) => a.playState === 'running'),
      ).toHaveLength(0),
    { timeout: 6_000 },
  )
  return picture
}

const playSignedOut: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const headline = await canvas.findByRole('heading', { level: 1, name: HEADLINE })
  const main = within(canvas.getByRole('main'))
  // The headline and the intro never animate: one of them is the LCP element.
  const hero = main.getByRole('region', { name: HEADLINE })
  for (const words of [headline, within(hero).getByText(/^Splitune separates a recording/)]) {
    await expect(words.getAnimations()).toHaveLength(0)
    await expect(words).toBeVisible()
  }
  // One action on the page, offered at its top and its close: the example song.
  const [primary] = await expectOneAction(canvasElement, 'Try an example song', '/start')
  await expect(hero).toContainElement(primary as HTMLElement)
  const picture = await split(canvasElement)
  await expect(within(picture).getByRole('radio', { name: /^Guitar/ })).toBeChecked()
  await expect(
    within(picture)
      .getAllByRole('radio')
      .map((r) => (r as HTMLInputElement).value),
  ).toEqual(['vocals', 'guitar', 'bass', 'keys', 'drums'])
  await played(canvasElement, 'read')
  await played(canvasElement, 'practise')

  // The page is one ground: no plate, no other grey, no photograph.
  await expect(
    canvasElement.querySelectorAll('main :is([data-slot=stage], [data-ground], img)'),
  ).toHaveLength(0)
  // It is silent until asked: each picture's Play is a Play.
  await expect(main.getAllByRole('button', { name: 'Play' })).toHaveLength(2)
  await expect(main.queryByRole('button', { name: 'Pause' })).toBeNull()

  // Every part opens its own example, and its score is the benchmarks' own range.
  const parts = within(main.getByRole('region', { name: 'Written for what you play' }))
  const rows = parts.getAllByRole('listitem')
  await expect(rows).toHaveLength(PARTS.length)
  for (const { low, high } of PARTS.map(range)) {
    await expect(parts.getByText(`${low}–${high}`)).toBeVisible()
  }
  for (const row of rows) {
    await expect(within(row).getByRole('link', { name: /: open its example$/ })).toBeVisible()
  }
  // Every word drawn in the score is at least 11 px (26 §6.2).
  const drawn = [...canvasElement.querySelectorAll<SVGTextElement>('main svg[viewBox] text')]
  await expect(drawn.length).toBeGreaterThan(0)
  for (const text of drawn) {
    const svg = text.ownerSVGElement as SVGSVGElement
    const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width
    await expect(Number.parseFloat(getComputedStyle(text).fontSize) * scale).toBeGreaterThanOrEqual(
      11,
    )
  }

  // A question opens its answer under it.
  await expect(main.getByText(/^Not to try it/)).not.toBeVisible()
  await userEvent.click(main.getByText('Do I need an account?'))
  await waitFor(() => expect(main.getByText(/^Not to try it/)).toBeVisible())

  // The close stands as the hero does: the claim on the same edge, one way in, and the prices.
  const close = main.getByRole('region', { name: "Start with a song that's ready" })
  await expect(left(within(close).getByRole('heading', { level: 2 }))).toBe(left(headline))
  await expect(filledControls(close)).toHaveLength(1)
  await expect(left(filledControls(close)[0] as Element)).toBe(left(primary as Element))
  await expect(within(close).getByRole('link', { name: 'See pricing' })).toHaveAttribute(
    'href',
    '/pricing',
  )
  await noSidewaysScroll(canvasElement)
}

export const SignedOut: Story = { render: home(false), globals: DESKTOP, play: playSignedOut }
export const Tablet: Story = { render: home(false), globals: TABLET, play: fits }
export const Narrow: Story = { render: home(false), globals: NARROW, play: fits }
export const PhoneDaylight: Story = {
  render: home(false),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playSignedOut,
}

/** Under reduced motion every picture is its finished self as the page opens. */
const playStill: Play = async ({ canvasElement }) => {
  const picture = await split(canvasElement)
  await expect(within(picture).getByRole('radio', { name: /^Guitar/ })).toBeChecked()
  await expect(slot(canvasElement, 'read')).toHaveAttribute('data-play', 'done')
  await expect(slot(canvasElement, 'practise')).toHaveAttribute('data-play', 'done')
  await expect(slot(canvasElement, 'speed')).toHaveTextContent('60%')
  for (const note of canvasElement.querySelectorAll('.pluck, .note, .answer')) {
    await expect(getComputedStyle(note).opacity).toBe('1')
  }
  await noSidewaysScroll(canvasElement)
}
export const ReducedMotion: Story = {
  render: home(false),
  globals: { ...DESKTOP, ...STILL },
  play: playStill,
}

/** A member gets the way back to their library, not the guest pitch. */
const playSignedIn: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await canvas.findByRole('heading', { level: 1, name: HEADLINE })
  await expectOneAction(canvasElement, 'Open your library', '/library')
  const main = within(canvas.getByRole('main'))
  await expect(main.queryByRole('link', { name: 'Try an example song' })).toBeNull()
  await expect(canvas.queryByRole('link', { name: 'Sign in' })).toBeNull()
  await noSidewaysScroll(canvasElement)
}
export const SignedIn: Story = { render: home(true), globals: DESKTOP, play: playSignedIn }

/** The split: a part chosen by click or keys steps forward, and the presets turn it up or away. */
const playSplit: Play = async ({ canvasElement }) => {
  const picture = await split(canvasElement)
  const within_ = within(picture)
  const radio = (name: RegExp) => within_.getByRole('radio', { name })
  const preset = (name: string) => within_.getByRole('button', { name })
  // How strongly a stem is drawn, in the set of slices this width shows.
  const waves = [...picture.querySelectorAll('[data-slot=split-waves]')].find((svg) =>
    svg.checkVisibility(),
  ) as Element
  const strength = (stem: string) =>
    Number(getComputedStyle(waves.querySelector(`[data-stem=${stem}]`) as Element).opacity)
  await waitFor(() => expect(strength('bass')).toBeLessThan(0.5))
  await expect(strength('guitar')).toBe(1)

  await userEvent.click(radio(/^Bass/))
  await waitFor(() => expect(strength('guitar')).toBeLessThan(0.5))
  await waitFor(() => expect(strength('bass')).toBe(1))
  await expect(within_.getByText('Learn it: Bass up, band down')).toBeVisible()
  await userEvent.keyboard('{ArrowDown}')
  await expect(radio(/^Piano/)).toBeChecked()

  await userEvent.click(preset('Minus-one'))
  await waitFor(() => expect(strength('keys')).toBeLessThan(0.3))
  await waitFor(() => expect(strength('bass')).toBe(1))
  await userEvent.click(preset('Original'))
  await waitFor(() => expect(strength('keys')).toBe(1))
  await expect(preset('Original')).toHaveAttribute('aria-pressed', 'true')

  // Sound only on Play, which is its own Pause. A story's click is no user gesture: the runner's
  // Chromium starts audio without one (vitest.config.ts), WebKit does not.
  const probe = new AudioContext()
  await new Promise((resolve) => setTimeout(resolve, 200))
  const audible = probe.state === 'running'
  await probe.close()
  if (audible) {
    await userEvent.click(within_.getByRole('button', { name: 'Play' }))
    await waitFor(() => expect(Number(slot(picture, 'split-line').style.opacity)).toBe(1), {
      timeout: 10_000,
    })
    await userEvent.click(within_.getByRole('button', { name: 'Pause' }))
    await expect(await within_.findByRole('button', { name: 'Play' })).toBeVisible()
  }

  // At the song's end the playhead still lies within the page: it once gave it a scroll bar.
  const hero = picture.closest('section') as HTMLElement
  hero.style.overflow = 'visible'
  slot(picture, 'split-line').style.transform = 'translateX(100%)'
  await noSidewaysScroll(canvasElement)
}
export const Split: Story = { render: home(false), globals: DESKTOP, play: playSplit }

/** The tab: the note in doubt offers its likely notes, and a choice settles it. */
const playRead: Play = async ({ canvasElement }) => {
  await within(canvasElement).findByRole('heading', { level: 1 })
  const picture = await played(canvasElement, 'read')
  const likely = within(within(picture).getByRole('group', { name: 'Likely notes' }))
  const choices = likely.getAllByRole('button')
  await expect(choices.map((choice) => choice.textContent)).toEqual(['3', '5', '2'])
  // None is chosen for the visitor, and every number of the tab is on its string.
  for (const choice of choices) await expect(choice).toHaveAttribute('aria-pressed', 'false')
  for (const note of picture.querySelectorAll('.note')) {
    await expect(getComputedStyle(note).opacity).toBe('1')
  }
  const doubts = () => picture.querySelectorAll('.note .border-conf-low-edge').length
  await expect(doubts()).toBe(1)
  await userEvent.click(likely.getByRole('button', { name: '5' }))
  await waitFor(() => expect(doubts()).toBe(0))
  await expect(likely.getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true')
  await noSidewaysScroll(canvasElement)
}
export const ReadTab: Story = { render: home(false), globals: DESKTOP, play: playRead }
export const ReadTabPhone: Story = { render: home(false), globals: PHONE, play: playRead }

/** The hard bar: it falls to 60 %, minus and plus move it, and Play goes round it. */
const playPractise: Play = async ({ canvasElement }) => {
  await within(canvasElement).findByRole('heading', { level: 1 })
  const picture = await played(canvasElement, 'practise')
  const practise = within(picture)
  const speed = slot(picture, 'speed')
  const loop = () => {
    const [from, to] = [...picture.querySelectorAll('[data-slot=loop-edge]')].map(left)
    return (to ?? 0) - (from ?? 0)
  }
  await waitFor(() => expect(speed).toHaveTextContent('60%'), { timeout: 4_000 })
  const buttons = () => practise.getAllByRole('button').map(left)
  const before = buttons()
  const slow = loop()

  await userEvent.click(practise.getByRole('button', { name: /^Faster/ }))
  await waitFor(() => expect(speed).toHaveTextContent('65%'))
  await expect(practise.getByText(/pass 1 at 65 %/)).toBeVisible()
  // Faster is shorter: the loop narrows. Nothing beside the number moves with it.
  await waitFor(() => expect(loop()).toBeLessThan(slow))
  for (let press = 0; press < 7; press++) {
    await userEvent.click(practise.getByRole('button', { name: /^Faster/ }))
  }
  await waitFor(() => expect(speed).toHaveTextContent('100%'))
  await expect(practise.getByRole('button', { name: /^Faster/ })).toBeDisabled()
  await expect(buttons()).toEqual(before)

  await userEvent.click(practise.getByRole('button', { name: 'Play' }))
  await userEvent.click(await practise.findByRole('button', { name: 'Pause' }))
  await expect(await practise.findByRole('button', { name: 'Play' })).toBeVisible()
  await noSidewaysScroll(canvasElement)
}
export const HardBar: Story = { render: home(false), globals: DESKTOP, play: playPractise }
export const HardBarPhone: Story = { render: home(false), globals: PHONE, play: playPractise }
