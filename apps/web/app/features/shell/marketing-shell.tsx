import { Link, useRouterState } from '@tanstack/react-router'
import { CheckIcon, MenuIcon } from 'lucide-react'
import type * as React from 'react'
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { CONTACT_EMAIL } from '@/lib/contact'
import { m } from '@/lib/i18n'
import { useHydrated } from '@/lib/use-hydrated'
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

// Marketing shell (27 §1): one 52 px bar of frosted glass on the page's grid, so the wordmark, the
// headline and the pictures share a left edge. The bar is the page's ground at 80 % with the page
// blurred and saturated through it and a hairline under it, from the top of the page on, and it
// stays while the page scrolls; over Home's black stage it is dark in both themes. How it works,
// Instruments, Benchmarks, Pricing and Help are muted links, centred in the bar from `xl`; below
// that the five of them, centred, would reach under Sign in, so they stand in the row beside it.
// The page you are on reads in ink with a 2 px ink line under its name (aria-current), in the bar
// and the footer alike. Its right end is the way in: Sign in, quiet, then the example song (or Library when
// signed in) as the bar's one filled control. Below `lg`, where five links, Sign in and the way in
// no longer fit one row, the way in stays in the bar beside the
// wordmark and the rest sits behind the Menu button, so the bar is one row. The system banners
// sit under the bar on the same grid, and the footer closes the page as a directory on the panel
// ground, in the caption size: the product's pages, help and contact, the account, the legal pages.

const GRID = 'mx-auto w-full max-w-page px-4 sm:px-6 lg:px-8'

/** The current page's name gets a 2 px ink line under it; the others are muted until hovered. */
const NAV_LINK = cn(
  buttonVariants({ variant: 'quiet', size: 'sm' }),
  'relative after:absolute after:inset-x-3.5 after:bottom-0.5 after:h-0.5 after:rounded-full aria-[current=page]:text-foreground aria-[current=page]:after:bg-selected',
)

const FOOTER_LINK =
  'relative inline-flex min-h-target-min items-center py-1 text-caption text-muted-foreground transition-colors duration-(--duration-fast) after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full hover:text-foreground aria-[current=page]:text-foreground aria-[current=page]:after:bg-selected'

/** The public pages the bar, the phone menu and the footer link to, in reading order. */
const PAGES = [
  { to: '/how-it-works', label: () => m['nav.how_it_works']() },
  { to: '/instruments', label: () => m['nav.instruments']() },
  { to: '/benchmarks', label: () => m['nav.benchmarks']() },
  { to: '/pricing', label: () => m['nav.pricing']() },
  { to: '/help', label: () => m['nav.help']() },
] as const

// The stage a page has put under the bar, if any. The page says so itself (stageRef), so the bar
// follows what is on screen and not the address, which changes as soon as a navigation starts,
// while the page before it is still showing and before the next one has rendered.
let stage: HTMLElement | null = null
const watchers = new Set<() => void>()
const setStage = (next: HTMLElement | null) => {
  stage = next
  for (const watcher of watchers) watcher()
}
const watchStage = (watcher: () => void) => {
  watchers.add(watcher)
  return () => {
    watchers.delete(watcher)
  }
}

/** The ref of a page's stage: a ground of its own colour that the page opens on, under the bar. */
export const stageRef = (element: HTMLElement) => {
  setStage(element)
  return () => {
    if (stage === element) setStage(null)
  }
}

/**
 * Home opens on a black stage in both themes (27 §3.1): while the bar is over it the bar is dark
 * too, so in Light it is not a white slab on a black screen. The bar is over the stage for as long
 * as the stage's foot is below the bar's, measured before the page is painted. Until the page has
 * hydrated the stage has not said it is there, and the address stands in for it.
 */
function useOverStage(bar: React.RefObject<HTMLElement | null>): boolean {
  const hydrated = useHydrated()
  const home = useRouterState({ select: (state) => state.location.pathname === '/' })
  const under = useSyncExternalStore(
    watchStage,
    () => stage,
    () => null,
  )
  const [past, setPast] = useState(false)
  useLayoutEffect(() => {
    if (!under) return
    const update = () =>
      setPast(
        under.getBoundingClientRect().bottom <= (bar.current?.getBoundingClientRect().bottom ?? 0),
      )
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [under, bar])
  return hydrated ? under !== null && !past : home
}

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
  const bar = useRef<HTMLElement>(null)
  const overStage = useOverStage(bar)
  return (
    <div data-density="browse" className="flex min-h-dvh flex-col">
      <SkipLink />
      <header
        ref={bar}
        data-appearance={overStage ? 'dark' : undefined}
        className={cn(
          'sticky top-0 z-(--z-sticky) border-b text-foreground backdrop-blur-xl backdrop-saturate-180 transition-colors duration-(--duration-base) ease-standard [view-transition-name:app-header]',
          // Over the stage the bar is the stage itself, with no line: the page behind it is not.
          overStage ? 'border-transparent bg-stage' : 'border-border bg-background/80',
        )}
      >
        <div className={cn(GRID, 'relative flex min-h-13 items-center gap-1')}>
          <Link
            to="/"
            aria-label={m['nav.home']()}
            className="mr-auto inline-flex min-h-target items-center rounded-media"
          >
            <Wordmark />
          </Link>
          <nav
            aria-label={m['nav.main']()}
            className="flex items-center gap-0.5 max-lg:hidden xl:absolute xl:left-1/2 xl:-translate-x-1/2"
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
      <SiteFooter signedIn={signedIn} contact={contact} />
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
    <Link to="/start" className={className}>
      {m['home.cta_example']()}
    </Link>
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
 * product's pages, help and the way to write to us, the account, the legal pages), on the panel
 * ground.
 */
export function SiteFooter({
  signedIn = false,
  contact = CONTACT_EMAIL,
}: {
  signedIn?: boolean
  contact?: string | null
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
        page('/benchmarks', m['nav.benchmarks']()),
        page('/pricing', m['nav.pricing']()),
        <Link key="example" to="/start" className={FOOTER_LINK}>
          {m['home.cta_example']()}
        </Link>,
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
    <footer className="bg-panel">
      <nav
        aria-label={m['footer.nav']()}
        className={cn(
          GRID,
          'grid grid-cols-2 gap-x-10 gap-y-8 pt-10 pb-14 sm:grid-cols-4 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]',
        )}
      >
        <div className="col-span-full flex flex-col items-start gap-3 lg:col-span-1">
          <Wordmark className="text-body" />
          <p className="max-w-[28ch] text-caption text-pretty text-muted-foreground">
            {m['home.headline']()}
          </p>
        </div>
        {columns.map((column) => (
          <div key={column.title} className="flex flex-col gap-1">
            <h2 className="text-caption text-foreground">{column.title}</h2>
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
