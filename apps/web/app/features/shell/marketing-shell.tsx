import { Link, useRouterState } from '@tanstack/react-router'
import { CheckIcon, MenuIcon } from 'lucide-react'
import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { CONTACT_EMAIL } from '@/lib/contact'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { BrandMark, Wordmark } from '@/ui/brand'
import { Button, buttonVariants } from '@/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu'
import { SITE } from '../marketing/site'
import { ExampleLink } from '../onboarding/example-link'
import { SystemBanners } from '../system/system-banners'
import { SkipLink } from './skip-link'

// Marketing shell (27 §1): one bar on the site's column, so the wordmark, a page's title and its
// pictures share a leading edge. At the top of a page the bar is clear over the page's ground;
// once the page moves it takes the ground at 80 % with the page blurred through it and a hairline
// under it (only that surface's opacity changes). The pages stand beside the wordmark as muted
// links; the page you are on reads in ink with a 2 px ink line under its name (aria-current), in
// the bar and the footer alike. The bar's far end is the way in: Sign in, quiet, then the example
// song (or Library when signed in) as the bar's one filled control. Below `lg` the way in stays
// beside the wordmark and the rest sits behind Menu, so the bar is one row. The system banners
// sit under the bar, and the footer closes the page as the site's directory.

/** The current page's name gets a 2 px ink line under it; the others are muted until hovered. */
const NAV_LINK = cn(
  buttonVariants({ variant: 'quiet', size: 'sm' }),
  'relative text-label after:absolute after:inset-x-3.5 after:bottom-0.5 after:h-0.5 after:rounded-full aria-[current=page]:text-foreground aria-[current=page]:after:bg-selected',
)

const FOOTER_LINK =
  'relative inline-flex min-h-target-min items-center py-1.5 text-body text-muted-foreground transition-colors duration-(--duration-fast) after:absolute after:inset-x-0 after:bottom-0.5 after:h-0.5 after:rounded-full hover:text-foreground aria-[current=page]:text-foreground aria-[current=page]:after:bg-selected'

/** The public pages in the bar and the phone menu, in reading order. */
const PAGES = [
  { to: '/how-it-works', label: () => m['nav.how_it_works']() },
  { to: '/instruments', label: () => m['nav.instruments']() },
  { to: '/accuracy', label: () => m['nav.accuracy']() },
  { to: '/pricing', label: () => m['nav.pricing']() },
  { to: '/help', label: () => m['nav.help']() },
] as const

export function MarketingShell({
  signedIn,
  contact = CONTACT_EMAIL,
  children,
}: {
  signedIn: boolean
  /** The address the footer's Contact link writes to; without one the link is left out. */
  contact?: string | null
  children: React.ReactNode
}) {
  const top = useRef<HTMLDivElement>(null)
  const [moved, setMoved] = useState(false)
  useEffect(() => {
    const mark = top.current
    if (!mark || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setMoved(!entry?.isIntersecting))
    observer.observe(mark)
    return () => observer.disconnect()
  }, [])
  return (
    <div data-density="browse" className="relative flex min-h-dvh flex-col">
      <SkipLink />
      <div ref={top} aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-2" />
      {/* The blur is the header's own: a named view transition is a backdrop root, so a blur on
          anything inside it would see nothing of the page. Named only where view-transition-class
          exists: Chromium 111 aborts the transition over a named header (26 §10). */}
      <header
        data-moved={moved || undefined}
        className="group/bar sticky top-0 z-(--z-sticky) text-foreground backdrop-blur-xl backdrop-saturate-180 supports-[view-transition-class:none]:[view-transition-name:app-header]"
      >
        <div
          aria-hidden
          data-slot="bar-surface"
          className="absolute inset-0 -z-10 border-b border-border bg-background/80 opacity-0 transition-opacity duration-(--duration-base) ease-standard group-data-moved/bar:opacity-100"
        />
        <div className={cn(SITE, 'flex min-h-16 items-center gap-1')}>
          <Link
            to="/"
            aria-label={m['nav.home']()}
            className="inline-flex min-h-target items-center rounded-media max-lg:mr-auto"
          >
            {/* Below 352 px the mark stands alone, so the row still fits at 320 px (WCAG 1.4.10). */}
            <BrandMark className="min-[22rem]:hidden" />
            <Wordmark className="max-[22rem]:hidden" />
          </Link>
          <nav
            aria-label={m['nav.main']()}
            className="mr-auto ml-6 flex items-center gap-0.5 max-lg:hidden xl:ml-10"
          >
            {PAGES.map((page) => (
              <Link key={page.to} to={page.to} className={NAV_LINK}>
                {page.label()}
              </Link>
            ))}
          </nav>
          {!signedIn && (
            <Link to="/auth/sign-in" className={cn(NAV_LINK, 'max-lg:hidden')}>
              {m['nav.sign_in']()}
            </Link>
          )}
          <WayIn signedIn={signedIn} />
          <PhoneMenu signedIn={signedIn} />
        </div>
      </header>
      <SystemBanners />
      <main id="main" tabIndex={-1} className="flex-1">
        {children}
      </main>
      <SiteFooter signedIn={signedIn} contact={contact} black />
    </div>
  )
}

