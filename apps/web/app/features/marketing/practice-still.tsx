import { PlayIcon, SkipBackIcon, SkipForwardIcon } from 'lucide-react'
import { useRef } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { CountInIcon } from '@/ui/icons'
import { LoopBadge } from '@/ui/loop-badge'
import { PassControl } from '@/ui/pass-control'
import { SpeedControl } from '@/ui/speed-control'
import { StemRow } from '@/ui/stem-row'
import { TransportButton } from '@/ui/transport-button'
import { useClockValue } from './demo-clock'
import { Still, TabStill } from './product-still'
import { barAt } from './riff'

// Pieces of the practice screen as pictures (27 §3.1–§3.2), drawn with the real kit and the
// example riff: the tab at reading size, the Mix panel and the transport. They are pictures
// (inert, a text alternative on the frame that holds them), so nothing in them can be focused or
// pressed. The tab shows as many bars as stay at reading size: two on a phone, four on a tablet,
// five on a wide desktop picture.

const noop = () => undefined
const BARS = 48

const STEMS = [
  { stem: 'guitar', name: () => m['instrument.guitar'](), gain: 3, part: true },
  { stem: 'bass', name: () => m['instrument.bass'](), gain: -6, part: false },
  { stem: 'drums', name: () => m['instrument.drums'](), gain: -6, part: false },
  { stem: 'vocals', name: () => m['instrument.vocals'](), gain: -12, part: false },
] as const

/** The Mix panel: your part loud, the rest of the band under it. */
export function MixStill({ className }: { className?: string }) {
  const labels = {
    mute: m['mixer.mute'](),
    solo: m['mixer.solo'](),
    volume: m['mixer.volume'](),
    decrease: m['mixer.quieter'](),
    increase: m['mixer.louder'](),
    muted: m['mixer.muted'](),
    soloed: m['mixer.soloed'](),
  }
  return (
    <Still label={m['home.mix_alt']()} className={className}>
      <div className="flex flex-col gap-0.5 p-2">
        {STEMS.map(({ stem, name, gain, part }) => (
          <StemRow
            key={stem}
            stem={stem}
            name={name()}
            yourPart={part ? m['mixer.your_part']() : undefined}
            muted={false}
            soloed={false}
            gainDb={gain}
            onMutedChange={noop}
            onSoloedChange={noop}
            onGainChange={noop}
            labels={labels}
          />
        ))}
      </div>
    </Still>
  )
}

/**
 * The tab at reading size for the width it has (fret digits stay at 12 px or more): two bars on a
 * phone, 5–8 from `sm`, and 4–8 from `lg` where the picture is `wide`. `live` moves the playhead
 * with the page's clock; a phone's two bars then turn the page with it (5–6, then 7–8).
 */
export function ReadingTab({
  loop = true,
  playhead,
  live = false,
  wide = false,
}: {
  loop?: boolean
  playhead?: number | null
  live?: boolean
  wide?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const page = useClockValue(host, (t) => (live && barAt(t) <= 6 ? 5 : 7))
  return (
    <div ref={host}>
      <TabStill
        bars={{ from: page, to: page + 1 }}
        loop={loop}
        playhead={playhead}
        live={live}
        className="sm:hidden"
      />
      <TabStill
        bars={{ from: 5, to: 8 }}
        loop={loop}
        playhead={playhead}
        live={live}
        className={cn('max-sm:hidden', wide && 'lg:hidden')}
      />
      {wide && (
        <TabStill
          bars={{ from: 4, to: 8 }}
          loop={loop}
          playhead={playhead}
          live={live}
          className="max-lg:hidden"
        />
      )}
    </div>
  )
}

/**
 * The practice transport: Play between the bar steps, the position, the loop line or, after a
 * looped pass, the pass prompt in its place, then count-in and speed. It answers to its own
 * width, not the window's (the picture is narrower than the page): where one row can't hold the
 * loop line whole, the loop takes a status row above, as on a narrow practice screen, and the
 * position, count-in and bar steps drop out as the width shrinks.
 */
export function StillTransport({ after = 'loop' }: { after?: 'loop' | 'pass' }) {
  const speed = 70
  return (
    <div
      data-slot="still-transport"
      className="@container border-t border-border px-2 py-2 max-sm:[&_[data-slot=kbd]]:hidden sm:px-3"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="flex items-center gap-1">
          <TransportButton
            icon={<SkipBackIcon aria-hidden />}
            label={m['practice.previous_bar']()}
            showLabel={false}
            shortcut="←"
            className="@max-md:hidden"
          />
          <TransportButton
            tone="primary"
            icon={<PlayIcon aria-hidden />}
            label={m['practice.play']()}
            showLabel={false}
            shortcut={m['practice.key_space']()}
          />
          <TransportButton
            icon={<SkipForwardIcon aria-hidden />}
            label={m['shortcuts.next']()}
            showLabel={false}
            shortcut="→"
            className="@max-md:hidden"
          />
          <span className="flex w-24 flex-col px-2 @max-2xl:hidden">
            <span className="text-title tabular-nums">
              7.3<span className="text-body-sm text-muted-foreground"> / {BARS}</span>
            </span>
            <span className="text-caption text-muted-foreground tabular-nums">0:15 / 1:55</span>
          </span>
        </div>
        <div
          className={cn(
            'flex min-w-0 flex-1 justify-center @max-5xl:order-first @max-5xl:basis-full @max-5xl:justify-start',
            // The pass prompt and its answers take the status row, as on a narrow practice screen.
            after === 'pass' && 'order-first basis-full justify-start border-b border-border pb-2',
          )}
        >
          {after === 'loop' ? (
            <LoopBadge
              state="active"
              shortcut="L"
              detail={`${m['practice.loop_pass']({ pass: '3' })} · ${m['practice.loop_rest_beat']()}`}
              className="max-w-full"
            >
              {m['practice.loop_badge']({ bars: '5–8' })}
            </LoopBadge>
          ) : (
            <PassControl
              labels={{
                prompt: m['practice.pass_rate'](),
                clean: m['practice.felt_clean'](),
                notYet: m['practice.not_yet'](),
              }}
              best={m['practice.best_tempo']({ pct: String(speed) })}
              shortcuts={{ notYet: 'N', clean: 'C' }}
              onClean={noop}
              onNotYet={noop}
            />
          )}
        </div>
        <div className="flex items-center gap-1 @max-5xl:ml-auto">
          <TransportButton
            icon={<CountInIcon aria-hidden />}
            label={m['practice.count_in']()}
            showLabel={false}
            shortcut="I"
            pressed
            className="@max-xl:hidden"
          />
          <SpeedControl
            compact
            value={speed}
            bpm={100}
            onValueChange={noop}
            inlinePresets={false}
            labels={{
              speed: m['practice.speed'](),
              decrease: m['shortcuts.slower'](),
              increase: m['shortcuts.faster'](),
              presets: m['practice.speed_presets'](),
            }}
            shortcuts={{ decrease: ',', increase: '.', open: 'S' }}
          />
        </div>
      </div>
    </div>
  )
}
