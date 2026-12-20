import { Link } from '@tanstack/react-router'
import type * as React from 'react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Wordmark } from '@/ui/brand'
import { Button } from '@/ui/button'
import { SITE } from '../marketing/page-kit'
import { SiteFooter } from '../shell/marketing-shell'
import { SkipLink } from '../shell/skip-link'
import { SystemBanners } from '../system/system-banners'

const AuthMore = lazy(() => import('./auth-more'))

/** The way back to the form from anywhere below it: the page, then its first field. */
function useToForm(main: React.RefObject<HTMLElement | null>) {
  return () => {
    const field = main.current?.querySelector<HTMLInputElement>('[data-slot=auth-card] input')
    const root = document.documentElement
    const still =
      root.getAttribute('data-motion') === 'reduce' ||
      (!root.hasAttribute('data-motion') &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' })
    field?.focus({ preventScroll: true })
  }
}

/**
 * True once `target` has left the screen. The column, not the card in it: the card is the page's
 * own and is replaced when the mode changes, while the column stays.
 */
function useGone(target: React.RefObject<HTMLElement | null>) {
  const [gone, setGone] = useState(false)
  useEffect(() => {
    const element = target.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    // What sits under the bar is out of sight too.
    const observer = new IntersectionObserver(([entry]) => setGone(!entry?.isIntersecting), {
      rootMargin: '-64px 0px 0px 0px',
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [target])
  return gone
}

// Auth shell (27 §3.4; the pattern is claude.ai/login). The first screen is the front door: the
// wordmark alone, the page's column and, from 1024 px, a photograph of someone practising in a
// rounded frame. Below it, for whoever wants to know more before an account: the plans and the
// questions an account raises (their own chunk), then the site's footer. Once the form's column
// has left the screen the bar takes a surface and one action, the way back to it; every action
// below the door leads there too, so the page has one. The photograph is decoration (no alt) and
// loads lazily, so where its half is hidden it never loads.
export function AuthShell({ children }: { children: React.ReactNode }) {
  const main = useRef<HTMLElement>(null)
  const column = useRef<HTMLDivElement>(null)
  const away = useGone(column)
  const toForm = useToForm(main)

  return (
    <div data-density="browse" className="flex min-h-dvh flex-col bg-background text-foreground">
      <SkipLink />
      <header
        data-moved={away || undefined}
        className="group/bar sticky top-0 z-(--z-sticky) backdrop-blur-xl backdrop-saturate-180"
      >
        <div
          aria-hidden
          className="absolute inset-0 -z-10 border-b border-border bg-background/80 opacity-0 transition-opacity duration-(--duration-base) ease-standard group-data-moved/bar:opacity-100"
        />
        <div className={cn(SITE, 'flex min-h-16 items-center justify-between gap-4')}>
          <Link
            to="/"
            aria-label={m['nav.home']()}
            className="inline-flex min-h-target items-center rounded-media"
          >
            <Wordmark />
          </Link>
          {away && (
            <Button variant="primary" size="sm" className="animate-rise-in" onClick={toForm}>
              {m['auth.get_started']()}
            </Button>
          )}
        </div>
      </header>
      <SystemBanners />
      <main ref={main} id="main" tabIndex={-1} className="flex-1">
        <div
          data-slot="auth-door"
          className={cn(
            SITE,
            'grid min-h-[calc(100dvh-4rem)] gap-x-12 pb-6 lg:grid-cols-2 lg:pb-12 xl:gap-x-16',
            '[@media(max-height:60rem)]:lg:pb-6',
          )}
        >
          <div ref={column} className="mx-auto flex w-full max-w-xl flex-col">
            {children}
          </div>
          <div data-slot="auth-picture" className="relative max-lg:hidden">
            {/* The subject sits right of centre: a narrower frame crops from the left. */}
            <img
              src="/art/auth-practice.webp"
              alt=""
              width={1500}
              height={2000}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 size-full rounded-dialog bg-panel object-cover object-[70%_50%]"
            />
          </div>
        </div>
        <Suspense fallback={null}>
          <AuthMore onChoose={toForm} />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  )
}
