import { useQuery } from '@tanstack/react-query'
import { Link, useRouterState } from '@tanstack/react-router'
import { ChevronLeftIcon, PlusIcon, SearchIcon } from 'lucide-react'
import type * as React from 'react'
import { useEffect, useRef } from 'react'
import { m } from '@/lib/i18n'
import type { MeData } from '@/lib/session'
import { cn } from '@/lib/utils'
import { Wordmark } from '@/ui/brand'
import { Button, buttonVariants } from '@/ui/button'
import { Status } from '@/ui/status'
import { ADD_SONG_KEY, useOpenAddSong } from '../import/add-song-state'
import { UploadPill } from '../import/upload-pill'
import { workerStatusQuery } from '../library/queries'
import { useClaimOnSignIn } from '../onboarding/claim-on-sign-in'
import { useKeys } from '../practice/keys-store'
import { SystemBanners } from '../system/system-banners'
import { AccountMenu } from './account-menu'
import { AddSongHost } from './add-song-host'
import { BottomNav } from './bottom-nav'
import { DropOverlay } from './drop-overlay'
import { PaletteLauncher } from './palette-launcher'
import { usePalette } from './palette-store'
import { isCurrent } from './paths'
import { SkipLink } from './skip-link'

const openPalette = () => usePalette.getState().setOpen(true)

/**
 * `A` opens Add song (WCAG 2.1.4: it follows the single-key switch in Settings → Keyboard & pedal),
 * except while typing or inside a dialog or menu, where the letter belongs to what has focus.
 */
function useAddSongKey(open: () => void) {
  const singleKeys = useKeys((s) => s.singleKeys)
  const latest = useRef(open)
  latest.current = open
  useEffect(() => {
    if (!singleKeys) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== ADD_SONG_KEY.toLowerCase()) return
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || event.defaultPrevented)
        return
      const target = event.target instanceof HTMLElement ? event.target : null
      if (
        target?.isContentEditable ||
        target?.closest('input, textarea, select, [role=dialog], [role=menu], [role=listbox]')
      )
        return
      event.preventDefault()
      latest.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [singleKeys])
}

// App shell (26 §7, 27 §1): one top bar over one column, at every width, as in Practice. The app
// has one home and what hangs off it, so there is nothing for a sidebar to list: the bar holds the
// way home (the wordmark; inside Settings, from 1024 px, "Back to library"), then Search, Add song
// and the account. Below 1024 px Add song and Settings are in the bottom bar, under the thumb. It
// mentions the processing machine only when that is off. A file dropped anywhere opens Add song.
export function AppShell({ me, children }: { me: MeData; children: React.ReactNode }) {
  useClaimOnSignIn()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const openAddSong = useOpenAddSong()
  useAddSongKey(() => openAddSong())
  const worker = useQuery(workerStatusQuery)
  const name = me.display_name || me.username || me.email
  const settings = isCurrent(pathname, '/settings')
  return (
    <div data-density="browse" className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="sticky top-0 z-(--z-sticky) bg-background pt-[env(safe-area-inset-top)] [view-transition-name:app-header]">
        <div className="mx-auto flex min-h-12 w-full max-w-library items-center gap-1 pr-1 pl-2 sm:pr-3 sm:pl-4 lg:min-h-16 lg:gap-2 lg:px-8">
          <Link
            to="/library"
            aria-label={m['nav.library_home']()}
            className={cn(
              'flex min-h-target shrink-0 items-center rounded-field px-2',
              settings && 'lg:hidden',
            )}
          >
            <Wordmark />
          </Link>
          {settings && (
            <Link
              to="/library"
              className={buttonVariants({
                variant: 'quiet',
                size: 'sm',
                className: 'shrink-0 max-lg:hidden lg:pl-1.5',
              })}
            >
              <ChevronLeftIcon aria-hidden />
              {m['nav.back_to_library']()}
            </Link>
          )}
          <div className="flex-1" />
          <UploadPill />
          <div role="status" className="flex max-lg:hidden">
            {worker.data?.online === false && (
              <Status kind="paused" className="px-2">
                {m['nav.worker_offline']()}
              </Status>
            )}
          </div>
          <Button
            variant="quiet"
            size="icon"
            aria-label={m['nav.search']()}
            aria-keyshortcuts="Control+K Meta+K"
            onClick={openPalette}
            className="lg:w-auto lg:px-4 lg:text-label"
          >
            <SearchIcon aria-hidden />
            <span className="max-lg:hidden">{m['nav.search_short']()}</span>
          </Button>
          <Button
            variant="outline"
            aria-keyshortcuts={ADD_SONG_KEY}
            onClick={() => openAddSong()}
            className="max-lg:hidden"
          >
            <PlusIcon aria-hidden />
            {m['nav.add_song']()}
          </Button>
          <AccountMenu me={me} name={name} username={me.username} />
        </div>
      </header>
      <SystemBanners installHint />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-library flex-1 flex-col px-4 pt-4 pb-[calc(var(--spacing)*22+env(safe-area-inset-bottom))] sm:px-6 lg:px-10 lg:pt-6 lg:pb-16"
      >
        {children}
      </main>
      <BottomNav pathname={pathname} onAddSong={() => openAddSong()} />
      <DropOverlay onFile={(file) => openAddSong('file', file)} />
      <PaletteLauncher />
      <AddSongHost me={me} />
    </div>
  )
}
