import { usePracticeDefaults } from '@/lib/display-store'
import { cn } from '@/lib/utils'

// Settings → Display & practice, Reading (27 §3.9): a window on the practice page at its true size.
// Chords, fret digits, the font, the unsure marks and the playhead are drawn as the notation draws
// them (26 §5, §6.3; packages/notation), so every setting under it shows here at once. The window
// keeps one height whatever the size, so a slider being dragged never moves; the music sits on the
// top strings, which stay in view at the largest size.

type Note = { string: number; fret: string; unsure?: boolean }

// A minor pentatonic phrase. Lengths are in em of the fret digits, so the page scales as one.
const BARS: { chord: string; unsure?: boolean; notes: Note[] }[] = [
  {
    chord: 'Am',
    notes: [
      { string: 0, fret: '8' },
      { string: 0, fret: '5', unsure: true },
      { string: 1, fret: '8' },
      { string: 1, fret: '5' },
    ],
  },
  {
    chord: 'F',
    unsure: true,
    notes: [
      { string: 1, fret: '6' },
      { string: 0, fret: '5' },
      { string: 1, fret: '6' },
      { string: 2, fret: '5' },
    ],
  },
  {
    chord: 'C',
    notes: [
      { string: 0, fret: '8' },
      { string: 1, fret: '5' },
      { string: 1, fret: '8' },
      { string: 2, fret: '5' },
    ],
  },
  {
    chord: 'G',
    notes: [
      { string: 0, fret: '10' },
      { string: 0, fret: '7' },
      { string: 1, fret: '8' },
      { string: 2, fret: '7' },
    ],
  },
]
const STRINGS = [0, 1, 2, 3, 4, 5]
const BEATS = 4

const UNSURE_EDGE = 'rounded-media border-[1.5px] border-dashed border-conf-low-edge'

function UnsureMark() {
  return (
    <span
      data-slot="sample-unsure"
      className="absolute -top-2 left-full ml-0.5 font-sans text-caption leading-none font-medium text-conf-low-edge"
    >
      ?
    </span>
  )
}

export function ReadingSample({ label }: { label: string }) {
  const playhead = usePracticeDefaults((s) => s.playhead)
  const showUncertainty = usePracticeDefaults((s) => s.showUncertainty)
  return (
    <div
      role="img"
      aria-label={label}
      data-slot="reading-sample"
      data-playhead={playhead}
      data-density="practice"
      className="relative h-60 overflow-hidden rounded-panel bg-paper font-reading text-ink after:absolute after:inset-0 after:rounded-panel after:inset-ring after:inset-ring-border"
    >
      <div aria-hidden className="flex w-max px-5 pt-4 text-read-tab tabular-nums">
        {BARS.map((bar, index) => {
          const current = index === 0
          return (
            <div key={bar.chord} className="flex w-[10em] flex-col">
              <span className="flex pb-3 text-read-chord">
                <span
                  className={cn(
                    'relative border-[1.5px] border-transparent',
                    bar.unsure && showUncertainty && `px-1 ${UNSURE_EDGE}`,
                  )}
                >
                  {bar.chord}
                  {bar.unsure && showUncertainty && <UnsureMark />}
                </span>
              </span>
              <div
                className={cn(
                  'relative border-b-2',
                  current ? 'border-score-playhead bg-bar-current' : 'border-transparent',
                )}
              >
                {STRINGS.map((string) => (
                  <div key={string} className="relative h-[1.15em]">
                    <span className="absolute inset-x-0 top-1/2 h-px bg-staff" />
                  </div>
                ))}
                <span className="absolute top-[0.575em] bottom-[0.575em] left-0 w-px bg-staff" />
                {bar.notes.map((note, beat) => (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: a fixed phrase
                    key={beat}
                    className="absolute grid h-[1.15em] -translate-x-1/2 place-items-center"
                    style={{
                      top: `${note.string * 1.15}em`,
                      left: `${((beat + 0.5) / BEATS) * 100}%`,
                    }}
                  >
                    <span
                      className={cn(
                        'relative border-[1.5px] border-transparent px-[0.12em] leading-none',
                        current ? 'bg-bar-current' : 'bg-paper',
                        note.unsure && showUncertainty && UNSURE_EDGE,
                      )}
                    >
                      {note.fret}
                      {note.unsure && showUncertainty && <UnsureMark />}
                    </span>
                  </span>
                ))}
                {current && playhead === 'line' && (
                  <span
                    data-slot="sample-playhead"
                    className="absolute inset-y-0 left-1/4 -ml-px w-0.75 rounded-full bg-score-playhead"
                  />
                )}
                {current && playhead === 'block' && (
                  <span
                    data-slot="sample-playhead"
                    className="absolute -top-2 left-1/8 -ml-1.5 size-3 rounded-media bg-score-playhead"
                  />
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
