import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { NotFoundMessage } from '../system/error-page'
import { HowItWorks } from './how-it-works'
import { LegalPage } from './legal-page'
import {
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  expectReadableTab,
  expectSeamless,
  loopsIn,
  noSidewaysScroll,
  PHONE,
  STILL,
  TABLET,
  VIEWPORTS,
  wordsIn,
} from './story-checks'

// How it works and the legal pages (27 §3.2) in the marketing shell, in Dark and Light, at 1440,
// 768 and 375; and a page that doesn't exist, which keeps the shell.
const meta = {
  title: 'Screens/Marketing',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const howItWorks = () => (
  <AppStory path="/how-it-works">
    <MarketingShell signedIn={false}>
      <HowItWorks />
    </MarketingShell>
  </AppStory>
)

const CLAIMS = [
  'Bring the song you want to play.',
  'Every instrument gets its own track.',
  'Your part is written out for you.',
  'Practise the hard bars, slowly.',
]

/** What the page says, whether or not it moves. */
const expectWords = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  await expect(
    await canvas.findByRole('heading', {
      level: 1,
      name: /^A song goes in\.\s*Your part comes out\.$/,
    }),
  ).toBeVisible()
  const main = within(canvas.getByRole('main'))
  // Four claims in order, each with how it does it in the same heading, the doubts before the
  // last and the close after it.
  const opening = (heading: HTMLElement) => heading.querySelector('span')?.textContent
  await expect(main.getAllByRole('heading', { level: 2 }).map(opening)).toEqual([
    ...CLAIMS.slice(0, 3),
    "It shows you where it isn't sure.",
    CLAIMS[3],
    'Your turn.',
  ])
  for (const [i, claim] of CLAIMS.entries()) {
    const step = canvasElement.ownerDocument.getElementById(`how-step-${i + 1}`) as HTMLElement
    const heading = within(step).getByRole('heading', { level: 2 })
    await expect(opening(heading)).toBe(claim)
    // Its number stands over it, out of the heading's name.
    await expect(within(step).getByText(`0${i + 1}`)).toHaveAttribute('aria-hidden')
  }
  // The marks of doubt are told in words and drawn as shapes, never as colour alone.
  for (const name of ['Sure.', 'Probably.', 'Unsure.']) {
    await expect(main.getByText(name, { exact: true })).toBeVisible()
  }
  // One picture for the title and one for each step, each with a text alternative. (The
  // transport's beat pulse is an image of its own, inside the controls.)
  const pictures = main
    .getAllByRole('img')
    .filter((image) => !image.closest('[data-slot=beat-pulse]'))
  await expect(pictures).toHaveLength(5)
  await expectReadableTab(canvasElement)
  await noSidewaysScroll(canvasElement)
}

const playHowItWorks: Play = async ({ canvasElement }) => {
  await expectWords(canvasElement)
  const canvas = within(canvasElement)
  const main = within(canvas.getByRole('main'))
  // The words are all there at once: nothing waits for the scroll, and nothing follows it.
  await expect(canvasElement.querySelector('main [data-reveal]')).toBeNull()
  const loops = loopsIn(canvasElement)
  await expect(loops).toHaveLength(4)
  for (const [i, loop] of loops.entries()) {
    await expectSeamless(loop, { travels: i === 0 })
    // It plays by itself while it is on screen, and waits while it is not.
    loop.scrollIntoView({ block: 'center', behavior: 'instant' })
    await waitFor(() => expect(loop).toHaveAttribute('data-running', 'true'))
    const [move] = loop.getAnimations({ subtree: true })
    const before = Number(move?.currentTime)
    await waitFor(() => expect(Number(move?.currentTime)).toBeGreaterThan(before))
  }
  await expect(loops[0]).toHaveAttribute('data-running', 'false')
  // The figures have no controls. The practice controls' Pause holds the page's one clock, and the
  // loops with it (WCAG 2.2.2), and is never the filled control.
  for (const loop of loops) await expect(within(loop).queryAllByRole('button')).toHaveLength(0)
  const practise = within(main.getByRole('region', { name: 'The example song, playing' }))
  const pause = practise.getByRole('button', { name: 'Pause the preview' })
  await expect(pause).not.toHaveClass('bg-primary')
  await userEvent.click(pause)
  await expect(practise.getByRole('button', { name: 'Play the preview' })).toBeVisible()
  for (const loop of loops) {
    loop.scrollIntoView({ block: 'center', behavior: 'instant' })
    await expect(loop).toHaveAttribute('data-running', 'false')
  }
  // The last step is slowed to begin with, and the speed is the real control.
  await userEvent.click(practise.getByRole('button', { name: /^Slower by 5/ }))
  await expect(practise.getByRole('button', { name: /^Speed: 65/ })).toBeVisible()
  // No figure for accuracy is claimed here: the count of unsure notes is each song's own
  // (27 §5.3), so the page says what is marked and that the song tells you how often.
  await expect(main.getByText(/^No transcription is perfect/)).toBeVisible()
  await expect(main.queryByText(/1 in \d/)).toBeNull()
  // What happens to a song that is added, with where the Terms and Privacy say it.
  await expect(main.getByText(/^Songs you add stay private to your account/)).toBeVisible()
  for (const [name, href] of [
    ['Your songs, in the Terms', '/legal/terms#your-songs'],
    ['Privacy', '/legal/privacy'],
    ['See what works for your instrument', '/instruments'],
    ['See every test set', '/benchmarks'],
    ['See pricing', '/pricing'],
  ] as const) {
    await expect(main.getByRole('link', { name })).toHaveAttribute('href', href)
  }
  await expectOneAction(canvasElement, 'Try an example song', '/start')
  // The page you are on is marked in the footer (and the bar, from `sm`).
  const here = within(canvas.getByRole('navigation', { name: 'Footer' })).getByRole('link', {
    name: 'How it works',
  })
  await expect(here).toHaveAttribute('aria-current', 'page')
}

