import { Link } from '@tanstack/react-router'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/ui/button'
import { PARTS, type Part, range } from '../accuracy-data'
import { Section } from '../site'

// "It tells you when it's unsure" (27 §3.1): a bar of tab with one marked note and the question the
// Fix screen asks about it, then the spread of each part's scores and the way to all of them.

/** A bar of guitar: where in the bar (percent), string from the top, fret. */
const BAR = [
  [9, 3, 0],
  [23, 2, 2],
  [37, 1, 3],
  [76, 1, 0],
  [90, 2, 0],
] as const
const STRINGS = [0, 1, 2, 3, 4, 5]
const row = (string: number) => `${1.75 + string * 2.5}rem`

function UnsureNote() {
  return (
    <div
      role="img"
      aria-label={m['home.unsure_alt']()}
      className="rounded-tile bg-plate-violet px-4 py-10 sm:px-12 sm:py-16"
    >
      <div className="overflow-hidden rounded-dialog bg-background pb-6 shadow-(--elevation-popover)">
        <p className="px-5 pt-5 text-title sm:px-7 sm:pt-6">{m['home.unsure_bar']()}</p>
        <div className="relative h-60">
          {STRINGS.map((string) => (
            <span
              key={string}
              style={{ top: row(string) }}
              className="absolute inset-x-0 border-t border-edge"
            />
          ))}
          {BAR.map(([x, string, fret]) => (
            <span
              key={x}
              style={{ left: `${x}%`, top: row(string) }}
              className="absolute -translate-1/2 bg-background px-1.5 text-heading tabular-nums"
            >
              {fret}
            </span>
          ))}
          <span
            style={{ left: '56%', top: row(1) }}
            className="absolute grid size-10 -translate-1/2 place-items-center rounded-field border-2 border-dashed border-unsure bg-background text-heading tabular-nums"
          >
            {1}
            <span className="absolute -top-4 -right-3 text-title text-unsure">?</span>
          </span>
          <div className="absolute top-31 left-[56%] w-60 -translate-x-1/2 rounded-panel bg-background p-4 shadow-(--elevation-popover) inset-ring inset-ring-border">
            <p className="text-label">{m['fix.q_note']()}</p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center text-label">
              <span className="rounded-field bg-primary py-2.5 text-primary-foreground">
                {m['fix.fret']({ fret: '1' })}
              </span>
              <span className="rounded-field bg-hover py-2.5">{m['fix.fret']({ fret: '3' })}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

const FILL: Record<Part, string> = {
  guitar: 'bg-stem-guitar',
  bass: 'bg-stem-bass',
  piano: 'bg-stem-keys',
  drums: 'bg-stem-drums',
  vocals: 'bg-stem-vocals',
}
const NAME: Record<Part, () => string> = {
  guitar: () => m['instrument.guitar'](),
  bass: () => m['instrument.bass'](),
  piano: () => m['instrument.piano'](),
  drums: () => m['instrument.drums'](),
  vocals: () => m['instrument.vocals'](),
}

function Scores() {
  return (
    <div className="mt-20 grid gap-x-16 gap-y-8 border-t border-border pt-10 sm:mt-28 lg:grid-cols-[1fr_1.6fr]">
      <div>
        <h3 className="text-scene text-balance">{m['home.scores_title']()}</h3>
        <p className="mt-3 max-w-[42ch] text-lead text-pretty text-muted-foreground">
          {m['home.scores_body']()}
        </p>
        <Link to="/accuracy" className={cn(buttonVariants({ variant: 'outline' }), 'mt-6')}>
          {m['home.scores_link']()}
        </Link>
      </div>
      <ul className="flex flex-col gap-5">
        {PARTS.map((part) => {
          const { low, high } = range(part)
          return (
            <li
              key={part}
              className="grid grid-cols-[4rem_1fr_4rem] items-center gap-3 text-body sm:grid-cols-[5rem_1fr_5rem]"
            >
              <span>{NAME[part]()}</span>
              <span aria-hidden className="relative h-3 rounded-full bg-hover">
                <span
                  style={{ left: `${low}%`, right: `${100 - high}%` }}
                  className={cn('absolute inset-y-0 rounded-full', FILL[part])}
                />
              </span>
              <span className="text-right text-label tabular-nums">
                {m['home.scores_range']({ low: String(low), high: String(high) })}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function Honest() {
  return (
    <Section labelledBy="home-unsure">
      <div className="grid items-center gap-x-20 gap-y-12 lg:grid-cols-[1fr_1.25fr]">
        <div>
          <h2 id="home-unsure" className="text-chapter text-balance">
            {m['home.unsure_title']()}
          </h2>
          <p className="mt-5 max-w-[38ch] text-deck text-pretty text-muted-foreground">
            {m['home.unsure_body']()}
          </p>
          <p className="mt-5 max-w-[44ch] text-lead text-pretty text-muted-foreground">
            {m['home.unsure_more']()}
          </p>
        </div>
        <UnsureNote />
      </div>
      <Scores />
    </Section>
  )
}
