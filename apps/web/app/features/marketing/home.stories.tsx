import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { Home } from './home'
import {
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  expectReadablePictures,
  noSidewaysScroll,
  PHONE,
  TABLET,
  VIEWPORTS,
} from './story-checks'

// Home (27 §3.1) in the marketing shell: the promise and its one action, centred over the drawn
// piano, then the live player (the riff's band, one part playing in practice's Notes view) and
// the sections under it.
// Signed out and signed in, in Dark and Light, at 1440, 768 and 375; and the player driven by
// click and keys.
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

const playSignedOut: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const headline = await canvas.findByRole('heading', {
    level: 1,
    name: 'Bring any song. Practise just your part.',
  })
  // The hero's lines fade in one after another on arrival; the checks are of the page once
  // whatever is still entering has.
  const entering = (headline.parentElement as HTMLElement).getAnimations({ subtree: true })
  await Promise.all(entering.map((animation) => animation.finished))
  await expect(headline).toBeVisible()
  // One action on the page, offered at its top and its close: the example song.
  const main = canvas.getByRole('main')
  const [primary] = await expectOneAction(canvasElement, 'Try an example song', '/start')
  await expect(within(main).getByRole('region', { name: /^Bring any song/ })).toContainElement(
    primary as HTMLElement,
  )
  // The hero is centred over its one decoration, the drawn piano, which fills the foot of the
  // hero and is hidden from assistive tech.
  const hero = within(main).getByRole('region', { name: /^Bring any song/ })
  const page = canvasElement.ownerDocument.documentElement.clientWidth
  const title = canvas.getByRole('heading', { level: 1 }).getBoundingClientRect()
  await expect(Math.abs(title.left + title.width / 2 - page / 2)).toBeLessThan(1)
  const piano = hero.querySelector('[data-slot=hero-piano]') as SVGSVGElement
  await expect(piano).toHaveAttribute('aria-hidden', 'true')
  await expect(piano.getBoundingClientRect().width).toBe(page)
  // All 88 keys can be held down, and the part of a key that takes the pointer is not the part
  // that moves, so a key sinking under the pointer cannot hand it to its neighbour.
  const keys = [...piano.querySelectorAll<SVGGElement>('[data-key]')]
  await expect(keys).toHaveLength(88)
  for (const key of keys) {
    await expect(key.style.getPropertyValue('--press')).toMatch(/^matrix\(/)
    const [target, faces] = [...key.children] as [SVGElement, SVGElement]
    await expect(getComputedStyle(target).pointerEvents).toBe('all')
    await expect(getComputedStyle(target).transitionProperty).not.toBe('transform')
    await expect(getComputedStyle(faces).pointerEvents).toBe('none')
    await expect(getComputedStyle(faces).transitionProperty).toBe('transform')
  }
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
  // The band: three parts to choose from, guitar first; vocals and drums are in it on wide
  // screens but not choices, and piano says it is early access.
  const parts = within(within(player).getByRole('group', { name: 'Choose a part' }))
  await expect(parts.getAllByRole('radio')).toHaveLength(3)
  await expect(parts.getByRole('radio', { name: /^Guitar/ })).toBeChecked()
  await expect(parts.queryByRole('radio', { name: /^Drums/ })).toBeNull()
  await expect(parts.getByRole('radio', { name: /^Piano/ })).toBeInTheDocument()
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
    /^Your part, out of the band\. Pick it/,
    /^Practise the bars you can't play yet\. Loop them slow/,
    /^Tab that admits when it's unsure\./,
    /^Made for the music stand\. Your hands/,
    /^How a session goes\./,
    /^Free is a real practice app/,
  ]) {
    await expect(canvas.getByRole('heading', { level: 2, name })).toBeVisible()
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
  // The speed control is the real one and slows the clock every picture reads.
  await userEvent.click(within(player).getByRole('button', { name: /^Slower by 5/ }))
  await expect(within(player).getByRole('button', { name: /^Speed: 95/ })).toBeVisible()
  await noSidewaysScroll(canvasElement)
}

export const PickYourPart: Story = { render: home(false), globals: DESKTOP, play: playPickPart }
export const PickYourPartPhoneDaylight: Story = {
  render: home(false),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playPickPart,
}
