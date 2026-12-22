import { Toggle as TogglePrimitive } from '@base-ui/react/toggle'
import { ToggleGroup as ToggleGroupPrimitive } from '@base-ui/react/toggle-group'
import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'
import { cn } from '@/lib/utils'
import { SEGMENT, SEGMENT_BOX, SEGMENT_TRACK } from '@/ui/segment'

const itemVariants = cva(
  "inline-flex min-w-(--box) shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-3 text-muted-foreground transition-colors duration-(--duration-fast) ease-standard select-none hover:text-foreground focus-visible:z-10 disabled:pointer-events-none disabled:text-faint-foreground data-pressed:text-foreground disabled:data-pressed:text-faint-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_.lucide]:stroke-[1.8]",
  {
    variants: {
      size: {
        sm: 'text-label-sm',
        md: 'text-label',
        practice: 'text-label [&_svg:not([class*=size-])]:size-5',
      },
    },
    defaultVariants: { size: 'md' },
  },
)

type GroupStyle = VariantProps<typeof itemVariants> & { orientation?: 'horizontal' | 'vertical' }

const ToggleGroupContext = React.createContext<GroupStyle & { indicator?: boolean }>({
  size: 'md',
  orientation: 'horizontal',
})

/** Where the chosen item's face is inside the group, for the sliding segment. */
interface Face {
  x: number
  y: number
  width: number
  height: number
}

/**
 * The chosen item's face, measured after each render and when the group is resized. The group
 * is marked ready once it is known, so until then (and without script) the item shows its own
 * fill and nothing is ever unmarked.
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
    // A hidden group (Stage hides the piano's hands) has no lengths to read; it is measured again
    // by the observer once it is shown.
    if (item.offsetWidth === 0) {
      setFace(null)
      return
    }
    const face = getComputedStyle(item, '::before')
    const next = {
      x: item.offsetLeft + Number.parseFloat(face.left),
      y: item.offsetTop + Number.parseFloat(face.top),
      width: Number.parseFloat(face.width),
      height: Number.parseFloat(face.height),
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
 * A segmented bar (doc 26 §12.1): the choices lie in one track and the chosen one is a filled
 * segment with ink text; the others are muted text that darkens on hover. With `indicator` the
 * segment is one mark that slides from the old choice to the new one, so the eye is taken to what
 * changed.
 */
function ToggleGroup({
  className,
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
      data-size={size}
      data-indicator={indicator && face ? '' : undefined}
      orientation={orientation}
      className={cn(
        'group/toggle-group flex w-fit items-center data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch',
        SEGMENT_TRACK,
        size === 'practice' ? '[--box:var(--target-practice)]' : '[--box:var(--control-size)]',
        className,
      )}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ size, orientation, indicator }}>
        {children}
      </ToggleGroupContext.Provider>
      {indicator && face && (
        <span
          aria-hidden
          data-slot="toggle-indicator"
          className={cn(
            'pointer-events-none absolute top-0 left-0 -z-10 rounded-field transition-[translate,width,height] duration-(--duration-base) ease-enter',
            SEGMENT,
          )}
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
  size,
  ...props
}: TogglePrimitive.Props & VariantProps<typeof itemVariants>) {
  const context = React.useContext(ToggleGroupContext)
  return (
    <TogglePrimitive
      data-slot="toggle-group-item"
      className={cn(
        SEGMENT_BOX,
        itemVariants({ size: context.size ?? size }),
        'data-pressed:before:bg-segment data-pressed:before:inset-ring-[1.5px] data-pressed:before:inset-ring-segment-edge',
        // The sliding mark is the chosen item's segment once the group has measured it.
        context.indicator &&
          'group-data-indicator/toggle-group:data-pressed:before:bg-transparent group-data-indicator/toggle-group:data-pressed:before:inset-ring-transparent',
        className,
      )}
      {...props}
    >
      {children}
    </TogglePrimitive>
  )
}

export { ToggleGroup, ToggleGroupItem }
