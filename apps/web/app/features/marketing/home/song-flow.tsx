import { PauseIcon, PlayIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDisplay } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/use-media-query'
import { Button } from '@/ui/button'
import {
  buildFlow,
  FIRST_FRAME,
  type Flow,
  type FlowLabels,
  type LayoutName,
  STILL_FRAME,
} from './flow'
import { markup, mount } from './scene'

// Home's motion card (27 §3.1, 26 §10): the page's one moving picture. The server prints the first
// frame at three sizes; the browser takes over the one on show. It runs only on screen, has a
// pause of its own, and under reduced motion shows one finished frame until Play is pressed.

const SIZES = [
  { name: 'phone', shown: 'min-[36rem]:hidden' },
  { name: 'tablet', shown: 'max-[36rem]:hidden lg:hidden' },
  { name: 'desktop', shown: 'max-lg:hidden' },
] as const satisfies readonly { name: LayoutName; shown: string }[]

const labels = (): FlowLabels => ({
  add: m['home.flow_add'](),
  drop: m['home.flow_drop'](),
  song: m['home.flow_song'](),
  length: m['home.flow_length'](),
  parts: {
    vocals: m['instrument.vocals'](),
    guitar: m['instrument.guitar'](),
    piano: m['instrument.piano'](),
    bass: m['instrument.bass'](),
    drums: m['instrument.drums'](),
  },
  steps: [
    m['home.flow_beat'](),
    m['home.flow_separate'](),
    m['home.flow_write'](),
    m['home.flow_chords'](),
  ],
  yours: m['home.flow_yours'](),
  speed: m['home.flow_speed'](),
})

export function SongFlow({
  at,
}: {
  /** Holds the card at this second (stories and visual tests). */
  at?: number
}) {
  const motion = useDisplay((s) => s.motion)
  const systemReduce = useMediaQuery('(prefers-reduced-motion: reduce)', false)
  const reduced = motion === 'reduce' || (motion === 'system' && systemReduce)
  const card = useRef<HTMLDivElement>(null)
  const flow = useRef<Flow | undefined>(undefined)
  const time = useRef(at ?? FIRST_FRAME)
  const [playing, setPlaying] = useState(false)
  const [first] = useState(() =>
    SIZES.map(({ name }) => {
      const { root, draw } = buildFlow(name, labels())
      if (at !== undefined) draw(at)
      return { __html: markup(root) }
    }),
  )

  // The size on show becomes a live tree, and again when the screen crosses to another size.
  useEffect(() => {
    const hosts = [...(card.current?.children ?? [])]
    const shown = () => hosts.findIndex((host) => host.getClientRects().length > 0)
    let now = -1
    const take = () => {
      const next = shown()
      const size = SIZES[next]
      if (next === now || !size) return
      now = next
      const live = buildFlow(size.name, labels())
      live.draw(time.current)
      hosts[next]?.replaceChildren(mount(live.root))
      flow.current = live
    }
    take()
    window.addEventListener('resize', take)
    return () => window.removeEventListener('resize', take)
  }, [])

  useEffect(() => {
    if (at !== undefined) return
    if (reduced) {
      time.current = STILL_FRAME
      flow.current?.draw(STILL_FRAME)
    }
    setPlaying(!reduced)
  }, [reduced, at])

  useEffect(() => {
    const element = card.current
    if (!playing || !element) return
    let frame = 0
    let last = 0
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      // A tab that slept wakes where it was, not where it would have been.
      time.current += last ? Math.min(0.1, (now - last) / 1000) : 0
      last = now
      flow.current?.draw(time.current)
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
      last = 0
    }
    const observer = new IntersectionObserver(([entry]) => {
      stop()
      if (entry?.isIntersecting) frame = requestAnimationFrame(tick)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      stop()
    }
  }, [playing])

  return (
    <div className="relative overflow-hidden rounded-tile bg-plate-teal text-left">
      <div ref={card} role="img" aria-label={m['home.flow_alt']()} data-slot="song-flow">
        {SIZES.map(({ name, shown }, i) => (
          <div
            key={name}
            className={shown}
            suppressHydrationWarning
            // biome-ignore lint/security/noDangerouslySetInnerHtml: our own drawing, printed by scene.ts with its text escaped
            dangerouslySetInnerHTML={first[i]}
          />
        ))}
      </div>
      <Button
        variant="quiet"
        size="icon"
        aria-label={playing ? m['home.flow_pause']() : m['home.flow_play']()}
        onClick={() => setPlaying(!playing)}
        className="absolute right-1.5 bottom-1.5 bg-plate-teal text-foreground lg:right-4 lg:bottom-4"
      >
        {playing ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
      </Button>
    </div>
  )
}
