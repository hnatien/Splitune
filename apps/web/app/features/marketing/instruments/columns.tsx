import type { CSSProperties, ReactNode } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { Part } from '../benchmarks-data'

// The five instruments that open and close the page (27 §3.2), each drawn tall and narrow in the
// middle of its own colour, so a column can be a phone's fifth or a desktop's and still show it.

const SIX = [0, 1, 2, 3, 4, 5]
const FOUR = [0, 1, 2, 3]

function Guitar() {
  return (
    <>
      <path
        d="M200 342C146 334 98 352 94 408C91 452 122 466 118 500C114 536 62 552 62 632C62 730 130 772 200 772S338 730 338 632C338 552 286 536 282 500C278 466 309 452 306 408C302 352 254 334 200 342Z"
        className="fill-art-teal-mid stroke-art-light"
        strokeWidth="7"
      />
      <circle cx="200" cy="492" r="54" className="fill-art-teal-deep" />
      <circle
        cx="200"
        cy="492"
        r="65"
        className="fill-none stroke-art-light"
        strokeWidth="5"
        strokeDasharray="3 6"
      />
      <rect x="146" y="640" width="108" height="24" rx="7" className="fill-art-teal-deep" />
      <rect x="156" y="643" width="88" height="6" rx="3" className="fill-art-light" />
      <path d="M176 136H224L228 438H172Z" className="fill-art-teal-deep" />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => {
        const y = 136 + 520 * (1 - 2 ** (-(i + 1) / 12))
        return (
          <path
            key={i}
            d={`M174 ${y}H226`}
            className="stroke-art-light opacity-70"
            strokeWidth="2.5"
          />
        )
      })}
      {[2, 4, 6, 8].map((i) => (
        <circle
          key={i}
          cx="200"
          cy={136 + 520 * (1 - (2 ** (-(i + 1) / 12) + 2 ** (-i / 12)) / 2)}
          r="5"
          className="fill-art-brass"
        />
      ))}
      <path
        d="M178 136L166 36Q184 26 200 36Q216 26 234 36L222 136Z"
        className="fill-art-teal-deep"
      />
      {[0, 1, 2].flatMap((i) =>
        [-1, 1].map((side) => (
          <g key={`${i}${side}`} className="fill-art-brass">
            <rect x={200 + side * 42 - 11} y={52 + i * 26} width="22" height="13" rx="6.5" />
            <circle cx={200 + side * 21} cy={58.5 + i * 26} r="4.5" />
          </g>
        )),
      )}
      <rect x="175" y="132" width="50" height="7" rx="2" className="fill-art-light" />
      {SIX.map((i) => (
        <path
          key={i}
          d={`M${181 + i * 7.6} 138L${168 + i * 12.8} 646`}
          className="stroke-art-light"
          strokeWidth={3 - i * 0.35}
        />
      ))}
    </>
  )
}

function Bass() {
  return (
    <>
      <path
        d="M184 488C162 482 156 452 150 424C142 384 118 366 98 380C78 394 82 432 92 464C104 502 96 534 82 570C56 640 92 772 200 772S344 640 318 570C304 534 298 510 306 486C314 460 304 436 284 434C262 432 250 480 216 488Z"
        className="fill-art-violet-mid stroke-art-light"
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M158 520C158 508 166 504 178 504H224C262 504 284 520 282 558C280 604 274 700 214 706C172 710 158 690 158 660Z"
        className="fill-art-violet-deep"
      />
      <path d="M179 128H221L226 528H174Z" className="fill-art-violet-deep" />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((i) => {
        const y = 128 + 680 * (1 - 2 ** (-(i + 1) / 12))
        return (
          <path
            key={i}
            d={`M177 ${y}H223`}
            className="stroke-art-light opacity-70"
            strokeWidth="2.5"
          />
        )
      })}
      {[2, 4, 6, 8, 11].map((i) => (
        <circle
          key={i}
          cx="200"
          cy={128 + 680 * (1 - (2 ** (-(i + 1) / 12) + 2 ** (-i / 12)) / 2)}
          r="5"
          className="fill-art-brass"
        />
      ))}
      <path
        d="M179 128C178 100 168 74 164 40C162 20 196 8 220 22C240 34 232 60 226 80C220 98 221 112 221 128Z"
        className="fill-art-violet-deep"
      />
      {FOUR.map((i) => (
        <g key={i} className="fill-art-brass">
          <rect x={136 + i * 2} y={36 + i * 22} width="24" height="14" rx="7" />
          <circle cx={182 + i * 2.5} cy={43 + i * 22} r="6" />
        </g>
      ))}
      <rect x="178" y="125" width="44" height="7" rx="2" className="fill-art-light" />
      <rect x="164" y="572" width="72" height="24" rx="7" className="fill-art-violet-mid" />
      <rect x="156" y="650" width="88" height="30" rx="6" className="fill-art-brass" />
      {FOUR.map((i) => (
        <path
          key={i}
          d={`M${184 + i * 10.6} 130L${174 + i * 17.4} 664`}
          className="stroke-art-light"
          strokeWidth={5.4 - i * 0.9}
        />
      ))}
    </>
  )
}

