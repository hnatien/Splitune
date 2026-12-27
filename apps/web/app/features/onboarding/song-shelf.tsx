import { PlayIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { primeAudio } from '@/lib/audio-unlock'
import { m } from '@/lib/i18n'
import { INSTRUMENTS, type InstrumentName, instrumentLabel } from '@/lib/instruments'
import { cn } from '@/lib/utils'
import { SPINNER_DELAY_MS } from '@/ui/button'
import { Skeleton } from '@/ui/skeleton'
import { Spinner } from '@/ui/spinner'
import { InlineError } from '@/ui/status-message'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { INSTRUMENT_ICON } from '../library/instrument-icon'
import { ExampleCover } from './example-cover'
import { type ExampleSong, examplesFor } from './examples'
import { useOpenExample } from './open-example'

// The example songs as a shelf (27 §3.3): what you play over three songs you know, the easiest
// first. A song is one button and its press is the whole choice; it is also the gesture that lets
// practice start the loop by itself (audio-unlock.ts). /start is this shelf, and so is Change.

const LEVEL: Record<ExampleSong['level'], () => string> = {
  just_started: () => m['start.song_first'](),
  few_songs: () => m['start.song_step_up'](),
  returning: () => m['start.song_challenge'](),
}

/** What you play. On phones the icon stands over its name, so all six fit one row. */
export function InstrumentSwitch({
  value,
  onChange,
}: {
  value: InstrumentName
  onChange: (instrument: InstrumentName) => void
}) {
  return (
    <ToggleGroup
      indicator
      aria-label={m['start.instrument_title']()}
      value={[value]}
      onValueChange={([next]) => next && onChange(next as InstrumentName)}
      className="mx-auto max-sm:w-full max-sm:[--box:3.5rem] max-sm:before:inset-y-0"
    >
      {INSTRUMENTS.map((instrument) => {
        const Icon = INSTRUMENT_ICON[instrument]
        const label = instrumentLabel(instrument)
        return (
          <ToggleGroupItem
            key={instrument}
            value={instrument}
            className="max-sm:min-w-0 max-sm:flex-1 max-sm:flex-col max-sm:gap-1 max-sm:px-0 max-sm:text-caption max-sm:before:inset-y-0"
          >
            <Icon aria-hidden className="max-sm:size-5" />
            <span className="sm:hidden">
              {instrument === 'other' ? m['start.instrument_other_short']() : label}
            </span>
            <span className="max-sm:hidden">{label}</span>
          </ToggleGroupItem>
        )
      })}
    </ToggleGroup>
  )
}

// From 640 px a cover is as large as the column allows and the window's height leaves room for, so
// the page never scrolls (27 §3.3).
const GRID =
  'm-0 grid list-none gap-x-6 gap-y-2 p-0 sm:grid-cols-[repeat(3,minmax(0,clamp(8rem,34dvh,19rem)))] sm:justify-center'
const CARD = 'flex w-full items-center gap-3 text-left sm:flex-col sm:items-stretch'
const COVER = 'size-18 shrink-0 sm:size-auto sm:w-full'
// Focus goes round the cover alone, COVER's own box: round the whole card it would cut the text.
const COVER_FOCUS =
  'relative after:pointer-events-none after:absolute after:top-0 after:left-0 after:aspect-square after:w-18 after:rounded-cover focus-visible:outline-none focus-visible:after:outline-(length:--focus-width) focus-visible:after:outline-offset-3 focus-visible:after:outline-ring focus-visible:after:outline-solid sm:after:w-full'

export function SongShelf({
  examples,
  instrument,
  signedIn,
  current,
  onCurrent,
}: {
  examples: ExampleSong[]
  instrument: InstrumentName
  signedIn: boolean
  /** The song being practised (Change): marked, and its press only goes back to it. */
  current?: string | undefined
  onCurrent?: () => void
}) {
  const opener = useOpenExample(signedIn)
  const [pressed, setPressed] = useState<string>()
  return (
    <div className="flex flex-col gap-4">
      {/* Another instrument is another shelf: its covers arrive anew. */}
      <ul key={instrument} className={cn(GRID, 'stagger-children')}>
        {examplesFor(examples, instrument).map((example, index) => (
          <li
            key={example.id}
            className="animate-rise-in flex min-w-0"
            style={{ '--i': index * 2 } as React.CSSProperties}
          >
            <SongCard
              example={example}
              current={example.id === current}
              opening={opener.pending && pressed === example.id}
              disabled={opener.pending}
              onPress={() => {
                if (example.id === current) return onCurrent?.()
                primeAudio()
                setPressed(example.id)
                opener.open({ example, instrument })
              }}
            />
          </li>
        ))}
      </ul>
      {opener.failed && (
        <InlineError
          title={m['start.claim_failed']()}
          description={m['start.claim_failed_body']()}
        />
      )}
    </div>
  )
}

function SongCard({
  example,
  current,
  opening,
  disabled,
  onPress,
}: {
  example: ExampleSong
  current: boolean
  opening: boolean
  disabled: boolean
  onPress: () => void
}) {
  const busy = useLate(opening)
  const note = current ? m['start.song_current']() : LEVEL[example.level]()
  return (
    <button
      type="button"
      data-slot="song-card"
      aria-current={current || undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onPress}
      className={cn(CARD, COVER_FOCUS, 'group/song')}
    >
      <span className="relative block shrink-0">
        <ExampleCover example={example} className={COVER} />
        <PlayMark busy={busy} className="absolute right-3 bottom-3 size-11 max-sm:hidden" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-title">{example.title}</span>
        <span className="truncate text-body-sm text-muted-foreground">{example.artist}</span>
        <span className="text-caption text-muted-foreground">{note}</span>
      </span>
      <PlayMark busy={busy} className="size-10 sm:hidden" />
    </button>
  )
}

/** On the cover from 640 px, at the end of the row on phones. */
function PlayMark({ busy, className }: { busy: boolean; className: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-background text-foreground inset-ring inset-ring-border-strong transition-colors duration-(--duration-fast) ease-standard group-hover/song:bg-primary group-hover/song:text-primary-foreground group-hover/song:inset-ring-transparent group-focus-visible/song:bg-primary group-focus-visible/song:text-primary-foreground [&_svg]:size-4.5',
        className,
      )}
    >
      {busy ? <Spinner /> : <PlayIcon className="translate-x-px fill-current stroke-0" />}
    </span>
  )
}

/** True once `on` has lasted as long as a button waits before its spinner (26 §13). */
function useLate(on: boolean): boolean {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!on) return setLate(false)
    const timer = setTimeout(() => setLate(true), SPINNER_DELAY_MS)
    return () => clearTimeout(timer)
  }, [on])
  return late
}

/** The shelf's place while it loads (`shimmer`) or under a message, at the shelf's own size. */
export function ShelfFrame({
  shimmer = false,
  children,
}: {
  shimmer?: boolean
  children?: React.ReactNode
}) {
  return (
    <div className="relative">
      <div aria-hidden className={cn(GRID, !shimmer && 'invisible')}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={CARD}>
            <Skeleton className={cn(COVER, 'aspect-square rounded-cover')} />
            <div className="flex min-h-18 flex-1 flex-col justify-center gap-1.5 sm:min-h-16">
              <Skeleton className="h-4.5 w-36" />
              <Skeleton className="h-3.5 w-20" />
            </div>
          </div>
        ))}
      </div>
      {children && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center">
          {children}
        </div>
      )}
    </div>
  )
}
