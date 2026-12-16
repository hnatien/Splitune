import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CheckCheckIcon, CloudUploadIcon, PlayIcon, RepeatIcon } from 'lucide-react'
import type * as React from 'react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { analytics } from '@/lib/analytics'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button, buttonVariants } from '@/ui/button'
import { usePractice } from '../practice/practice-context'
import { usePracticeUi } from '../practice/practice-store'
import { examplesQuery } from './examples'
import { guestStore } from './guest-store'
import { type Answers, partOf, useStepViewed } from './song-parts'

// The guide on a visitor's example song (27 §3.3, 13 §1, s47 direction), inside its practice
// screen (loaded by the practice route for ?guide). One tip at a time, a small card in the page's
// flow above the song map with a dot for each of the four steps, so it never covers the music,
// the transport or a control. Nothing shows while the song opens: the practice screen loads the
// way it does for any song (its loading screen, then the transport waiting on the audio), and the
// card opens into its place only once the part is ready to play. First what will play and that
// Play (or Space) starts it (no autoplay); once playing, the loop it set; after a pass, how to
// mark it. Each line goes with "Got it" or Escape and does not come back. After a
// completed pass, once playback has stopped, "Save your progress?" (never mid-pass); dismissed, it
// stays one line away.

const BUSY = new Set(['countIn', 'playing', 'loopRest', 'assess', 'audition'])

const NO_ANSWERS: Answers = { instrument: null, level: null }

type Line = 'start' | 'loop' | 'pass' | 'save'

/** The guide's four steps, in the order a visitor meets them. */
const STEPS: readonly Line[] = ['start', 'loop', 'pass', 'save']

const MARK: Record<Line, React.ReactNode> = {
  start: <PlayIcon />,
  loop: <RepeatIcon />,
  pass: <CheckCheckIcon />,
  save: <CloudUploadIcon />,
}

/** Where the visitor is in the four: a dot for each, the current one a short ink capsule. */
function Steps({ current }: { current: number }) {
  return (
    <span aria-hidden className="flex items-center gap-1">
      {STEPS.map((step, index) => (
        <span
          key={step}
          className={cn(
            'h-1 rounded-full transition-[width,background-color] duration-(--duration-glide) ease-glide',
            index === current
              ? 'w-4 bg-foreground'
              : index < current
                ? 'w-1 bg-muted-foreground'
                : 'w-1 bg-edge',
          )}
        />
      ))}
    </span>
  )
}

/** Back to the focus sink (12 §8), so the practice keys and the pedal keep working. */
function refocusPage() {
  document.getElementById('main')?.focus({ preventScroll: true })
}

// The sign-in form loads with the first completed pass, not with the practice screen.
const SaveSheet = lazy(() =>
  import('./save-sheet').then((module) => ({ default: module.SaveSheet })),
)

