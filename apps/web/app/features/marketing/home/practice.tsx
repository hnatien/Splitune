import { CheckIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Section } from '../site'

// Practice on Home (27 §3.1): the speed ladder drawn as the stairs it is, the learner partway up,
// and the rest of the practice tools under it.

const SPEEDS = [70, 75, 80, 85, 90, 95, 100]
const NOW = 85

function Stairs() {
  return (
    <div
      role="img"
      aria-label={m['home.stairs_alt']()}
      className="grid h-64 grid-cols-7 items-end gap-1 sm:h-96 sm:gap-2 lg:h-128 lg:gap-3"
    >
      {SPEEDS.map((speed, i) => {
        const done = speed < NOW
        const now = speed === NOW
        return (
          <div
            key={speed}
            style={{ height: `${22 + i * 13}%` }}
            className={cn(
              'flex min-w-0 flex-col justify-between rounded-field p-2 sm:rounded-panel sm:p-4 lg:rounded-dialog lg:p-5',
              done && 'bg-plate-teal',
              now && 'bg-primary text-primary-foreground',
              speed > NOW && 'inset-ring-[1.5px] inset-ring-border-strong text-muted-foreground',
            )}
          >
            <span className="text-label whitespace-nowrap tabular-nums sm:text-title lg:text-scene">
              {speed}
              <span className="max-sm:hidden">{m['home.stairs_percent']()}</span>
            </span>
            {done && <CheckIcon aria-hidden className="size-4 sm:size-6" />}
            {now && (
              <span className="text-title text-balance max-lg:hidden">
                {m['home.stairs_pass']()}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

const ICON = '-ml-1 size-7 fill-none stroke-current'
const icon = (d: string) => (
  <svg
    aria-hidden
    viewBox="0 0 28 28"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={ICON}
  >
    <path d={d} />
  </svg>
)

const tools = (): { icon: ReactNode; title: string; body: string }[] => [
  {
    icon: icon(
      'M8 8h10a5 5 0 0 1 5 5M20 20H10a5 5 0 0 1-5-5M11 4.5 7.5 8l3.5 3.5M17 23.5l3.500-3.500-3.500-3.500',
    ),
    title: m['home.tool_loop'](),
    body: m['home.tool_loop_body'](),
  },
  {
    icon: icon('M5 11v6h4l5 5V6L9 11zM19 11l5 6M24 11l-5 6'),
    title: m['home.tool_mute'](),
    body: m['home.tool_mute_body'](),
  },
  {
    icon: icon('M4 7h20M4 14h13M4 21h7'),
    title: m['home.tool_level'](),
    body: m['home.tool_level_body'](),
  },
  {
    icon: icon('M10 4h8l4 20H6zM14 18l6-11M8 18h12'),
    title: m['home.tool_time'](),
    body: m['home.tool_time_body'](),
  },
  {
    icon: icon('M4 20 7 9h14l3 11zM4 20h20v3H4zM14 9v11'),
    title: m['home.tool_keys'](),
    body: m['home.tool_keys_body'](),
  },
  {
    icon: icon('M4 23h20M6 19l6-6 4 4 7-9M23 13V8h-5'),
    title: m['home.tool_progress'](),
    body: m['home.tool_progress_body'](),
  },
]

export function Practice() {
  return (
    <Section labelledBy="home-practice">
      <div className="relative">
        <div className="max-w-xl max-lg:mb-10 lg:absolute lg:top-0 lg:left-0">
          <h2 id="home-practice" className="text-chapter text-balance">
            {m['home.practice_title']()}
          </h2>
          <p className="mt-5 max-w-[34ch] text-deck text-pretty text-muted-foreground">
            {m['home.practice_body']()}
          </p>
        </div>
        <Stairs />
      </div>
      <ul className="mt-16 grid gap-x-10 gap-y-8 sm:mt-24 sm:gap-y-10 sm:grid-cols-2 lg:grid-cols-3 lg:gap-y-14">
        {tools().map((tool) => (
          <li
            key={tool.title}
            className="border-t border-border pt-6 max-sm:grid max-sm:grid-cols-[1.75rem_1fr] max-sm:gap-x-4"
          >
            {tool.icon}
            <h3 className="text-heading sm:mt-5">{tool.title}</h3>
            <p className="mt-2 max-w-[38ch] max-sm:col-start-2 text-lead text-pretty text-muted-foreground">
              {tool.body}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  )
}
