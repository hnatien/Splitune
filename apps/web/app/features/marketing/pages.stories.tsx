import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { sameColour, tokenColour } from '@/ui/fixtures'
import { appears } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { HowItWorks } from './how-it-works'
import { LegalPage, UnknownLegalPage } from './legal-page'
import {
  arrive,
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  expectReadableTab,
  expectSeamless,
  filledControls,
  loopsIn,
  NARROW,
  noSidewaysScroll,
  PHONE,
  STILL,
  TABLET,
  VIEWPORTS,
  wordsIn,
} from './story-checks'

// How it works and the legal pages (27 §3.2) in the marketing shell, in Dark and Light, at 1440,
// 768 and 375, moving and still; and a page that doesn't exist, which keeps the shell.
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

/**
 * The plate each step's figure stands on, in the steps' order: sand for the whole song, sky where
 * doubt is marked, teal for the guitar (26 §4.8).
 */
const PLATES = ['sand', 'sand', 'sky', 'teal'] as const

/** What the page says, whether or not it moves. */
const expectWords = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  // A two-sentence title in one ink over one sentence; neither animates in (one is the LCP).
  const title = await canvas.findByRole('heading', {
    level: 1,
    name: /^A song goes in\.\s*Your part comes out\.$/,
  })
  await expect(title).toBeVisible()
  await expect(getComputedStyle(title).animationName).toBe('none')
  await expect(title.querySelector('.text-faint-foreground')).toBeNull()
  const main = within(canvas.getByRole('main'))
  // The page stands on the theme's own ground, not the black stage.
  const ground = canvasElement.querySelector('.site') as HTMLElement
  await expect(
    sameColour(getComputedStyle(ground).backgroundColor, tokenColour('--background', ground)),
  ).toBe(true)
  // The sections below the title arrive as they are scrolled to (reveal.tsx).
  await arrive(canvasElement)
  // Four claims in order, then the questions and the close; the steps share one band on the
  // other grey, and the close is black.
  await expect(
    main.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
  ).toEqual([...CLAIMS, 'Common questions.', 'Your turn.'])
  await expect(
    [...canvasElement.querySelectorAll('main [data-ground]')].map((band) =>
      band.getAttribute('data-ground'),
    ),
  ).toEqual(['alt', 'base', 'ink'])
  // The title's picture stands on the teal plate; each step has its number in a ring over its
  // claim (read with it, as the step's name) and its figure on a plate of its own. What stands on
  // a plate is the app in Light, whatever the page's theme.
  const stages = [...canvasElement.querySelectorAll<HTMLElement>('main [data-slot=stage]')]
  await expect(stages.map((stage) => stage.getAttribute('data-plate'))).toEqual(['teal', ...PLATES])
  for (const stage of stages) await expect(stage).toHaveAttribute('data-appearance', 'light')
  for (const [i, claim] of CLAIMS.entries()) {
    const step = canvasElement.ownerDocument.getElementById(`how-step-${i + 1}`) as HTMLElement
    await expect(within(step).getByRole('heading', { level: 2 })).toHaveTextContent(claim)
    const number = step.querySelector('[data-slot=step-number]') as HTMLElement
    await expect(number).toHaveTextContent(String(i + 1))
    await expect(step).toHaveAccessibleName(`${i + 1} ${claim}`)
    await expect(step.querySelector('[data-slot=stage]')).toHaveAttribute('data-plate', PLATES[i])
  }
  // How far to trust what is written stands with the step that writes it. The marks of doubt are
  // told in words and drawn as shapes, never as colour alone.
  const written = within(canvasElement.ownerDocument.getElementById('how-step-3') as HTMLElement)
  await expect(
    written.getByRole('heading', { level: 3, name: "It shows you where it isn't sure." }),
  ).toBeVisible()
  for (const name of ['Sure.', 'Probably.', 'Unsure.']) {
    await expect(written.getByRole('heading', { level: 4, name })).toBeVisible()
  }
  // One picture for the title and one for each step, each with a text alternative. (The
  // transport's beat pulse is an image of its own, inside the controls.)
  const pictures = main
    .getAllByRole('img')
    .filter((image) => !image.closest('[data-slot=beat-pulse], [data-slot=speed-readout]'))
  await expect(pictures).toHaveLength(5)
  await expectReadableTab(canvasElement)
  await noSidewaysScroll(canvasElement)
}

