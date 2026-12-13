import type { LibrarySong } from '@splitune/contracts'
import { Link } from '@tanstack/react-router'
import { useRef } from 'react'
import type { z } from 'zod'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { Status } from '@/ui/status'
import { SongCover } from './song-cover'
import { SongMenu, useAnalyse } from './song-menu'
import { glideName } from './song-transition'
import { useSongState } from './use-song-state'

type Song = z.infer<typeof LibrarySong>

// A song that can't be played yet (27 §3.5): a row, not a cover on the shelf. Its small cover is
// grey until the song is ready, then the title, the state as a glyph and words with the sentence
// that explains it (always whole, never cut off), at most one action (Try again, Re-create stems)
// and the menu. A song being worked on fills a line along the row's foot. The row opens the song's
// own page, which says the same at length.
export function SongRow({
  song,
  workerOffline = false,
  unavailable = false,
}: {
  song: Song
  workerOffline?: boolean
  unavailable?: boolean
}) {
  const area = useRef<HTMLLIElement>(null)
  const state = useSongState(song, { workerOffline, unavailable })
  const analyse = useAnalyse(song)
  const action = unavailable
    ? undefined
    : state.status.kind === 'failed' && song.latest_analysis
      ? m['library.try_again']()
      : state.status.kind === 'stems_expired'
        ? m['library.recreate_stems']()
        : undefined
  return (
    <li
      ref={area}
      data-slot="song-row"
      data-song={song.id}
      data-unavailable={unavailable || undefined}
      className="group/song relative flex min-w-0 items-center gap-x-4 border-b border-border py-3 max-sm:flex-wrap max-sm:gap-y-3"
    >
      <div
        data-vt-song="cover"
        style={glideName('cover', song.id)}
        className="w-14 shrink-0 self-start"
      >
        <SongCover song={song} small waiting className="rounded-media" />
      </div>
      <div
        data-vt-song="words"
        style={glideName('words', song.id)}
        className="flex min-w-0 flex-1 flex-col gap-0.5"
      >
        <Link
          to="/songs/$songId/practice"
          params={{ songId: song.id }}
          title={song.title}
          data-slot="song-tile-title"
          className="truncate text-label text-foreground underline-offset-4 after:absolute after:inset-0 group-hover/song:underline"
        >
          {song.title}
        </Link>
        <Status
          kind={state.kind}
          {...(state.progress === undefined ? {} : { progress: state.progress })}
        >
          {state.words}
        </Status>
        {state.detail && (
          <span
            data-slot="song-status-line"
            className="text-caption text-pretty text-muted-foreground tabular-nums"
          >
            {state.detail}
          </span>
        )}
      </div>
      {/* On a phone the action takes its own line, so the words keep the row's width. */}
      {action && (
        <div className="pointer-events-none relative z-10 max-sm:order-last max-sm:basis-full max-sm:pl-17 *:pointer-events-auto">
          <Button
            size="sm"
            loading={analyse.isPending}
            aria-label={`${action}: ${song.title}`}
            onClick={() => analyse.mutate('rerun')}
          >
            {action}
          </Button>
        </div>
      )}
      <SongMenu song={song} status={state.status} area={area} className="relative z-10 -mr-2" />
      {state.progress !== undefined && (
        <span
          aria-hidden
          className="absolute inset-x-0 -bottom-px h-0.5 origin-left bg-foreground transition-transform duration-(--duration-slow) ease-standard"
          style={{ transform: `scaleX(${state.progress})` }}
        />
      )}
    </li>
  )
}
