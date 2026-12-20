import { useRef } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { StemRow } from '@/ui/stem-row'
import { useClockValue } from './demo-clock'
import { Still, TabStill } from './product-still'
import { barAt } from './riff'

// Pieces of the practice screen as pictures (27 §3.1–§3.2), drawn with the real kit and the
// example riff: the tab at reading size and the Mix panel. They are pictures
// (inert, a text alternative on the frame that holds them), so nothing in them can be focused or
// pressed. The tab shows as many bars as stay at reading size: two on a phone, four on a tablet,
// five on a wide desktop picture.

const noop = () => undefined

const STEMS = [
  { stem: 'guitar', name: () => m['instrument.guitar'](), gain: 3, part: true },
  { stem: 'bass', name: () => m['instrument.bass'](), gain: -6, part: false },
  { stem: 'keys', name: () => m['instrument.piano'](), gain: -6, part: false },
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
 * phone, 5–8 from `sm`, and 4–8 from `lg` where the picture is `wide`. With `boxed` it goes by
 * the width of its own box instead of the screen's, for a picture that stands in a column: two
 * bars until the box is 38rem wide. `live` moves the playhead with the page's clock; two bars
 * then turn the page with it (5–6, then 7–8).
 */
export function ReadingTab({
  loop = true,
  playhead,
  live = false,
  wide = false,
  boxed = false,
}: {
  loop?: boolean
  playhead?: number | null
  live?: boolean
  wide?: boolean
  boxed?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const page = useClockValue(host, (t) => (live && barAt(t) <= 6 ? 5 : 7))
  return (
    <div ref={host} className={cn(boxed && '@container')}>
      <TabStill
        bars={{ from: page, to: page + 1 }}
        loop={loop}
        playhead={playhead}
        live={live}
        className={boxed ? '@[38rem]:hidden' : 'sm:hidden'}
      />
      <TabStill
        bars={{ from: 5, to: 8 }}
        loop={loop}
        playhead={playhead}
        live={live}
        className={cn(boxed ? '@max-[38rem]:hidden' : 'max-sm:hidden', wide && 'lg:hidden')}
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