/**
 * From 1280 px a rail beside the steps names them and marks the one being read; its mark slides
 * by transform. Under that the steps stand alone.
 */
const expectRail = async (canvasElement: HTMLElement) => {
  const main = within(within(canvasElement).getByRole('main'))
  const wide = canvasElement.ownerDocument.documentElement.clientWidth >= 1280
  const rail = main.queryByRole('navigation', { name: 'The four steps' })
  if (!wide) {
    await expect(rail).toBeNull()
    return
  }
  const links = within(rail as HTMLElement).getAllByRole('link')
  await expect(links.map((link) => link.getAttribute('href'))).toEqual(
    [1, 2, 3, 4].map((step) => `#how-step-${step}`),
  )
  const mark = (rail as HTMLElement).querySelector('span[aria-hidden]') as HTMLElement
  for (const property of getComputedStyle(mark).transitionProperty.split(', ')) {
    await expect(['translate', 'opacity']).toContain(property)
  }
  // Reading a step marks it, and only it.
  const third = canvasElement.ownerDocument.getElementById('how-step-3') as HTMLElement
  third.scrollIntoView({ block: 'start', behavior: 'instant' })
  await waitFor(() => expect(links[2]).toHaveAttribute('aria-current', 'location'))
  await expect(
    links.filter((link) => link.hasAttribute('aria-current')).map((link) => link.textContent),
  ).toEqual(['3Write the part'])
  // The title and its paragraph stand side by side on the column's edges.
  const title = main.getByRole('heading', { level: 1 })
  const lead = main.getByText(/^Splitune separates a recording/)
  await expect(lead.getBoundingClientRect().left).toBeGreaterThan(
    title.getBoundingClientRect().right - 1,
  )
}