/** Under reduced motion every figure stands on its finished picture. */
const playStill: Play = async ({ canvasElement }) => {
  await expectWords(canvasElement)
  const loops = loopsIn(canvasElement)
  await expect(loops).toHaveLength(4)
  for (const [i, words] of [
    'Your part, written out',
    'Riff in A minor',
    'Your guitar, alone',
    'The tab you play',
  ].entries()) {
    const loop = loops[i] as HTMLElement
    loop.scrollIntoView({ block: 'center', behavior: 'instant' })
    await expect(wordsIn(loop, words)).toBe(true)
    await expect(loop).toHaveAttribute('data-running', 'false')
    const moving = loop
      .getAnimations({ subtree: true })
      .filter((animation) => animation.playState === 'running')
    await expect(moving).toHaveLength(0)
  }
}

export const HowItWorksPage: Story = { render: howItWorks, globals: DESKTOP, play: playHowItWorks }
export const HowItWorksDaylight: Story = {
  render: howItWorks,
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playHowItWorks,
}
export const HowItWorksTablet: Story = {
  render: howItWorks,
  globals: TABLET,
  play: playHowItWorks,
}
export const HowItWorksPhone: Story = { render: howItWorks, globals: PHONE, play: playHowItWorks }
export const HowItWorksPhoneDaylight: Story = {
  render: howItWorks,
  globals: { ...PHONE, ...DAYLIGHT },
  play: playHowItWorks,
}
export const HowItWorksStill: Story = {
  render: howItWorks,
  globals: { ...DESKTOP, ...STILL },
  play: playStill,
}
export const HowItWorksStillPhone: Story = {
  render: howItWorks,
  globals: { ...PHONE, ...DAYLIGHT, ...STILL },
  play: playStill,
}
const legal = (page: 'terms' | 'privacy') => () => (
  <AppStory path={`/legal/${page}`}>
    <MarketingShell signedIn={false}>
      <LegalPage page={page} />
    </MarketingShell>
  </AppStory>
)

const playLegal: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const toc = within(await canvas.findByRole('navigation', { name: 'On this page' }))
  await expect(canvas.getByText(/^Last updated \d+ \w+ \d{4}$/)).toBeVisible()
  // Section heads are a step above the body, never the display size.
  const head = canvasElement.querySelector('article h2') as HTMLElement
  await expect(Number.parseFloat(getComputedStyle(head).fontSize)).toBeLessThan(24)
  // Reading a section marks it in the contents (scrolled to, as its link would).
  const last = toc.getAllByRole('link').at(-1) as HTMLElement
  const id = last.getAttribute('href')?.slice(1) ?? ''
  canvasElement.ownerDocument.getElementById(id)?.scrollIntoView({ block: 'start' })
  await waitFor(() => expect(last).toHaveAttribute('aria-current', 'location'))
  await expect(toc.getAllByRole('link')[0]).not.toHaveAttribute('aria-current')
  await noSidewaysScroll(canvasElement)
}

export const Terms: Story = { render: legal('terms'), globals: DESKTOP, play: playLegal }
export const Privacy: Story = {
  render: legal('privacy'),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    // Sign-up asks for a username and a password, so the policy names no email address.
    await expect(
      await within(canvasElement).findByText(/^Your username, the songs you import/),
    ).toBeVisible()
    await expect(within(canvasElement).queryByText(/email/i)).toBeNull()
  },
}
export const PrivacyDaylight: Story = {
  render: legal('privacy'),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playLegal,
}
export const TermsPhone: Story = { render: legal('terms'), globals: PHONE, play: playLegal }

const missing = () => (
  <AppStory path="/legal/nope">
    <MarketingShell signedIn={false}>
      <div className="mx-auto w-full max-w-bare px-4">
        <NotFoundMessage />
      </div>
    </MarketingShell>
  </AppStory>
)

/** An unknown legal page is a 404 that keeps the navigation, with a way home for visitors. */
const playMissing: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(
    await canvas.findByRole('heading', { level: 1, name: "We couldn't find that page." }),
  ).toBeVisible()
  await expect(canvas.getByRole('navigation', { name: 'Footer' })).toBeVisible()
  await expect(canvas.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute(
    'href',
    '/',
  )
  await expect(canvas.queryByRole('link', { name: 'Go to library' })).toBeNull()
}

export const LegalNotFound: Story = { render: missing, globals: DESKTOP, play: playMissing }
export const LegalNotFoundPhone: Story = {
  render: missing,
  globals: { ...PHONE, ...DAYLIGHT },
  play: playMissing,
}
