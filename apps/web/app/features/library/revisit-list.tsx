import type * as React from 'react'
import { m } from '@/lib/i18n'
import { type CoverSong, SongCover } from './song-cover'

export type RevisitClip = {
  id: string
  song: CoverSong
  /** The clip's name: "Bridge bends" */
  clip: string
  /** "Northbound Lights · 6 days ago · best 65 %" (`library.revisit_meta`) */
  meta: string
}

// "Worth a revisit" (27 §3.5): up to three clips not played for 5 days or more that have a best
// clean tempo, side by side, each with its song's cover, opening Practice on that clip
// (`renderLink` gives the link element around its name). Fed by the progress data (s39,
// library-progress.tsx).
export function RevisitList({
  clips,
  renderLink,
}: {
  clips: RevisitClip[]
  renderLink: (
    clip: RevisitClip,
    props: { className: string; children: React.ReactNode },
  ) => React.ReactElement
}) {
  return (
    <section aria-labelledby="revisit-title" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="revisit-title" className="text-title">
          {m['library.revisit']()}
        </h2>
        <p className="text-body-sm text-muted-foreground">{m['library.revisit_hint']()}</p>
      </header>
      <ul className="m-0 grid list-none gap-x-6 gap-y-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {clips.map((clip) => (
          <li key={clip.id} className="group/song relative flex min-w-0 items-center gap-3.5">
            <SongCover song={clip.song} small className="w-16 shrink-0 rounded-field" />
            <span className="flex min-w-0 flex-col gap-0.5">
              {renderLink(clip, {
                className:
                  'truncate text-label text-foreground underline-offset-4 after:absolute after:inset-0 group-hover/song:underline',
                children: clip.clip,
              })}
              <span className="line-clamp-2 text-caption text-pretty text-muted-foreground tabular-nums">
                {clip.meta}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