/** A keyboard seen from the player's left: the keys lie across the column. */
function Piano() {
  const white = 58
  return (
    <>
      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((i) => (
        <rect
          key={i}
          x="-20"
          y={i * white + 14}
          width={i === 3 || i === 7 || i === 9 ? 366 : 352}
          height={white - 4}
          rx="9"
          className={
            i === 3 ? 'fill-key-left' : i === 7 || i === 9 ? 'fill-key-right' : 'fill-art-light'
          }
        />
      ))}
      {[0, 1, 3, 4, 5, 7, 8, 10, 11, 12].map((i) => (
        <rect
          key={i}
          x="-20"
          y={(i + 1) * white + 12 - 18}
          width="226"
          height="36"
          rx="8"
          className="fill-art-lime-deep"
        />
      ))}
    </>
  )
}

function Drums() {
  const cymbal = (x: number, y: number, r: number, tilt: number) => (
    <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
      <ellipse rx={r} ry={r * 0.17} className="fill-art-brass" />
      <ellipse
        rx={r * 0.62}
        ry={r * 0.095}
        className="fill-none stroke-art-sky-deep opacity-35"
        strokeWidth="2"
      />
      <path
        d={`M${-r * 0.2} ${-r * 0.07}Q0 ${-r * 0.3} ${r * 0.2} ${-r * 0.07}Z`}
        className="fill-art-brass"
      />
      <circle cy={-r * 0.2} r="5" className="fill-art-sky-deep" />
    </g>
  )
  const drum = (x: number, y: number, w: number, h: number) => (
    <g key={`${x}`} transform={`translate(${x} ${y})`}>
      <rect x={-w / 2} width={w} height={h} rx="8" className="fill-art-sky-mid" />
      {[0.12, 0.37, 0.63, 0.88].map((k) => (
        <rect
          key={k}
          x={-w / 2 + w * k - 3}
          y={h * 0.2}
          width="6"
          height={h * 0.6}
          rx="3"
          className="fill-art-light"
        />
      ))}
      <rect x={-w / 2 - 5} y="-4" width={w + 10} height="13" rx="6.5" className="fill-art-light" />
      <rect
        x={-w / 2 - 5}
        y={h - 8}
        width={w + 10}
        height="13"
        rx="6.5"
        className="fill-art-light"
      />
    </g>
  )
  return (
    <>
      <path
        d="M200 74V420M52 190V800M348 176V800"
        className="stroke-art-sky-deep"
        strokeWidth="7"
      />
      {cymbal(200, 74, 112, -5)}
      {cymbal(40, 190, 84, 8)}
      {cymbal(362, 176, 92, -9)}
      {drum(128, 262, 122, 92)}
      {drum(272, 262, 122, 92)}
      <circle cx="200" cy="556" r="172" className="fill-art-sky-deep" />
      <circle cx="200" cy="556" r="158" className="fill-art-light" />
      <circle cx="200" cy="556" r="142" className="fill-art-sky-mid opacity-40" />
      <circle cx="200" cy="556" r="60" className="fill-art-sky-deep" />
      <circle cx="200" cy="556" r="46" className="fill-art-light" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <rect
          key={i}
          x="194"
          y="378"
          width="12"
          height="26"
          rx="6"
          transform={`rotate(${i * 45 + 22.5} 200 556)`}
          className="fill-art-brass"
        />
      ))}
    </>
  )
}

