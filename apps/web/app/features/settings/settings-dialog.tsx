import { Link, useRouterState } from '@tanstack/react-router'
import {
  ChartColumnIcon,
  CircleUserRoundIcon,
  CreditCardIcon,
  InfoIcon,
  KeyboardIcon,
  MonitorIcon,
  XIcon,
} from 'lucide-react'
import type * as React from 'react'
import { Fragment, useEffect, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { APP_VERSION } from '@/lib/version'
import { Button } from '@/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/ui/dialog'
import { ChangelogDialog } from './changelog-dialog'

// Settings (27 §3.9): a dialog over the library, one size whatever the section, so it never jumps
// between two. A title bar with the close button; from 768 px the section list is down the left in
// three groups set apart by a short hairline (the account, the app, About), the current one on the
// wash with a 2 px ink line (26 §3: the wash never without its line), and only the section beside
// it scrolls; the app's version and the changelog stand at the list's foot. Below 768 px the dialog
// fills the screen and the list is one line of tabs that scrolls sideways, the current one
// underlined and scrolled into view; an edge with more tabs past it fades out. Moving between
// sections replaces the address, so Back closes the dialog.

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

export function SettingsDialog({
  onClosed,
  children,
}: {
  /** It has faded out (26 §10): leave the Settings address. */
  onClosed: () => void
  children: React.ReactNode
}) {
  const { pathname, hash } = useRouterState({ select: (state) => state.location })
  const [open, setOpen] = useState(true)
  const popup = useRef<HTMLDivElement>(null)
  // The dialog's content mounts in a portal, after this component's own effects: a state, not a ref.
  const [line, setLine] = useState<HTMLUListElement | null>(null)
  const [more, setMore] = useState({ start: false, end: false })
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the section on navigation
  useEffect(() => {
    line
      ?.querySelector('[aria-current=page]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [line, pathname])
  useEffect(() => {
    if (!line) return
    const measure = () =>
      setMore({
        start: line.scrollLeft > 1,
        end: line.scrollLeft + line.clientWidth < line.scrollWidth - 1,
      })
    measure()
    line.addEventListener('scroll', measure, { passive: true })
    const resize = new ResizeObserver(measure)
    resize.observe(line)
    return () => {
      line.removeEventListener('scroll', measure)
      resize.disconnect()
    }
  }, [line])
  // The router leaves scrolling alone on these addresses (router.tsx), so an anchor lands here.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `line` says the content is there
  useEffect(() => {
    if (hash) document.getElementById(hash)?.scrollIntoView()
  }, [line, pathname, hash])

  const close = () => {
    // A field saves when it loses focus, and Escape would close over one still being edited.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setOpen(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && close()}
      onOpenChangeComplete={(next) => !next && onClosed()}
    >
      <DialogContent
        ref={popup}
        data-slot="settings"
        // A section that has taken focus itself (the pedal's Learn button) keeps it.
        initialFocus={() =>
          popup.current?.contains(document.activeElement)
            ? false
            : ([
                ...(popup.current?.querySelectorAll<HTMLElement>('[aria-current=page]') ?? []),
              ].find((link) => link.offsetParent) ?? true)
        }
        className="flex h-dvh max-h-none max-w-none flex-col gap-0 overflow-hidden p-0 max-md:rounded-none max-md:border-0 sm:max-w-none md:h-[calc(100dvh-4rem)] md:max-h-200 md:max-w-[min(60rem,calc(100%-4rem))]"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 pt-[env(safe-area-inset-top)] pr-2 pl-4 md:border-b md:border-border md:pl-6">
          <DialogTitle className="text-title">{m['settings.title']()}</DialogTitle>
          <DialogClose
            render={
              <Button
                variant="quiet"
                size="icon"
                aria-label={m['system.close']()}
                className="rounded-[calc(var(--radius-field)+var(--pad))] [--face:2rem] hover:bg-pressed"
              />
            }
          >
            <XIcon aria-hidden />
          </DialogClose>
        </div>
        <div className="flex min-h-0 flex-1 max-md:flex-col">
          <nav
            aria-label={m['settings.sections']()}
            className="shrink-0 md:flex md:w-60 md:flex-col md:overflow-y-auto md:border-r md:border-border md:p-3"
          >
            <ul
              ref={setLine}
              data-more-start={more.start || undefined}
              data-more-end={more.end || undefined}
              className="m-0 flex list-none overflow-x-auto border-b border-border px-1 data-more-end:mask-r-from-[calc(100%-var(--spacing)*10)] data-more-start:mask-l-from-[calc(100%-var(--spacing)*10)] md:hidden"
            >
              {SECTIONS.map((section) => (
                <li key={section.to} className="-mb-px">
                  <Link
                    to={section.to}
                    replace
                    className={LINE_TAB}
                    activeProps={{ 'aria-current': 'page' }}
                  >
                    {section.label()}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-2 max-md:hidden">
              {GROUPS.map((group, index) => (
                <Fragment key={group[0].to}>
                  {index > 0 && <hr className="mx-3 border-border" />}
                  <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                    {group.map((section) => (
                      <li key={section.to}>
                        <Link
                          to={section.to}
                          replace
                          className={ROW}
                          activeProps={{ 'aria-current': 'page' }}
                        >
                          <section.icon aria-hidden strokeWidth={1.8} className="size-4 shrink-0" />
                          {section.label()}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Fragment>
              ))}
            </div>
            <div className="mt-auto flex items-center justify-between gap-2 pt-4 pl-3 max-md:hidden">
              <p
                data-slot="app-version"
                className="text-caption text-muted-foreground tabular-nums"
              >
                {m['settings.version']({ version: APP_VERSION })}
              </p>
              <ChangelogDialog
                trigger={
                  <Button variant="quiet" size="sm" className="px-3">
                    {m['changelog.title']()}
                  </Button>
                }
              />
            </div>
          </nav>
          {/* Keyed by the section, so each opens at its top. */}
          <div
            key={pathname}
            data-slot="settings-section"
            className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-5 pb-[calc(var(--spacing)*8+env(safe-area-inset-bottom))] md:px-8 md:pt-6"
          >
            <div className="max-w-settings">{children}</div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
