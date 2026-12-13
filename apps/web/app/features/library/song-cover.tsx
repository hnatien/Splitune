import type { LibrarySong } from '@splitune/contracts'
import { useEffect, useRef, useState } from 'react'
import type { z } from 'zod'
import { cn } from '@/lib/utils'
import { isMissingStill, youtubeSharpStill, youtubeStill, youtubeVideoId } from '@/lib/youtube'
import { INSTRUMENT_ICON } from './instrument-icon'
import { resample } from './waveform'

type Song = z.infer<typeof LibrarySong>
/** What a cover is drawn from; a song read on its own has no waveform. */
export type CoverSong = Pick<Song, 'instrument' | 'source_url' | 'duration_s' | 'player_state'> & {
  waveform?: Song['waveform']
}

/** How far into the song the learner stopped, 0–1 (0 when it was never played or has no length). */
export function playedShare(song: Pick<Song, 'duration_s' | 'player_state'>): number {
  const at = song.player_state.position_s ?? 0
  return song.duration_s && at > 0 ? Math.min(1, at / song.duration_s) : 0
}

const TICKS = 72
const INNER = 19
const REACH = 24

// A song with no picture of its own gets one from its sound: the waveform wrapped once around a
// record's label, clockwise from the top, in the ink as far as the learner got. The label carries
// the instrument. A song never decoded on any device has the bare groove.
function Groove({ song }: { song: CoverSong }) {
  const Instrument = INSTRUMENT_ICON[song.instrument]
  const levels = song.waveform ? resample(song.waveform, TICKS) : null
  const done = Math.round(playedShare(song) * TICKS)
  return (
    <>
      <svg viewBox="0 0 100 100" aria-hidden className="absolute inset-0 size-full">
        {levels ? (
          levels.map((level, index) => (
            <line
              // biome-ignore lint/suspicious/noArrayIndexKey: the ticks are positional
              key={index}
              x1="50"
              x2="50"
              y1={50 - INNER}
              y2={50 - INNER - 1 - (level / 100) * REACH}
              transform={`rotate(${(index * 360) / TICKS} 50 50)`}
              strokeWidth="0.9"
              strokeLinecap="round"
              className={index < done ? 'stroke-foreground' : 'stroke-waveform-peak'}
            />
          ))
        ) : (
          <g fill="none" strokeWidth="0.4" className="stroke-border-strong">
            {[INNER, 26, 33, 40].map((r) => (
              <circle key={r} cx="50" cy="50" r={r} />
            ))}
          </g>
        )}
      </svg>
      <Instrument
        aria-hidden
        className="absolute inset-0 m-auto size-[16%] stroke-[1.4] text-muted-foreground"
      />
    </>
  )
}

/** A cover the size of a thumb has room for the instrument alone. */
function Label({ instrument }: { instrument: CoverSong['instrument'] }) {
  const Instrument = INSTRUMENT_ICON[instrument]
  return (
    <Instrument
      aria-hidden
      className="absolute inset-0 m-auto size-[42%] stroke-[1.6] text-muted-foreground"
    />
  )
}

// The video's still, cut to the square in its middle: for an album upload that is the sleeve
// itself, without the bars the video site pads it with. The small still is always there and
// shows at once; the sharp one fades in over it where the screen can tell (`sharp`, or a dense
// display), and is left out when the video has none.
function Still({
  videoId,
  sharp,
  onGone,
}: {
  videoId: string
  sharp: boolean
  onGone: (videoId: string) => void
}) {
  const image = useRef<HTMLImageElement>(null)
  const [shown, setShown] = useState(false)
  const [fine, setFine] = useState(false)
  const [dense] = useState(() => typeof window !== 'undefined' && window.devicePixelRatio > 1)
  // A still that finished loading before hydration never fires onLoad here.
  useEffect(() => {
    const element = image.current
    if (!element?.complete) return
    if (isMissingStill(element)) onGone(videoId)
    else setShown(true)
  }, [onGone, videoId])
  return (
    <>
      {/* 4:3 with the 16:9 frame letterboxed inside it: a third larger, the box holds the frame. */}
      <img
        ref={image}
        src={youtubeStill(videoId)}
        alt=""
        loading="lazy"
        decoding="async"
        className={cn(
          'absolute inset-0 size-full scale-[1.34] object-cover transition-opacity duration-(--duration-slow)',
          !shown && 'opacity-0',
        )}
        onLoad={(event) => {
          if (isMissingStill(event.currentTarget)) onGone(videoId)
          else setShown(true)
        }}
        onError={() => onGone(videoId)}
      />
      {(sharp || dense) && (
        <img
          src={youtubeSharpStill(videoId)}
          alt=""
          loading="lazy"
          decoding="async"
          className={cn(
            'absolute inset-0 size-full object-cover transition-opacity duration-(--duration-slow)',
            !fine && 'opacity-0',
          )}
          onLoad={(event) => setFine(!isMissingStill(event.currentTarget))}
        />
      )}
    </>
  )
}

/** The video the song's picture comes from, or null for a song without one or whose still is gone. */
export function useStill(song: Pick<Song, 'source_url'>) {
  const videoId = youtubeVideoId(song.source_url)
  const [gone, setGone] = useState<string | null>(null)
  return { still: videoId === gone ? null : videoId, setGone }
}

// A song's cover (27 §3.5): a square, always, so the library reads as a shelf of records. It is
// the one place the app shows colour it did not choose, and colour means the song is playable:
// `waiting` draws it in grey. Decorative; the words beside it say what it stands for.
export function SongCover({
  song,
  sharp = false,
  small = false,
  waiting = false,
  className,
  children,
}: {
  song: CoverSong
  /** Load the large still whatever the display: the cover is drawn big. */
  sharp?: boolean
  /** Drawn as a thumb beside a line of text. */
  small?: boolean
  /** The song can't be played yet. */
  waiting?: boolean
  className?: string
  children?: React.ReactNode
}) {
  const { still, setGone } = useStill(song)
  return (
    <div
      data-slot="song-cover"
      data-shows={still ? 'still' : song.waveform ? 'groove' : 'blank'}
      data-waiting={waiting || undefined}
      className={cn('relative aspect-square overflow-hidden rounded-cover bg-panel', className)}
    >
      <div
        aria-hidden
        className={cn(
          'absolute inset-0 transition-[transform,filter] duration-(--duration-slower) ease-standard',
          'pointer-fine:group-hover/song:scale-[1.03]',
          waiting && 'grayscale',
        )}
      >
        {still ? (
          <Still key={still} videoId={still} sharp={sharp} onGone={setGone} />
        ) : small ? (
          <Label instrument={song.instrument} />
        ) : (
          <Groove song={song} />
        )}
      </div>
      {children}
    </div>
  )
}
