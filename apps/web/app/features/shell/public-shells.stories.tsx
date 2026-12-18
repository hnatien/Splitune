import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { contrastRatio, sameColour, tokenColour } from '@/ui/fixtures'
import { AppStory } from '../../../.storybook/app.tsx'
import { GRID } from '../marketing/page-kit'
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

// The public shells (27 §1): the marketing shell (the flat bar on the page's grid with the page
// you are on marked by an ink line and the way in as its one filled control, the phone menu,
// the footer's columns, signed in and out) and the bare shell of checkout and the system pages.
// Dark and Light at 1440, 768, 375.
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
        <p className={`${GRID} py-8`}>Page content</p>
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

/** The bar and the footer at `lg` and up; from `xl` the page links are centred in the bar. */
const playBar = async (canvasElement: HTMLElement, { centred = true } = {}) => {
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
  // The bar stays at the top of the window: one 52 px row of frosted glass on the page's grid,
  // so the wordmark shares the content's left edge. It draws its hairline and blurs the page
  // through it from the top of the page on.
  await expect(getComputedStyle(banner).position).toBe('sticky')
  const shell = banner.parentElement as HTMLElement
  await expect(
    banner.getBoundingClientRect().top - shell.getBoundingClientRect().top,
  ).toBeLessThanOrEqual(1)
  await expect(Math.round(banner.getBoundingClientRect().height)).toBe(53)
  await expect(getComputedStyle(banner).backdropFilter).toMatch(/blur\(/)
  await expect(
    sameColour(getComputedStyle(banner).borderBottomColor, tokenColour('--border', banner)),
  ).toBe(true)
  const row = (wayIn as HTMLElement).parentElement as HTMLElement
  const home = bar.getByRole('link', { name: 'Splitune home' })
  const content = canvas.getByText('Page content')
  await expect(
    Math.abs(
      home.getBoundingClientRect().left -
        (content.getBoundingClientRect().left +
          Number.parseFloat(getComputedStyle(content).paddingLeft)),
    ),
  ).toBeLessThanOrEqual(1)
  if (centred) {
    const middle = row.getBoundingClientRect().left + row.getBoundingClientRect().width / 2
    const links = canvas.getByRole('navigation', { name: 'Main' }).getBoundingClientRect()
    await expect(Math.abs(links.left + links.width / 2 - middle)).toBeLessThanOrEqual(1)
  }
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
 * At 1024, the narrowest width with the full bar, five centred links would reach under Sign in:
 * they stand in the row beside it instead, one run of links that ends at the way in, clear of
 * the wordmark, each link whole and none over another.
 */
export const MarketingLaptop: Story = {
  render: marketing(false),
  globals: LAPTOP,
  play: async ({ canvasElement }) => {
    await playBar(canvasElement, { centred: false })
    const bar = within(canvasElement).getByRole('banner')
    const nav = within(bar).getByRole('navigation', { name: 'Main' })
    const home = within(bar).getByRole('link', { name: 'Splitune home' }).getBoundingClientRect()
    const signIn = within(bar).getByRole('link', { name: 'Sign in' }).getBoundingClientRect()
    const wayIn = within(bar).getByRole('link', { name: 'Try an example song' })
    await expect(nav.getBoundingClientRect().left - home.right).toBeGreaterThanOrEqual(16)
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
    // No name in the bar breaks onto a second line.
    for (const link of within(nav).getAllByRole('link')) {
      await expect(link.getBoundingClientRect().height).toBeLessThanOrEqual(signIn.height)
    }
  },
}
/** At 1280 the links are centred again, and clear what is at the bar's ends. */
export const MarketingWide: Story = {
  render: marketing(false),
  globals: WIDE,
  play: async ({ canvasElement }) => {
    await playBar(canvasElement)
    const bar = within(canvasElement).getByRole('banner')
    const nav = within(bar).getByRole('navigation', { name: 'Main' }).getBoundingClientRect()
    const home = within(bar).getByRole('link', { name: 'Splitune home' }).getBoundingClientRect()
    const signIn = within(bar).getByRole('link', { name: 'Sign in' }).getBoundingClientRect()
    await expect(nav.left - home.right).toBeGreaterThanOrEqual(16)
    await expect(signIn.left - nav.right).toBeGreaterThanOrEqual(16)
  },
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

// Below 1024 px four links, Sign in and the way in no longer fit one row: the way in stays in the
// bar beside the wordmark and the rest is behind Menu, with the current page checked. The pinned
// bar stays one row.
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
