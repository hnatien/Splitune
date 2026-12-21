import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { Toggle as TogglePrimitive } from '@base-ui/react/toggle'
import type * as React from 'react'
import { cn } from '@/lib/utils'
import { WithTooltip } from '@/ui/tooltip'

// Doc 26 §8, §12.2, s47 direction §6–§7: Play is the one filled control on the screen. A key is
// not printed on a control: the tooltip and `aria-keyshortcuts` name it. `pressed` makes it a
// toggle; `active` marks a running loop without toggling. Disabled is never an opacity fade and
// never a solid ring, which would read as "on"; `unavailableLabel` says why in the name and the
// tooltip ("Unavailable · after the beat is found"). A control with a setting (Count-in, Click, Mix)
// states it as a second line under its name, "Count-in" over "1 bar", so the name and its value
// never run together into one label ("Mix Custom") and nothing is a bare glyph (27 §3.7.1).

const base =
  'group/transport relative inline-flex min-h-target-practice min-w-target-practice shrink-0 items-center justify-center gap-2 rounded-full px-3 text-label whitespace-nowrap inset-ring transition-[color,background-color,box-shadow,transform] duration-(--duration-fast) ease-standard select-none active:scale-[0.97] disabled:pointer-events-none disabled:bg-transparent disabled:text-faint-foreground disabled:inset-ring-transparent disabled:outline-1 disabled:-outline-offset-1 disabled:outline-dashed disabled:outline-edge [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_.lucide]:stroke-[1.8]'

const on =
  'data-pressed:text-foreground data-pressed:inset-ring-[1.5px] data-pressed:inset-ring-selected data-[active]:text-foreground data-[active]:inset-ring-[1.5px] data-[active]:inset-ring-selected'

const tones = {
  /** Play: the filled ink circle, 64 px. */
  primary:
    "size-target-play px-0 bg-primary text-primary-foreground inset-ring-transparent hover:bg-primary-hover [&_svg]:fill-current [&_svg:not([class*='size-'])]:size-7",
  /** Every other transport control: quiet, no edge at rest. */
  neutral: `text-muted-foreground inset-ring-transparent hover:bg-hover hover:text-foreground ${on} [&_svg:not([class*='size-'])]:size-5`,
  /** A control standing on its own (the speed steppers outside the transport): a hairline edge. */
  box: `text-foreground inset-ring-border-strong hover:bg-hover hover:inset-ring-edge ${on} [&_svg:not([class*='size-'])]:size-5`,
}

/** A transport control's look, for a control that isn't a TransportButton (a popover trigger). */
export const transportButtonClass = (tone: keyof typeof tones = 'neutral') => cn(base, tones[tone])

/** "Volume" over "80 %": a value control's two lines, as TransportButton draws them. */
export function TransportValue({ label, value }: { label: string; value: string }) {
  return (
    <span
      aria-hidden
      data-slot="transport-label"
      className="flex flex-col items-start text-left leading-tight"
    >
      <span className="block text-label-sm text-current">{label}</span>
      <span
        data-slot="transport-value"
        className="block text-caption text-muted-foreground tabular-nums"
      >
        {value}
      </span>
    </span>
  )
}

type TransportButtonProps = {
  icon: React.ReactNode
  /** Verb naming the action ("Play", "Restart loop"); also the accessible name. */
  label: string
  /**
   * Show the label beside the icon: from `md` (true), only from `xl` where the bar is crowded
   * ('wide'), at every width ('always'), or never (false, for the universally known transport
   * icons). Stand and Floor distances always show it unless false.
   */
  showLabel?: boolean | 'wide' | 'always'
  /** A quieter second word after the label, shown with it ("1 bar", "Your part loud"). */
  detail?: string | undefined
  /** The setting's value, as a second line under the label ("1 bar", "On", "Your mix"). */
  value?: string | undefined
  /** No icon where the row is narrow (a phone): the words alone. */
  iconless?: boolean
  /** The key (or keys) that do the same; named in the tooltip and to assistive tech. */
  shortcut?: string | string[] | undefined
  /**
   * Kept for the screens: both sizes are the 48 px practice target now (Play is always 64).
   */
  size?: 'practice' | 'practice-2'
  tone?: keyof typeof tones
  /** Toggle state; omit for a plain action button. */
  pressed?: boolean
  onPressedChange?: (pressed: boolean) => void
  /** A loop is running (shown with the toggle's "on" edge). */
  active?: boolean
  disabled?: boolean
  /** Why it can't be used yet, added to the name and tooltip while disabled. */
  unavailableLabel?: string | undefined
  /** What a press does now, for the tooltip of a control whose name is a noun ("Turn the click
   * on"); the name stays the accessible name. */
  tooltip?: string | undefined
  onClick?: React.MouseEventHandler<HTMLButtonElement>
  className?: string | undefined
}

function TransportButton({
  icon,
  label,
  showLabel = true,
  detail,
  value,
  iconless = false,
  shortcut,
  tone = 'neutral',
  pressed,
  onPressedChange,
  active = false,
  disabled = false,
  unavailableLabel,
  tooltip,
  onClick,
  className,
}: TransportButtonProps) {
  const keys = shortcut === undefined ? [] : Array.isArray(shortcut) ? shortcut : [shortcut]
  const name = disabled && unavailableLabel ? `${label}, ${unavailableLabel}` : label
  const shown =
    showLabel === 'always'
      ? ''
      : cn(
          'hidden in-data-[distance=floor]:inline in-data-[distance=stand]:inline',
          showLabel === 'wide' ? 'xl:inline' : 'md:inline',
        )
  // The name is a visually hidden span, not aria-label: the printed label and detail are
  // decoration beside it, so the name and what is seen never disagree (WCAG 2.5.3).
  const content = (
    <>
      <span className="sr-only">
        {name}
        {value ? `: ${value}` : ''}
      </span>
      {!iconless && icon}
      {showLabel && tone !== 'primary' && value !== undefined ? (
        <span
          aria-hidden
          data-slot="transport-label"
          className={cn(
            showLabel === 'always'
              ? 'flex'
              : cn(
                  'hidden in-data-[distance=floor]:flex in-data-[distance=stand]:flex',
                  showLabel === 'wide' ? 'xl:flex' : 'md:flex',
                ),
            'flex-col items-start text-left leading-tight',
          )}
        >
          <span className="block text-label-sm text-current">{label}</span>
          <span
            data-slot="transport-value"
            className="block text-caption text-muted-foreground tabular-nums group-data-pressed/transport:text-foreground"
          >
            {value}
          </span>
        </span>
      ) : (
        showLabel &&
        tone !== 'primary' && (
          <span aria-hidden data-slot="transport-label" className={cn(shown, 'text-read-label')}>
            {label}
            {detail && <span className="ml-1.5 font-normal text-faint-foreground">{detail}</span>}
          </span>
        )
      )}
    </>
  )
  const props = {
    'data-slot': 'transport-button',
    'data-tone': tone,
    'aria-keyshortcuts': keys.length > 0 ? keys.join(' ') : undefined,
    disabled,
    className: cn(base, tones[tone], className),
  }
  const control =
    pressed === undefined ? (
      <ButtonPrimitive {...props} data-active={active || undefined} onClick={onClick}>
        {content}
      </ButtonPrimitive>
    ) : (
      <TogglePrimitive
        {...props}
        pressed={pressed}
        onPressedChange={(next) => onPressedChange?.(next)}
      >
        {content}
      </TogglePrimitive>
    )
  return (
    <WithTooltip label={disabled ? name : (tooltip ?? name)} shortcut={shortcut}>
      {control}
    </WithTooltip>
  )
}

export { TransportButton }
