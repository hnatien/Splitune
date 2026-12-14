import type * as React from 'react'
import { cn } from '@/lib/utils'
import { ChordSymbol } from '@/ui/chord-chip'
import { chordOf, chordUnsure, guitarBar, type Level } from '../riff'
import { Move } from './loop'
import type { Track } from './track'

// How it works' tab (27 §3.2): the example riff's guitar part as the app writes it, in markup, so
// its text keeps its size at any width: a narrow figure shows fewer bars, never smaller digits.
// Strings 1 (high e, top line) to 6; the bar's number and chord stand over it, and the eighths are
// beamed in pairs under it. The transcription's doubts keep the app's marks: a dotted outline on a
// note that is probably right, a dashed one and a question mark on an unsure one.

/** A string's row, shared with whatever lies over the staff (a playhead, a wave, the loop). */
export const ROW = '[--row:1.25rem] md:[--row:1.375rem] lg:[--row:2rem]'
/** The room over the staff, which holds the bar's number and chord. */
export const HEAD = 'h-9 lg:h-12'
const STRINGS = [1, 2, 3, 4, 5, 6] as const
const PAIRS = [0, 2, 4, 6] as const

const OUTLINE: Partial<Record<Level, string>> = {
  medium: 'border-dotted border-conf-medium-edge',
  low: 'border-dashed border-conf-low-edge',
}

/** A mark of doubt: simply there, or arriving with the loop it is in. */
function Mark({
  track,
  className,
  children,
}: {
  track: Track | undefined
  className: string
  children?: React.ReactNode
}) {
  return track ? (
    <Move track={track} className={className}>
      {children}
    </Move>
  ) : (
    <span className={className}>{children}</span>
  )
}

function Bar({
  bar,
  last,
  doubts,
}: {
  bar: number
  last: boolean
  doubts?: ((order: number) => Track) | undefined
}) {
  const notes = guitarBar(bar)
  const unsure = notes.filter(([, , , level]) => level !== 'high').map(([eighth]) => eighth)
  return (
    <div className="relative min-w-0 flex-1">
      <div className={cn('flex items-baseline gap-2 pl-1', HEAD)}>
        <span className="text-caption text-muted-foreground tabular-nums">{bar}</span>
        <span className="text-title lg:text-heading">
          <ChordSymbol name={chordOf(bar)} />
          {chordUnsure(bar) && (
            <Mark
              track={doubts?.(unsure.length)}
              className="ml-0.5 inline-block text-label text-conf-low-edge"
            >
              ?
            </Mark>
          )}
        </span>
      </div>
      <div className="relative h-[calc(var(--row)*6)]">
        <span className="absolute inset-y-[calc(var(--row)/2)] left-0 w-px bg-staff" />
        {last && <span className="absolute inset-y-[calc(var(--row)/2)] right-0 w-px bg-staff" />}
        {STRINGS.map((string) => (
          <span
            key={string}
            className="absolute inset-x-0 h-px bg-staff"
            style={{ top: `calc(var(--row) * ${string - 0.5})` }}
          />
        ))}
        {/* Each note's stem, from under its number into the beam under the staff. */}
        {notes.map(([eighth, string]) => (
          <span
            key={eighth}
            className="absolute -bottom-3 w-px -translate-x-1/2 bg-ink"
            style={{ left: `${((eighth + 0.5) / 8) * 100}%`, top: `calc(var(--row) * ${string})` }}
          />
        ))}
        {notes.map(([eighth, string, fret, level]) => (
          <span
            key={eighth}
            className="absolute grid h-(--row) min-w-4 -translate-1/2 place-items-center lg:min-w-6"
            style={{
              left: `${((eighth + 0.5) / 8) * 100}%`,
              top: `calc(var(--row) * ${string - 0.5})`,
            }}
          >
            <span className="absolute inset-x-0 inset-y-0.5 bg-paper" />
            <span className="relative font-reading text-title leading-none tabular-nums lg:text-heading lg:leading-none">
              {fret}
            </span>
            {level !== 'high' && (
              <Mark
                track={doubts?.(unsure.indexOf(eighth))}
                className={cn(
                  'absolute inset-x-0 inset-y-px rounded-media border-[1.5px] lg:border-2',
                  OUTLINE[level],
                )}
              >
                {level === 'low' && (
                  <span className="absolute -top-2.5 -right-2 text-label text-conf-low-edge lg:-right-2.5">
                    ?
                  </span>
                )}
              </Mark>
            )}
          </span>
        ))}
      </div>
      <div className="relative h-4">
        {PAIRS.map((pair) => (
          <span
            key={pair}
            className="absolute top-2.5 h-[3px] w-[calc(12.5%+1px)] -translate-x-[0.5px] bg-ink"
            style={{ left: `${((pair + 0.5) / 8) * 100}%` }}
          />
        ))}
      </div>
    </div>
  )
}

export function Tab({
  bars,
  doubts,
  className,
}: {
  /** The bars shown, by number; a bar may come more than once. */
  bars: readonly number[]
  /** How the marks of doubt arrive, by their order; without it they are simply there. */
  doubts?: (order: number) => Track
  className?: string
}) {
  return (
    <div className={cn('relative flex text-ink', className)}>
      {bars.map((bar, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: bars are positional and may repeat
        <Bar key={i} bar={bar} last={i === bars.length - 1} doubts={doubts} />
      ))}
    </div>
  )
}