export function OnboardingGuide() {
  const practice = usePractice()
  const { player, state, songId } = practice
  const examples = useQuery(examplesQuery)
  const example = examples.data?.items.find((e) => e.song.id === songId)
  // The visitor's onboarding answers (for the funnel events and the way back); events wait for them.
  const [answers, setAnswers] = useState<(Answers & { landedAt: number }) | undefined>()
  useEffect(() => {
    void guestStore
      .all('profile')
      .then(([profile]) =>
        setAnswers(profile ?? { instrument: null, level: null, landedAt: Date.now() }),
      )
  }, [])
  const known = answers ?? NO_ANSWERS
  const [played, setPlayed] = useState(false)
  const [dismissed, setDismissed] = useState<ReadonlySet<Line>>(new Set())
  const [saveDismissed, setSaveDismissed] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const shownAt = useRef(performance.now())
  const promptPass = usePracticeUi((s) => s.promptPass)
  // Everything the first line names is known and Play works: the audio, the loop it set, the song.
  const ready = practice.audioStatus === 'ready' && player.loop !== null && example !== undefined
  useStepViewed('song', known, answers !== undefined)
  useStepViewed('loop', known, answers !== undefined && played)
  useEffect(() => {
    if (example) analytics.track('example_song_opened', { example_id: example.id })
  }, [example])

  useEffect(() => {
    if (state === 'countIn' || state === 'playing') setPlayed(true)
  }, [state])

  // Time to the isolated part (16 §2), from the practice screen opening to the music starting.
  const heard = useRef(false)
  useEffect(() => {
    if (heard.current || state !== 'playing') return
    heard.current = true
    analytics.track('first_isolated_playback', {
      ms_since_song_selected: Math.round(performance.now() - shownAt.current),
      source: 'example',
    })
  }, [state])

  // Time to the first slowed loop (16 §2), from landing on /start to the first full pass.
  const looped = useRef(false)
  useEffect(() => {
    if (looped.current || !answers || player.pass < 1 || player.speedPct >= 100) return
    looped.current = true
    analytics.track('first_loop_reduced_speed', {
      ms_since_landing: Math.max(0, Date.now() - answers.landedAt),
      tempo_pct: player.speedPct,
    })
  }, [player.pass, player.speedPct, answers])

  const offerSave = player.pass >= 1 && !BUSY.has(state)
  useEffect(() => {
    if (offerSave && !saveDismissed) setSaveOpen(true)
  }, [offerSave, saveDismissed])
  useStepViewed('save', known, answers !== undefined && saveOpen)

  const line: Line | null = !played
    ? dismissed.has('start')
      ? null
      : 'start'
    : promptPass > 0 && !dismissed.has('pass')
      ? 'pass'
      : saveDismissed && player.pass >= 1 && !dismissed.has('save')
        ? 'save'
        : promptPass === 0 && player.pass < 1 && player.loop && !dismissed.has('loop')
          ? 'loop'
          : null

  const box = useRef<HTMLDivElement>(null)
  const dismiss = (which: Line) => {
    setDismissed((before) => new Set(before).add(which))
    refocusPage()
  }
  // Escape dismisses the line from the page itself, never from a field, a menu or a panel.
  useEffect(() => {
    if (!line) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target
      const onPage =
        target === document.body ||
        (target instanceof HTMLElement && target.id === 'main') ||
        (target instanceof Node && Boolean(box.current?.contains(target)))
      if (!onPage) return
      setDismissed((before) => new Set(before).add(line))
      refocusPage()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [line])

  const bars = player.loop
    ? `${player.loop.startBar + 1}–${player.loop.endBar + 1}`
    : example
      ? `${example.loop.start_bar + 1}–${example.loop.end_bar + 1}`
      : ''
  const speed = formatPercent(player.speedPct)
  const gotIt = (which: Line) => (
    <Button variant="quiet" size="sm" shortcut="Esc" onClick={() => dismiss(which)}>
      {m['start.got_it']()}
    </Button>
  )

  let content: { title: string; actions: React.ReactNode } | null = null
  if (line === 'start' && ready && example) {
    content = {
      title: m['start.guide_start']({ title: example.title, part: partOf(example), bars, speed }),
      actions: (
        <>
          <Link
            to="/start"
            search={{
              ...(known.instrument ? { instrument: known.instrument } : {}),
              ...(known.level ? { level: known.level } : {}),
              ...(example ? { song: example.id } : {}),
            }}
            // On phones Back and Exit lead there too; the line keeps to one action.
            className={buttonVariants({ variant: 'quiet', size: 'sm', className: 'max-sm:hidden' })}
          >
            {m['start.change_song']()}
          </Link>
          {gotIt('start')}
        </>
      ),
    }
  } else if (line === 'loop') {
    content = { title: m['start.coach_loop']({ bars, speed }), actions: gotIt('loop') }
  } else if (line === 'pass') {
    content = { title: m['start.coach_pass'](), actions: gotIt('pass') }
  } else if (line === 'save') {
    content = {
      title: m['start.saved_here'](),
      actions: (
        <>
          <Button variant="outline" size="sm" onClick={() => setSaveOpen(true)}>
            {m['start.save_progress']()}
          </Button>
          {gotIt('save')}
        </>
      ),
    }
  }
  return (
    <>
      {content && line && (
        <div
          ref={box}
          role="status"
          data-slot="onboarding-guide"
          // First in the practice page's column, above the song map: it takes its own room and
          // covers nothing. A card with what the step is about (its mark, its words) and where the
          // visitor is in the four (hear it, loop it, mark a pass, keep it); each new line rises
          // into the same place. The actions never wrap under the words, so on a phone the card
          // stays as short as it can. It opens its room as it arrives, so the song map below glides
          // down rather than jumping.
          className="guide-reveal shrink-0"
        >
          <div className="min-h-0 overflow-hidden px-2 pt-2 pb-1 sm:px-3">
            <div
              key={line}
              className="animate-rise-in relative flex items-center gap-3 overflow-hidden rounded-panel bg-panel py-1.5 pr-1.5 pl-2 inset-ring inset-ring-border sm:gap-4 sm:pl-2.5"
            >
              <span
                aria-hidden
                className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-raised text-foreground inset-ring inset-ring-border [&_svg]:size-4 [&_svg]:stroke-[1.8]"
              >
                {MARK[line]}
                {line === 'start' && (
                  <span className="guide-ping absolute inset-0 rounded-full inset-ring-[1.5px] inset-ring-foreground" />
                )}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1 py-1">
                <p className="text-body-sm text-pretty text-foreground">{content.title}</p>
                <Steps current={STEPS.indexOf(line)} />
              </div>
              <div className="flex shrink-0 items-center gap-1">{content.actions}</div>
            </div>
          </div>
        </div>
      )}
      {player.pass >= 1 && (
        <Suspense fallback={null}>
          <SaveSheet
            open={saveOpen}
            summary={
              example ? { title: example.title, bars, speed, passes: player.pass } : undefined
            }
            onClose={() => {
              setSaveOpen(false)
              setSaveDismissed(true)
            }}
          />
        </Suspense>
      )}
    </>
  )
}
