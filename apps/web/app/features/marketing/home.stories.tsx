import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { Home } from './home'
import {
  arrive,
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  expectReadablePictures,
  filledControls,
  noSidewaysScroll,
  PHONE,
  STILL,
  TABLET,
  VIEWPORTS,
} from './story-checks'

// Home (27 §3.1) in the marketing shell: the promise and its one action, centred, over the live
// player on a stage that takes the chosen part's hue; the three practice tools as tabs over one
// stage; a session; where it struggles; the questions; and the close, a black band over the
// piano that plays the example riff.
// Signed out and signed in, in Dark and Light, at 1440, 768 and 375; the player and the tools
// driven by click and keys; the piano's sound switch and pause; and reduced motion.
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
 * The chosen part's Notes view has loaded and drawn in the player. The player draws only while
 * it is on screen, so it is scrolled to first.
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
 * The hero's actions and its stage rise in one after another on arrival; the checks are of the
 * page once whatever is still entering has. Returns the headline.
 */
const entered = async (canvasElement: HTMLElement) => {
  const headline = await within(canvasElement).findByRole('heading', {
    level: 1,
    name: 'Bring any song. Practise just your part.',
  })
  const hero = headline.closest('section') as HTMLElement
  await Promise.all(
    hero.getAnimations({ subtree: true }).map((animation) => {
      const { iterations } = animation.effect?.getTiming() ?? {}
      return iterations === Number.POSITIVE_INFINITY ? null : animation.finished
    }),
  )
  await expect(headline).toBeVisible()
  return headline
}

/** The stage a picture of the app stands on. */
const stageOf = (picture: HTMLElement) => picture.closest('[data-slot=stage]') as HTMLElement

