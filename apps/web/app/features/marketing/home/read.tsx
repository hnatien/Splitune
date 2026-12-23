import { useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { ChordSymbol } from '@/ui/chord-chip'
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group'
import { SITE } from '../page-kit'
import { chordOf, chordUnsure, guitarBar } from '../riff'
import { usePlayOnce } from './motion'
import { PLUCKS } from './peaks'
import { decodePeaks } from './peaks-code'

// Sound becomes tab (27 §3.1): the guitar's waveform over its six strings, both at reading size and
// cropped by the page's edge. Once, as it is scrolled to, each pluck takes the guitar's colour and
// its fret number drops from it onto its string, in the order they were played. It rests on the
// two notes that are in doubt, marked as the app marks them, and on the choice the app gives for
// one: its likely notes, which the visitor can try.
//
// Bars keep their width and the page shows as many as it has room for: one on a phone (the one with
// the doubts), two on a desktop, more on a wide screen.

const BARS = [7, 8, 9, 10] as const
const EIGHTHS = 8
const STRINGS = [1, 2, 3, 4, 5, 6] as const
/** Slices of 25 ms to an eighth. */
const SLICES = 12
/** The note in bar 8 whose choice is open, and what it could be, the likeliest first. */
const DOUBT = { bar: 8, eighth: 4, frets: ['3', '5', '2'] } as const

const LEVELS = decodePeaks(PLUCKS)
/** The waveform's strokes over one eighth, in a box a unit a slice wide and 100 high. */
function eighthPath(index: number): string {
  // The peaks start at bar 5 and go round; the picture starts at bar 7.
  const from = (index + 2 * EIGHTHS) * SLICES
  return Array.from({ length: SLICES }, (_, i) => {
    const half = Math.round((LEVELS[(from + i) % LEVELS.length] ?? 0) * 4600) / 100
    return `M${i + 0.5} ${50 - half}V${50 + half + 0.01}`
  }).join('')
}

const NOTES = BARS.flatMap((bar, b) =>
  guitarBar(bar).map(([eighth, string, fret, level]) => ({
    id: `${bar}.${eighth}`,
    index: b * EIGHTHS + eighth,
    string,
    fret: String(fret),
    level,
    asked: bar === DOUBT.bar && eighth === DOUBT.eighth,
  })),
)

const EDGE = {
  high: undefined,
  medium: 'border-[1.5px] border-dotted border-conf-medium-edge',
  low: 'border-[1.5px] border-dashed border-conf-low-edge',
} as const

export function Read() {
  const host = useRef<HTMLDivElement>(null)
  const play = usePlayOnce(host, 0.55)
  const [fret, setFret] = useState<string>()

  return (
    <section aria-labelledby="read" className="overflow-x-clip">
      <div
        className={cn(
          SITE,
          'grid gap-x-16 gap-y-12 py-20 sm:py-28 lg:grid-cols-12 lg:items-center lg:py-32',
        )}
      >
        <div className="flex flex-col gap-5 lg:col-span-4">
          <h2 id="read" className="text-chapter text-balance lg:max-w-[9ch]">
            {m['home.read_title']()}
          </h2>
          <p className="max-w-[38ch] text-lead text-pretty text-muted-foreground">
            {m['home.read_body']()}
          </p>
        </div>
        {/* To the edge of the page: what is cut off is the rest of the song. */}
        <div
          ref={host}
          data-play={play}
          data-slot="read"
          className="group/read relative min-w-0 [--eighth:2.5rem] [--row:1.875rem] sm:[--eighth:2.625rem] md:[--eighth:3.125rem] sm:[--row:2.25rem] lg:col-span-8 lg:-mr-12 xl:-mr-[max(4rem,(100vw-90rem)/2+4rem)] lg:[--eighth:2.75rem] xl:[--eighth:3.5rem] min-[90rem]:[--eighth:3.875rem] lg:[--row:2.5rem] max-sm:-mx-5 max-sm:pl-5 sm:max-lg:-mr-8"
        >
          <div
            role="img"
            aria-label={m['home.read_alt']()}
            className="relative overflow-hidden max-sm:-ml-5"
          >
            <div className="relative w-[calc(var(--eighth)*32)] max-sm:ml-[calc(var(--eighth)*-8+1.25rem)]">
              {/* Each pluck stands over the middle of its number. */}
              <div className="flex h-28 translate-x-[calc(var(--eighth)*0.46)] sm:h-40">
                {NOTES.map(({ id, index }) => (
                  <svg
                    key={id}
                    aria-hidden
                    viewBox={`0 0 ${SLICES} 100`}
                    preserveAspectRatio="none"
                    className="h-full w-(--eighth) shrink-0 overflow-visible fill-none stroke-2 [stroke-linecap:round] sm:stroke-[2.5px]"
                  >
                    <path
                      d={eighthPath(index)}
                      vectorEffect="non-scaling-stroke"
                      className="stroke-border-strong"
                    />
                    <path
                      d={eighthPath(index)}
                      vectorEffect="non-scaling-stroke"
                      style={{ '--n': index } as React.CSSProperties}
                      className="pluck stroke-stem-guitar"
                    />
                  </svg>
                ))}
              </div>
              <div className="mt-6 flex sm:mt-8">
                {BARS.map((bar) => (
                  <p
                    key={bar}
                    className="flex w-[calc(var(--eighth)*8)] shrink-0 items-baseline gap-2.5"
                  >
                    <span className="text-caption text-muted-foreground tabular-nums">{bar}</span>
                    <span className="text-heading">
                      <ChordSymbol name={chordOf(bar)} />
                      {chordUnsure(bar) && (
                        <span className="ml-0.5 text-label text-conf-low-edge">?</span>
                      )}
                    </span>
                  </p>
                ))}
              </div>
              <div className="relative mt-3 h-[calc(var(--row)*6)]">
                {STRINGS.map((string) => (
                  <span
                    key={string}
                    className="absolute inset-x-0 h-px bg-border-strong"
                    style={{ top: `calc(var(--row) * ${string - 0.5})` }}
                  />
                ))}
                {BARS.map((bar, i) => (
                  <span
                    key={bar}
                    className="absolute inset-y-[calc(var(--row)/2)] w-px bg-border-strong"
                    style={{ left: `calc(var(--eighth) * ${i * EIGHTHS})` }}
                  />
                ))}
                {/* What the choice under the staff is about, until it is made. */}
                {!fret && (
                  <span
                    aria-hidden
                    style={
                      {
                        '--n': 2 * EIGHTHS,
                        left: 'calc(var(--eighth) * 12.5)',
                      } as React.CSSProperties
                    }
                    className="answer absolute top-(--row) bottom-0 border-l-[1.5px] border-dashed border-conf-low-edge"
                  />
                )}
                {NOTES.map(({ id, index, string, fret: written, level, asked }) => {
                  const shown = asked && fret ? fret : written
                  const mark = asked && fret ? 'high' : level
                  return (
                    <span
                      key={id}
                      style={
                        {
                          '--n': index,
                          '--drop': string,
                          left: `calc(var(--eighth) * ${index + 0.5})`,
                          top: `calc(var(--row) * ${string - 0.5})`,
                        } as React.CSSProperties
                      }
                      className="absolute grid size-(--row) -translate-1/2 place-items-center"
                    >
                      <span className="note relative grid size-full place-items-center">
                        <span className="absolute inset-x-0.5 inset-y-1 rounded-media bg-background" />
                        <span
                          className={cn(
                            'absolute inset-x-0.5 inset-y-0.5 rounded-media',
                            EDGE[mark],
                          )}
                        />
                        <span className="relative font-reading text-heading leading-none tabular-nums sm:text-readout sm:leading-none">
                          {shown}
                        </span>
                        {mark === 'low' && (
                          <span className="absolute -top-2.5 -right-2 text-label text-conf-low-edge">
                            ?
                          </span>
                        )}
                      </span>
                    </span>
                  )
                })}
              </div>
            </div>
          </div>
          {/* Right under the note it belongs to. */}
          <div
            style={{ '--n': 2 * EIGHTHS } as React.CSSProperties}
            className="answer relative mt-5 ml-[calc(var(--eighth)*4.5)] flex w-fit -translate-x-1/2 items-center sm:mt-7 sm:ml-[calc(var(--eighth)*12.5)]"
          >
            <span
              id="read-likely"
              className="absolute right-full mr-4 text-body-sm whitespace-nowrap text-muted-foreground"
            >
              {m['home.read_likely']()}
            </span>
            <ToggleGroup
              indicator
              aria-labelledby="read-likely"
              value={fret ? [fret] : []}
              onValueChange={(next) => next[0] && setFret(next[0])}
            >
              {DOUBT.frets.map((likely) => (
                <ToggleGroupItem key={likely} value={likely} className="min-w-12 tabular-nums">
                  {likely}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>
      </div>
    </section>
  )
}
