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
  expectReadablePictures,
  noSidewaysScroll,
  PHONE,
  TABLET,
  VIEWPORTS,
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

const playHowItWorks: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(
    await canvas.findByRole('heading', { level: 1, name: /^How it works\. Four steps/ }),
  ).toBeVisible()
  const main = within(canvas.getByRole('main'))
  await expect(main.getAllByRole('heading', { level: 2 })).toHaveLength(5)
  const steps = within(canvas.getByRole('navigation', { name: 'Steps' })).getAllByRole('link')
  await expect(steps).toHaveLength(4)
  await expect(steps[1]).toHaveAccessibleName('Isolate')
  await expect(steps[1]).toHaveAttribute('href', '#how-step-2')
  await expect(canvasElement.querySelector('#how-step-2 h2')).toHaveTextContent(
    'We isolate your part',
  )
  // Every picture is one image with a text alternative.
  await expect(canvas.getAllByRole('img')).toHaveLength(4)
  await expect(canvas.getByRole('img', { name: /guitar marked as your part/ })).toBeInTheDocument()
  // A playhead crosses the pictures on one clock; each has the pause beside it, and pausing one
  // pauses them all (WCAG 2.2.2).
  const pauses = main.getAllByRole('button', { name: 'Pause the preview' })
  await expect(pauses).toHaveLength(4)
  await userEvent.click(pauses[2] as HTMLElement)
  await expect(main.queryByRole('button', { name: 'Pause the preview' })).toBeNull()
  await expect(main.getAllByRole('button', { name: 'Play the preview' })).toHaveLength(4)
  // Uncertainty in frequencies, never a percentage (27 §5.3).
  await expect(canvas.getByText(/about 1 in 8 is marked unsure/)).toBeVisible()
  await expectOneAction(canvasElement, 'Try an example song', '/start')
  // The page you are on is marked in the footer (and the bar, from `sm`).
  const here = within(canvas.getByRole('navigation', { name: 'Footer' })).getByRole('link', {
    name: 'How it works',
  })
  await expect(here).toHaveAttribute('aria-current', 'page')
  await expectReadablePictures(canvasElement)
  await noSidewaysScroll(canvasElement)
}

/** Reading a step draws the ink edge round its name in the step links (and marks it current). The
 * links stay under the bar, uncovered and in view, and a step reached by its link starts below
 * the bar (and, where the links are a row above the steps, below them too). */
const playCurrentStep: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const steps = await canvas.findByRole('navigation', { name: 'Steps' })
  const nav = within(steps)
  const step = canvasElement.ownerDocument.getElementById('how-step-3') as HTMLElement
  step.scrollIntoView({ block: 'start' })
  await waitFor(() =>
    expect(nav.getByRole('link', { name: 'Transcribe' })).toHaveAttribute('aria-current', 'step'),
  )
  const transcribe = nav.getByRole('link', { name: 'Transcribe' })
  const isolate = nav.getByRole('link', { name: 'Isolate' })
  await expect(isolate).not.toHaveAttribute('aria-current')
  await expect(steps.querySelectorAll('[aria-current=step]')).toHaveLength(1)
  // The mark is a shape, not a colour: the current step has the 1.5 px ink edge, the others none.
  await waitFor(() =>
    expect(getComputedStyle(transcribe).boxShadow).not.toBe(getComputedStyle(isolate).boxShadow),
  )
  const bar = (canvasElement.querySelector('header') as HTMLElement).getBoundingClientRect()
  const held = steps.getBoundingClientRect()
  await expect(held.top).toBeGreaterThanOrEqual(bar.bottom - 1)
  await expect(held.top).toBeLessThanOrEqual(bar.bottom + 48)
  // Where the links are one row scrolling sideways, the row brings the marked step into view.
  await waitFor(() => {
    const mark = transcribe.getBoundingClientRect()
    expect(mark.left).toBeGreaterThanOrEqual(0)
    expect(mark.right).toBeLessThanOrEqual(window.innerWidth)
    expect(mark.bottom).toBeLessThanOrEqual(window.innerHeight)
  })
  const heading = (step.querySelector('h2') as HTMLElement).getBoundingClientRect()
  await expect(heading.top).toBeGreaterThanOrEqual(bar.bottom)
  if (held.right > heading.left) await expect(heading.top).toBeGreaterThanOrEqual(held.bottom)
  // A jump back above the first step leaves no step marked.
  window.scrollTo(0, 0)
  await waitFor(() => expect(steps.querySelectorAll('[aria-current=step]')).toHaveLength(0))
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
export const HowItWorksCurrentStep: Story = {
  render: howItWorks,
  globals: DESKTOP,
  play: playCurrentStep,
}
export const HowItWorksCurrentStepDaylight: Story = {
  render: howItWorks,
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playCurrentStep,
}
export const HowItWorksCurrentStepPhone: Story = {
  render: howItWorks,
  globals: PHONE,
  play: playCurrentStep,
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
