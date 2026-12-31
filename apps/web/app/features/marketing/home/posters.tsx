import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { ExampleLink } from '../../onboarding/example-link'
import { InstrumentPicture } from '../instrument-picture'

// "Written the way you read it" (27 §3.1): five posters, each an instrument seen up close with a
// slip of what it is written as. The whole poster opens that part's example.

/** Frets on their strings: [x, string from the top, fret]. */
function Tab({
  strings,
  notes,
  hue,
}: {
  strings: number
  notes: readonly (readonly [number, number, number])[]
  hue: string
}) {
  const y = (string: number) => 12 + (string * 66) / (strings - 1)
  return (
    <>
      {Array.from({ length: strings }, (_, i) => y(i)).map((at) => (
        <path key={at} d={`M0 ${at}H220`} className="stroke-edge" strokeWidth="1" />
      ))}
      {notes.map(([x, string, fret]) => (
        <g key={x} transform={`translate(${x} ${y(string)})`}>
          <rect x="-11" y="-11" width="22" height="22" rx="7" className={hue} />
          <text
            y="5"
            textAnchor="middle"
            fontSize="14"
            fontWeight="600"
            className="fill-tile-foreground"
          >
            {fret}
          </text>
        </g>
      ))}
    </>
  )
}

const SLIPS = {
  guitar: (
    <Tab
      strings={6}
      hue="fill-stem-guitar"
      notes={[
        [22, 5, 0],
        [57, 4, 2],
        [92, 3, 2],
        [127, 2, 0],
        [162, 1, 0],
        [197, 2, 0],
      ]}
    />
  ),
  bass: (
    <Tab
      strings={4}
      hue="fill-stem-bass"
      notes={[
        [22, 3, 0],
        [66, 3, 0],
        [110, 2, 2],
        [154, 1, 2],
        [198, 2, 0],
      ]}
    />
  ),
  piano: (
    <>
      {[44, 88, 132, 176].map((x) => (
        <path key={x} d={`M${x} 0V90`} className="stroke-border" strokeWidth="1" />
      ))}
      {(
        [
          [4, 30, 60, 'fill-key-left'],
          [48, 4, 34, 'fill-key-left'],
          [92, 52, 38, 'fill-key-right'],
          [136, 18, 44, 'fill-key-right'],
          [180, 0, 26, 'fill-key-right'],
        ] as const
      ).map(([x, y, height, hue]) => (
        <rect key={x} x={x} y={y} width="36" height={height} rx="7" className={hue} />
      ))}
    </>
  ),
  drums: (
    <>
      {[0, 1, 2].flatMap((row) =>
        [0, 1, 2, 3, 4, 5, 6, 7].map((beat) => {
          const hit = [
            [0, 1, 2, 3, 4, 5, 6, 7],
            [2, 6],
            [0, 3, 5],
          ][row]?.includes(beat)
          return (
            <circle
              key={`${row}-${beat}`}
              cx={16 + beat * 27}
              cy={15 + row * 30}
              r={hit ? 10 : 3}
              className={hit ? 'fill-stem-drums' : 'fill-border-strong'}
            />
          )
        }),
      )}
    </>
  ),
  vocals: (
    <>
      {[15, 45, 75].map((y) => (
        <path key={y} d={`M0 ${y}H220`} className="stroke-border" strokeWidth="1" />
      ))}
      <path
        d="M27 70C34 70 34 50 41 50M71 50C78 50 80 24 87 24M125 24C132 24 132 38 139 38M165 38C172 38 172 62 179 62"
        className="fill-none stroke-stem-vocals opacity-50"
        strokeWidth="3"
      />
      {(
        [
          [2, 63, 26],
          [40, 43, 32],
          [86, 17, 40],
          [138, 31, 28],
          [178, 55, 40],
        ] as const
      ).map(([x, y, width]) => (
        <rect key={x} x={x} y={y} width={width} height="14" rx="7" className="fill-stem-vocals" />
      ))}
    </>
  ),
} as const

const POSTERS = [
  { part: 'guitar', plate: 'bg-plate-teal' },
  { part: 'bass', plate: 'bg-plate-violet' },
  { part: 'piano', plate: 'bg-plate-lime' },
  { part: 'drums', plate: 'bg-plate-sky' },
  { part: 'vocals', plate: 'bg-plate-pink' },
] as const satisfies readonly { part: keyof typeof SLIPS; plate: string }[]

const WRITTEN = {
  guitar: () => m['home.reads_guitar'](),
  bass: () => m['home.reads_bass'](),
  piano: () => m['home.reads_piano'](),
  drums: () => m['home.reads_drums'](),
  vocals: () => m['home.reads_vocals'](),
}
const NAME = {
  guitar: () => m['instrument.guitar'](),
  bass: () => m['instrument.bass'](),
  piano: () => m['instrument.piano'](),
  drums: () => m['instrument.drums'](),
  vocals: () => m['instrument.vocals'](),
}

export function Posters() {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-6 sm:gap-x-4 lg:grid-cols-5">
      {POSTERS.map(({ part, plate }, i) => (
        <li
          key={part}
          className={cn(
            'min-w-0 max-sm:first:col-span-2 lg:col-span-1',
            i < 2 ? 'sm:col-span-3' : 'sm:col-span-2',
          )}
        >
          <ExampleLink instrument={part} className="group block rounded-tile">
            <span
              className={cn(
                'relative block h-72 overflow-hidden rounded-tile sm:h-80 lg:h-104',
                plate,
              )}
            >
              {/* As wide as its height asks for, or the poster once that is wider. */}
              <InstrumentPicture
                part={part}
                close
                lazy
                // Lower in a wide poster, where the slip would cover the sound hole.
                className="object-[50%_32%]"
                sizes={
                  i < 2
                    ? '(min-width: 1024px) 340px, (min-width: 640px) 50vw, 100vw'
                    : '(min-width: 1024px) 340px, (min-width: 640px) 34vw, 240px'
                }
              />
              <span className="absolute inset-x-3 bottom-3 flex justify-center rounded-panel bg-background p-3 shadow-(--elevation-popover) transition-transform duration-(--duration-base) ease-standard group-hover:-translate-y-1">
                <svg aria-hidden viewBox="0 0 220 90" className="h-auto w-full max-w-56">
                  {SLIPS[part]}
                </svg>
              </span>
            </span>
            <span className="mt-4 block text-heading underline-offset-4 group-hover:underline">
              {NAME[part]()}
            </span>
            <span className="mt-1 block text-body text-pretty text-muted-foreground">
              {WRITTEN[part]()}
            </span>
          </ExampleLink>
        </li>
      ))}
    </ul>
  )
}