const playHowItWorks: Play = async ({ canvasElement }) => {
  await expectWords(canvasElement)
  await expectRail(canvasElement)
  const canvas = within(canvasElement)
  const main = within(canvas.getByRole('main'))
  const [tape, ...stories] = loopsIn(canvasElement) as [HTMLElement, ...HTMLElement[]]
  await expect(stories).toHaveLength(3)
  const advancing = async (loop: HTMLElement) => {
    const [move] = loop.getAnimations({ subtree: true })
    const before = Number(move?.currentTime)
    await waitFor(() => expect(Number(move?.currentTime)).toBeGreaterThan(before))
  }
  // The title's tape goes round by itself while it is on screen, and waits while it is not.
  await expectSeamless(tape, { travels: true })
  await expect(tape).not.toHaveAttribute('data-done')
  tape.scrollIntoView({ block: 'center', behavior: 'instant' })
  await waitFor(() => expect(tape).toHaveAttribute('data-running', 'true'))
  await advancing(tape)
  // A step's story is told once: it runs to its finished picture and rests there, and Replay
  // tells it again from its start.
  for (const story of stories) {
    await expectSeamless(story)
    // It waits where its story begins (never on its finished picture, which is 0), and for a
    // beat after it comes on screen, so its stage has arrived before anything in it moves.
    const [first] = story.getAnimations({ subtree: true })
    const opening = Number(first?.currentTime)
    await expect(opening).toBeGreaterThan(0)
    story.scrollIntoView({ block: 'center', behavior: 'instant' })
    await waitFor(() => expect(story).toHaveAttribute('data-running', 'true'))
    await expect(Number(first?.currentTime)).toBe(opening)
    await waitFor(() => expect(story).toHaveAttribute('data-done', 'true'), { timeout: 10_000 })
    await expect(story).toHaveAttribute('data-running', 'false')
    for (const move of story.getAnimations({ subtree: true })) {
      await expect(Number(move.currentTime)).toBe(0)
    }
    await userEvent.click(within(story).getByRole('button', { name: 'Replay' }))
    await waitFor(() => expect(story).toHaveAttribute('data-running', 'true'))
    await expect(story).toHaveAttribute('data-done', 'false')
    await advancing(story)
  }
  await expect(tape).toHaveAttribute('data-running', 'false')
  // The page has one clock. Its Pause stands under the tape and in the practice controls, holds
  // every figure (WCAG 2.2.2) and is never the filled control; while it holds, nothing can be
  // replayed.
  const practise = within(main.getByRole('region', { name: 'The example song, playing' }))
  const pause = practise.getByRole('button', { name: 'Pause the preview' })
  await expect(pause).not.toHaveClass('bg-primary')
  await expect(main.getAllByRole('button', { name: 'Pause the preview' })).toHaveLength(2)
  await userEvent.click(pause)
  await expect(main.getAllByRole('button', { name: 'Play the preview' })).toHaveLength(2)
  await expect(main.queryAllByRole('button', { name: 'Replay' })).toHaveLength(0)
  for (const loop of [tape, ...stories]) {
    loop.scrollIntoView({ block: 'center', behavior: 'instant' })
    await expect(loop).toHaveAttribute('data-running', 'false')
  }
  // The last step is slowed to begin with, and the speed is the real control.
  await userEvent.click(practise.getByRole('button', { name: /^Slower by 5/ }))
  await expect(practise.getByRole('img', { name: /^Speed: 65/ })).toBeVisible()
  // No figure for accuracy is claimed here: the count of unsure notes is each song's own
  // (27 §5.3), so the page says what is marked and that the song tells you how often.
  await expect(main.getByText(/^No transcription is perfect/)).toBeVisible()
  await expect(main.queryByText(/1 in \d/)).toBeNull()
  // What a learner asks about the process, in Help's words, opening in place. The heading, the
  // questions and the way on share one leading edge.
  const asked = main.getByRole('region', { name: 'Common questions.' })
  const questions = within(asked)
  const question = questions.getByText('How long does an analysis take?')
  const edge = (element: Element) => Math.round(element.getBoundingClientRect().left)
  await expect(edge(questions.getByRole('heading', { level: 2 }))).toBe(
    edge(asked.querySelector('ul') as HTMLElement),
  )
  await expect(edge(questions.getByRole('link', { name: 'Read the help' }))).toBe(
    edge(asked.querySelector('ul') as HTMLElement),
  )
  const answer = question.closest('details') as HTMLDetailsElement
  await expect(answer.open).toBe(false)
  await userEvent.click(question)
  await expect(answer.open).toBe(true)
  // What happens to a song that is added, with where the Terms and Privacy say it.
  await expect(main.getByText(/^Songs you add stay private to your account/)).toBeVisible()
  for (const [name, href] of [
    ['Your songs, in the Terms', '/legal/terms#your-songs'],
    ['Privacy', '/legal/privacy'],
    ['See what works for your instrument', '/instruments'],
    ['See every test set', '/benchmarks'],
    ['Read the help', '/help'],
  ] as const) {
    await expect(main.getByRole('link', { name })).toHaveAttribute('href', href)
  }
  // The close offers the one action, over the small print about a visitor's songs.
  const close = within(main.getByRole('region', { name: 'Your turn.' }))
  await expect(close.getAllByRole('link').map((link) => link.textContent)).toEqual([
    'Try an example song',
    'Your songs, in the Terms',
    'Privacy',
  ])
  // One action, at the top and again at the close.
  const actions = await expectOneAction(canvasElement, 'Try an example song', '/start')
  await expect(actions).toHaveLength(2)
  // The page you are on is marked in the footer (and the bar, from `sm`).
  const here = within(canvas.getByRole('navigation', { name: 'Footer' })).getByRole('link', {
    name: 'How it works',
  })
  await expect(here).toHaveAttribute('aria-current', 'page')
}

