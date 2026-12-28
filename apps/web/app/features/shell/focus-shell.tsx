import { Link } from '@tanstack/react-router'
import { ChevronLeftIcon, SearchIcon } from 'lucide-react'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { Button, buttonVariants } from '@/ui/button'
import { UploadPill } from '../import/upload-pill'
import { SystemBanners } from '../system/system-banners'
import { PaletteLauncher } from './palette-launcher'
import { usePalette } from './palette-store'
import { SkipLink } from './skip-link'

// Focus shell (27 §1): onboarding and practice. A quiet top bar (52 px, 48 on phones) with
// "‹ Library" and the page's own status; no navigation chrome and no rule under the bar, so the
// page's content starts the structure. Practice density (48 px targets, 64 for Play). Signed in,
// ⌘K / Ctrl K opens the palette, and touch screens get its button (27 §3.12).
export function FocusShell({
  status,
  centre,
  end,
  back,
  exit = false,
  fill = false,
  quiet = false,
  children,
}: {
  status?: React.ReactNode
  /** Practice's view switch, held on the screen's centre line (over Play) whatever stands beside it
   * (27 §3.7.1). With it the bar has three parts: the way back and `status`, this, and `end`. */
  centre?: React.ReactNode
  /** What follows the centre, up to the bar's trailing edge. */
  end?: React.ReactNode
  /** A way back of the page's own in place of "‹ Library" (the Fix page's "‹ Back to practice",
   * 27 §3.8): named in words from 641 px, its glyph alone on phones. */
  back?: { label: string; onClick: () => void } | undefined
  /** Signed-out pages (onboarding) leave to Home with "Exit" instead of the library. */
  exit?: boolean
  /** Exactly the viewport (practice): regions size themselves and the transport never moves. */
  fill?: boolean
  /** Practice, playing untouched: the bar recedes so the music leads (styles.css). */
  quiet?: boolean
  children: React.ReactNode
}) {
  const wayBack = back ? (
    <Button
      variant="quiet"
      size="sm"
      data-slot="focus-back"
      className="shrink-0 max-sm:min-w-target max-sm:px-0"
      onClick={back.onClick}
    >
      <ChevronLeftIcon aria-hidden />
      <span className="max-sm:sr-only">{back.label}</span>
    </Button>
  ) : (
    <Link
      to={exit ? '/' : '/library'}
      aria-label={fill && !exit ? m['nav.back_to_library']() : undefined}
      className={buttonVariants({
        variant: 'quiet',
        size: 'sm',
        className: fill
          ? 'shrink-0 max-xl:min-w-target max-xl:px-0'
          : 'shrink-0 max-sm:min-w-target max-sm:px-0',
      })}
    >
      <ChevronLeftIcon aria-hidden />
      {/* Icon only where the page's status needs the room: phones, and practice under 1280. */}
      <span className={fill ? 'max-xl:sr-only' : 'max-sm:sr-only'}>
        {exit ? m['nav.exit']() : fill ? m['nav.library']() : m['nav.back_to_library']()}
      </span>
    </Link>
  )
  const tail = (
    <>
      <UploadPill />
      {!exit && (
        <Button
          variant="quiet"
          size="icon"
          aria-label={m['nav.search']()}
          onClick={() => usePalette.getState().setOpen(true)}
          // Touch screens at every width, practice included (27 §3.7.1): its ⋯ holds only
          // Keyboard shortcuts, Video and Fix.
          className="pointer-fine:hidden"
        >
          <SearchIcon aria-hidden />
        </Button>
      )}
    </>
  )
  return (
    <div
      data-slot="focus-shell"
      data-density="practice"
      data-quiet={quiet || undefined}
      className={fill ? 'flex h-dvh flex-col overflow-hidden' : 'flex min-h-dvh flex-col'}
    >
      <SkipLink />
      {/* Named only where view-transition-class exists: Chromium 111 aborts the page's transition
          over a named header without containment, or one replaced while it runs (26 §10). */}
      <header className="sticky top-0 z-(--z-sticky) bg-background pt-[env(safe-area-inset-top)] supports-[view-transition-class:none]:[view-transition-name:app-header]">
        <div
          data-recede={fill || undefined}
          className="flex min-h-13 items-center gap-2 px-2 max-sm:min-h-12 sm:px-3"
        >
          {centre ? (
            <>
              {/* Equal shares on both sides keep the centre on the centre line from 1024 px; a side
                  that needs more than its share takes it rather than being cut. */}
              <div className="flex min-w-0 flex-1 basis-0 items-center gap-2 max-sm:flex-none">
                {wayBack}
                {status}
              </div>
              <div className="flex shrink-0 items-center max-sm:min-w-0 max-sm:flex-1 max-sm:shrink">
                {centre}
              </div>
              <div className="flex items-center lg:flex-1 lg:basis-0">
                {end}
                {tail}
              </div>
            </>
          ) : (
            <>
              {wayBack}
              <div className="flex min-w-0 flex-1 items-center gap-2">{status}</div>
              {tail}
            </>
          )}
        </div>
      </header>
      <SystemBanners fill={fill} />
      <main
        id="main"
        tabIndex={-1}
        className={
          fill
            ? 'flex min-h-0 flex-1 flex-col'
            : 'flex flex-1 flex-col pb-[env(safe-area-inset-bottom)]'
        }
      >
        {children}
      </main>
      {!exit && <PaletteLauncher />}
    </div>
  )
}
