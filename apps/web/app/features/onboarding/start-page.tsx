import type { Instrument, Level } from '@splitune/contracts'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRightIcon, ChevronDownIcon, LinkIcon, MicIcon, UploadIcon } from 'lucide-react'
import type * as React from 'react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { z } from 'zod'
import { primeAudio } from '@/lib/audio-unlock'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button, buttonVariants } from '@/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu'
import { Skeleton } from '@/ui/skeleton'
import { InlineError } from '@/ui/status-message'
import { INSTRUMENT_ICON } from '../library/instrument-icon'
import { FocusShell } from '../shell/focus-shell'
import { answersOf } from './defaults'
import { borrowsGuitar, exampleFor, examplesQuery } from './examples'
import { useOpenExample } from './open-example'
import { instrumentLabel, LEVELS, levelHint, levelLabel, SongFacts } from './song-choices'
import { useStepViewed } from './song-parts'
import { SongSplit } from './song-split'

// /start (27 §3.3, 13 §1), laid out like a chat app's first screen (design_reference/
// claude-products §1–§4): a title, then one card in the middle of the screen that holds the whole
// task, like a composer: the song coming apart and what practice will open on, then under a
// hairline one toolbar row: the two answers as small pickers that open a menu (each choice says
// what it means; a pick closes it) and Start practising at the end. Splitune picks the one song
// that suits the answers; the learner never chooses a song. Everything is already chosen, so the
// press is the one action, and it is the gesture that lets the practice screen start the loop by
// itself (audio-unlock.ts). A song of one's own sits under the card as pills. The page is exactly
// the screen and the toolbar one line at every size. The answers live in the URL.

type InstrumentName = z.infer<typeof Instrument>
type LevelName = z.infer<typeof Level>

export interface StartSearch {
  instrument?: InstrumentName | undefined
  level?: LevelName | undefined
}

/** The card's placeholder shows only after this, so a quick load never flashes (claude-products §5). */
const PLACEHOLDER_DELAY_MS = 500

const INSTRUMENTS: InstrumentName[] = ['guitar', 'bass', 'piano', 'drums', 'vocals', 'other']

