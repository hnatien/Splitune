import { Link } from '@tanstack/react-router'
import type * as React from 'react'
import { m } from '@/lib/i18n'
import { buttonVariants } from '@/ui/button'
import { type Stage, StageList } from '@/ui/stage-list'
import { WorkerStatus } from '@/ui/worker-status'

// The waiting screen (27 §3.7.3, 29 §6): while a song's first analysis is queued or running its
// route shows the song's title, how far the analysis is and the way back, and nothing to play: no
// transport, notation, chords, mixer or audio. The practice screen takes its place once, when the
// analysis has finished.

export interface WaitingScreenProps {
  title: string
  artist?: string | null | undefined
  stages: Stage[]
  /** Overall progress, 0–100. */
  progress: number
  /** "about 4 min left"; left out while the machine is offline or a stage has no timing. */
  eta?: string | undefined
  /** The running stage in words. */
  current?: string | undefined
  /** What is being worked out, in a sentence. */
  lead: string
  /** The processing machine is offline: the song is queued. */
  offline?: boolean
  /** Anything that needs the learner first (an upload to resume, a failed upload). */
  children?: React.ReactNode
}

export function WaitingScreen({
  title,
  artist,
  stages,
  progress,
  eta,
  current,
  lead,
  offline = false,
  children,
}: WaitingScreenProps) {
  return (
    <section
      aria-labelledby="waiting-title"
      data-slot="waiting-screen"
      className="mx-auto flex w-full max-w-140 flex-col gap-6 px-4 pt-8 pb-10 sm:px-7 sm:pt-14"
    >
      <div className="flex flex-col gap-1.5">
        <h1 id="waiting-title" className="text-heading text-balance">
          {title}
        </h1>
        {artist && <p className="text-body text-muted-foreground">{artist}</p>}
        <p className="pt-1.5 text-body text-muted-foreground">{lead}</p>
      </div>
      {children}
      {offline && <WorkerStatus online={false} text={m['analysis.queued_offline']()} />}
      {stages.length > 0 && (
        <StageList
          stages={stages}
          progress={progress}
          progressLabel={m['practice.analysing']()}
          eta={eta}
          valueText={current}
        />
      )}
      <div className="flex flex-col items-start gap-3">
        <Link to="/library" className={buttonVariants({ variant: 'outline' })}>
          {m['practice.back_to_library']()}
        </Link>
        <p className="text-body-sm text-muted-foreground">{m['practice.waiting_leave']()}</p>
      </div>
    </section>
  )
}
