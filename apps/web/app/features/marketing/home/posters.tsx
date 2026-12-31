import type { ReactNode } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { ExampleLink } from '../../onboarding/example-link'

// "Written the way you read it" (27 §3.1): five posters, each an instrument seen up close with a
// slip of what it is written as. The whole poster opens that part's example.

const FIFTH = [0, 1, 2, 3, 4]
const SIXTH = [...FIFTH, 5]

function Guitar() {
  return (
    <>
      <path
        d="M-30 -20C70 -10 50 60 14 110S-40 250 -10 420H-40ZM330 -20C230 -10 250 60 286 110S340 250 310 420H340Z"
        className="fill-art-teal-mid"
      />
      <circle
        cx="150"
        cy="150"
        r="134"
        className="fill-none stroke-art-teal-deep"
        strokeWidth="2.5"
      />
      <circle
        cx="150"
        cy="150"
        r="121"
        className="fill-none stroke-art-light"
        strokeWidth="7"
        strokeDasharray="3 7"
      />
      <circle cx="150" cy="150" r="104" className="fill-art-teal-deep" />
      {SIXTH.map((i) => {
        const x = 85 + i * 26
        const width = 5.4 - i * 0.7
        return i === 3 ? (
          // The string that has just been plucked: both ends of its swing, and the air between.
          <g key={i} className="fill-none stroke-art-light" strokeWidth={width}>
            <path d={`M${x} -5Q${x + 22} 178 ${x} 420`} />
            <path d={`M${x} -5Q${x - 22} 178 ${x} 420`} />
            <path
              d={`M${x} -5Q${x + 22} 178 ${x} 420Q${x - 22} 178 ${x} -5Z`}
              className="fill-art-light opacity-25"
              strokeWidth="0"
            />
          </g>
        ) : (
          <path key={i} d={`M${x} -5V420`} className="stroke-art-light" strokeWidth={width} />
        )
      })}
    </>
  )
}

function Bass() {
  const fret = (i: number) => -60 + i * 88
  return (
    <g transform="rotate(24 150 200)">
      <rect x="52" y="-160" width="196" height="760" className="fill-art-violet-deep" />
      {[...SIXTH, 6].map((i) => (
        <rect key={i} x="52" y={fret(i)} width="196" height="5" className="fill-art-violet-mid" />
      ))}
      {[1, 3, 5].map((i) => (
        <circle key={i} cx="150" cy={fret(i) - 42} r="11" className="fill-art-violet-mid" />
      ))}
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={`M${82 + i * 45} -160V600`}
          className="stroke-art-light"
          strokeWidth={9 - i * 1.6}
        />
      ))}
      <circle cx={82 + 45} cy={fret(3) - 42} r="22" className="fill-stem-vocals" />
      <circle cx={82 + 90} cy={fret(2) - 42} r="22" className="fill-stem-vocals" />
    </g>
  )
}

function Piano() {
  return (
    <g transform="rotate(-14 150 170) translate(-60 -40)">
      {[...SIXTH, 6].map((i) => (
        <rect
          key={i}
          x={i * 62 + 1.5}
          y="-60"
          width="59"
          height={i === 2 || i === 4 ? 372 : 362}
          rx="9"
          className={i === 2 ? 'fill-key-left' : i === 4 ? 'fill-key-right' : 'fill-art-light'}
        />
      ))}
      {[1, 2, 4, 5, 6].map((i) => (
        <rect
          key={i}
          x={i * 62 - 19}
          y="-60"
          width="38"
          height="232"
          rx="7"
          className="fill-art-lime-deep"
        />
      ))}
    </g>
  )
}

