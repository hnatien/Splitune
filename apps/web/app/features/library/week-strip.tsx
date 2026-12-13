import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type WeekDay = {
  /** "M" */
  letter: string
  minutes: number
}

const practisedOn = (days: WeekDay[]) =>
  m['library.week_label']({ n: String(days.filter((day) => day.minutes > 0).length) })

// This week (27 §3.5, §5.5): a glance beside the page's title, not a panel of its own. The time
// practised, what it came to (clean passes, the climb on a clip; a figure of nothing is left out)
// and seven day columns. A practised day is an ink bar whose height grows with its minutes (at
// least a quarter, so a short day still shows); a day without practice is a short --edge dash.
// Never a streak count or a missed day. Fed by the progress data (s39, library-progress.tsx).
export function WeekStrip({
  days,
  total,
  notes = [],
  className,
}: {
  days: WeekDay[]
  /** "1 h 14" */
  total: string
  /** "23 clean passes", "+10 % on Chorus riff" */
  notes?: string[]
  className?: string
}) {
  const most = Math.max(1, ...days.map((day) => day.minutes))
  return (
    <section
      data-slot="week-strip"
      aria-label={m['library.this_week']()}
      className={cn('flex min-w-0 items-center gap-5', className)}
    >
      <div className="flex min-w-0 flex-col gap-0.5 sm:text-right">
        <p className="text-label tabular-nums">{m['library.week_total']({ time: total })}</p>
        {notes.length > 0 && (
          <p className="text-caption text-pretty text-muted-foreground tabular-nums">
            {notes.join(' · ')}
          </p>
        )}
      </div>
      <div role="img" aria-label={practisedOn(days)} className="flex shrink-0 gap-1 max-sm:ml-auto">
        {days.map((day, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the seven days are positional
          <span key={index} className="flex w-4 flex-col items-center gap-1">
            <span className="flex h-6 w-full items-end justify-center">
              {day.minutes > 0 ? (
                <span
                  data-minutes={day.minutes}
                  className="w-1.5 rounded-full bg-foreground"
                  style={{ height: `${Math.max(25, (day.minutes / most) * 100)}%` }}
                />
              ) : (
                <span className="h-0.5 w-1.5 rounded-full bg-edge" />
              )}
            </span>
            <span className="text-kbd font-normal text-muted-foreground">{day.letter}</span>
          </span>
        ))}
      </div>
    </section>
  )
}