/** Under reduced motion every figure stands on its finished picture, and nothing is replayed. */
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
  await expect(within(canvasElement).queryAllByRole('button', { name: 'Replay' })).toHaveLength(0)
  // Nothing waits to arrive, and the clock is paused: the tape and the loop offer Play.
  await expect(canvasElement.querySelectorAll('[data-reveal]')).toHaveLength(0)
  await expect(
    within(canvasElement).getAllByRole('button', { name: 'Play the preview' }),
  ).toHaveLength(2)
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
export const HowItWorksTabletDaylight: Story = {
  render: howItWorks,
  globals: { ...TABLET, ...DAYLIGHT },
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

const howItWorksSignedIn = () => (
  <AppStory path="/how-it-works">
    <MarketingShell signedIn>
      <HowItWorks signedIn />
    </MarketingShell>
  </AppStory>
)

/** A member is offered the library, at the top and at the close, and no guest pitch. */
const playHowSignedIn: Play = async ({ canvasElement }) => {
  const main = within(await within(canvasElement).findByRole('main'))
  // The action rises in under the title, and counts once it has arrived.
  const title = await main.findByRole('heading', { level: 1 })
  await Promise.all(
    (title.closest('section') as HTMLElement)
      .getAnimations({ subtree: true })
      .map((animation) =>
        animation.effect?.getTiming().iterations === Number.POSITIVE_INFINITY
          ? null
          : animation.finished,
      ),
  )
  await arrive(canvasElement)
  const actions = await expectOneAction(canvasElement, 'Open your library', '/library')
  await expect(actions).toHaveLength(2)
  await expect(main.queryByText(/no account needed/)).toBeNull()
  await expect(main.queryByRole('link', { name: 'Try an example song' })).toBeNull()
  await noSidewaysScroll(canvasElement)
}
export const HowItWorksSignedIn: Story = {
  render: howItWorksSignedIn,
  globals: DESKTOP,
  play: playHowSignedIn,
}
export const HowItWorksSignedInPhoneDaylight: Story = {
  render: howItWorksSignedIn,
  globals: { ...PHONE, ...DAYLIGHT },
  play: playHowSignedIn,
}
const legal = (page: 'terms' | 'privacy') => () => (
  <AppStory path={`/legal/${page}`}>
    <MarketingShell signedIn={false}>
      <LegalPage page={page} />
    </MarketingShell>
  </AppStory>
)

/**
 * A legal page is the public pages' column with nothing to sell: its title and date on the
 * leading edge, the sections in one reading column and, from 1024 px, a rail that names the
 * section being read. No band, no action, no close.
 */
const playLegal: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const main = within(await canvas.findByRole('main'))
  const title = main.getByRole('heading', { level: 1 })
  await expect(title).toHaveTextContent(/^(Terms|Privacy)\.$/)
  await expect(canvas.getByText(/^Last updated \d+ \w+ \d{4}$/)).toBeVisible()
  // Section heads are a step above the body, never the display size.
  const heads = main.getAllByRole('heading', { level: 2 })
  const article = main.getByRole('article')
  await expect(Number.parseFloat(getComputedStyle(heads[0] as HTMLElement).fontSize)).toBeLessThan(
    24,
  )
  // A line of the body holds about 75 characters at most, whatever the column's width.
  for (const body of article.querySelectorAll('p')) {
    await expect(body.getBoundingClientRect().width).toBeLessThanOrEqual(
      Number.parseFloat(getComputedStyle(body).fontSize) * 33,
    )
  }
  // Nothing is sold here: no band, no filled action, no close.
  const page = canvasElement.querySelector('main') as HTMLElement
  await expect(page.querySelector('[data-ground]')).toBeNull()
  await expect(filledControls(page)).toHaveLength(0)
  const left = (element: Element) => Math.round(element.getBoundingClientRect().left)
  const toc = main.queryByRole('navigation', { name: 'On this page' })
  if (canvasElement.ownerDocument.documentElement.clientWidth < 1024) {
    await expect(toc).toBeNull()
    await expect(left(article)).toBe(left(title))
  } else {
    // The rail stands on the title's edge and names every section, unnumbered, in order.
    const links = within(toc as HTMLElement).getAllByRole('link')
    await expect(left(toc as HTMLElement)).toBe(left(title))
    await expect(left(article)).toBeGreaterThan(
      Math.round((toc as HTMLElement).getBoundingClientRect().right),
    )
    await expect(links.map((link) => link.textContent)).toEqual(
      heads.map((head) => head.textContent),
    )
    // A section opened by its link lands level with the rail, clear of the bar, and is the one
    // the rail marks (not the one whose tail is still above it).
    const second = links[1] as HTMLElement
    const target = canvasElement.ownerDocument.getElementById(
      second.getAttribute('href')?.slice(1) ?? '',
    ) as HTMLElement
    target.scrollIntoView({ block: 'start', behavior: 'instant' })
    await waitFor(() => expect(second).toHaveAttribute('aria-current', 'location'))
    await expect(links.filter((link) => link.hasAttribute('aria-current'))).toHaveLength(1)
    await expect(Math.round(target.getBoundingClientRect().top)).toBe(
      Math.round((toc as HTMLElement).getBoundingClientRect().top),
    )
    // The page's foot marks the last section, which never reaches the band on its own.
    const last = links.at(-1) as HTMLElement
    canvasElement.ownerDocument
      .getElementById(last.getAttribute('href')?.slice(1) ?? '')
      ?.scrollIntoView({ block: 'start', behavior: 'instant' })
    await waitFor(() => expect(last).toHaveAttribute('aria-current', 'location'))
    await expect(links[0]).not.toHaveAttribute('aria-current')
  }
  await noSidewaysScroll(canvasElement)
}

