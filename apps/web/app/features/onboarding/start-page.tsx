import type { Instrument } from '@splitune/contracts'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { LinkIcon, MicIcon, UploadIcon } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import type { z } from 'zod'
import { m } from '@/lib/i18n'
import { Button, buttonVariants } from '@/ui/button'
import { FocusShell } from '../shell/focus-shell'
import { DEFAULT_INSTRUMENT } from './defaults'
import { borrowsGuitar, examplesQuery } from './examples'
import { InstrumentSwitch, ShelfFrame, SongShelf } from './song-shelf'
import { useStepViewed } from './step-viewed'

// /start (27 §3.3, 13 §1): one claim, what you play, and three songs you know with your part drawn
// on them. Nothing is asked first and nothing has to be confirmed: pressing a song plays it. A song
// of one's own waits quietly under the shelf. The instrument lives in the URL.

type InstrumentName = z.infer<typeof Instrument>

export interface StartSearch {
  instrument?: InstrumentName | undefined
}

/** The placeholder shows only after this, so a quick load never flashes (claude-products §5). */
const PLACEHOLDER_DELAY_MS = 500

export function StartPage({
  search,
  profile,
  signedIn,
  go,
}: {
  search: StartSearch
  /** The signed-in learner's instrument from Settings, used where the URL names none. */
  profile?: { instrument: InstrumentName | null } | undefined
  signedIn: boolean
  /** Replaces the choice in the URL. */
  go: (search: StartSearch) => void
}) {
  const instrument = search.instrument ?? profile?.instrument ?? DEFAULT_INSTRUMENT
  const examples = useQuery(examplesQuery)
  const all = examples.data?.items ?? []
  const none = examples.isSuccess && all.length === 0
  // The funnel starts once, with the instrument the visitor arrived with.
  const [arrived] = useState(search.instrument ?? null)
  useStepViewed('instrument', arrived)
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), PLACEHOLDER_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <FocusShell exit={!signedIn}>
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-[clamp(1rem,4dvh,2.75rem)] px-4 pt-2 pb-[clamp(1rem,5dvh,4rem)] sm:px-8">
        <header className="flex flex-col items-center gap-2 text-center">
          <h1 className="text-heading text-balance sm:text-display">{m['start.title']()}</h1>
          {/* The promise only beside the songs that keep it (and while they load, so nothing moves). */}
          {!examples.isError && !none && (
            <p className="max-w-lg text-body-sm text-pretty text-muted-foreground sm:text-body">
              {borrowsGuitar(all, instrument) ? m['start.hint_borrowed']() : m['start.hint']()}
            </p>
          )}
        </header>

        <div className="flex flex-col gap-[clamp(1rem,3dvh,2rem)]">
          {!examples.isError && !none && (
            <InstrumentSwitch value={instrument} onChange={(next) => go({ instrument: next })} />
          )}
          {examples.isError ? (
            <ShelfFrame>
              <div role="alert" className="flex flex-col gap-1">
                <p className="text-title text-balance">{m['start.examples_failed']()}</p>
                <p className="text-body-sm text-pretty text-muted-foreground">
                  {m['start.examples_failed_body']()}
                </p>
              </div>
              <Button variant="primary" onClick={() => void examples.refetch()}>
                {m['common.retry']()}
              </Button>
            </ShelfFrame>
          ) : examples.isPending ? (
            <div role="status" aria-label={m['start.loading']()}>
              <ShelfFrame loading={late} />
            </div>
          ) : none ? (
            <ShelfFrame>
              <p className="max-w-sm text-body text-pretty text-muted-foreground">
                {m['start.coming']()}
              </p>
            </ShelfFrame>
          ) : (
            <SongShelf examples={all} instrument={instrument} signedIn={signedIn} />
          )}
        </div>

        <OwnSongs signedIn={signedIn} alone={examples.isError || none} />
      </div>
    </FocusShell>
  )
}

const SOURCES = [
  {
    add: 'file',
    icon: <UploadIcon aria-hidden />,
    label: () => m['start.own_file'](),
    short: () => m['start.own_file_short'](),
  },
  {
    add: 'link',
    icon: <LinkIcon aria-hidden />,
    label: () => m['start.own_link'](),
    short: () => m['start.own_link_short'](),
  },
  {
    add: 'record',
    icon: <MicIcon aria-hidden />,
    label: () => m['start.record'](),
    short: () => m['start.own_record_short'](),
  },
] as const

/**
 * A song of one's own, as pills under the shelf: through creating
 * an account when signed out, straight to Add song on that tab when signed in.
 */
function OwnSongs({ signedIn, alone }: { signedIn: boolean; alone: boolean }) {
  const id = useId()
  const pill = buttonVariants({ variant: 'outline', size: 'sm' })
  return (
    <section aria-labelledby={id} className="flex flex-col items-center gap-2 text-center">
      <h2 id={id} className="text-body-sm text-muted-foreground">
        {alone ? m['start.own_lead_alone']() : m['start.own_lead']()}
      </h2>
      <ul className="m-0 flex list-none flex-wrap justify-center gap-2 p-0">
        {SOURCES.map((source) => (
          <li key={source.add} className="flex">
            {signedIn ? (
              <Link to="/library" search={{ add: source.add }} className={pill}>
                {source.icon}
                <span className="max-sm:hidden">{source.label()}</span>
                <span className="sm:hidden">{source.short()}</span>
              </Link>
            ) : (
              <Link
                to="/auth/sign-up"
                search={{ next: `/library?add=${source.add}` }}
                className={pill}
              >
                {source.icon}
                <span className="max-sm:hidden">{source.label()}</span>
                <span className="sm:hidden">{source.short()}</span>
              </Link>
            )}
          </li>
        ))}
      </ul>
      {!signedIn && (
        <p className="text-caption text-pretty text-muted-foreground">{m['start.own_account']()}</p>
      )}
    </section>
  )
}
