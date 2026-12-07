import { Link, useRouterState } from '@tanstack/react-router'
import { CheckIcon, MenuIcon } from 'lucide-react'
import type * as React from 'react'
import { useEffect, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Wordmark } from '@/ui/brand'
import { Button, buttonVariants } from '@/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu'
import { SystemBanners } from '../system/system-banners'
import { SkipLink } from './skip-link'

// Marketing shell (27 §1): one flat bar on the page's grid, so the wordmark, the headline and the
// pictures share a left edge. It is clear over the top of the page and takes a hairline and the
// page blurred through it once the page has scrolled under it. How it works and Pricing are muted
// links; the page you are on reads in ink with a 2 px ink line under its name (aria-current), in
// the bar and the footer alike. Its right end is the way in: Sign in, quiet, then the example song
// (or Library when signed in) as the bar's one filled control. On phones the way in stays in the
// bar beside the wordmark and the rest sits behind the Menu button, so the bar is one row. The
// system banners sit under the bar on the same grid, and the footer closes the page with its link
// columns.

const GRID = 'mx-auto w-full max-w-page px-4 sm:px-6 lg:px-8'

/** The current page's name gets a 2 px ink line under it; the others are muted until hovered. */
const NAV_LINK = cn(
  buttonVariants({ variant: 'quiet', size: 'sm' }),
  'relative after:absolute after:inset-x-3.5 after:bottom-0.5 after:h-0.5 after:rounded-full aria-[current=page]:text-foreground aria-[current=page]:after:bg-selected',
)

const FOOTER_LINK =
  'relative inline-flex min-h-target-min items-center py-1 text-body-sm text-muted-foreground transition-colors duration-(--duration-fast) after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full hover:text-foreground aria-[current=page]:text-foreground aria-[current=page]:after:bg-selected'

/** Whether the page has scrolled under the bar. */
function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 4)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])
  return scrolled
}

export function MarketingShell({
  signedIn,
  children,
}: {
  signedIn: boolean
  children: React.ReactNode
}) {
  const scrolled = useScrolled()
  return (
    <div data-density="browse" className="flex min-h-dvh flex-col">
      <SkipLink />
      <header
        data-scrolled={scrolled || undefined}
        className="sticky top-0 z-(--z-sticky) border-b border-transparent transition-[background-color,border-color] duration-(--duration-base) ease-standard [view-transition-name:app-header] data-scrolled:border-border data-scrolled:bg-background/80 data-scrolled:backdrop-blur-md"
      >
        <div className={cn(GRID, 'relative flex min-h-16 items-center gap-1')}>
          <Link
            to="/"
            aria-label={m['nav.home']()}
            className="mr-auto inline-flex min-h-target items-center rounded-media"
          >
            <Wordmark />
          </Link>
          <nav
            aria-label={m['nav.main']()}
            className="flex items-center gap-0.5 max-sm:hidden md:absolute md:left-1/2 md:-translate-x-1/2"
          >
            <Link to="/how-it-works" className={NAV_LINK}>
              {m['nav.how_it_works']()}
            </Link>
            <Link to="/pricing" className={NAV_LINK}>
              {m['nav.pricing']()}
            </Link>
          </nav>
          {!signedIn && (
            <Link to="/auth/sign-in" className={cn(NAV_LINK, 'max-sm:hidden')}>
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
      <SiteFooter signedIn={signedIn} />
    </div>
  )
}

/** The bar's one way into the app: the example song, or the library once signed in. */
function WayIn({ signedIn }: { signedIn: boolean }) {
  const className = cn(buttonVariants({ variant: 'primary', size: 'sm' }), 'sm:ml-1')
  return signedIn ? (
    <Link to="/library" className={className}>
      {m['nav.library']()}
    </Link>
  ) : (
    <Link to="/start" className={className}>
      {m['home.cta_example']()}
    </Link>
  )
}

/** Below `sm`: the pages and Sign in, the current page marked with a check. */
function PhoneMenu({ signedIn }: { signedIn: boolean }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const items = [
    { to: '/how-it-works', label: m['nav.how_it_works']() },
    { to: '/pricing', label: m['nav.pricing']() },
    ...(signedIn ? [] : [{ to: '/auth/sign-in', label: m['nav.sign_in']() }]),
  ] as const
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="quiet" size="icon" aria-label={m['nav.menu']()} className="sm:hidden" />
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

/** The footer: the wordmark and the promise, then the pages in three columns. */
export function SiteFooter({ signedIn = false }: { signedIn?: boolean }) {
  const columns = [
    {
      title: m['footer.product'](),
      links: [
        <Link key="how" to="/how-it-works" className={FOOTER_LINK}>
          {m['nav.how_it_works']()}
        </Link>,
        <Link key="pricing" to="/pricing" className={FOOTER_LINK}>
          {m['nav.pricing']()}
        </Link>,
        <Link key="example" to="/start" className={FOOTER_LINK}>
          {m['home.cta_example']()}
        </Link>,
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
    <footer className={GRID}>
      <nav
        aria-label={m['footer.nav']()}
        className="grid gap-10 border-t border-border pt-12 pb-16 sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]"
      >
        <div className="flex flex-col items-start gap-3">
          <Wordmark tone="mono" className="text-body" />
          <p className="max-w-[28ch] text-body-sm text-pretty text-muted-foreground">
            {m['home.headline']()}
          </p>
        </div>
        {columns.map((column) => (
          <div key={column.title} className="flex flex-col gap-2">
            <h2 className="text-label-sm">{column.title}</h2>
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