function Vocals() {
  return (
    <>
      <path
        d="M200 420V800"
        className="stroke-art-pink-deep"
        strokeWidth="13"
        strokeLinecap="round"
      />
      <path
        d="M205 380C330 420 320 520 205 540S70 640 200 680S330 770 260 830"
        className="fill-none stroke-art-light"
        strokeWidth="9"
      />
      <path d="M154 206H246L224 416Q200 430 176 416Z" className="fill-art-pink-deep" />
      <rect x="190" y="262" width="20" height="44" rx="10" className="fill-art-pink-mid" />
      <rect x="138" y="188" width="124" height="28" rx="10" className="fill-art-pink-mid" />
      <clipPath id="column-mic">
        <rect x="118" y="36" width="164" height="156" rx="78" />
      </clipPath>
      <rect x="118" y="36" width="164" height="156" rx="78" className="fill-art-light" />
      <g clipPath="url(#column-mic)">
        {[-9, -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
          <path
            key={i}
            d={`M${200 + i * 17 - 90} 24L${200 + i * 17 + 90} 204M${200 + i * 17 + 90} 24L${200 + i * 17 - 90} 204`}
            className="stroke-art-pink-deep opacity-40"
            strokeWidth="2.6"
          />
        ))}
        <rect x="110" y="106" width="180" height="18" className="fill-art-pink-mid" />
      </g>
    </>
  )
}

const COLUMNS: { part: Part; name: () => string; plate: string; art: ReactNode }[] = [
  {
    part: 'guitar',
    name: () => m['instrument.guitar'](),
    plate: 'bg-plate-teal',
    art: <Guitar />,
  },
  { part: 'bass', name: () => m['instrument.bass'](), plate: 'bg-plate-violet', art: <Bass /> },
  { part: 'piano', name: () => m['instrument.piano'](), plate: 'bg-plate-lime', art: <Piano /> },
  { part: 'drums', name: () => m['instrument.drums'](), plate: 'bg-plate-sky', art: <Drums /> },
  { part: 'vocals', name: () => m['instrument.vocals'](), plate: 'bg-plate-pink', art: <Vocals /> },
]

const art = (drawing: ReactNode, i: number) => (
  <svg
    aria-hidden
    viewBox="0 0 400 700"
    preserveAspectRatio="xMidYMin slice"
    className="arrive absolute inset-x-0 bottom-0 h-full w-full"
    style={{ '--i': i } as CSSProperties}
  >
    {drawing}
  </svg>
)

/** The opening: a column each, from one edge of the screen to the other. Each leads to its part. */
export function Columns() {
  return (
    <nav aria-label={m['instruments.columns_label']()}>
      <ul className="flex h-108 sm:h-128 lg:h-152 2xl:h-176">
        {COLUMNS.map(({ part, name, plate, art: drawing }, i) => (
          <li
            key={part}
            className="min-w-0 flex-1 transition-[flex-grow] duration-(--duration-slower) ease-standard has-focus-visible:z-10 sm:hover:grow-[1.35] sm:has-focus-visible:grow-[1.35]"
          >
            <a
              href={`#${part}`}
              className={cn(
                'group relative flex h-full flex-col overflow-hidden focus-visible:-outline-offset-4',
                plate,
              )}
            >
              <span className="px-1 pt-5 text-center text-label sm:pt-7 sm:text-heading lg:text-scene">
                {name()}
              </span>
              <span className="relative mt-5 block grow sm:mt-8">{art(drawing, i)}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** The close: the same five, seen only down to their shoulders, standing on the footer. */
export function Tops() {
  return (
    <div aria-hidden className="flex h-40 sm:h-56 lg:h-72">
      {COLUMNS.map(({ part, plate, art: drawing }) => (
        <div key={part} className={cn('relative min-w-0 flex-1 overflow-hidden pt-5', plate)}>
          <svg
            aria-hidden
            viewBox="0 0 400 700"
            preserveAspectRatio="xMidYMin slice"
            className="block size-full"
          >
            {drawing}
          </svg>
        </div>
      ))}
    </div>
  )
}
