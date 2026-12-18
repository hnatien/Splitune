import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { PARTS, range } from './benchmarks-data'
import { Home } from './home'
import {
  arrive,
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  expectReadablePictures,
  noSidewaysScroll,
  PHONE,
  TABLET,
  VIEWPORTS,
} from './story-checks'

// Home (27 §3.1) in the marketing shell: the promise and its one action on the black stage over
// the piano that plays the example riff, then the held-out scores per part, the live player with
// the mix and the honest tab, the loop and the keys, a session, and the close.
// Signed out and signed in, in Dark and Light, at 1440, 768 and 375; the player driven by click
// and keys; and the piano's sound switch and pause.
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

/**
 * The chosen part's Notes view has loaded and drawn in the player. The player starts under the
 * hero's screen and draws only while it is on screen, so it is scrolled to first.
 */
const playing = async (player: HTMLElement, part: string) => {
  player.scrollIntoView({ block: 'center' })
  await waitFor(
    async () => {
      const view = player.querySelector(`[data-slot=live-part][data-part=${part}]`)
      await expect(
        view?.querySelector('canvas')?.getBoundingClientRect().height ?? 0,
      ).toBeGreaterThan(40)
    },
    { timeout: 10_000 },
  )
}

/**
 * The hero's lines rise in one after another on arrival; the checks are of the page once
 * whatever is still entering has. Returns the headline.
 */
const entered = async (canvasElement: HTMLElement) => {
  const headline = await within(canvasElement).findByRole('heading', {
    level: 1,
    name: 'Bring any song. Practise just your part.',
  })
  const entering = (headline.parentElement as HTMLElement).getAnimations({ subtree: true })
  await Promise.all(entering.map((animation) => animation.finished))
  await expect(headline).toBeVisible()
  return headline
}

