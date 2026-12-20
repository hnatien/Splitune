import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { contrastRatio, sameColour, tokenColour } from '@/ui/fixtures'
import { AppStory } from '../../../.storybook/app.tsx'
import { SITE } from '../marketing/page-kit'
import {
  DAYLIGHT,
  DESKTOP,
  filledControls,
  LAPTOP,
  noSidewaysScroll,
  PHONE,
  TABLET,
  VIEWPORTS,
  WIDE,
} from '../marketing/story-checks'
import { BareShell } from './bare-shell'
import { MarketingShell } from './marketing-shell'

// The public shells (27 §1): the marketing shell and the bare shell of checkout and the system
// pages.
const meta = {
  title: 'Shell/Public',
  parameters: { layout: 'fullscreen', viewport: { options: VIEWPORTS } },
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story['play']>

/** A stand-in address (a reserved example domain), so the stories never show a real one. */
const ADDRESS = 'hello@example.com'

const marketing =
  (signedIn: boolean, path = '/pricing', contact: string | null = ADDRESS) =>
  () => (
    <AppStory path={path}>
      <MarketingShell signedIn={signedIn} contact={contact}>
        <p className={`${SITE} min-h-[200vh] py-8`}>Page content</p>
      </MarketingShell>
    </AppStory>
  )

/** The current page's 2 px ink line, at 3:1 or more against the bar. */
async function expectCurrent(link: HTMLElement) {
  await expect(link).toHaveAttribute('aria-current', 'page')
  const line = getComputedStyle(link, '::after')
  await expect(line.height).toBe('2px')
  const ink = tokenColour('--selected', link)
  await expect(sameColour(line.backgroundColor, ink)).toBe(true)
  await expect(contrastRatio(ink, tokenColour('--background', link))).toBeGreaterThanOrEqual(3)
}

/** The bar and the footer at `lg` and up: the page links stand beside the wordmark. */
const playBar = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement)
  const bar = within(await canvas.findByRole('banner'))
  const nav = within(bar.getByRole('navigation', { name: 'Main' }))
  await expectCurrent(nav.getByRole('link', { name: 'Pricing' }))
  await expect(nav.getByRole('link', { name: 'How it works' })).not.toHaveAttribute('aria-current')
  // The public pages, in reading order.
  await expect(nav.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
    '/how-it-works',
    '/instruments',
    '/benchmarks',
    '/pricing',
    '/help',
  ])
  await expect(bar.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/auth/sign-in')
  // The bar's one filled control is the way in, the example song.
  const banner = canvas.getByRole('banner')
  const [wayIn, ...others] = filledControls(banner)
  await expect(others).toHaveLength(0)
  await expect(wayIn).toHaveAccessibleName('Try an example song')
  await expect(wayIn).toHaveAttribute('href', '/start')
  // The bar stays at the top of the window, on the site's column so the wordmark shares the
  // content's leading edge.
  await expect(getComputedStyle(banner).position).toBe('sticky')
  const shell = banner.parentElement as HTMLElement
  await expect(
    banner.getBoundingClientRect().top - shell.getBoundingClientRect().top,
  ).toBeLessThanOrEqual(1)
  await expect(Math.round(banner.getBoundingClientRect().height)).toBe(64)
  const home = bar.getByRole('link', { name: 'Splitune home' })
  const content = canvas.getByText('Page content')
  await expect(
    Math.abs(
      home.getBoundingClientRect().left -
        (content.getBoundingClientRect().left +
          Number.parseFloat(getComputedStyle(content).paddingLeft)),
    ),
  ).toBeLessThanOrEqual(1)
  const links = canvas.getByRole('navigation', { name: 'Main' }).getBoundingClientRect()
  await expect(links.left - home.getBoundingClientRect().right).toBeGreaterThanOrEqual(16)
  await expect(
    bar.getByRole('link', { name: 'Sign in' }).getBoundingClientRect().left - links.right,
  ).toBeGreaterThanOrEqual(16)
  // At the top of the page the bar is clear over the page's ground; once the page moves it takes
  // its frosted surface and its hairline, by opacity alone.
  // The blur is the banner's own: it names a view transition, and nothing inside such an element
  // can blur the page behind it.
  const surface = banner.querySelector('[data-slot=bar-surface]') as HTMLElement
  await expect(getComputedStyle(banner).backdropFilter).toMatch(/blur\(/)
  await expect(getComputedStyle(banner).viewTransitionName).toBe('app-header')
  await expect(getComputedStyle(surface).backdropFilter).toBe('none')
  await expect(getComputedStyle(surface).transitionProperty).toBe('opacity')
  await expect(
    sameColour(getComputedStyle(surface).borderBottomColor, tokenColour('--border', banner)),
  ).toBe(true)
  await expect(getComputedStyle(surface).opacity).toBe('0')
  const view = canvasElement.ownerDocument.defaultView as Window
  view.scrollTo(0, 400)
  await waitFor(() => expect(banner).toHaveAttribute('data-moved'))
  await waitFor(() => expect(getComputedStyle(surface).opacity).toBe('1'))
  view.scrollTo(0, 0)
  await waitFor(() => expect(banner).not.toHaveAttribute('data-moved'))
  await expect(canvas.queryByRole('button', { name: 'Menu' })).toBeNull()
  await expectFooter(canvasElement)
  await noSidewaysScroll(canvasElement)
}
const playDesktop: Play = ({ canvasElement }) => playBar(canvasElement)

/** The footer is the site's directory: every public page, the way to write to us, the account
 * and the legal pages, with the page you are on marked. */
async function expectFooter(canvasElement: HTMLElement) {
  const footer = within(within(canvasElement).getByRole('navigation', { name: 'Footer' }))
  await expectCurrent(footer.getByRole('link', { name: 'Pricing' }))
  await expect(
    footer.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
  ).toEqual(['Product', 'Support', 'Account', 'Legal'])
  await expect(footer.getByRole('link', { name: 'Instruments' })).toHaveAttribute(
    'href',
    '/instruments',
  )
  await expect(footer.getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help')
  await expect(footer.getByRole('link', { name: 'Contact' })).toHaveAttribute(
    'href',
    `mailto:${ADDRESS}`,
  )
}

export const MarketingDesktop: Story = {
  render: marketing(false),
  globals: DESKTOP,
  play: playDesktop,
}
export const MarketingDesktopDaylight: Story = {
  render: marketing(false),
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playDesktop,
}
/** Until an address is named the footer offers no Contact link, rather than a guessed one. */
export const MarketingWithoutContact: Story = {
  render: marketing(false, '/pricing', null),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const footer = within(await within(canvasElement).findByRole('navigation', { name: 'Footer' }))
    await expect(footer.getByRole('link', { name: 'Help' })).toBeVisible()
    await expect(footer.queryByRole('link', { name: 'Contact' })).toBeNull()
  },
}
export const MarketingWithoutContactDaylight: Story = {
  ...MarketingWithoutContact,
  globals: { ...DESKTOP, ...DAYLIGHT },
}
/**
 * At 1024, the narrowest width with the full bar, the bar is one run: the wordmark, the five
 * links, Sign in and the way in, each whole, on one line and none over another.
 */
export const MarketingLaptop: Story = {
  render: marketing(false),
  globals: LAPTOP,
  play: async ({ canvasElement }) => {
    await playBar(canvasElement)
    const bar = within(canvasElement).getByRole('banner')
    const nav = within(bar).getByRole('navigation', { name: 'Main' })
    const home = within(bar).getByRole('link', { name: 'Splitune home' }).getBoundingClientRect()
    const signIn = within(bar).getByRole('link', { name: 'Sign in' }).getBoundingClientRect()
    const wayIn = within(bar).getByRole('link', { name: 'Try an example song' })
    const run = [
      ...within(nav)
        .getAllByRole('link')
        .map((link) => link.getBoundingClientRect()),
      signIn,
      wayIn.getBoundingClientRect(),
    ]
    for (const [i, box] of run.entries()) {
      const next = run[i + 1]
      if (next) await expect(next.left).toBeGreaterThanOrEqual(box.right)
      await expect(Math.abs(box.top + box.height / 2 - (home.top + home.height / 2))).toBeLessThan(
        2,
      )
    }
    for (const link of within(nav).getAllByRole('link')) {
      await expect(link.getBoundingClientRect().height).toBeLessThanOrEqual(signIn.height)
    }
  },
}
export const MarketingLaptopDaylight: Story = {
  ...MarketingLaptop,
  globals: { ...LAPTOP, ...DAYLIGHT },
}
export const MarketingWide: Story = {
  render: marketing(false),
  globals: WIDE,
  play: ({ canvasElement }) => playBar(canvasElement),
}
export const MarketingSignedIn: Story = {
  render: marketing(true, '/how-it-works'),
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const bar = within(await within(canvasElement).findByRole('banner'))
    await expect(bar.getByRole('link', { name: 'Library' })).toHaveAttribute('href', '/library')
    await expect(filledControls(canvasElement.querySelector('header') as HTMLElement)).toHaveLength(
      1,
    )
    await expect(bar.queryByRole('link', { name: 'Sign in' })).toBeNull()
    await expectCurrent(bar.getByRole('link', { name: 'How it works' }))
  },
}

