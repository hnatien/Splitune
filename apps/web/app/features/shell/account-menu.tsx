import { useQuery } from '@tanstack/react-query'
import { Link, useRouterState } from '@tanstack/react-router'
import {
  GaugeIcon,
  LogOutIcon,
  MessageSquareIcon,
  MonitorSmartphoneIcon,
  MoonIcon,
  SettingsIcon,
  SunIcon,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { appearanceLabel } from '@/lib/appearance'
import { useDisplay } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { type MeData, meQuery } from '@/lib/session'
import { APP_VERSION } from '@/lib/version'
import { Button } from '@/ui/button'
import type { DisplayPreferences } from '@/ui/display'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSegment,
  DropdownMenuSegments,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/ui/dropdown-menu'
import { tierName, tierOfMe } from '../billing/plans'
import { Avatar } from './avatar'
import { UsagePopover } from './usage-popover'
import { useSignOut } from './use-sign-out'

/** The three appearance choices (D2): `stage` stays a valid id but isn't offered here. */
export const APPEARANCES: DisplayPreferences['appearance'][] = ['dark', 'light', 'system']

export const APPEARANCE_ICON = { dark: MoonIcon, light: SunIcon, system: MonitorSmartphoneIcon }

const ICON = 'text-muted-foreground'

/** An email with what a report needs, in the open: the player sees and can edit all of it (27 §1). */
const feedbackHref = (address: string, page: string) =>
  `mailto:${address}?subject=${encodeURIComponent(m['nav.feedback_subject']())}&body=${encodeURIComponent(
    // RFC 6068: line breaks in a mailto body are CRLF.
    `\n\n${m['nav.feedback_details']({ version: APP_VERSION, page })}`.replaceAll('\n', '\r\n'),
  )}`

// Account menu (27 §1). Groups are split by hairlines rather than headings.
export function AccountMenu({
  me: initial,
  name,
  username,
  contact,
}: {
  me: MeData
  name: string
  username?: string | null | undefined
  /** The address Send feedback writes to; without one the row is left out. */
  contact: string | null
}) {
  // The live account, so the plan follows an upgrade or a cancellation without a reload.
  const me = useQuery({ ...meQuery, initialData: initial }).data ?? initial
  const tier = tierOfMe(me)
  const appearance = useDisplay((s) => s.appearance)
  const update = useDisplay((s) => s.update)
  const signOut = useSignOut()
  const page = useRouterState({ select: (state) => state.location.pathname })
  const chosen = appearance === 'stage' ? 'dark' : appearance
  const trigger = useRef<HTMLButtonElement>(null)
  // Usage opens once the menu has finished closing, so the menu handing focus back to its trigger
  // can't pull it out of the popover.
  const usageNext = useRef(false)
  const [usage, setUsage] = useState(false)

  return (
    <>
      <DropdownMenu
        onOpenChangeComplete={(open) => {
          if (open || !usageNext.current) return
          usageNext.current = false
          setUsage(true)
        }}
      >
        <DropdownMenuTrigger
          ref={trigger}
          render={<Button variant="quiet" size="icon" aria-label={m['nav.account']()} />}
        >
          <Avatar name={name} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex items-center gap-3 pt-3 pb-2">
              <Avatar name={name} className="size-8" />
              <span className="flex min-w-0 flex-col">
                <span className="flex min-w-0 items-baseline gap-1.5 text-label">
                  <span className="truncate text-foreground">{name}</span>
                  <span aria-hidden className="text-muted-foreground">
                    ·
                  </span>
                  <span className="shrink-0 text-muted-foreground">
                    {tier === 'free' ? m['billing.plan_free']() : tierName(tier)}
                  </span>
                </span>
                {username && username !== name && (
                  <span className="truncate text-caption text-muted-foreground">{username}</span>
                )}
              </span>
            </DropdownMenuLabel>
            <div className="px-3 pb-2">
              <DropdownMenuSegments
                aria-label={m['nav.appearance']()}
                value={chosen}
                onValueChange={(value) =>
                  update({ appearance: value as DisplayPreferences['appearance'] })
                }
              >
                {APPEARANCES.map((choice) => {
                  const Icon = APPEARANCE_ICON[choice as keyof typeof APPEARANCE_ICON]
                  return (
                    <DropdownMenuSegment
                      key={choice}
                      value={choice}
                      label={appearanceLabel(choice)}
                      closeOnClick={false}
                    >
                      <Icon aria-hidden />
                    </DropdownMenuSegment>
                  )
                })}
              </DropdownMenuSegments>
            </div>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem render={<Link to="/settings/account" />}>
              <SettingsIcon aria-hidden className={ICON} />
              {m['nav.settings']()}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                usageNext.current = true
              }}
            >
              <GaugeIcon aria-hidden className={ICON} />
              {m['nav.usage']()}
            </DropdownMenuItem>
            {contact && (
              <DropdownMenuItem render={<a href={feedbackHref(contact, page)} />}>
                <MessageSquareIcon aria-hidden className={ICON} />
                {m['nav.send_feedback']()}
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={signOut}>
            <LogOutIcon aria-hidden className={ICON} />
            {m['nav.sign_out']()}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <UsagePopover me={me} anchor={trigger} open={usage} onOpenChange={setUsage} />
    </>
  )
}