const playSignedOut: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const headline = await entered(canvasElement)
  // One action on the page, offered at its top and its close: the example song.
  const main = canvas.getByRole('main')
  const [primary] = await expectOneAction(canvasElement, 'Try an example song', '/start')
  const hero = within(main).getByRole('region', { name: /^Bring any song/ })
  await expect(hero).toContainElement(primary as HTMLElement)
  // The hero is a black stage in both themes, its headline on the content edge (the bar's
  // wordmark's left edge) over the piano along its foot.
  await expect(hero).toHaveAttribute('data-appearance', 'dark')
  const page = canvasElement.ownerDocument.documentElement.clientWidth
  const wordmark = canvas.getByRole('link', { name: 'Splitune home' })
  await expect(
    Math.abs(headline.getBoundingClientRect().left - wordmark.getBoundingClientRect().left),
  ).toBeLessThan(1)
  const piano = hero.querySelector('[data-slot=hero-piano]') as HTMLElement
  await expect(piano.getBoundingClientRect().width).toBe(page)
  // The keyboard is one image to assistive tech, with all 88 keys drawn. It only plays itself:
  // nothing in it takes the focus.
  const drawing = within(hero).getByRole('img', {
    name: /^Piano keyboard playing the example song/,
  })
  await expect(drawing.querySelectorAll('[data-midi]')).toHaveLength(88)
  await expect(piano.querySelectorAll('[tabindex]:not(button)')).toHaveLength(0)
  // The page is silent until the visitor asks: the piano's sound is off, with its switch and the
  // pause beside it (WCAG 1.4.2, 2.2.2).
  await expect(within(hero).getByRole('button', { name: 'Sound' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await expect(within(hero).getByRole('button', { name: 'Pause the preview' })).toBeVisible()
  // The two controls are all that stands over the piano.
  await expect(within(piano).getAllByRole('button')).toHaveLength(2)
  await expect(piano).toHaveTextContent('')
  await arrive(canvasElement)
  // The product is the picture: the player under the hero runs practice's own Notes view, one
  // image with a text alternative, and there is no photography.
  const player = within(main).getByRole('region', { name: 'The example song, playing' })
  await playing(player, 'guitar')
  await waitFor(() =>
    expect(
      within(player).getByRole('img', { name: /^The guitar part of bars 5 to 8/ }),
    ).toBeVisible(),
  )
  await expect(canvasElement.querySelectorAll('img')).toHaveLength(0)
  // Demo material is labelled as such, and says it is silent.
  await expect(within(player).getByText('Example song')).toBeVisible()
  await expect(within(main).getByText(/^A silent preview of the example song/)).toBeVisible()
  // The parts: guitar, bass and piano to choose from, guitar first; no vocals or drums lane and
  // no lane marked as unfinished.
  const parts = within(within(player).getByRole('group', { name: 'Choose a part' }))
  await expect(parts.getAllByRole('radio')).toHaveLength(3)
  await expect(parts.getByRole('radio', { name: /^Guitar/ })).toBeChecked()
  await expect(within(player).queryByText(/^(Vocals|Drums)$/)).toBeNull()
  await expect(parts.getByRole('radio', { name: /^Piano/ })).toBeInTheDocument()
  await expect(within(player).queryByText('Early access')).toBeNull()
  // Whatever moves can be paused (WCAG 2.2.2), from the player and from each moving picture, and
  // pausing one pauses them all: they share a clock.
  const pauses = within(main).getAllByRole('button', { name: 'Pause the preview' })
  await expect(pauses.length).toBeGreaterThanOrEqual(3)
  for (const pause of pauses) await expect(pause).not.toHaveClass('bg-primary')
  await userEvent.click(pauses[0] as HTMLElement)
  await expect(within(main).queryByRole('button', { name: 'Pause the preview' })).toBeNull()
  await expect(within(main).getAllByRole('button', { name: 'Play the preview' })).toHaveLength(
    pauses.length,
  )
  for (const name of [
    /^How well it hears each part\. Note scores/,
    /^Your part, out of the band\. Pick it/,
    /^Practise the bars you can't play yet\. Loop them/,
    /^How a session goes\./,
    /^Free is a real practice app/,
  ]) {
    await expect(canvas.getByRole('heading', { level: 2, name })).toBeVisible()
  }
  // The scores are the Benchmarks page's own, one range per part, and the link goes there.
  const accuracy = within(canvas.getByRole('region', { name: /^How well it hears/ }))
  for (const part of PARTS) {
    const { low, high } = range(part)
    const name = part.charAt(0).toUpperCase() + part.slice(1)
    const term = accuracy.getByText(name, { selector: 'dt' })
    await expect(term.nextElementSibling).toHaveTextContent(
      low === high ? String(low) : `${low}–${high}`,
    )
  }
  await expect(accuracy.getByRole('link', { name: 'See every test set' })).toHaveAttribute(
    'href',
    '/benchmarks',
  )
  // Each picture's caption opens with its name in ink.
  for (const name of [
    'Hear it your way.',
    "Tab that admits when it's unsure.",
    'Loop and slow down.',
    'Hands stay on the strings.',
  ]) {
    await expect(within(main).getByText(name, { exact: true })).toBeVisible()
  }
  // The loop's picture and the honest tab are images with text alternatives.
  await expect(
    within(main).getByRole('img', { name: /^Bars 5 to 8 of the guitar tab looped/ }),
  ).toBeVisible()
  await expect(within(main).getByRole('img', { name: /^Bars 7 and 8 of the tab/ })).toBeVisible()
  // Honesty gates (27 §3.1): no claim of a step that hasn't shipped.
  await expect(canvas.queryByText(/Every stem has its own fader/)).toBeNull()
  await expect(canvas.queryByText(/speed ladder|beat lights|Stand view/)).toBeNull()
  await expectReadablePictures(canvasElement)
  await noSidewaysScroll(canvasElement)
}

export const SignedOut: Story = { render: home(false), globals: DESKTOP, play: playSignedOut }
export const SignedOutDaylight: Story = {
  render: home(false),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playSignedOut,
}
export const Tablet: Story = { render: home(false), globals: TABLET, play: playSignedOut }
export const Phone: Story = { render: home(false), globals: PHONE, play: playSignedOut }
export const PhoneDaylight: Story = {
  render: home(false),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playSignedOut,
}

/** A member gets the way back to their library, not the guest pitch. */
const playSignedIn: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const main = within(await canvas.findByRole('main'))
  await entered(canvasElement)
  await expectOneAction(canvasElement, 'Open your library', '/library')
  await expect(
    within(canvasElement.querySelector('header') as HTMLElement).getByRole('link', {
      name: 'Library',
    }),
  ).toHaveAttribute('href', '/library')
  await expect(main.queryByText(/no account needed/)).toBeNull()
  await expect(main.queryByRole('link', { name: 'Try an example song' })).toBeNull()
  await expect(canvas.queryByRole('link', { name: 'Sign in' })).toBeNull()
  await noSidewaysScroll(canvasElement)
}

export const SignedIn: Story = { render: home(true), globals: DESKTOP, play: playSignedIn }
export const SignedInDaylight: Story = {
  render: home(true),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playSignedIn,
}
export const SignedInPhone: Story = { render: home(true), globals: PHONE, play: playSignedIn }

/** Choosing a part marks it as yours and plays it in its own Notes view, by click or by keys. */
const playPickPart: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const player = await canvas.findByRole('region', { name: 'The example song, playing' })
  await arrive(canvasElement)
  const group = within(player).getByRole('group', { name: 'Choose a part' })
  const parts = within(group)
  const picture = () => within(player).getByRole('img', { name: /part of bars 5 to 8/ })
  const guitar = parts.getByRole('radio', { name: /^Guitar/ })
  await expect(guitar).toBeChecked()
  await playing(player, 'guitar')
  await expect(picture()).toHaveAccessibleName(/^The guitar part of bars 5 to 8/)
  // By click: bass becomes the part and its lanes are drawn on a four-string neck.
  const bass = parts.getByRole('radio', { name: /^Bass/ })
  await userEvent.click(bass)
  await expect(bass).toBeChecked()
  await expect(guitar).not.toBeChecked()
  await playing(player, 'bass')
  await expect(picture()).toHaveAccessibleName(/^The bass part of bars 5 to 8/)
  // By keys: the lanes are one radio group, so the arrows move the choice.
  await userEvent.keyboard('{ArrowDown}')
  const piano = parts.getByRole('radio', { name: /^Piano/ })
  await waitFor(() => expect(piano).toBeChecked())
  await expect(piano).toHaveFocus()
  await playing(player, 'piano')
  await expect(picture()).toHaveAccessibleName(/^The piano part of bars 5 to 8/)
  await userEvent.keyboard('{ArrowUp}{ArrowUp}')
  await waitFor(() => expect(guitar).toBeChecked())
  await playing(player, 'guitar')
  await noSidewaysScroll(canvasElement)
}

