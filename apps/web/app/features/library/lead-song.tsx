import type { LibrarySong } from '@splitune/contracts'
import { Link, useNavigate } from '@tanstack/react-router'
import { PlayIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import type { z } from 'zod'
import { formatDuration } from '@/lib/format'
import { m } from '@/lib/i18n'
import { youtubeStill } from '@/lib/youtube'
import { buttonVariants } from '@/ui/button'
import { Status } from '@/ui/status'
import { SongCover, useStill } from './song-cover'
import { SongMenu } from './song-menu'
import { markOpening, returningSong } from './song-transition'
import { StartPoint } from './start-point'
import { useSongState } from './use-song-state'

type Song = z.infer<typeof LibrarySong>

export type LeadSummary = {
  /** "Mara Quinn · Guitar · yesterday, 24 min" */
  meta: string
  /** The clip being worked on, in seconds of the song. */
  clip: { start: number; end: number } | undefined
  /** "Chorus riff, bars 25–28" (the lead), "Ladder at 75 % → 100 %", "Best clean 80 %" */
  notes: { label: string; lead: boolean }[]
}

// The song on the stand (27 §3.5): the one practised last, large, in the light of its own cover
// (the still blurred until only its colour is left, thin enough that every word keeps its
// contrast). Its waveform is where to start from: it opens at the place the learner stopped, and
// the page's one filled control says where practice will begin as that place is moved ("Resume at
// 1:01", "Start from 2:10"). The section is named "Pick up where you left off" for assistive tech.
export function LeadSong({
  song,
  summary,
  wide,
  draw = false,
}: {
  song: Song
  summary: LeadSummary
  wide: boolean
  /** Draw the waveform in, as the library opens for the first time. */
  draw?: boolean
}) {
  const area = useRef<HTMLElement>(null)
  const link = useRef<HTMLAnchorElement>(null)
  const navigate = useNavigate()
  const state = useSongState(song)
  const { still } = useStill(song)
  const stopped = song.player_state.position_s ?? 0
  const [picked, setPicked] = useState<number | null>(null)
  const start = picked ?? stopped
  const moved = Math.round(start) !== Math.round(stopped)
  const search = moved ? { at: Math.round(start) } : {}
  return (
    <section
      ref={area}
      aria-label={m['library.pick_up']()}
      data-slot="lead-song"
      data-song={song.id}
      data-opening={returningSong() === song.id ? '' : undefined}
      className="relative isolate grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-5 overflow-hidden rounded-dialog bg-panel p-4 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-x-7 sm:p-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-x-9"
    >
      {still && (
        // Blended inside its own square box: at the panel's rounded corners the picture's true
        // colour would show through as a hairline.
        <div
          aria-hidden
          data-slot="song-light"
          className="absolute inset-0 isolate -z-10 overflow-hidden bg-panel forced-colors:hidden"
        >
          <img
            src={youtubeStill(still)}
            alt=""
            decoding="async"
            className="song-light size-full object-cover"
          />
        </div>
      )}
      <Link
        to="/songs/$songId/practice"
        params={{ songId: song.id }}
        search={search}
        tabIndex={-1}
        aria-hidden
        onClick={markOpening}
        className="group/song self-start transition-transform duration-(--duration-base) ease-standard active:scale-[0.98] active:duration-(--duration-fast) sm:row-span-3"
      >
        <SongCover key={song.id} song={song} sharp />
      </Link>

      <div className="flex min-w-0 items-start gap-2 max-sm:self-center">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <h2 className="line-clamp-2 text-display text-balance max-sm:text-heading">
            {song.title}
          </h2>
          <p className="text-body text-pretty text-muted-foreground max-sm:text-body-sm">
            {summary.meta}
          </p>
          {state.words && <Status kind={state.kind}>{state.words}</Status>}
          {state.detail && (
            <p
              data-slot="song-status-line"
              className="text-caption text-pretty text-muted-foreground"
            >
              {state.detail}
            </p>
          )}
        </div>
        <SongMenu song={song} status={state.status} area={area} className="-mt-1.5 -mr-2" />
      </div>

      {song.waveform && song.duration_s ? (
        <div className="col-span-full flex flex-col gap-2 sm:col-span-1 sm:col-start-2 sm:self-end">
          <StartPoint
            levels={song.waveform}
            bars={wide ? 148 : 72}
            duration={song.duration_s}
            stopped={stopped}
            value={start}
            clip={summary.clip}
            draw={draw}
            onChange={setPicked}
            onStart={() => {
              if (link.current) markOpening({ currentTarget: link.current })
              void navigate({
                to: '/songs/$songId/practice',
                params: { songId: song.id },
                search,
              })
            }}
          />
          <div
            aria-hidden
            className="flex justify-between text-caption text-muted-foreground tabular-nums"
          >
            <span>{formatDuration(0)}</span>
            <span>{formatDuration(song.duration_s)}</span>
          </div>
        </div>
      ) : null}

      <div className="col-span-full flex min-w-0 items-center gap-x-6 gap-y-4 max-sm:flex-col-reverse max-sm:items-stretch sm:col-span-1 sm:col-start-2 sm:self-end">
        <Link
          ref={link}
          to="/songs/$songId/practice"
          params={{ songId: song.id }}
          search={search}
          onClick={markOpening}
          className={buttonVariants({
            variant: 'primary',
            size: 'lg',
            className: 'tabular-nums',
          })}
        >
          <PlayIcon aria-hidden className="fill-current" />
          {moved
            ? m['library.start_from']({ time: formatDuration(start) })
            : stopped > 0
              ? m['library.resume_at']({ time: formatDuration(stopped) })
              : m['library.resume']()}
        </Link>
        {summary.notes.length > 0 && (
          <ul className="m-0 flex min-w-0 list-none flex-wrap gap-x-5 gap-y-0.5 p-0 text-label-sm tabular-nums">
            {summary.notes.map((note) => (
              <li
                key={note.label}
                className={note.lead ? 'text-foreground' : 'font-normal text-muted-foreground'}
              >
                {note.label}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
