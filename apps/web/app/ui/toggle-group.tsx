import { Toggle as TogglePrimitive } from '@base-ui/react/toggle'
import { ToggleGroup as ToggleGroupPrimitive } from '@base-ui/react/toggle-group'
import type { VariantProps } from 'class-variance-authority'
import * as React from 'react'
import { cn } from '@/lib/utils'
import { toggleVariants } from '@/ui/toggle'

type GroupStyle = VariantProps<typeof toggleVariants> & { orientation?: 'horizontal' | 'vertical' }

const ToggleGroupContext = React.createContext<GroupStyle & { indicator?: boolean }>({
  size: 'md',
  variant: 'default',
  orientation: 'horizontal',
})

/** Where the chosen item's face is inside the group, for the sliding edge. */
interface Face {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The chosen item's face, measured after each render and when the group is resized. The group
 * is marked ready once it is known, so until then (and without script) the item shows its own
 * edge and nothing is ever unmarked.
 */
function useChosenFace(enabled: boolean) {
  const group = React.useRef<HTMLDivElement>(null)
  const [face, setFace] = React.useState<Face | null>(null)
  const measure = React.useCallback(() => {
    const root = group.current
    const item = root?.querySelector<HTMLElement>('[data-slot=toggle-group-item][data-pressed]')
    if (!root || !item) {
      setFace(null)
      return
    }
    const pad = Number.parseFloat(getComputedStyle(item).borderLeftWidth) || 0
    const next = {
      x: item.offsetLeft + pad,
      y: item.offsetTop + pad,
      width: item.offsetWidth - pad * 2,
      height: item.offsetHeight - pad * 2,
    }
    setFace((old) =>
      old &&
      old.x === next.x &&
      old.y === next.y &&
      old.width === next.width &&
      old.height === next.height
        ? old
        : next,
    )
  }, [])
  // After every render: the choice is the caller's state, so there is nothing narrower to key on.
  React.useLayoutEffect(() => {
    if (enabled) measure()
  })
  React.useEffect(() => {
    const root = group.current
    if (!enabled || !root) return
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => observer.disconnect()
  }, [enabled, measure])
  return { group, face }
}

/**
 * A row of choices (doc 26 §12.1): pills side by side with no track behind them. The chosen one
 * carries the 1.5 px ink edge and ink text; the others are muted text that darkens on hover. The
 * edge is the cue (≥ 3:1 against every surface), and no surface changes. With `indicator` the
 * edge is one mark that slides from the old choice to the new one, so the eye is taken to what
 * changed; it is the same edge in the same place once it lands.
 */
function ToggleGroup({
  className,
  variant = 'default',
  size,
  orientation = 'horizontal',
  indicator = false,
  children,
  ...props
}: ToggleGroupPrimitive.Props & GroupStyle & { indicator?: boolean }) {
  const { group, face } = useChosenFace(indicator)
  return (
    <ToggleGroupPrimitive
      ref={group}
      data-slot="toggle-group"
      data-variant={variant}
      data-size={size}
      data-indicator={indicator && face ? '' : undefined}
      orientation={orientation}
      className={cn(
        'group/toggle-group relative flex w-fit items-center gap-0.5 data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch',
        className,
      )}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ variant, size, orientation, indicator }}>
        {children}
      </ToggleGroupContext.Provider>
      {indicator && face && (
        <span
          aria-hidden
          data-slot="toggle-indicator"
          className="pointer-events-none absolute top-0 left-0 rounded-full inset-ring-[1.5px] inset-ring-selected transition-[translate,width,height] duration-(--duration-base) ease-enter"
          style={{
            translate: `${face.x}px ${face.y}px`,
            width: face.width,
            height: face.height,
          }}
        />
      )}
    </ToggleGroupPrimitive>
  )
}

function ToggleGroupItem({
  className,
  children,
  variant,
  size,
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  const context = React.useContext(ToggleGroupContext)
  return (
    <TogglePrimitive
      data-slot="toggle-group-item"
      className={cn(
        toggleVariants({ variant: context.variant ?? variant, size: context.size ?? size }),
        'focus-visible:z-10',
        // The sliding edge is the chosen item's edge once the group has measured it.
        context.indicator &&
          'group-data-indicator/toggle-group:data-pressed:inset-ring-transparent',
        className,
      )}
      {...props}
    >
      {children}
    </TogglePrimitive>
  )
}

export { ToggleGroup, ToggleGroupItem }