export function StartPage({
  search,
  profile,
  signedIn,
  go,
}: {
  search: StartSearch
  /** The signed-in learner's answers from Settings, used where the URL names none. */
  profile?: { instrument: InstrumentName | null; level: LevelName | null } | undefined
  signedIn: boolean
  /** Replaces the choices in the URL. */
  go: (search: StartSearch) => void
}) {
  const answers = answersOf({
    instrument: search.instrument ?? profile?.instrument ?? undefined,
    level: search.level ?? profile?.level ?? undefined,
  })
  const examples = useQuery(examplesQuery)
  const all = examples.data?.items ?? []
  const chosen = exampleFor(all, answers.instrument, answers.level)
  const opener = useOpenExample(signedIn)
  // The funnel starts once, with the answers the visitor arrived with.
  const [arrived] = useState(() => ({
    instrument: search.instrument ?? null,
    level: search.level ?? null,
  }))
  useStepViewed('instrument', arrived)
  const [late, setLate] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), PLACEHOLDER_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])
  const toolbar = useRef<HTMLDivElement>(null)
  const slide = useSlide(toolbar, `${answers.instrument}:${answers.level}`)
  const set = (next: StartSearch) => {
    slide()
    go({ ...answers, ...next })
  }

  return (
    <FocusShell exit={!signedIn} fill>
      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col justify-center gap-[clamp(1rem,3dvh,2.5rem)] px-4 pb-[calc(clamp(0.75rem,3dvh,3rem)+env(safe-area-inset-bottom))] sm:px-8">
        <header className="flex flex-col items-center gap-2 text-center">
          <h1 className="text-heading text-balance sm:text-display">{m['start.title']()}</h1>
          {/* The promise only beside the card that keeps it (and while it loads, so nothing moves). */}
          {!examples.isError && (examples.isPending || chosen) && (
            <p className="max-w-lg text-body-sm text-pretty text-muted-foreground sm:text-body [@media(max-height:46rem)]:hidden">
              {m['start.hint']()}
            </p>
          )}
        </header>

        {examples.isError ? (
          <CardFrame>
            <div
              role="alert"
              className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center"
            >
              <div className="flex flex-col gap-1">
                <p className="text-title text-balance">{m['start.examples_failed']()}</p>
                <p className="text-body-sm text-pretty text-muted-foreground">
                  {m['start.examples_failed_body']()}
                </p>
              </div>
              <Button variant="primary" onClick={() => void examples.refetch()}>
                {m['common.retry']()}
              </Button>
            </div>
          </CardFrame>
        ) : examples.isPending ? (
          <div role="status" aria-label={m['start.loading']()}>
            {late && <CardFrame shimmer />}
          </div>
        ) : !chosen ? (
          <CardFrame>
            <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-body text-pretty text-muted-foreground">
              {m['start.coming']()}
            </p>
          </CardFrame>
        ) : (
          <article
            data-slot="song-card"
            className="flex flex-col overflow-hidden rounded-tile bg-panel inset-ring inset-ring-border"
          >
            <SongSplit key={chosen.id} example={chosen} className={`${PICTURE} rounded-b-none`} />
            <SongFacts
              example={chosen}
              level={answers.level}
              borrowed={borrowsGuitar(all, answers.instrument)}
              className={FACTS}
            />
            {/* One line at every size: on a phone the instrument shows its icon and Start its
                arrow; past that the level's label gives way, never Start. */}
            <div ref={toolbar} data-slot="song-toolbar" className={TOOLBAR}>
              <Picker
                question={m['start.instrument_title']()}
                value={answers.instrument}
                label={instrumentLabel(answers.instrument)}
                icon={<InstrumentIcon value={answers.instrument} />}
                compact
                options={INSTRUMENTS.map((value) => ({
                  value,
                  label: instrumentLabel(value),
                  icon: <InstrumentIcon value={value} />,
                  ...(borrowsGuitar(all, value) ? { hint: m['start.borrowed_hint']() } : {}),
                }))}
                onChange={(instrument) => set({ instrument })}
              />
              <Picker
                question={m['start.level_title']()}
                value={answers.level}
                label={levelLabel(answers.level)}
                options={LEVELS.map((level) => ({
                  value: level.value,
                  label: level.label(),
                  hint: levelHint(level.value, borrowsGuitar(all, answers.instrument)),
                }))}
                onChange={(level) => set({ level })}
              />
              <Button
                variant="primary"
                className="ml-auto shrink-0 max-sm:size-11 max-sm:px-0"
                aria-label={m['start.start']()}
                loading={opener.pending}
                onClick={() => {
                  // The press is the gesture: the practice screen plays without asking for Play.
                  primeAudio()
                  opener.open({ example: chosen, ...answers })
                }}
              >
                <span className="max-sm:hidden">{m['start.start']()}</span>
                <ArrowRightIcon aria-hidden />
              </Button>
            </div>
          </article>
        )}
        {opener.failed && (
          <InlineError
            title={m['start.claim_failed']()}
            description={m['start.claim_failed_body']()}
          />
        )}
        <OwnSongs signedIn={signedIn} alone={examples.isError || (examples.isSuccess && !chosen)} />
      </div>
    </FocusShell>
  )
}

// The card's three parts, shared with its placeholder so loading, failing and loaded are one size.
const PICTURE = 'h-[clamp(6rem,21dvh,14rem)]'
const FACTS = 'px-4 py-[clamp(0.75rem,2dvh,1.25rem)] sm:px-6'
const TOOLBAR = 'flex flex-nowrap items-center gap-2 border-t border-border p-3 sm:px-4'

/**
 * The song card's frame at the card's size: shimmering parts while the songs load, else blank
 * parts under a message laid over the middle (the failed and empty states).
 */
