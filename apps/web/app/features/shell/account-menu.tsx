import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  BookOpenIcon,
  FileTextIcon,
  GaugeIcon,
  KeyboardIcon,
  LogOutIcon,
  MonitorSmartphoneIcon,
  MoonIcon,
  SettingsIcon,
  ShieldIcon,
  SunIcon,
  TagIcon,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { appearanceLabel } from '@/lib/appearance'
import { useDisplay } from '@/lib/display-store'
import { m } from '@/lib/i18n'
import { type MeData, meQuery } from '@/lib/session'
import { cn } from '@/lib/utils'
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
import { UsagePopover } from './usage-popover'
import { useSignOut } from './use-sign-out'

/** The three appearance choices (D2): `stage` stays a valid id but isn't offered here. */
export const APPEARANCES: DisplayPreferences['appearance'][] = ['dark', 'light', 'system']

export const APPEARANCE_ICON = { dark: MoonIcon, light: SunIcon, system: MonitorSmartphoneIcon }

/** "Tien Hoang" → "TH", "Ana" → "A". */
export function initials(name: string): string {
  const words = name
    .trim()
    .split(/[\s@._-]+/)
    .filter(Boolean)
  const letters = words.length > 1 ? [words[0], words[1]] : [words[0]]
  return letters
    .map((word) => (word ? Array.from(word)[0] : ''))
    .join('')
    .toLocaleUpperCase()
}

/** The initials in a hairline circle: a picture of the account, painted from an attribute. */
function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    // The initials are a picture of the account, not its label (WCAG 2.5.3): painted from an
    // attribute so the trigger's only text is its name.
    <span
      aria-hidden
      data-initials={initials(name)}
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-full text-label-sm text-foreground inset-ring inset-ring-border-strong before:content-[attr(data-initials)]',
        className,
      )}
    />
  )
}

const ICON = 'text-muted-foreground'

// Account menu (27 §1): the initials in a circle, at the end of the top bar. The menu leads with the account (initials, name · plan and the username it signs
// in with) and the appearance as a row of three icons, then Settings · Usage (its popover, from this
// control) · Keyboard & pedal, the help pages and Sign out: every row led by its icon, groups split by hairlines rather than headings.
export function AccountMenu({
  me: initial,
  name,
  username,
}: {
  me: MeData
  name: string
  username?: string | null | undefined
}) {
  // The live account, so the plan follows an upgrade or a cancellation without a reload.
  const me = useQuery({ ...meQuery, initialData: initial }).data ?? initial
  const tier = tierOfMe(me)
  const appearance = useDisplay((s) => s.appearance)
  const update = useDisplay((s) => s.update)
  const signOut = useSignOut()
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
            <DropdownMenuItem render={<Link to="/settings/keyboard" />}>
              <KeyboardIcon aria-hidden className={ICON} />
              {m['nav.keyboard']()}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup aria-label={m['nav.help']()}>
            <DropdownMenuItem render={<Link to="/how-it-works" />}>
              <BookOpenIcon aria-hidden className={ICON} />
              {m['nav.how_it_works']()}
            </DropdownMenuItem>
            <DropdownMenuItem render={<Link to="/pricing" />}>
              <TagIcon aria-hidden className={ICON} />
              {m['nav.pricing']()}
            </DropdownMenuItem>
            <DropdownMenuItem render={<Link to="/legal/$page" params={{ page: 'terms' }} />}>
              <FileTextIcon aria-hidden className={ICON} />
              {m['legal.terms_title']()}
            </DropdownMenuItem>
            <DropdownMenuItem render={<Link to="/legal/$page" params={{ page: 'privacy' }} />}>
              <ShieldIcon aria-hidden className={ICON} />
              {m['legal.privacy_title']()}
            </DropdownMenuItem>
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