/** The bar's one way into the app: the example song, or the library once signed in. */
function WayIn({ signedIn }: { signedIn: boolean }) {
  const className = cn(buttonVariants({ variant: 'primary', size: 'sm' }), 'lg:ml-1')
  return signedIn ? (
    <Link to="/library" className={className}>
      {m['nav.library']()}
    </Link>
  ) : (
    <ExampleLink className={className}>{m['home.cta_example']()}</ExampleLink>
  )
}

/** Below `lg`: the pages and Sign in, the current page marked with a check. */
function PhoneMenu({ signedIn }: { signedIn: boolean }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const items = [
    ...PAGES.map((page) => ({ to: page.to, label: page.label() })),
    ...(signedIn ? [] : [{ to: '/auth/sign-in' as const, label: m['nav.sign_in']() }]),
  ]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="quiet" size="icon" aria-label={m['nav.menu']()} className="lg:hidden" />
        }
      >
        <MenuIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {items.map((item) => (
          <DropdownMenuItem key={item.to} render={<Link to={item.to} />}>
            <span className="flex-1">{item.label}</span>
            {pathname === item.to && <CheckIcon aria-hidden />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * The footer: the wordmark and the promise, then the site as a directory in four columns (the
 * product's pages, help and the way to write to us, the account, the legal pages). `black` is the
 * public pages' ground, where it carries on from the band Home closes on; sign-in keeps the page's.
 */
export function SiteFooter({
  signedIn = false,
  contact = CONTACT_EMAIL,
  black = false,
}: {
  signedIn?: boolean
  contact?: string | null
  black?: boolean
}) {
  const page = (to: (typeof PAGES)[number]['to'], label: string) => (
    <Link key={to} to={to} className={FOOTER_LINK}>
      {label}
    </Link>
  )
  const columns = [
    {
      title: m['footer.product'](),
      links: [
        page('/how-it-works', m['nav.how_it_works']()),
        page('/instruments', m['nav.instruments']()),
        page('/accuracy', m['nav.accuracy']()),
        page('/pricing', m['nav.pricing']()),
        <ExampleLink key="example" className={FOOTER_LINK}>
          {m['home.cta_example']()}
        </ExampleLink>,
      ],
    },
    {
      title: m['footer.support'](),
      links: [
        page('/help', m['nav.help']()),
        ...(contact
          ? [
              <a key="contact" href={`mailto:${contact}`} className={FOOTER_LINK}>
                {m['footer.contact']()}
              </a>,
            ]
          : []),
      ],
    },
    {
      title: m['footer.account'](),
      links: signedIn
        ? [
            <Link key="library" to="/library" className={FOOTER_LINK}>
              {m['nav.library']()}
            </Link>,
          ]
        : [
            <Link key="sign-in" to="/auth/sign-in" className={FOOTER_LINK}>
              {m['nav.sign_in']()}
            </Link>,
            <Link key="sign-up" to="/auth/sign-up" className={FOOTER_LINK}>
              {m['auth.sign_up_title']()}
            </Link>,
          ],
    },
    {
      title: m['footer.legal'](),
      links: [
        <Link key="terms" to="/legal/$page" params={{ page: 'terms' }} className={FOOTER_LINK}>
          {m['legal.terms_title']()}
        </Link>,
        <Link key="privacy" to="/legal/$page" params={{ page: 'privacy' }} className={FOOTER_LINK}>
          {m['legal.privacy_title']()}
        </Link>,
      ],
    },
  ]
  return (
    <footer
      data-appearance={black ? 'dark' : undefined}
      className={cn('border-t border-border text-foreground', black ? 'bg-stage' : 'bg-background')}
    >
      <nav
        aria-label={m['footer.nav']()}
        className={cn(
          SITE,
          'grid grid-cols-2 gap-x-8 gap-y-12 py-16 sm:grid-cols-4 sm:py-20 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]',
        )}
      >
        <div className="col-span-full flex flex-col items-start gap-4 lg:col-span-1">
          <Wordmark />
          <p className="max-w-[24ch] text-body text-pretty text-muted-foreground">
            {m['footer.promise']()}
          </p>
        </div>
        {columns.map((column) => (
          <div key={column.title} className="flex flex-col gap-2">
            <h2 className="text-label text-foreground">{column.title}</h2>
            <ul className="flex flex-col">
              {column.links.map((link) => (
                <li key={link.key}>{link}</li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </footer>
  )
}