const playSignedOut: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const headline = await entered(canvasElement)
  // One action on the page, offered at its top and its close: the example song.
  const main = canvas.getByRole('main')
  const [primary] = await expectOneAction(canvasElement, 'Try an example song', '/start')
  const hero = within(main).getByRole('region', { name: /^Bring any song/ })
  await expect(hero).toContainElement(primary as HTMLElement)
  // The hero is type first: the headline centred on the page, on the theme's own ground.
  await expect(hero).not.toHaveAttribute('data-appearance')
  const page = canvasElement.ownerDocument.documentElement.clientWidth
  const box = headline.getBoundingClientRect()
  await expect(Math.abs(box.left + box.width / 2 - page / 2)).toBeLessThan(1)
  // The product is the picture, and it stands on a stage: the player runs practice's own Notes
  // view, one image with a text alternative, on the plate of the part chosen in it, shown in
  // Light whatever the page's theme. There is no photography.
  const player = within(hero).getByRole('region', { name: 'The example song, playing' })
  await expect(stageOf(player)).toHaveAttribute('data-plate', 'teal')
  await expect(stageOf(player)).toHaveAttribute('data-appearance', 'light')
  await playing(player, 'guitar')
  await waitFor(() =>
    expect(
      within(player).getByRole('img', { name: /^The guitar part of bars 5 to 8/ }),
    ).toBeVisible(),
  )
  await expect(canvasElement.querySelectorAll('img')).toHaveLength(0)
  await arrive(canvasElement)
  // The close is a black band in both themes, with the piano across the page along its foot.
  const close = within(main).getByRole('region', { name: /^Free is a real practice app/ })
  await expect(close).toHaveAttribute('data-appearance', 'dark')
  // It offers the one action; the way to the prices is a quiet link under it.
  await expect(filledControls(close)).toHaveLength(1)
  await expect(within(close).getByRole('link', { name: 'See pricing' })).toHaveAttribute(
    'href',
    '/pricing',
  )
  // The questions, their heading and the way on share one leading edge.
  const asked = within(main).getByRole('region', { name: 'Common questions.' })
  const edge = (element: Element) => Math.round(element.getBoundingClientRect().left)
  await expect(edge(within(asked).getByRole('heading', { level: 2 }))).toBe(
    edge(asked.querySelector('ul') as HTMLElement),
  )
  const piano = close.querySelector('[data-slot=hero-piano]') as HTMLElement
  await expect(piano.getBoundingClientRect().width).toBe(page)
  // The keyboard is one image to assistive tech, with all 88 keys drawn. It only plays itself:
  // nothing in it takes the focus.
  const drawing = within(close).getByRole('img', {
    name: /^Piano keyboard playing the example song/,
  })
  await expect(drawing.querySelectorAll('[data-midi]')).toHaveLength(88)
  await expect(piano.querySelectorAll('[tabindex]:not(button)')).toHaveLength(0)
  // The page is silent until the visitor asks: the piano's sound is off, with its switch and the
  // pause beside it (WCAG 1.4.2, 2.2.2).
  await expect(within(close).getByRole('button', { name: 'Sound' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await expect(within(piano).getByRole('button', { name: 'Pause the preview' })).toBeVisible()
  // The two controls are all that stands over the piano.
  await expect(within(piano).getAllByRole('button')).toHaveLength(2)
  await expect(piano).toHaveTextContent('')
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
  // Whatever moves can be paused (WCAG 2.2.2), from the player and from the piano, and pausing
  // one pauses them all: they share a clock.
  const pauses = within(main).getAllByRole('button', { name: 'Pause the preview' })
  await expect(pauses.length).toBeGreaterThanOrEqual(2)
  for (const pause of pauses) await expect(pause).not.toHaveClass('bg-primary')
  await userEvent.click(pauses[0] as HTMLElement)
  await expect(within(main).queryByRole('button', { name: 'Pause the preview' })).toBeNull()
  await expect(within(main).getAllByRole('button', { name: 'Play the preview' })).toHaveLength(
    pauses.length,
  )
  // Every band opens with one heading; the bands alternate the page's two grounds and the close
  // is black.
  for (const name of [
    'The tools you practise with.',
    'How a session goes.',
    'Where it struggles.',
    'Common questions.',
    'Free is a real practice app.',
  ]) {
    await expect(canvas.getByRole('heading', { level: 2, name })).toBeVisible()
  }
  await expect(
    [...main.querySelectorAll('section[data-ground]')].map((band) =>
      band.getAttribute('data-ground'),
    ),
  ).toEqual(['alt', 'base', 'alt', 'base', 'ink'])
  // The tools open on the mix: an image with a text alternative, on its own plate.
  const tools = within(main).getByRole('region', { name: 'The tools you practise with.' })
  await expect(within(tools).getByRole('tab', { name: 'Mix' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(
    within(tools).getByRole('heading', { level: 3, name: 'Hear it your way.' }),
  ).toBeVisible()
  const mix = within(tools).getByRole('img', { name: /^The Mix panel/ })
  await expect(mix).toBeVisible()
  // One plate under the three views: its hue is the chosen view's.
  await expect(tools.querySelectorAll('[data-slot=stage]')).toHaveLength(1)
  const plate = tools.querySelector('[data-slot=stage]') as HTMLElement
  await expect(plate).toHaveAttribute('data-plate', 'sand')
  // The other two views keep their place in the page, unseen and inert, so the band is as tall
  // as its tallest view whichever is chosen.
  const views = [...tools.querySelectorAll<HTMLElement>('[data-slot=stage-panel]')]
  await expect(views.map((view) => getComputedStyle(view).visibility)).toEqual([
    'visible',
    'hidden',
    'hidden',
  ])
  for (const view of views.slice(1)) await expect(view).toHaveAttribute('inert')
  // The keys that run a session stand with its steps.
  const session = within(main).getByRole('region', { name: 'How a session goes.' })
  await expect(
    within(session).getByText('Hands stay on the strings.', { exact: true }),
  ).toBeVisible()
  await expect(within(session).getByRole('list', { name: 'Keys in practice' })).toBeVisible()
  // A question opens its answer under it.
  const question = within(main).getByText('Do I need an account?')
  await expect(within(main).getByText(/^Not to try it/)).not.toBeVisible()
  await userEvent.click(question)
  await waitFor(() => expect(within(main).getByText(/^Not to try it/)).toBeVisible())
  // Honesty gates (27 §3.1): no claim of a step that hasn't shipped.
  await expect(canvas.queryByText(/Every stem has its own fader/)).toBeNull()
  await expect(canvas.queryByText(/speed ladder|beat lights|Stand view/)).toBeNull()
  await noSidewaysScroll(canvasElement)
}

export const SignedOut: Story = { render: home(false), globals: DESKTOP, play: playSignedOut }
export const SignedOutDaylight: Story = {
  render: home(false),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playSignedOut,
}
export const Tablet: Story = { render: home(false), globals: TABLET, play: playSignedOut }
export const TabletDaylight: Story = {
  render: home(false),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playSignedOut,
}
export const Phone: Story = { render: home(false), globals: PHONE, play: playSignedOut }
export const PhoneDaylight: Story = {
  render: home(false),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playSignedOut,
}

/** Under reduced motion nothing waits to arrive: every band is there as the page opens. */
const playStill: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await canvas.findByRole('heading', { level: 1, name: /^Bring any song/ })
  await expect(canvasElement.querySelectorAll('[data-reveal]')).toHaveLength(0)
  for (const block of canvasElement.querySelectorAll('.arrive')) {
    await expect(getComputedStyle(block).opacity).toBe('1')
  }
  await expect(canvas.getByRole('heading', { level: 2, name: 'Common questions.' })).toBeVisible()
  // The riff starts paused: its pictures step by the bar instead of moving.
  const main = canvas.getByRole('main')
  await expect(within(main).queryByRole('button', { name: 'Pause the preview' })).toBeNull()
  await expect(
    within(main).getAllByRole('button', { name: 'Play the preview' }).length,
  ).toBeGreaterThanOrEqual(2)
  await noSidewaysScroll(canvasElement)
}
export const ReducedMotion: Story = {
  render: home(false),
  globals: { ...DESKTOP, ...STILL },
  play: playStill,
}
export const ReducedMotionPhoneDaylight: Story = {
  render: home(false),
  globals: { ...PHONE, ...DAYLIGHT, ...STILL },
  play: playStill,
}

/** The tools: one stage, three views, chosen by click or by the arrow keys. */
const playTools: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const main = await canvas.findByRole('main')
  await arrive(canvasElement)
  const tools = within(main).getByRole('region', { name: 'The tools you practise with.' })
  const row = within(tools).getByRole('tablist', { name: 'Practice tools' })
  const tab = (name: string) => within(row).getByRole('tab', { name })
  row.scrollIntoView({ block: 'start' })
  // The marker that slides to the chosen tab moves by transform alone.
  const marker = row.querySelector('span[aria-hidden]') as HTMLElement
  for (const property of getComputedStyle(marker).transitionProperty.split(', ')) {
    await expect(['transform', 'translate', 'scale', 'rotate']).toContain(property)
  }
  // Every view is labelled as the example song, and the band holds its height whichever is chosen.
  await expect(within(tools).getAllByText('Example song')).toHaveLength(3)
  const plate = tools.querySelector('[data-slot=stage]') as HTMLElement
  const tall = tools.getBoundingClientRect().height
  // By click: the honest tab, on the sky plate, with the way to the numbers.
  await userEvent.click(tab('Tab'))
  await expect(tab('Tab')).toHaveAttribute('aria-selected', 'true')
  await waitFor(() =>
    expect(
      within(tools).getByRole('heading', { level: 3, name: "Tab that admits when it's unsure." }),
    ).toBeVisible(),
  )
  await expect(within(tools).getByRole('img', { name: /^Bars 7 and 8 of the tab/ })).toBeVisible()
  await expect(plate).toHaveAttribute('data-plate', 'sky')
  // The plate before fades off the new one: only its opacity moves, never a colour.
  await expect(
    getComputedStyle(plate.querySelector('[data-slot=plate-before]') as HTMLElement).animationName,
  ).toBe('site-leave')
  await expect(within(tools).getByRole('link', { name: 'See every test set' })).toHaveAttribute(
    'href',
    '/benchmarks',
  )
  await expect(within(tools).queryByRole('img', { name: /^The Mix panel/ })).toBeNull()
  await expect(tools.getBoundingClientRect().height).toBe(tall)
  await expectReadablePictures(tools)
  // By keys: the tabs are one tab list, so the arrows move the choice. The loop is the guitar's,
  // on the guitar's plate, and it moves, so it has its own pause.
  await userEvent.keyboard('{ArrowRight}')
  await waitFor(() => expect(tab('Loop')).toHaveAttribute('aria-selected', 'true'))
  await expect(tab('Loop')).toHaveFocus()
  await waitFor(() =>
    expect(
      within(tools).getByRole('heading', { level: 3, name: 'Loop and slow down.' }),
    ).toBeVisible(),
  )
  await expect(
    within(tools).getByRole('img', { name: /^Bars 5 to 8 of the guitar tab looped/ }),
  ).toBeVisible()
  await expect(plate).toHaveAttribute('data-plate', 'teal')
  await expect(within(tools).getByRole('button', { name: 'Pause the preview' })).toBeVisible()
  await expect(tools.getBoundingClientRect().height).toBe(tall)
  await expectReadablePictures(tools)
  await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
  await waitFor(() => expect(tab('Mix')).toHaveAttribute('aria-selected', 'true'))
  await waitFor(() =>
    expect(within(tools).getByRole('img', { name: /^The Mix panel/ })).toBeVisible(),
  )
  await noSidewaysScroll(canvasElement)
}
export const Tools: Story = { render: home(false), globals: DESKTOP, play: playTools }
export const ToolsDaylight: Story = {
  render: home(false),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playTools,
}
export const ToolsTablet: Story = { render: home(false), globals: TABLET, play: playTools }
export const ToolsPhoneDaylight: Story = {
  render: home(false),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playTools,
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
  await expect(stageOf(player)).toHaveAttribute('data-plate', 'teal')
  // By click: bass becomes the part and its lanes are drawn on a four-string neck, and the stage
  // takes the bass's hue.
  const bass = parts.getByRole('radio', { name: /^Bass/ })
  await userEvent.click(bass)
  await expect(bass).toBeChecked()
  await expect(guitar).not.toBeChecked()
  await expect(stageOf(player)).toHaveAttribute('data-plate', 'violet')
  // The plate changes by opacity alone: the guitar's fades out over the bass's, and no colour is
  // animated.
  await expect(getComputedStyle(stageOf(player)).transitionDuration).toBe('0s')
  const before = stageOf(player).querySelector('[data-slot=plate-before]') as HTMLElement
  await expect(before).toHaveClass('bg-plate-teal')
  await expect(getComputedStyle(before).animationName).toBe('site-leave')
  await waitFor(() => expect(getComputedStyle(before).opacity).toBe('0'))
  await playing(player, 'bass')
  await expect(picture()).toHaveAccessibleName(/^The bass part of bars 5 to 8/)
  // By keys: the lanes are one radio group, so the arrows move the choice.
  await userEvent.keyboard('{ArrowDown}')
  const piano = parts.getByRole('radio', { name: /^Piano/ })
  await waitFor(() => expect(piano).toBeChecked())
  await expect(piano).toHaveFocus()
  await expect(stageOf(player)).toHaveAttribute('data-plate', 'lime')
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
  await arrive(canvasElement)
  const piano = drawing.closest('[data-slot=hero-piano]') as HTMLElement
  piano.scrollIntoView({ block: 'center' })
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
