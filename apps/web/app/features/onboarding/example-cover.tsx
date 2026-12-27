import { cn } from '@/lib/utils'
import { INSTRUMENT_ICON } from '../library/instrument-icon'
import type { ExampleSong } from './examples'

// An example song's sleeve (27 §3.3): what a learner knows the song by, before its title is read.
// Decorative; the title beside it names the song. Without one, the instrument stands in.
export function ExampleCover({
  example,
  className,
}: {
  example: Pick<ExampleSong, 'instrument' | 'cover'>
  className?: string
}) {
  const Instrument = INSTRUMENT_ICON[example.instrument]
  return (
    <span
      aria-hidden
      data-slot="example-cover"
      className={cn(
        'relative block aspect-square overflow-hidden rounded-cover bg-panel',
        className,
      )}
    >
      {example.cover ? (
        <img
          src={example.cover}
          alt=""
          width={640}
          height={640}
          decoding="async"
          className="size-full object-cover transition-transform duration-(--duration-slower) ease-standard pointer-fine:group-hover/song:scale-[1.03]"
        />
      ) : (
        <Instrument className="absolute inset-0 m-auto size-[36%] stroke-[1.4] text-muted-foreground" />
      )}
      {/* A black sleeve on the dark page, or a white one on the light page, keeps its edge. */}
      <span className="absolute inset-0 rounded-[inherit] inset-ring inset-ring-border" />
    </span>
  )
}
