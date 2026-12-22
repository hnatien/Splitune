import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { usePracticeDefaults } from '@/lib/display-store'
import { AppStory } from '../../../.storybook/app.tsx'
import { PracticePage } from './practice-page'
import { ALL, coarse, SONG_ID, seed, tone } from './practice-story-data'

// The transport (27 §3.7.1–§3.7.2; docs/research/loop-mix-dialogs.md §3): Loop, Mix, Count-in and
// Click on the left, the position with Play in the centre, Speed and Volume on the right. One row
// from 1280 px with Play on the screen's centre line, two rows below, and on a phone five value
// cells over the position, then the speed. At every width no word is clipped and nothing spills.
const VIEWPORTS = {
  desktop1440: {
    name: 'Desktop 1440',
    styles: { width: '1440px', height: '900px' },
    type: 'desktop',
  },
  desktop1280: {
    name: 'Desktop 1280',
    styles: { width: '1280px', height: '800px' },
    type: 'desktop',
  },
  tablet1024: {
    name: 'Tablet 1024',
    styles: { width: '1024px', height: '768px' },
    type: 'tablet',
  },
  tablet768: { name: 'Tablet 768', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
  phone375: { name: 'Phone 375', styles: { width: '375px', height: '812px' }, type: 'mobile' },
  phone360: { name: 'Phone 360', styles: { width: '360px', height: '740px' }, type: 'mobile' },
}
const meta = {
  title: 'Screens/Practice Transport',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
  beforeEach: () => {
    // The defaults live in storage every story file shares (the onboarding's level sets a speed).
    usePracticeDefaults.getState().update({ volumePct: 100, speedPct: 100 })
  },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const screen = () => () => (
  <AppStory path={`/songs/${SONG_ID}/practice`} seed={seed(ALL)}>
    <PracticePage songId={SONG_ID} search={{ loop: '5-6' }} fetchAudio={tone} />
  </AppStory>
)

const phone = () => coarse({ '(max-width: 640px)': true, '(orientation: landscape)': false })
const touch = () => coarse({ '(orientation: landscape)': false })

const transportOf = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  await waitFor(() => expect(canvas.getByRole('button', { name: 'Play' })).toBeEnabled(), {
    timeout: 20_000,
  })
  return canvas.getByRole('toolbar', { name: 'Playback' })
}

/** No word is clipped: every name and value shows whole, and nothing leaves the screen. */
const nothingClipped = (transport: HTMLElement) => {
  const view = transport.ownerDocument.defaultView as Window
  const edge = transport.getBoundingClientRect()
  const past = [...transport.querySelectorAll<HTMLElement>('*')]
    .filter((el) => el.getBoundingClientRect().right > edge.right + 0.5)
    .map(
      (el) =>
        `${el.tagName}.${el.dataset['slot'] ?? ''} ${Math.round(el.getBoundingClientRect().right)} ${el.className.toString().slice(0, 90)}`,
    )
  expect({ scroll: transport.scrollWidth, past }).toEqual({
    scroll: transport.clientWidth,
    past: [],
  })
  for (const text of transport.querySelectorAll<HTMLElement>(
    '[data-slot=transport-value] > span, [data-slot=transport-value]',
  )) {
    expect({ text: text.textContent, width: text.scrollWidth }).toEqual({
      text: text.textContent,
      width: text.clientWidth,
    })
  }
  for (const control of transport.querySelectorAll<HTMLElement>('button')) {
    const box = control.getBoundingClientRect()
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.right).toBeLessThanOrEqual(view.innerWidth)
  }
}

const named = (transport: HTMLElement) => {
  const t = within(transport)
  return {
    loop: t.getByRole('button', { name: /^Loop: / }),
    mix: t.getByRole('button', { name: /^Mix: / }),
    countIn: t.getByRole('button', { name: /^Count-in: / }),
    click: t.getByRole('button', { name: /^Click: / }),
    play: t.getByRole('button', { name: 'Play' }),
    speed: t.getByRole('img', { name: /^Speed: / }),
    volume: t.getByRole('button', { name: /^Volume: / }),
  }
}

