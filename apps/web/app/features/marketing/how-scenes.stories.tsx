import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { DemoClockProvider } from './demo-clock'
import { HowStage } from './how-scenes'
import type { LivePartName } from './live-part'
import { LivePlayer } from './live-player'
import { barStart } from './riff'
import { DAYLIGHT, expectReadablePictures, PHONE, VIEWPORTS } from './story-checks'

// The public pages' pictures of the app (27 §3.1–§3.2): How it works' four scenes, each one image
// with a text alternative, and Home's live player, in both themes and on a phone. The scenes hold
// the clock still in bar 7 (the pause is pressed to start it); the player stories run it.
const meta = {
  title: 'Screens/Marketing/Pictures',
  parameters: { viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const IN_BAR_7 = barStart(7) + 0.7

const scene = (step: number) => () => (
  <DemoClockProvider at={IN_BAR_7} autoplay={false}>
    <div className="max-w-2xl">
      <HowStage step={step} />
    </div>
  </DemoClockProvider>
)

export const Import: Story = {
  render: scene(0),
  play: async ({ canvasElement }) => {
    const picture = within(canvasElement).getByRole('img', { name: /^The import screen/ })
    await expect(within(picture).getByText('Ready to analyse')).toBeInTheDocument()
  },
}
export const ImportDaylight: Story = { render: scene(0), globals: DAYLIGHT }
export const Separate: Story = {
  render: scene(1),
  play: async ({ canvasElement }) => {
    // Every stem is named in words beside its hue; your part is the one with the ink edge.
    const picture = within(canvasElement).getByRole('img', { name: /guitar marked/ })
    for (const name of ['Guitar', 'Bass', 'Drums', 'Vocals']) {
      await expect(within(picture).getByText(name)).toBeInTheDocument()
    }
    await expect(within(picture).getByText('Your part')).toBeInTheDocument()
  },
}
export const SeparatePhone: Story = { render: scene(1), globals: { ...PHONE, ...DAYLIGHT } }
export const Transcribe: Story = {
  render: scene(2),
  play: async ({ canvasElement }) => expectReadablePictures(canvasElement),
}
export const TranscribeDaylight: Story = { render: scene(2), globals: DAYLIGHT }
export const TranscribePhone: Story = {
  render: scene(2),
  globals: PHONE,
  play: async ({ canvasElement }) => expectReadablePictures(canvasElement),
}
export const Practise: Story = {
  render: scene(3),
  play: async ({ canvasElement }) => {
    const picture = within(canvasElement).getByRole('img', { name: /^Bars 5 to 8 looped/ })
    // The pass prompt sits in the transport beside Play, with the keys printed on its answers.
    await expect(within(picture).getByText(/Best clean pass: 70/)).toBeInTheDocument()
    await expect(
      picture.querySelector('[data-slot=transport-button][data-tone=primary]'),
    ).not.toBeNull()
    const keys = [...picture.querySelectorAll('[data-slot=kbd]')].map((key) => key.textContent)
    await expect(keys).toEqual(expect.arrayContaining(['N', 'C']))
    await expectReadablePictures(canvasElement)
  },
}
export const PractiseDaylight: Story = { render: scene(3), globals: DAYLIGHT }
export const PractisePhone: Story = {
  render: scene(3),
  globals: PHONE,
  play: async ({ canvasElement }) => expectReadablePictures(canvasElement),
}

const player =
  (initial: LivePartName, autoplay = true) =>
  () => (
    <DemoClockProvider at={IN_BAR_7} autoplay={autoplay}>
      <LivePlayer initial={initial} />
    </DemoClockProvider>
  )

/** The part's Notes view has loaded and drawn: its canvas has a size. */
const drawn = async (canvasElement: HTMLElement, part: LivePartName) => {
  await waitFor(
    async () => {
      const view = canvasElement.querySelector(`[data-slot=live-part][data-part=${part}]`)
      const canvas = view?.querySelector('canvas')
      await expect(canvas?.getBoundingClientRect().height ?? 0).toBeGreaterThan(40)
    },
    { timeout: 10_000 },
  )
}

export const Player: Story = {
  render: player('guitar'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const region = canvas.getByRole('region', { name: 'The example song, playing' })
    await drawn(canvasElement, 'guitar')
    // The band is one radio group: Guitar, Bass and Piano are the choices, Guitar chosen.
    const parts = within(region).getAllByRole('radio')
    await expect(parts.map((part) => (part as HTMLInputElement).value)).toEqual([
      'guitar',
      'bass',
      'piano',
    ])
    await expect(within(region).getByRole('radio', { name: /Guitar/ })).toBeChecked()
    // The part is one picture with a text alternative; the clock runs and can be paused. Pause is
    // never the filled control.
    await waitFor(() =>
      expect(
        within(region).getByRole('img', { name: /^The guitar part of bars 5 to 8/ }),
      ).toBeVisible(),
    )
    const pause = within(region).getByRole('button', { name: 'Pause the preview' })
    await expect(pause).not.toHaveClass('bg-primary')
    await userEvent.click(pause)
    const bar = within(region).getByText(/^Bar \d+$/)
    const held = bar.textContent
    await expect(within(region).getByRole('button', { name: 'Play the preview' })).toBeVisible()
    await new Promise((resolve) => setTimeout(resolve, 400))
    await expect(bar).toHaveTextContent(held ?? '')
    // The arrow keys move through the band; the instrument follows.
    within(region)
      .getByRole<HTMLInputElement>('radio', { name: /Guitar/ })
      .focus()
    await userEvent.keyboard('{ArrowDown}')
    await expect(within(region).getByRole('radio', { name: /Bass/ })).toBeChecked()
    await drawn(canvasElement, 'bass')
    await userEvent.keyboard('{ArrowDown}')
    await expect(within(region).getByRole('radio', { name: /Piano/ })).toBeChecked()
    await drawn(canvasElement, 'piano')
    // Speed is the real control: slower by 5 % steps down from 100 %.
    await userEvent.click(within(region).getByRole('button', { name: /^Slower by 5/ }))
    await expect(within(region).getByRole('button', { name: /^Speed: 95/ })).toBeVisible()
  },
}
export const PlayerBass: Story = { render: player('bass', false), globals: DAYLIGHT }
export const PlayerPiano: Story = {
  render: player('piano', false),
  play: async ({ canvasElement }) => {
    await drawn(canvasElement, 'piano')
    await waitFor(() =>
      expect(
        within(canvasElement).getByRole('img', { name: /^The piano part of bars 5 to 8/ }),
      ).toBeVisible(),
    )
  },
}
export const PlayerPianoDaylight: Story = { render: player('piano', false), globals: DAYLIGHT }
export const PlayerPhone: Story = {
  render: player('guitar', false),
  globals: PHONE,
  play: async ({ canvasElement }) => {
    await drawn(canvasElement, 'guitar')
    // On a phone the band is a row of three choices over the instrument.
    await expect(within(canvasElement).getAllByRole('radio')).toHaveLength(3)
    const root = canvasElement.ownerDocument.documentElement
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth)
  },
}
