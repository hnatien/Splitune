import { Link } from '@tanstack/react-router'
import type * as React from 'react'
import { lazy, Suspense } from 'react'
import { m } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { Wordmark } from '@/ui/brand'
import { SITE } from '../marketing/page-kit'
import { SkipLink } from '../shell/skip-link'
import { SystemBanners } from '../system/system-banners'

const AuthPicture = lazy(() => import('./auth-picture'))

// Auth shell (27 §1, §3.4): the front door. The wordmark alone, where the public pages' bar has
// it, then the page's column; from 1024 px a second half shows the product. The picture loads
// only where it shows, and stays while the column changes between the two modes.
export function AuthShell({ children }: { children: React.ReactNode }) {
  const wide = useMediaQuery('(min-width: 64rem)', false)
  return (
    <div data-density="browse" className="flex min-h-dvh flex-col bg-background text-foreground">
      <SkipLink />
      <header className={cn(SITE, 'flex min-h-16 items-center')}>
        <Link
          to="/"
          aria-label={m['nav.home']()}
          className="inline-flex min-h-target items-center rounded-media"
        >
          <Wordmark />
        </Link>
      </header>
      <SystemBanners />
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          SITE,
          'grid flex-1 gap-x-12 pb-6 lg:grid-cols-2 lg:pb-12 xl:gap-x-16',
          '[@media(max-height:60rem)]:lg:pb-6',
        )}
      >
        <div className="mx-auto flex w-full max-w-xl flex-col">{children}</div>
        <div data-slot="auth-picture" className="max-lg:hidden">
          {wide && (
            <Suspense fallback={null}>
              <AuthPicture />
            </Suspense>
          )}
        </div>
      </main>
    </div>
  )
}