/** Sign-up asks for a username and a password, so the policy names no email address. */
const playPrivacy: Play = async (context) => {
  await playLegal(context)
  const canvas = within(context.canvasElement)
  await expect(canvas.getByText(/^Your username, the songs you import/)).toBeVisible()
  await expect(canvas.queryByText(/email/i)).toBeNull()
}

export const Terms: Story = { render: legal('terms'), globals: DESKTOP, play: playLegal }
export const TermsDaylight: Story = {
  render: legal('terms'),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playLegal,
}
export const TermsTablet: Story = { render: legal('terms'), globals: TABLET, play: playLegal }
export const TermsPhone: Story = { render: legal('terms'), globals: PHONE, play: playLegal }
// At 320 px (WCAG 1.4.10) the mark, without its name, the way in and Menu share the bar's one
// row, inside the column's margins.
export const TermsNarrow: Story = {
  render: legal('terms'),
  globals: NARROW,
  play: async (context) => {
    await playLegal(context)
    const { canvasElement } = context
    // The bar; the page's own header (its title and date) is in main and is no landmark.
    const banner = canvasElement.querySelector('header') as HTMLElement
    const home = within(banner).getByRole('link', { name: 'Splitune home' })
    const way = within(banner).getByRole('link', { name: 'Try an example song' })
    const menu = within(banner).getByRole('button', { name: 'Menu' })
    await expect(home.querySelector('svg')).toBeVisible()
    await expect(within(home).getByText('splitune')).not.toBeVisible()
    await expect(way).toBeVisible()
    await expect(menu.getBoundingClientRect().top).toBeLessThan(way.getBoundingClientRect().bottom)
    await expect(Math.round(menu.getBoundingClientRect().right)).toBe(
      canvasElement.ownerDocument.documentElement.clientWidth -
        Math.round(home.getBoundingClientRect().left),
    )
    await noSidewaysScroll(canvasElement)
  },
}
export const Privacy: Story = { render: legal('privacy'), globals: DESKTOP, play: playPrivacy }
export const PrivacyDaylight: Story = {
  render: legal('privacy'),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playPrivacy,
}
export const PrivacyPhoneDaylight: Story = {
  render: legal('privacy'),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playPrivacy,
}

const missing = () => (
  <AppStory path="/legal/nope">
    <MarketingShell signedIn={false}>
      <UnknownLegalPage />
    </MarketingShell>
  </AppStory>
)

/** An unknown legal page is a 404 that keeps the navigation, with a way home for visitors. */
const playMissing: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await appears(
    await canvas.findByRole('heading', { level: 1, name: "We couldn't find that page." }),
  )
  await expect(canvas.getByRole('navigation', { name: 'Footer' })).toBeVisible()
  await expect(canvas.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute(
    'href',
    '/',
  )
  await expect(canvas.queryByRole('link', { name: 'Go to library' })).toBeNull()
  // It stands on the site's leading edge, under the wordmark, with nothing above its title.
  await expect(canvas.queryByText('404')).toBeNull()
  const left = (element: Element) => Math.round(element.getBoundingClientRect().left)
  await expect(left(canvas.getByRole('heading', { level: 1 }))).toBe(
    left(canvasElement.querySelector('header a') as HTMLElement),
  )
}

export const LegalNotFound: Story = { render: missing, globals: DESKTOP, play: playMissing }
export const LegalNotFoundPhone: Story = {
  render: missing,
  globals: { ...PHONE, ...DAYLIGHT },
  play: playMissing,
}
