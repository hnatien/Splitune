import type { Instrument, Level } from '@splitune/contracts'
import { useQuery } from '@tanstack/react-query'
import { CheckCheckIcon, CloudUploadIcon, PlayIcon, RepeatIcon, XIcon } from 'lucide-react'
import type * as React from 'react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { z } from 'zod'
import { analytics } from '@/lib/analytics'
import { formatPercent } from '@/lib/format'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { Spinner } from '@/ui/spinner'
import { usePractice } from '../practice/practice-context'
import { usePracticeUi } from '../practice/practice-store'
import { DEFAULT_INSTRUMENT, DEFAULT_LEVEL } from './defaults'
import { examplesQuery } from './examples'
import { guestStore } from './guest-store'
import { instrumentLabel, levelLabel } from './song-choices'
import { type Answers, useStepViewed } from './song-parts'

// The guide on an example song (27 §3.3, 13 §1; design_reference/claude-products §1–§3). One strip
// in the page's flow above the song map, so it never covers the music, the transport or a control.
// It says what is happening now and moves on by itself: getting the song ready, playing it (on its
// own when the press that opened the screen unlocked audio, else "press Play"), the loop, how to
// rate a pass, then "Save your progress?" once a pass is done and playback has stopped (never
// mid-pass). Change opens the choices behind the song; the strip keeps one height throughout, so
// nothing under it moves while the learner plays.

type InstrumentName = z.infer<typeof Instrument>
type LevelName = z.infer<typeof Level>

const BUSY = new Set(['countIn', 'playing', 'loopRest', 'assess', 'audition'])
/** How long the strip waits for the first loop to start by itself before it asks for Play. */
const STALL_MS = 3000

type Moment = 'opening' | 'press' | 'loop' | 'rate' | 'save'

const MARK: Record<Exclude<Moment, 'opening'>, React.ReactNode> = {
  press: <PlayIcon />,
  loop: <RepeatIcon />,
  rate: <CheckCheckIcon />,
  save: <CloudUploadIcon />,
}

/** Back to the focus sink (12 §8), so the practice keys and the pedal keep working. */
function refocusPage() {
  document.getElementById('main')?.focus({ preventScroll: true })
}

// The sign-in form loads when it is asked for, the choices when Change is pressed.
const SaveSheet = lazy(() =>
  import('./save-sheet').then((module) => ({ default: module.SaveSheet })),
)
const ExampleChooser = lazy(() =>
  import('./example-chooser').then((module) => ({ default: module.ExampleChooser })),
)