export const PickYourPart: Story = { render: home(false), globals: DESKTOP, play: playPickPart }
export const PickYourPartPhoneDaylight: Story = {
  render: home(false),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playPickPart,
}

/** The piano's two controls: the sound goes on and off, and the pause stops the riff. */
const playPianoControls: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const drawing = await canvas.findByRole('img', { name: /^Piano keyboard/ })
  // The piano fades in on arrival; the checks are of it once it has.
  const piano = drawing.closest('[data-slot=hero-piano]') as HTMLElement
  await Promise.all(piano.getAnimations().map((animation) => animation.finished))
  const hero = within(piano)
  const sound = hero.getByRole('button', { name: 'Sound' })
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  // Pressing a key does nothing: the piano is not an instrument to play.
  await userEvent.click(drawing)
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  await userEvent.click(sound)
  await expect(sound).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(sound)
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  await userEvent.click(hero.getByRole('button', { name: 'Pause the preview' }))
  await expect(hero.getByRole('button', { name: 'Play the preview' })).toBeVisible()
  await noSidewaysScroll(canvasElement)
}

export const PianoControls: Story = {
  render: home(false),
  globals: DESKTOP,
  play: playPianoControls,
}
export const PianoControlsPhoneDaylight: Story = {
  render: home(false),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playPianoControls,
}
