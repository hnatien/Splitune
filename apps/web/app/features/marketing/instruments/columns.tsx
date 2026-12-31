import type { CSSProperties } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { Part } from '../benchmarks-data'

// The five instruments that open and close the page (27 §3.2), each standing in the middle of its
// own colour so that a phone's fifth of the screen still shows what it is. The pictures are renders
// of our own models with a transparent ground (26 §4.8, scripts/art), so the plate behind one is
// the theme's.

const COLUMNS: { part: Part; name: () => string; plate: string; at?: string }[] = [
  { part: 'guitar', name: () => m['instrument.guitar'](), plate: 'bg-plate-teal' },
  { part: 'bass', name: () => m['instrument.bass'](), plate: 'bg-plate-violet' },
  { part: 'piano', name: () => m['instrument.piano'](), plate: 'bg-plate-lime' },
  {
    part: 'drums',
    name: () => m['instrument.drums'](),
    plate: 'bg-plate-sky',
    // A phone's column holds one side of the kit: a cymbal, a tom and the bass drum's edge.
    at: 'max-sm:object-[12%_0]',
  },
  { part: 'vocals', name: () => m['instrument.vocals'](), plate: 'bg-plate-pink' },
]

function Instrument({
  part,
  sizes,
  className,
  style,
  lazy = false,
}: {
  part: Part
  sizes: string
  className?: string
  style?: CSSProperties
  lazy?: boolean
}) {
  const file = (width: number) => `/art/instruments/${part}-${width}.webp`
  return (
    <img
      alt=""
      src={file(800)}
      srcSet={[480, 800, 1200].map((width) => `${file(width)} ${width}w`).join(', ')}
      sizes={sizes}
      width={1200}
      height={2100}
      loading={lazy ? 'lazy' : 'eager'}
      decoding="async"
      className={cn('absolute inset-0 size-full object-cover object-top', className)}
      style={style}
    />
  )
}

/** The opening: a column each, from one edge of the screen to the other. Each leads to its part. */
export function Columns() {
  return (
    <nav aria-label={m['instruments.columns_label']()}>
      <ul className="flex h-108 sm:h-128 lg:h-152 2xl:h-176">
        {COLUMNS.map(({ part, name, plate, at }, i) => (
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
              <span className="relative mt-3 block grow sm:mt-5">
                {/* As wide as its height asks for, or its column once that is wider. */}
                <Instrument
                  part={part}
                  sizes="(min-width: 1440px) 26vw, (min-width: 1024px) 300px, (min-width: 640px) 250px, 210px"
                  className={cn('arrive', at)}
                  style={{ '--i': i } as CSSProperties}
                />
              </span>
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
      {COLUMNS.map(({ part, plate }) => (
        <div key={part} className={cn('relative min-w-0 flex-1 overflow-hidden', plate)}>
          <Instrument part={part} sizes="(min-width: 640px) 20vw, 100px" lazy />
        </div>
      ))}
    </div>
  )
}
