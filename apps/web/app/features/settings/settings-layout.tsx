import { Link, useRouterState } from '@tanstack/react-router'
import {
  ChartColumnIcon,
  CircleUserRoundIcon,
  CreditCardIcon,
  InfoIcon,
  KeyboardIcon,
  MonitorIcon,
} from 'lucide-react'
import type * as React from 'react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { m } from '@/lib/i18n'

// Settings (27 §3.9): from 768 px the section list sits at the page's left edge, under the bar's
// way back, in three groups set apart by a short hairline (the account, the app, About), each
// section a row with its drawing; the current one sits on the wash with a 2 px ink line (26 §3:
// the wash never without its line). The section is beside it (in the middle of the page from
// 1280 px). Below
// 768 px it is one line of tabs under a hairline that scrolls sideways, the current section
// underlined in ink and scrolled into view, so the section's own h1 stays near the top; an edge
// with more tabs past it fades out, so a cut-off tab reads as more to scroll to.

const GROUPS = [
  [
    { to: '/settings/account', icon: CircleUserRoundIcon, label: () => m['settings.account']() },
    { to: '/settings/billing', icon: CreditCardIcon, label: () => m['settings.billing']() },
    { to: '/settings/usage', icon: ChartColumnIcon, label: () => m['settings.usage']() },
  ],
  [
    { to: '/settings/display', icon: MonitorIcon, label: () => m['settings.display']() },
    { to: '/settings/keyboard', icon: KeyboardIcon, label: () => m['settings.keyboard']() },
  ],
  [{ to: '/settings/about', icon: InfoIcon, label: () => m['settings.about']() }],
] as const

type Section = (typeof GROUPS)[number][number]

const SECTIONS: readonly Section[] = GROUPS.flat()

const LINE_TAB =
  'flex min-h-target shrink-0 items-center border-b-2 border-transparent px-3 text-label whitespace-nowrap text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground aria-[current=page]:border-selected aria-[current=page]:text-foreground focus-visible:-outline-offset-2'

const ROW =
  'relative flex min-h-target w-full items-center gap-2.5 rounded-field px-3 text-label text-muted-foreground transition-colors duration-(--duration-fast) hover:bg-hover hover:text-foreground aria-[current=page]:bg-wash aria-[current=page]:text-foreground aria-[current=page]:before:absolute aria-[current=page]:before:inset-y-2.5 aria-[current=page]:before:left-0 aria-[current=page]:before:border-l-2 aria-[current=page]:before:border-selected focus-visible:-outline-offset-2'

export function SettingsLayout({ children }: { children: React.ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const line = useRef<HTMLUListElement>(null)
  const [more, setMore] = useState({ start: false, end: false })
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the section on navigation
  useEffect(() => {
    line.current
      ?.querySelector('[aria-current=page]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [pathname])
  useEffect(() => {
    const tabs = line.current
    if (!tabs) return
    const measure = () =>
      setMore({
        start: tabs.scrollLeft > 1,
        end: tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 1,
      })
    measure()
    tabs.addEventListener('scroll', measure, { passive: true })
    const resize = new ResizeObserver(measure)
    resize.observe(tabs)
    return () => {
      tabs.removeEventListener('scroll', measure)
      resize.disconnect()
    }
  }, [])
  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-10">
      <nav aria-label={m['settings.sections']()} className="md:w-52 md:shrink-0">
        <ul
          ref={line}
          data-more-start={more.start || undefined}
          data-more-end={more.end || undefined}
          className="m-0 -mx-4 flex list-none overflow-x-auto border-b border-border px-4 data-more-end:mask-r-from-[calc(100%-var(--spacing)*10)] data-more-start:mask-l-from-[calc(100%-var(--spacing)*10)] md:hidden"
        >
          {SECTIONS.map((section) => (
            <li key={section.to} className="-mb-px">
              <Link to={section.to} className={LINE_TAB} activeProps={{ 'aria-current': 'page' }}>
                {section.label()}
              </Link>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2 max-md:hidden md:sticky md:top-16 md:-mt-2 lg:top-20">
          {GROUPS.map((group, index) => (
            <Fragment key={group[0].to}>
              {index > 0 && <hr className="mx-3 border-border" />}
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {group.map((section) => (
                  <li key={section.to}>
                    <Link to={section.to} className={ROW} activeProps={{ 'aria-current': 'page' }}>
                      <section.icon aria-hidden strokeWidth={1.8} className="size-4 shrink-0" />
                      {section.label()}
                    </Link>
                  </li>
                ))}
              </ul>
            </Fragment>
          ))}
        </div>
      </nav>
      <div className="min-w-0 flex-1 xl:pr-62">
        <div className="max-w-settings">{children}</div>
      </div>
    </div>
  )
}
