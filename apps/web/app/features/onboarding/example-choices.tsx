import type { Instrument, Level } from '@splitune/contracts'
import { Link } from '@tanstack/react-router'
import { useId } from 'react'
import type { z } from 'zod'
import { primeAudio } from '@/lib/audio-unlock'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { InlineError } from '@/ui/status-message'
import { borrowsGuitar, type ExampleSong, exampleFor } from './examples'
import { type ExampleChoice, useOpenExample } from './open-example'
import { InstrumentTiles, LevelControl, SongFacts } from './song-choices'

// The answers behind an example song, in the guide's Change sheet (27 §3.3): what you play and how
// long you've played, each saying what it means, today's answers already chosen. Splitune picks
// the one song that suits them (13 §1) and shows what practice will open on, so "Play this" works
// without touching anything. The press is the gesture that lets the practice screen start the
// loop by itself (audio-unlock.ts).

type InstrumentName = z.infer<typeof Instrument>
type LevelName = z.infer<typeof Level>

export interface Draft {
  instrument: InstrumentName
  level: LevelName
}

export function ExampleChoices({
  examples,
  draft,
  onDraft,
  signedIn,
  same,
  onSame,
}: {
  examples: ExampleSong[]
  draft: Draft
  onDraft: (next: Draft) => void
  signedIn: boolean
  /** The example already open: pressing Play this on it only closes the sheet. */
  same?: ExampleChoice | undefined
  onSame?: (() => void) | undefined
}) {
  const chosen = exampleFor(examples, draft.instrument, draft.level)
  const borrowed = borrowsGuitar(examples, draft.instrument)
  const opener = useOpenExample(signedIn)
  const instrumentId = useId()
  const levelId = useId()

  const play = () => {
    if (!chosen) return
    if (
      same &&
      chosen.id === same.example.id &&
      draft.instrument === same.instrument &&
      draft.level === same.level
    ) {
      onSame?.()
      return
    }
    primeAudio()
    opener.open({ example: chosen, instrument: draft.instrument, level: draft.level })
  }

  const heading = 'text-title [@media(max-height:46rem)]:text-label'
  const section = 'flex flex-col gap-[clamp(0.5rem,1.4dvh,0.75rem)]'
  return (
    <div
      data-slot="example-choices"
      className="flex flex-col gap-[clamp(0.75rem,2dvh,1.25rem)] sm:grid sm:grid-cols-2 sm:gap-x-8"
    >
      <div className="flex flex-col gap-[clamp(0.75rem,2.4dvh,2rem)]">
        <section aria-labelledby={instrumentId} className={section}>
          <h3 id={instrumentId} className={heading}>
            {m['start.instrument_title']()}
          </h3>
          <InstrumentTiles
            labelledBy={instrumentId}
            value={draft.instrument}
            onChange={(instrument) => onDraft({ ...draft, instrument })}
          />
          {/* Why the song below is a guitar one (13 §1); on a short screen its card says so. */}
          {borrowed && (
            <p className="animate-rise-in px-1 text-body-sm text-pretty text-muted-foreground [@media(max-height:46rem)]:hidden">
              {m['start.borrowed_hint']()}
            </p>
          )}
        </section>
        <section aria-labelledby={levelId} className={section}>
          <h3 id={levelId} className={heading}>
            {m['start.level_title']()}
          </h3>
          <LevelControl
            labelledBy={levelId}
            value={draft.level}
            onChange={(level) => onDraft({ ...draft, level })}
            borrowed={borrowed}
          />
        </section>
      </div>
      <div className="flex flex-col justify-end gap-[clamp(0.75rem,2.4dvh,2rem)]">
        {chosen ? (
          <SongFacts
            example={chosen}
            level={draft.level}
            borrowed={borrowed}
            className="rounded-tile bg-panel p-4 inset-ring inset-ring-border sm:flex-col sm:items-stretch"
          />
        ) : (
          <InlineError tone="info" title={m['start.coming']()} />
        )}
        {opener.failed && (
          <InlineError
            title={m['start.claim_failed']()}
            description={m['start.claim_failed_body']()}
          />
        )}
        <div data-slot="example-action" className="flex flex-col gap-3">
          {chosen && (
            <Button variant="primary" size="lg" block loading={opener.pending} onClick={play}>
              {m['start.play_this']()}
            </Button>
          )}
          {/* On a short screen, Play this is the one thing under the song: the sheet never
              scrolls (27 §3.3). */}
          <div className="[@media(max-height:46rem)]:hidden">
            <OwnSong signedIn={signedIn} />
          </div>
        </div>
      </div>
    </div>
  )
}

/** A song of one's own, after an account when signed out (27 §3.3). */
function OwnSong({ signedIn }: { signedIn: boolean }) {
  return (
    <p className="flex flex-wrap items-baseline justify-center gap-x-2 gap-y-1 text-center text-body-sm text-muted-foreground">
      <span>{m['start.own_lead']()}</span>
      {signedIn ? (
        <Link
          to="/library"
          search={{ add: 'file' }}
          className="text-label-sm text-foreground underline underline-offset-4"
        >
          {m['nav.add_song']()}
        </Link>
      ) : (
        <Link
          to="/auth/sign-up"
          search={{ next: '/library?add=file' }}
          className="text-label-sm text-foreground underline underline-offset-4"
        >
          {m['start.own_sign_up']()}
        </Link>
      )}
    </p>
  )
}