function Drums() {
  const drum = (x: number, y: number, r: number) => (
    <g key={x} transform={`translate(${x} ${y})`}>
      <circle r={r} className="fill-art-sky-deep" />
      <circle r={r * 0.87} className="fill-art-light" />
      <circle r={r * 0.52} className="fill-art-sky-mid opacity-30" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <circle
          key={i}
          cx={(Math.cos((i * Math.PI) / 4 + 0.2) * r * 0.935).toFixed(1)}
          cy={(Math.sin((i * Math.PI) / 4 + 0.2) * r * 0.935).toFixed(1)}
          r="2.4"
          className="fill-art-light"
        />
      ))}
    </g>
  )
  const cymbal = (x: number, y: number, r: number) => (
    <g key={x} transform={`translate(${x} ${y})`}>
      <circle r={r} className="fill-art-brass" />
      {[0.82, 0.64, 0.46].map((k) => (
        <circle
          key={k}
          r={r * k}
          className="fill-none stroke-art-sky-deep opacity-25"
          strokeWidth="1.8"
        />
      ))}
      <circle r={r * 0.18} className="fill-art-sky-deep opacity-50" />
    </g>
  )
  return (
    <>
      {/* A hit still ringing off the snare. */}
      {[86, 104].map((r, i) => (
        <circle
          key={r}
          cx="62"
          cy="182"
          r={r}
          className={cn('fill-none stroke-art-light', i ? 'opacity-40' : 'opacity-80')}
          strokeWidth={i ? 3 : 5}
        />
      ))}
      {drum(178, 262, 104)}
      {drum(62, 182, 66)}
      {drum(150, 112, 52)}
      {drum(258, 130, 50)}
      {cymbal(40, 52, 62)}
      {cymbal(246, 34, 70)}
    </>
  )
}

function Vocals() {
  const ribbon = (y: number, swing: number, phase: number) =>
    Array.from({ length: 41 }, (_, k) => {
      const share = k / 40
      const at = y - share * 24 + Math.sin(share * 7.5 + phase) * swing
      return `${k ? 'L' : 'M'}${(-20 + share * 340).toFixed(1)} ${at.toFixed(1)}`
    }).join('')
  return (
    <>
      <g className="fill-none">
        <path d={ribbon(64, 25, -3.4)} className="stroke-stem-vocals" strokeWidth="16" />
        <path d={ribbon(34, 18, -2.3)} className="stroke-art-light" strokeWidth="7" />
        <path d={ribbon(112, 16, -1.2)} className="stroke-stem-vocals opacity-60" strokeWidth="5" />
      </g>
      <clipPath id="poster-mic">
        <circle r="78" cy="-16" />
      </clipPath>
      <g transform="translate(140 172) rotate(22) scale(0.92)">
        <path d="M-43 62H43L26 330H-26Z" className="fill-art-pink-deep" />
        <rect x="-58" y="50" width="116" height="26" rx="9" className="fill-art-pink-mid" />
        <circle r="78" cy="-16" className="fill-art-light" />
        <g clipPath="url(#poster-mic)" className="stroke-art-pink-deep">
          {[-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <path
              key={i}
              d={`M${i * 16 - 90} -106L${i * 16 + 90} 74M${i * 16 + 90} -106L${i * 16 - 90} 74`}
              className="opacity-40"
              strokeWidth="2.4"
            />
          ))}
          <rect
            x="-80"
            y="-26"
            width="160"
            height="17"
            strokeWidth="0"
            className="fill-art-pink-mid"
          />
        </g>
      </g>
    </>
  )
}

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
  { part: 'guitar', plate: 'bg-plate-teal', art: <Guitar /> },
  { part: 'bass', plate: 'bg-plate-violet', art: <Bass /> },
  { part: 'piano', plate: 'bg-plate-lime', art: <Piano /> },
  { part: 'drums', plate: 'bg-plate-sky', art: <Drums /> },
  { part: 'vocals', plate: 'bg-plate-pink', art: <Vocals /> },
] as const satisfies readonly { part: keyof typeof SLIPS; plate: string; art: ReactNode }[]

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
      {POSTERS.map(({ part, plate, art }, i) => (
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
                'relative isolate block h-72 overflow-hidden rounded-tile sm:h-80 lg:h-104',
                plate,
              )}
            >
              <svg
                aria-hidden
                viewBox="0 0 300 400"
                preserveAspectRatio="xMidYMin slice"
                className="absolute inset-0 -z-10 size-full"
              >
                {art}
              </svg>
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