function CardFrame({
  shimmer = false,
  children,
}: {
  shimmer?: boolean
  children?: React.ReactNode
}) {
  const part = shimmer ? '' : 'invisible'
  return (
    <div className="relative flex flex-col overflow-hidden rounded-tile bg-panel inset-ring inset-ring-border">
      <Skeleton className={cn(PICTURE, 'rounded-none', part)} />
      <div
        aria-hidden
        className={cn(
          FACTS,
          'flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6',
          part,
        )}
      >
        <div className="flex flex-col gap-0.5">
          <Skeleton className="h-[1lh] w-32 text-title sm:text-heading" />
          <Skeleton className="h-[1lh] w-28 text-body-sm" />
        </div>
        <div className="grid grid-cols-3 gap-x-5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col gap-0.5">
              <Skeleton className="h-[1lh] w-14 text-caption" />
              <Skeleton className="h-[1lh] w-12 text-label" />
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden className={cn(TOOLBAR, part)}>
        <Skeleton className="h-9 w-16 rounded-full sm:w-28" />
        <Skeleton className="h-9 w-28 rounded-full" />
        <Skeleton className="ml-auto h-9 w-36 rounded-full max-sm:size-11" />
      </div>
      {children}
    </div>
  )
}

/**
 * When a picker's label changes width, the controls after it slide to their new places instead of
 * jumping (transform only; nothing moves under reduced motion, where every duration is 0). Call
 * the returned function just before the change; the slide plays once the new layout is in.
 */
function useSlide(ref: React.RefObject<HTMLElement | null>, key: string) {
  const before = useRef<Map<Element, number> | null>(null)
  useLayoutEffect(() => {
    const root = ref.current
    const last = before.current
    before.current = null
    if (!root || !last || !key) return
    const style = getComputedStyle(root)
    const duration = Number.parseFloat(style.getPropertyValue('--duration-slow')) || 0
    if (duration === 0) return
    for (const element of root.children) {
      const from = last.get(element)
      const dx = from === undefined ? 0 : from - element.getBoundingClientRect().left
      if (Math.abs(dx) < 0.5) continue
      const easing = style.getPropertyValue('--ease-glide').trim()
      element.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], {
        duration,
        ...(easing ? { easing } : {}),
      })
    }
  }, [ref, key])
  return () => {
    const root = ref.current
    if (!root) return
    before.current = new Map(
      [...root.children].map((element) => [element, element.getBoundingClientRect().left]),
    )
  }
}

function InstrumentIcon({ value }: { value: InstrumentName }) {
  const Icon = INSTRUMENT_ICON[value]
  return <Icon aria-hidden />
}

/**
 * A default as a small label in the card's toolbar that opens its choices (claude-products §2):
 * the question heads the menu, each choice says what it means in one line, and a pick closes it.
 */
function Picker<T extends string>({
  question,
  value,
  label,
  icon,
  options,
  onChange,
  compact = false,
}: {
  question: string
  value: T
  label: string
  icon?: React.ReactNode
  options: {
    value: T
    label: string
    hint?: string
    badge?: string | undefined
    icon?: React.ReactNode
  }[]
  onChange: (value: T) => void
  /** On a phone, the icon alone names the choice (the label stays for assistive tech). */
  compact?: boolean
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className={cn('min-w-0', compact ? 'shrink-0' : 'shrink')}
          />
        }
      >
        {icon}
        <span className="sr-only">{question} </span>
        <span
          key={label}
          className={cn('animate-rise-in min-w-0 truncate', compact && 'max-sm:sr-only')}
        >
          {label}
        </span>
        <ChevronDownIcon aria-hidden className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{question}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
            {options.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick>
                {option.icon}
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex items-center gap-2">
                    {option.label}
                    {option.badge && (
                      <span className="rounded-full px-2 py-0.5 text-caption text-muted-foreground inset-ring inset-ring-border-strong">
                        {option.badge}
                      </span>
                    )}
                  </span>
                  {option.hint && (
                    <span className="text-body-sm text-muted-foreground">{option.hint}</span>
                  )}
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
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
 * A song of one's own, as pills under the card like a chat app's suggestions: through creating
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
        <p className="text-caption text-pretty text-muted-foreground [@media(max-height:46rem)]:hidden">
          {m['start.own_account']()}
        </p>
      )}
    </section>
  )
}
