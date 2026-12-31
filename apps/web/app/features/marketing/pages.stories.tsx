import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
import { appears } from '@/ui/story-kit'
import { AppStory } from '../../../.storybook/app.tsx'
import { MarketingShell } from '../shell/marketing-shell'
import { LegalPage, UnknownLegalPage } from './legal-page'
import { Placeholder } from './placeholder'
import {
  DAYLIGHT,
  DESKTOP,
  expectOneAction,
  filledControls,
  fits,
  NARROW,
  noSidewaysScroll,
  PHONE,
  TABLET,
  VIEWPORTS,
} from './story-checks'

// The public pages beside Home (27 §3.2) in the marketing shell: a page still to be written, and
// the legal pages, Dark at 1440, Light at 375, and that they fit at 768 and 320.
const meta = {
  title: 'Screens/Marketing/Pages',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

const placeholder =
  (signedIn = false) =>
  () => (
    <AppStory path="/pricing">
      <MarketingShell signedIn={signedIn}>
        <Placeholder
          title="Pricing"
          body="This page will compare Free, Plus and Ultra line by line."
          plate="pink"
          signedIn={signedIn}
        />
      </MarketingShell>
    </AppStory>
  )

/** A page still to be written: its name, one sentence and one button, and nothing that moves. */
const playPlaceholder: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await canvas.findByRole('heading', { level: 1, name: 'Pricing' })
  await expect(canvas.getByText(/^This page will compare/)).toBeVisible()
  await expect(await expectOneAction(canvasElement, 'Try an example song', '/start')).toHaveLength(
    1,
  )
  await expect(within(canvas.getByRole('main')).getAllByRole('link')).toHaveLength(1)
  await noSidewaysScroll(canvasElement)
}
export const ToBeWritten: Story = {
  render: placeholder(),
  globals: DESKTOP,
  play: playPlaceholder,
}
export const ToBeWrittenPhoneDaylight: Story = {
  render: placeholder(),
  globals: { ...PHONE, ...DAYLIGHT },
  play: playPlaceholder,
}
export const ToBeWrittenSignedIn: Story = {
  render: placeholder(true),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('heading', { level: 1 })
    await expectOneAction(canvasElement, 'Open your library', '/library')
  },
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
  await expect(title).toHaveTextContent(/^(Terms|Privacy)$/)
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
export const TermsTablet: Story = { render: legal('terms'), globals: TABLET, play: fits }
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
