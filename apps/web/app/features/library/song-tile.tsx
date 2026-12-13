import type { LibrarySong } from '@splitune/contracts'
import { Link } from '@tanstack/react-router'
import { PlayIcon } from 'lucide-react'
import { type CSSProperties, useRef } from 'react'
import type { z } from 'zod'
import { formatDuration } from '@/lib/format'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import { Status } from '@/ui/status'
import { SongCover } from './song-cover'
import { SongMenu } from './song-menu'
import { glideName, markOpening, returningSong } from './song-transition'
import { useSongState } from './use-song-state'

type Song = z.infer<typeof LibrarySong>

// One song on the shelf (27 §3.5): its cover, the title and "{artist} · {part}". Nothing else is
// said of a song that is simply ready; a song that is less than that (chords only, partial, being
// analysed again) says so under it. The whole entry opens Practice and a right-click anywhere on
// it opens its menu. Under a mouse the cover comes forward a little and shows a play disc.
export function SongTile({
  song,
  index,
  enter = false,
  unavailable = false,
}: {
  song: Song
  index: number
  /** Rise in, one after another, as the library opens for the first time. */
  enter?: boolean
  /** Offline and needing the server (27 §4): "Needs connection". */
  unavailable?: boolean
}) {
  const area = useRef<HTMLLIElement>(null)
  const state = useSongState(song, { unavailable })
  // The part the song is on and, once an analysis has found several, how many it has (29 §6).
  const meta = [
    song.artist,
    instrumentLabel(song.instrument),
    song.parts.length > 1 ? m['library.parts_count']({ count: String(song.parts.length) }) : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <li
      ref={area}
      data-slot="song-tile"
      data-song={song.id}
      data-opening={returningSong() === song.id ? '' : undefined}
      data-unavailable={unavailable || undefined}
      className={cn('group/song relative flex min-w-0 flex-col gap-3', enter && 'animate-rise-in')}
      style={{ '--i': index } as CSSProperties}
    >
      <div
        data-vt-song="cover"
        style={glideName('cover', song.id)}
        className="transition-transform duration-(--duration-base) ease-standard group-has-[a:active]/song:scale-[0.98] group-has-[a:active]/song:duration-(--duration-fast)"
      >
        <SongCover song={song} waiting={unavailable}>
          {!unavailable && (
            <span
              aria-hidden
              className="absolute right-3 bottom-3 grid size-11 translate-y-1 place-items-center rounded-full bg-primary text-primary-foreground opacity-0 transition-[opacity,transform] duration-(--duration-base) ease-standard pointer-coarse:hidden group-hover/song:translate-y-0 group-hover/song:opacity-100 group-has-[a:focus-visible]/song:translate-y-0 group-has-[a:focus-visible]/song:opacity-100"
            >
              <PlayIcon className="size-5 translate-x-px fill-current" />
            </span>
          )}
        </SongCover>
      </div>
      <div
        data-vt-song="words"
        style={glideName('words', song.id)}
        className="flex items-start gap-1"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Link
            to="/songs/$songId/practice"
            params={{ songId: song.id }}
            title={song.title}
            data-slot="song-tile-title"
            onClick={markOpening}
            className="line-clamp-2 text-label text-pretty text-foreground after:absolute after:inset-0 after:rounded-cover focus-visible:outline-none focus-visible:after:outline-(length:--focus-width) focus-visible:after:outline-offset-4 focus-visible:after:outline-ring focus-visible:after:outline-solid"
          >
            {song.title}
          </Link>
          <span className="truncate text-body-sm text-muted-foreground">
            {meta}
            {song.duration_s !== null && (
              <span className="sr-only"> · {formatDuration(song.duration_s)}</span>
            )}
          </span>
          {state.words && (
            <Status kind={state.kind} className="mt-1">
              {state.words}
            </Status>
          )}
          {state.detail && (
            <span
              data-slot="song-status-line"
              className="text-caption text-pretty text-muted-foreground"
            >
              {state.detail}
            </span>
          )}
        </div>
        <SongMenu
          song={song}
          status={state.status}
          area={area}
          className="relative z-10 -mt-3 -mr-3 pointer-fine:not-group-hover/song:not-focus-visible:not-data-popup-open:opacity-0"
        />
      </div>
    </li>
  )
}