/** The three groups in one order: the tools, then the position, then speed and volume. */
const inOrder = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const transport = await transportOf(canvasElement)
  nothingClipped(transport)
  const c = named(transport)
  await expect(c.loop).toHaveAccessibleName(/^Loop: (Bars )?5–6$/)
  const left = (el: HTMLElement) => el.getBoundingClientRect().left
  expect(left(c.loop)).toBeLessThan(left(c.mix))
  expect(left(c.mix)).toBeLessThan(left(c.countIn))
  expect(left(c.countIn)).toBeLessThan(left(c.click))
  expect(left(c.speed)).toBeLessThan(left(c.volume))
  return { transport, c }
}

/** 1440: one row; Play on the screen's centre line. */
export const Wide: Story = {
  render: screen(),
  globals: { viewport: { value: 'desktop1440' } },
  play: async (context) => {
    const { transport, c } = await inOrder(context)
    expect(transport).toHaveAttribute('data-layout', 'wide')
    const view = context.canvasElement.ownerDocument.defaultView as Window
    const play = c.play.getBoundingClientRect()
    expect(Math.abs(play.left + play.width / 2 - view.innerWidth / 2)).toBeLessThanOrEqual(1)
    expect(c.click.getBoundingClientRect().right).toBeLessThan(play.left)
    expect(c.speed.getBoundingClientRect().left).toBeGreaterThan(play.right)
  },
}
export const WideLight: Story = {
  ...Wide,
  globals: { appearance: 'light', viewport: { value: 'desktop1440' } },
}

/** 1280: still one row, every name and value whole. */
export const At1280: Story = {
  render: screen(),
  globals: { viewport: { value: 'desktop1280' } },
  play: async (context) => {
    const { transport, c } = await inOrder(context)
    expect(transport).toHaveAttribute('data-layout', 'wide')
    // Play stays on the screen's centre line at the narrowest one-row width.
    const play = c.play.getBoundingClientRect()
    expect(Math.abs(play.left + play.width / 2 - 640)).toBeLessThanOrEqual(1)
  },
}
export const At1280Light: Story = {
  ...At1280,
  globals: { appearance: 'light', viewport: { value: 'desktop1280' } },
}

/** 1024: two rows, the tools with speed and volume over the position. */
export const Tablet1024: Story = {
  beforeEach: touch,
  render: screen(),
  globals: { viewport: { value: 'tablet1024' } },
  play: async (context) => {
    await inOrder(context)
    const transport = await transportOf(context.canvasElement)
    expect(transport).toHaveAttribute('data-layout', 'compact')
    const c = named(transport)
    expect(c.play.getBoundingClientRect().top).toBeGreaterThan(
      c.loop.getBoundingClientRect().bottom,
    )
  },
}
export const Tablet1024Light: Story = {
  ...Tablet1024,
  globals: { appearance: 'light', viewport: { value: 'tablet1024' } },
}

/** 768: the same two rows, words without glyphs. */
export const Tablet768: Story = {
  beforeEach: touch,
  render: screen(),
  globals: { viewport: { value: 'tablet768' } },
  play: async (context) => {
    await inOrder(context)
    const transport = await transportOf(context.canvasElement)
    expect(transport).toHaveAttribute('data-layout', 'compact')
    expect(named(transport).loop.querySelector('svg')).toBeNull()
  },
}
export const Tablet768Light: Story = {
  ...Tablet768,
  globals: { appearance: 'light', viewport: { value: 'tablet768' } },
}

/** A 375 phone: five equal cells in words (Loop 5–6, Mix Part loud, Count-in, Click, Volume),
 * each a 44 px target, over Restart, Previous, Play and Next, then − speed +. */
