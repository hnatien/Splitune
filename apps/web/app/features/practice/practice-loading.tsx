import { Link } from '@tanstack/react-router'
import { RotateCwIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, buttonVariants } from '@/ui/button'
import { Skeleton } from '@/ui/skeleton'
import { InlineError } from '@/ui/status-message'
import { FocusShell } from '../shell/focus-shell'

/** The waiting text appears only when loading takes longer than this (27 §4). */
const SLOW_MS = 1000

// Practice loading state (27 §4, 26 §13): the practice screen's own regions as skeletons, so
// nothing moves when the song arrives. Under the top bar the paper with three systems of staff
// lines and the key row, then the play deck as it will stand: an island a gutter in from the
// edges, the song map on top and the controls under it (Play in the middle from 640 px; a status
// row over two rows of controls on a phone). The deck rises into place here, once, with the screen;
// the real one then takes its place without moving. `slowText` ("Loading your song…") shows in
// the paper after 1 s. Its own module (route pending components are not code-split); the page
// passes the text, so the route's entry chunk doesn't carry the message.
export function PracticeLoading({ slowText }: { slowText?: string }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <FocusShell fill>
      <div
        aria-busy="true"
        data-slot="loading-paper"
        className="relative flex min-h-0 flex-1 flex-col gap-12 overflow-hidden bg-paper px-4 pt-10 text-ink sm:px-8"
      >
        {[0, 1, 2].map((system) => (
          <div key={system} aria-hidden className="flex flex-col gap-4">
            {[0, 1, 2, 3, 4, 5].map((line) => (
              <span key={line} className="h-px bg-border" />
            ))}
          </div>
        ))}
        <p
          role="status"
          className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-read-label"
        >
          {slow ? slowText : null}
        </p>
      </div>
      <div aria-hidden className="h-9 shrink-0 bg-paper" />
      <div
        aria-hidden
        data-slot="loading-deck"
        className="shrink-0 px-3 pt-1 pb-[max(env(safe-area-inset-bottom),--spacing(3))] max-sm:px-2 max-sm:pb-[max(env(safe-area-inset-bottom),--spacing(2))]"
      >
        <div className="deck-enter rounded-dialog bg-raised shadow-popover inset-ring inset-ring-border">
          <div data-slot="loading-map" className="px-5 pt-3 max-lg:px-4 max-sm:px-3 max-sm:pt-2">
            <Skeleton className="h-8 rounded-media sm:h-14" />
          </div>
          <div
            data-slot="loading-transport"
            className="flex flex-col sm:grid sm:h-18 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center sm:gap-3 sm:px-3 sm:pb-2"
          >
            <div className="flex h-13 items-center px-3 sm:hidden">
              <Skeleton className="h-4 w-40" />
            </div>
            <div className="flex h-12 items-center gap-3 px-2 sm:hidden">
              <Skeleton className="size-target-practice rounded-full" />
              <Skeleton className="size-target-practice rounded-full" />
              <Skeleton className="h-target-practice flex-1 rounded-full" />
            </div>
            <Skeleton className="h-target-practice w-56 rounded-full max-sm:hidden" />
            <div className="flex items-center justify-between gap-1 px-2 pt-1 pb-2 sm:gap-2 sm:p-0">
              <Skeleton className="size-target-practice rounded-full" />
              <Skeleton className="size-target-practice rounded-full" />
              <Skeleton className="size-target-play rounded-full" />
              <Skeleton className="size-target-practice rounded-full" />
              <Skeleton className="size-target-practice rounded-full sm:invisible" />
            </div>
            <Skeleton className="h-target-practice w-48 justify-self-end rounded-full max-sm:hidden" />
          </div>
        </div>
      </div>
    </FocusShell>
  )
}

// The song couldn't be loaded (27 §5.4): what happened in the reason's own words, that it is
// often the connection and may work on a second try, and what to do: Try again, or back to the
// library. Inside the focus shell, so its Back stays where it always is.
export function PracticeError({
  title,
  description,
  onRetry,
  retrying = false,
  guest = false,
  retryLabel,
  backLabel,
}: {
  title: string
  description?: string | undefined
  /** Absent when trying again can't help (the song is gone). */
  onRetry?: (() => void) | undefined
  retrying?: boolean
  guest?: boolean
  retryLabel: string
  backLabel: string
}) {
  return (
    <FocusShell exit={guest}>
      <div data-slot="practice-error" className="mx-auto w-full max-w-reading px-4 py-10">
        <InlineError
          title={title}
          description={description}
          actions={
            <>
              {onRetry && (
                <Button variant="outline" loading={retrying} onClick={onRetry}>
                  <RotateCwIcon aria-hidden />
                  {retryLabel}
                </Button>
              )}
              <Link to={guest ? '/' : '/library'} className={buttonVariants({ variant: 'quiet' })}>
                {backLabel}
              </Link>
            </>
          }
        />
      </div>
    </FocusShell>
  )
}