export function OnboardingGuide({ exampleId, answers }: { exampleId: string; answers: Answers }) {
  const practice = usePractice()
  const { player, state, guest } = practice
  const examples = useQuery(examplesQuery)
  const example = examples.data?.items.find((e) => e.id === exampleId)
  const instrument: InstrumentName = answers.instrument ?? DEFAULT_INSTRUMENT
  const level: LevelName = answers.level ?? DEFAULT_LEVEL
  // When the visitor first landed (time to the first slowed loop, 16 §2); events wait for it.
  const [landedAt, setLandedAt] = useState<number | undefined>()
  useEffect(() => {
    void guestStore.all('profile').then(([profile]) => setLandedAt(profile?.landedAt ?? Date.now()))
  }, [])
  const known = landedAt !== undefined
  const [played, setPlayed] = useState(false)
  const [rated, setRated] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [saveDeclined, setSaveDeclined] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [chooserOpen, setChooserOpen] = useState(false)
  // Each sheet loads on its first opening and stays mounted after, so it can animate out.
  const [asked, setAsked] = useState({ save: false, chooser: false })
  const shownAt = useRef(performance.now())
  const promptPass = usePracticeUi((s) => s.promptPass)
  // Everything the strip names is known and Play works: the audio, the loop it set, the song.
  const ready =
    practice.audioStatus === 'ready' &&
    practice.resumed &&
    player.loop !== null &&
    example !== undefined
  // Read once, as the screen opens: the press that led here unlocked audio (audio-unlock.ts).
  const [autoplay] = useState(() => practice.audio.unlocked)
  useStepViewed('song', answers, known)
  useStepViewed('loop', answers, known && played)
  useEffect(() => {
    if (example) analytics.track('example_song_opened', { example_id: example.id })
  }, [example])

  // The first loop starts by itself: the press of "Try an example song" was the gesture. Should
  // the browser still hold the sound back, the strip asks for Play after a moment.
  const started = useRef(false)
  const [stalled, setStalled] = useState(false)
  useEffect(() => {
    if (started.current || !autoplay || !ready || state !== 'ready') return
    started.current = true
    practice.send({ type: 'PLAY' })
  }, [autoplay, ready, state, practice])
  useEffect(() => {
    if (!autoplay || !ready || played) return
    const timer = setTimeout(() => setStalled(true), STALL_MS)
    return () => clearTimeout(timer)
  }, [autoplay, ready, played])

  useEffect(() => {
    if (state === 'countIn' || state === 'playing') setPlayed(true)
  }, [state])
  // The rating line goes once a pass has been rated.
  useEffect(() => {
    if (promptPass === 0 && player.pass >= 1) setRated(true)
  }, [promptPass, player.pass])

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
    if (looped.current || landedAt === undefined || player.pass < 1 || player.speedPct >= 100)
      return
    looped.current = true
    analytics.track('first_loop_reduced_speed', {
      ms_since_landing: Math.max(0, Date.now() - landedAt),
      tempo_pct: player.speedPct,
    })
  }, [player.pass, player.speedPct, landedAt])

  // Saving is a visitor's question, asked once a pass is done and the music has stopped.
  const offerSave = guest && player.pass >= 1 && !BUSY.has(state) && !saveDeclined
  useStepViewed('save', answers, known && offerSave)

  const moment: Moment | null = offerSave
    ? 'save'
    : hidden
      ? null
      : !ready
        ? 'opening'
        : !played
          ? autoplay && !stalled
            ? 'opening'
            : 'press'
          : promptPass > 0 && !rated
            ? 'rate'
            : 'loop'

  const box = useRef<HTMLDivElement>(null)
  const close = () => {
    if (moment === 'save') setSaveDeclined(true)
    else setHidden(true)
    refocusPage()
  }
  // Escape closes the strip from the page itself, never from a field, a menu or a panel.
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!moment) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target
      const onPage =
        target === document.body ||
        (target instanceof HTMLElement && target.id === 'main') ||
        (target instanceof Node && Boolean(box.current?.contains(target)))
      if (onPage) closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [moment])

  const bars = player.loop
    ? `${player.loop.startBar + 1}–${player.loop.endBar + 1}`
    : example
      ? `${example.loop.start_bar + 1}–${example.loop.end_bar + 1}`
      : ''
  const speed = formatPercent(player.speedPct)
  const text: Record<Moment, string> = {
    opening: autoplay ? m['start.guide_opening_auto']() : m['start.guide_opening'](),
    press: m['start.guide_press']({ bars, speed }),
    loop: m['start.guide_loop']({ bars, speed }),
    rate: m['start.guide_rate'](),
    save: m['start.guide_save'](),
  }
  const change = example && (
    <Button
      variant="outline"
      size="sm"
      aria-label={m['start.change_label']({
        instrument: instrumentLabel(instrument),
        level: levelLabel(level),
        title: example.title,
      })}
      onClick={() => {
        setAsked((before) => ({ ...before, chooser: true }))
        setChooserOpen(true)
      }}
    >
      {m['start.change']()}
    </Button>
  )

  return (
    <>
      {moment && (
        <div
          ref={box}
          data-slot="onboarding-guide"
          data-moment={moment}
          className="shrink-0 px-2 pt-2 pb-1 sm:px-3"
        >
          <div className="guide-strip flex min-h-16 items-center gap-3 rounded-panel bg-panel py-2 pr-1.5 pl-2 inset-ring inset-ring-border sm:gap-4 sm:pl-2.5">
            <span
              aria-hidden
              className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-raised text-foreground inset-ring inset-ring-border [&_svg]:size-4 [&_svg]:stroke-[1.8]"
            >
              {moment === 'opening' ? <Spinner /> : MARK[moment]}
              {moment === 'press' && (
                <span className="guide-ping absolute inset-0 rounded-full inset-ring-[1.5px] inset-ring-foreground" />
              )}
            </span>
            {/* One live line: each moment replaces the last, read once. Two lines at most, so the
                strip's height never changes under the music. */}
            <p
              role="status"
              className="line-clamp-2 min-w-0 flex-1 text-body-sm text-pretty text-foreground"
            >
              <span key={moment} className="animate-rise-in block">
                {text[moment]}
              </span>
            </p>
            <div className="flex shrink-0 items-center gap-1">
              {moment === 'save' ? (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={m['start.save_progress']()}
                  onClick={() => {
                    setAsked((before) => ({ ...before, save: true }))
                    setSaveOpen(true)
                  }}
                >
                  {m['start.save_short']()}
                </Button>
              ) : (
                change
              )}
              <Button
                variant="quiet"
                size="icon-sm"
                shortcut="Esc"
                aria-label={moment === 'save' ? m['start.not_now']() : m['start.hide']()}
                onClick={close}
              >
                <XIcon aria-hidden />
              </Button>
            </div>
          </div>
        </div>
      )}
      {asked.chooser && example && (
        <Suspense fallback={null}>
          <ExampleChooser
            open={chooserOpen}
            onClose={() => {
              setChooserOpen(false)
              refocusPage()
            }}
            signedIn={!guest}
            current={{ example, instrument, level }}
          />
        </Suspense>
      )}
      {asked.save && (
        <Suspense fallback={null}>
          <SaveSheet
            open={saveOpen}
            summary={
              example ? { title: example.title, bars, speed, passes: player.pass } : undefined
            }
            onClose={() => {
              setSaveOpen(false)
              refocusPage()
            }}
          />
        </Suspense>
      )}
    </>
  )
}
