import { Link } from '@tanstack/react-router'
import { ChevronLeftIcon } from 'lucide-react'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Wordmark } from '@/ui/brand'
import { buttonVariants } from '@/ui/button'
import { SystemBanners } from '../system/system-banners'
import { SkipLink } from './skip-link'

// Bare shell (27 §1, 26 §7): mock checkout, the mock portal and the system pages. The column
// reads from the top rather than floating in the middle of an empty viewport.
export function BareShell({
  back,
  wide = false,
  children,
}: {
  /** The page this one was opened from, in place of the wordmark (the plans page). */
  back?: { to: '/settings/billing'; label: string }
  /** The page's full width instead of the narrow column. */
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <div data-density="browse" className="flex min-h-dvh flex-col bg-background">
      <SkipLink />
      <header className="mx-auto flex min-h-16 w-full max-w-page items-center px-4 sm:px-6 lg:px-8">
        {back ? (
          <Link
            to={back.to}
            className={buttonVariants({ variant: 'quiet', size: 'sm', className: '-ms-3' })}
          >
            <ChevronLeftIcon aria-hidden />
            {back.label}
          </Link>
        ) : (
          <Link
            to="/"
            aria-label={m['nav.home']()}
            className="inline-flex min-h-target items-center rounded-media"
          >
            <Wordmark />
          </Link>
        )}
      </header>
      <SystemBanners />
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          'mx-auto flex w-full flex-1 flex-col gap-6 px-4 pb-12',
          wide ? 'max-w-page sm:px-6 md:pb-4 lg:px-8' : 'max-w-bare',
        )}
      >
        {children}
      </main>
    </div>
  )
}