// Below 1024 px five links, Sign in and the way in no longer fit one row, so all but the way in
// go behind Menu.
const playPhoneMenu: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  const banner = await canvas.findByRole('banner')
  await expect(banner.getBoundingClientRect().height).toBeLessThan(80)
  await expect(getComputedStyle(banner).position).toBe('sticky')
  await expect(within(banner).getByRole('link', { name: 'Try an example song' })).toBeVisible()
  await userEvent.click(within(banner).getByRole('button', { name: 'Menu' }))
  const menu = within(await within(document.body).findByRole('menu'))
  await expect(menu.getByRole('menuitem', { name: 'How it works' })).toHaveAttribute(
    'href',
    '/how-it-works',
  )
  await expect(menu.getByRole('menuitem', { name: 'Instruments' })).toHaveAttribute(
    'href',
    '/instruments',
  )
  await expect(menu.getByRole('menuitem', { name: 'Help' })).toHaveAttribute('href', '/help')
  const pricing = menu.getByRole('menuitem', { name: 'Pricing' })
  await expect(pricing).toHaveAttribute('href', '/pricing')
  await expect(pricing).toHaveAttribute('aria-current', 'page')
  await expect(pricing.querySelector('svg')).not.toBeNull()
  await expect(menu.getByRole('menuitem', { name: 'Sign in' })).toHaveAttribute(
    'href',
    '/auth/sign-in',
  )
  await expect(menu.queryByRole('menuitem', { name: 'Try an example song' })).toBeNull()
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(within(document.body).queryByRole('menu')).toBeNull())
  await expectFooter(canvasElement)
  await noSidewaysScroll(canvasElement)
}
export const MarketingTablet: Story = {
  render: marketing(false),
  globals: TABLET,
  play: playPhoneMenu,
}
export const MarketingTabletDaylight: Story = {
  render: marketing(false),
  globals: { ...TABLET, ...DAYLIGHT },
  play: playPhoneMenu,
}
export const MarketingPhoneMenuOpen: Story = {
  render: marketing(false),
  play: playPhoneMenu,
  globals: PHONE,
}
export const MarketingPhoneMenuOpenDaylight: Story = {
  render: marketing(false),
  play: playPhoneMenu,
  globals: { ...PHONE, ...DAYLIGHT },
}
export const MarketingPhoneSignedIn: Story = {
  render: marketing(true),
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const banner = await within(canvasElement).findByRole('banner')
    await expect(within(banner).getByRole('link', { name: 'Library' })).toBeVisible()
    await noSidewaysScroll(canvasElement)
  },
}

const bare = () => (
  <AppStory path="/account-deleted">
    <BareShell>
      <h1 className="pt-16 text-display">Page</h1>
    </BareShell>
  </AppStory>
)

const playBare: Play = async ({ canvasElement }) => {
  const canvas = within(canvasElement)
  await expect(await canvas.findByRole('link', { name: 'Splitune home' })).toHaveAttribute(
    'href',
    '/',
  )
  // One column of at most 480 px.
  const main = canvas.getByRole('main')
  await expect(main.getBoundingClientRect().width).toBeLessThanOrEqual(480)
  await expect(canvas.getByRole('link', { name: 'Skip to content' })).toBeInTheDocument()
  await noSidewaysScroll(canvasElement)
}
export const Bare: Story = { render: bare, globals: DESKTOP, play: playBare }
export const BareDaylight: Story = {
  render: bare,
  globals: { ...DESKTOP, ...DAYLIGHT },
  play: playBare,
}
export const BarePhone: Story = { render: bare, globals: PHONE, play: playBare }
