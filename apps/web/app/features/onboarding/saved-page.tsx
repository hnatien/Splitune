import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { MicIcon, PlayIcon, UploadIcon } from 'lucide-react'
import { orpc } from '@/lib/api'
import { m } from '@/lib/i18n'
import { Button, buttonVariants } from '@/ui/button'
import { CheckDrawIcon } from '@/ui/icons/check-draw'
import { Skeleton } from '@/ui/skeleton'
import { Spinner } from '@/ui/spinner'
import { InlineError } from '@/ui/status-message'
import { FocusShell } from '../shell/focus-shell'
import { claimGuestProgress } from './claim'
import { examplesQuery } from './examples'
import { PhrasePicture } from './phrase-picture'

// /start/saved (27 §3.3 → "Next: import your own song"): where "Save your progress?" lands
// once signed in. It claims what the visitor made on this device and confirms it once, in
// place.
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

  // The shelf's own picture of the song, so what was saved is recognised before it is read.
  const examples = useQuery({ ...examplesQuery, enabled: songId !== undefined })
  const example = examples.data?.items.find(
    ({ title, artist }) => title === song.data?.title && artist === song.data?.artist,
  )

  return (
    <FocusShell>
      <div className="mx-auto flex w-full max-w-[40rem] flex-1 flex-col justify-center gap-[clamp(2rem,6dvh,4rem)] px-5 pt-4 pb-[clamp(2rem,8dvh,6rem)] text-center sm:px-8">
        {claim.isPending ? (
          <p role="status" className="flex items-center justify-center gap-3 text-body">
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
            <div className="flex flex-col items-center gap-4">
              <span
                aria-hidden
                className="flex size-12 animate-pop-in items-center justify-center rounded-full bg-success-surface text-success inset-ring inset-ring-success/40 [&_svg]:size-6 [&_svg]:stroke-[2.2]"
              >
                <CheckDrawIcon />
              </span>
              <div className="flex flex-col gap-2">
                <h1
                  id="saved"
                  className="animate-rise-in text-heading text-balance sm:text-display"
                >
                  {songId ? m['start.saved_title']() : m['start.saved_nothing']()}
                </h1>
                {(!songId || song.data) && (
                  <p className="animate-rise-in text-body text-pretty text-muted-foreground">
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
                  className="animate-rise-in flex flex-col gap-4 text-left sm:flex-row sm:items-center sm:gap-5"
                  style={{ animationDelay: 'calc(var(--stagger) * 3)' }}
                >
                  {example && (
                    <PhrasePicture
                      example={example}
                      className="h-36 shrink-0 rounded-tile sm:h-32 sm:w-56"
                    />
                  )}
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-3">
                    <span className="flex max-w-full min-w-0 flex-col gap-0.5">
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
                  </span>
                </div>
              ) : (
                <Skeleton className="h-52 rounded-tile sm:h-32" />
              ))}
          </section>
        )}
        <section
          aria-labelledby="next"
          className="animate-rise-in flex flex-col items-center gap-2 border-t border-border pt-[clamp(2rem,5dvh,3rem)]"
          style={{ animationDelay: 'calc(var(--stagger) * 5)' }}
        >
          <h2 id="next" className="text-heading text-balance">
            {m['start.next_title']()}
          </h2>
          <p className="max-w-md text-body text-pretty text-muted-foreground">
            {m['start.next_body']()}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link
              to="/library"
              search={{ add: 'file' }}
              className={buttonVariants({
                variant: claim.isError ? 'outline' : 'primary',
                size: 'lg',
              })}
            >
              <UploadIcon aria-hidden />
              {m['nav.add_song']()}
            </Link>
            <Link
              to="/library"
              search={{ add: 'record' }}
              className={buttonVariants({ variant: 'outline', size: 'lg' })}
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
