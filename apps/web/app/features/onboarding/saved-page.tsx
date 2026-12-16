import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { MicIcon, Music2Icon, PlayIcon, UploadIcon } from 'lucide-react'
import { orpc } from '@/lib/api'
import { m } from '@/lib/i18n'
import { Button, buttonVariants } from '@/ui/button'
import { CheckDrawIcon } from '@/ui/icons/check-draw'
import { Skeleton } from '@/ui/skeleton'
import { Spinner } from '@/ui/spinner'
import { InlineError } from '@/ui/status-message'
import { FocusShell } from '../shell/focus-shell'
import { claimGuestProgress } from './claim'

// /start/saved (27 §3.3 → "Next: import your own song"): where "Save your progress?" lands once
// signed in. It claims what the visitor made on this device and confirms it once, in place: a tick
// that draws itself, the news in large type, and the song as a card with the way back to it. Then
// the next step, a song of their own, as two large choices. One filled action: Add song, or
// "Try again" while the claim has failed.
export function SavedPage() {
  const queryClient = useQueryClient()
  const claim = useQuery({
    queryKey: ['guest-claim'],
    queryFn: () => claimGuestProgress(queryClient),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  })
  const songId = claim.data?.[0]
  const song = useQuery({
    ...orpc.songs.get.queryOptions({ input: { id: songId ?? '' } }),
    enabled: songId !== undefined,
  })

  return (
    <FocusShell>
      <div className="mx-auto flex w-full max-w-[40rem] flex-col gap-16 px-5 pt-10 pb-20 sm:px-8 sm:pt-20">
        {claim.isPending ? (
          <p role="status" className="flex items-center gap-3 text-intro">
            <Spinner />
            {m['start.saving']()}
          </p>
        ) : claim.isError ? (
          <InlineError
            title={m['start.save_failed']()}
            description={m['start.save_failed_body']()}
            actions={
              <Button variant="primary" onClick={() => void claim.refetch()}>
                {m['common.try_again']()}
              </Button>
            }
          />
        ) : (
          <section aria-labelledby="saved" className="flex flex-col gap-8">
            <div className="flex flex-col items-start gap-5">
              <span
                aria-hidden
                className="flex size-16 animate-pop-in items-center justify-center rounded-full bg-success-surface text-success inset-ring inset-ring-success/40 [&_svg]:size-8 [&_svg]:stroke-[2.2]"
              >
                <CheckDrawIcon />
              </span>
              <div className="flex flex-col gap-3">
                <h1
                  id="saved"
                  className="animate-rise-in text-statement text-balance"
                  style={{ animationDelay: 'calc(var(--stagger) * 3)' }}
                >
                  {songId ? m['start.saved_title']() : m['start.saved_nothing']()}
                </h1>
                {(!songId || song.data) && (
                  <p
                    className="animate-rise-in text-intro text-pretty text-muted-foreground"
                    style={{ animationDelay: 'calc(var(--stagger) * 5)' }}
                  >
                    {song.data
                      ? m['start.saved_body']({ title: song.data.title })
                      : m['start.saved_nothing_body']()}
                  </p>
                )}
              </div>
            </div>
            {songId &&
              (song.data ? (
                <div
                  data-slot="saved-song"
                  className="animate-rise-in flex items-center gap-4 rounded-tile bg-panel py-3 pr-3 pl-3 inset-ring inset-ring-border"
                  style={{ animationDelay: 'calc(var(--stagger) * 7)' }}
                >
                  <span
                    aria-hidden
                    className="flex size-14 shrink-0 items-center justify-center rounded-panel bg-stage text-foreground [&_svg]:size-6 [&_svg]:stroke-[1.7]"
                    data-appearance="dark"
                  >
                    <Music2Icon />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-title">{song.data.title}</span>
                    {song.data.artist && (
                      <span className="truncate text-body-sm text-muted-foreground">
                        {song.data.artist}
                      </span>
                    )}
                  </span>
                  <Link
                    to="/songs/$songId/practice"
                    params={{ songId }}
                    className={buttonVariants({ variant: 'outline', size: 'md' })}
                  >
                    <PlayIcon aria-hidden />
                    {m['start.keep_practising']()}
                  </Link>
                </div>
              ) : (
                <Skeleton className="h-20 rounded-tile" />
              ))}
          </section>
        )}
        <section
          aria-labelledby="next"
          className="animate-rise-in flex flex-col gap-3 border-t border-border pt-12"
          style={{ animationDelay: 'calc(var(--stagger) * 9)' }}
        >
          <h2 id="next" className="text-display text-balance">
            {m['start.next_title']()}
          </h2>
          <p className="text-intro text-pretty text-muted-foreground">{m['start.next_body']()}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to="/library"
              search={{ add: 'file' }}
              className={buttonVariants({
                variant: claim.isError ? 'outline' : 'primary',
                size: 'xl',
              })}
            >
              <UploadIcon aria-hidden />
              {m['nav.add_song']()}
            </Link>
            <Link
              to="/library"
              search={{ add: 'record' }}
              className={buttonVariants({ variant: 'outline', size: 'xl' })}
            >
              <MicIcon aria-hidden />
              {m['start.record']()}
            </Link>
          </div>
        </section>
      </div>
    </FocusShell>
  )
}