const phoneRows = async (context: { canvasElement: HTMLElement }) => {
  const { transport, c } = await inOrder(context)
  expect(transport).toHaveAttribute('data-layout', 'phone')
  const cells = [c.loop, c.mix, c.countIn, c.click, c.volume]
  const widths = cells.map((cell) => Math.round(cell.getBoundingClientRect().width))
  for (const cell of cells) {
    const box = cell.getBoundingClientRect()
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    expect(box.bottom).toBeLessThanOrEqual(c.play.getBoundingClientRect().top)
  }
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1)
  // The default mix (your part at 0, the rest at −6) matches no preset.
  await expect(c.mix).toHaveAccessibleName('Mix: Your mix')
  // The speed, with its − and +, is a row of its own under Play.
  const slower = within(transport).getByRole('button', { name: /^Slower/ })
  const step = slower.getBoundingClientRect()
  expect(step.top).toBeGreaterThanOrEqual(c.play.getBoundingClientRect().bottom)
  expect(Math.min(step.width, step.height)).toBeGreaterThanOrEqual(44)
  await userEvent.click(slower)
  await waitFor(() => expect(c.speed).toHaveAccessibleName(/^Speed: 95\s%/))
}

export const Phone375: Story = {
  beforeEach: phone,
  render: screen(),
  globals: { viewport: { value: 'phone375' } },
  play: phoneRows,
}
export const Phone375Light: Story = {
  ...Phone375,
  globals: { appearance: 'light', viewport: { value: 'phone375' } },
}
export const Phone360: Story = {
  beforeEach: phone,
  render: screen(),
  globals: { viewport: { value: 'phone360' } },
  play: phoneRows,
}
export const Phone360Light: Story = {
  ...Phone360,
  globals: { appearance: 'light', viewport: { value: 'phone360' } },
}

/** Count-in steps Off, 1 bar, 2 bars, Off on each press, as I does, and says it under its name. */
export const CountInSteps: Story = {
  render: screen(),
  globals: { viewport: { value: 'desktop1280' } },
  play: async ({ canvasElement }) => {
    const transport = await transportOf(canvasElement)
    const countIn = () => within(transport).getByRole('button', { name: /^Count-in: / })
    await expect(countIn()).toHaveAttribute('aria-keyshortcuts', 'I')
    const start = countIn().getAttribute('aria-label') ?? countIn().textContent ?? ''
    const seen: string[] = []
    for (let i = 0; i < 3; i++) {
      await userEvent.click(countIn())
      await waitFor(() => expect(countIn().textContent).not.toBe(seen.at(-1) ?? start))
      seen.push(countIn().textContent ?? '')
    }
    await expect(countIn()).toHaveAccessibleName(/^Count-in: (Off|1 bar|2 bars)$/)
    expect(new Set(seen).size).toBe(3)
  },
}
export const CountInStepsLight: Story = {
  ...CountInSteps,
  globals: { appearance: 'light', viewport: { value: 'desktop1280' } },
}

/** Volume says its level under its name and opens its fader and Mute in words. */
export const VolumeOpen: Story = {
  render: screen(),
  globals: { viewport: { value: 'desktop1280' } },
  play: async ({ canvasElement }) => {
    const transport = await transportOf(canvasElement)
    const volume = within(transport).getByRole('button', { name: /^Volume: 100\s%$/ })
    await userEvent.click(volume)
    const panel = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Volume' }),
    )
    await userEvent.click(panel.getByRole('button', { name: 'Mute' }))
    await waitFor(() => expect(volume).toHaveAccessibleName('Volume: Muted'))
    await userEvent.click(panel.getByRole('button', { name: 'Mute' }))
    await waitFor(() => expect(volume).toHaveAccessibleName(/^Volume: 100\s%$/))
  },
}
export const VolumeOpenLight: Story = {
  ...VolumeOpen,
  globals: { appearance: 'light', viewport: { value: 'desktop1280' } },
}

/** On a phone the Volume cell opens the same popover, inside the screen. */
export const VolumeOpenPhone: Story = {
  beforeEach: phone,
  render: screen(),
  globals: { viewport: { value: 'phone375' } },
  play: async ({ canvasElement }) => {
    const transport = await transportOf(canvasElement)
    await userEvent.click(within(transport).getByRole('button', { name: /^Volume: / }))
    const panel = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: 'Volume',
    })
    await waitFor(() => expect(panel).toBeVisible())
    const box = panel.getBoundingClientRect()
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.right).toBeLessThanOrEqual(375)
  },
}
