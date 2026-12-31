import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { Help } from './help'
import { topics } from './help/answers'
import {
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  fits,
  LAPTOP,
  NARROW,
  noSidewaysScroll,
  PHONE,
  TABLET,
  VIEWPORTS,
} from './story-checks'

// Help (27 §3.2) in the marketing shell: Dark at 1440, Light at 375, that it fits at 1024, 768 and
// 320, signed in, and with an address to write to.
const meta = {
  title: 'Screens/Help',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const page =
  (signedIn = false, contact: string | null = null) =>
  () => (
    <AppStory path="/help">
      <MarketingShell signedIn={signedIn} contact={contact}>
        <Help signedIn={signedIn} contact={contact} />
      </MarketingShell>
    </AppStory>
  )

const LATE = 'Why do the notes run ahead of the sound?'
/** A story leaves no address behind for the next one. */
const clearAddress = () =>
  window.history.replaceState(null, '', window.location.pathname + window.location.search)

const playPage: Play = async ({ canvasElement }) => {
  clearAddress()
  const canvas = within(canvasElement)
  await expect(
    await canvas.findByRole('heading', { level: 1, name: 'Stuck? Start here.' }),
  ).toBeVisible()
  const main = within(canvas.getByRole('main'))
  const root = canvasElement.querySelector('main') as HTMLElement

  // The opening picture is what a phone paints last (10 §9), so nothing holds it back.
  const opening = root.querySelector('img')
  await expect(opening).toHaveAttribute('loading', 'eager')
  await expect(opening).toHaveAttribute('fetchpriority', 'high')

  // Every topic leads to its answers, all closed, and the last one to the keys.
  const links = within(main.getByRole('navigation', { name: 'Topics' })).getAllByRole('link')
  await expect(links.map((link) => link.getAttribute('href'))).toEqual([
    ...topics(false).map(({ id }) => `#${id}`),
    '#keys',
  ])
  for (const link of links) {
    await expect(root.querySelector(link.getAttribute('href') as string)).not.toBeNull()
  }
  for (const { title, answers } of topics(false)) {
    const group = main.getByRole('region', { name: title })
    await expect(group.querySelectorAll('details')).toHaveLength(answers.length)
  }
  await expect(root.querySelectorAll('details[open]')).toHaveLength(0)

  // A word finds its answers in the topics' place, and nothing under them moves.
  const field = main.getByRole('searchbox', { name: 'Search for answers' })
  const below = main.getByRole('heading', { name: 'Adding songs' })
  const top = below.getBoundingClientRect().top
  await userEvent.type(field, 'bluetooth')
  await expect(main.getByRole('status')).toHaveTextContent('1 answer')
  const found = main.getByRole('navigation', { name: 'Search for answers' })
  await expect(within(found).getAllByRole('link')).toHaveLength(1)
  await expect(within(found).getByRole('link')).toHaveAttribute('href', '#sound-delay')
  await expect(Math.abs(below.getBoundingClientRect().top - top)).toBeLessThan(2)

  // Enter opens the first one and puts the keyboard on its question.
  await userEvent.keyboard('{Enter}')
  const question = main.getByText(LATE, { selector: 'summary' })
  await waitFor(() => expect(question).toHaveFocus())
  await expect(question.closest('details')).toHaveAttribute('open')
  await expect(main.getByText(/raise Sound delay until the two match/)).toBeVisible()
  await expect(window.location.hash).toBe('#sound-delay')

  // A word that is nowhere says so and leaves the topics; Escape empties the field.
  await userEvent.clear(field)
  await userEvent.type(field, 'zither')
  await expect(main.getByRole('status')).toHaveTextContent('No answer for “zither”')
  await expect(main.getByRole('navigation', { name: 'Topics' })).toBeVisible()
  await userEvent.keyboard('{Escape}')
  await expect(field).toHaveValue('')
  await expect(main.getByRole('status')).toHaveTextContent('')

  // The pedal's sides, in the words of the practice screen (27 §3.7.6).
  await expect(
    main.getByRole('row', { name: 'After a looped pass Not yet Felt clean' }),
  ).toBeVisible()

  for (const picture of root.querySelectorAll('img')) {
    picture.scrollIntoView()
    await waitFor(() => expect(picture.naturalWidth).toBeGreaterThan(0), { timeout: 5_000 })
    await expect(picture).toHaveAttribute('alt', '')
  }
  await expect(await expectOneAction(canvasElement, 'Try an example song', '/start')).toHaveLength(
    1,
  )
  // Nobody is told to write to an address that does not exist, or sent to settings they lack.
  await expect(main.queryByText('Still stuck?')).toBeNull()
  await expect(root.querySelector('a[href^="/settings"]')).toBeNull()
  await noSidewaysScroll(canvasElement)
  clearAddress()
}

export const SignedOut: Story = { render: page(), globals: DESKTOP, play: playPage }
export const PhoneDaylight: Story = {
  render: page(),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playPage,
}
export const Laptop: Story = { render: page(), globals: LAPTOP, play: fits }
export const Tablet: Story = { render: page(), globals: TABLET, play: playPage }
export const Narrow: Story = { render: page(), globals: NARROW, play: fits }

/** Someone signed in is taken to the setting an answer names, and back to their songs. */
export const SignedIn: Story = {
  render: page(true),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'))
    await userEvent.click(main.getByText(LATE, { selector: 'summary' }))
    const answer = main.getByText(LATE, { selector: 'summary' }).closest('li') as HTMLElement
    await expect(within(answer).getByRole('link', { name: 'Open this setting' })).toHaveAttribute(
      'href',
      '/settings/display',
    )
    await expectOneAction(canvasElement, 'Open your library', '/library')
  },
}

export const WithContact: Story = {
  render: page(false, 'help@example.com'),
  globals: { ...PHONE },
  play: async ({ canvasElement }) => {
    const main = within(await within(canvasElement).findByRole('main'))
    await expect(main.getByRole('heading', { name: 'Still stuck?' })).toBeVisible()
    await expect(main.getByRole('link', { name: 'help@example.com' })).toHaveAttribute(
      'href',
      'mailto:help@example.com',
    )
    await noSidewaysScroll(canvasElement)
  },
}
