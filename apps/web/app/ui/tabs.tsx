import { Tabs as TabsPrimitive } from '@base-ui/react/tabs'
import * as React from 'react'
import { cn } from '@/lib/utils'
import { SEGMENT_BOX, SEGMENT_TRACK } from '@/ui/segment'

type TabsLook = 'line' | 'segmented'

const TabsLookContext = React.createContext<TabsLook>('line')

function Tabs({ className, orientation = 'horizontal', ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      orientation={orientation}
      className={cn('group/tabs flex gap-4 data-horizontal:flex-col', className)}
      {...props}
    />
  )
}

/**
 * `.tabs` (doc 26 §12.1), two looks.
 *
 * `line` (sections of a page or of the panel): a --border rule under tabs whose boxes are the
 * target; the selected tab is --foreground with a 2 px ink underline, the others muted.
 *
 * `segmented` (views of one thing: File · Link · Record): the segmented bar, compact, never
 * spanning the width; the selected tab is the filled segment.
 */
function TabsList({
  className,
  look = 'line',
  children,
  ...props
}: TabsPrimitive.List.Props & { look?: TabsLook }) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-look={look}
      className={cn(
        look === 'segmented'
          ? cn(
              'group/tabs-list flex w-fit items-center text-muted-foreground [--box:var(--control-size)]',
              SEGMENT_TRACK,
            )
          : 'group/tabs-list relative flex items-stretch gap-1 border-b border-border text-muted-foreground group-data-vertical/tabs:flex-col group-data-vertical/tabs:border-b-0 group-data-vertical/tabs:border-l',
        className,
      )}
      {...props}
    >
      <TabsLookContext.Provider value={look}>{children}</TabsLookContext.Provider>
    </TabsPrimitive.List>
  )
}

const TRIGGER = {
  line: '-mb-px min-h-control min-w-control border-b-2 border-transparent px-3 text-label group-data-vertical/tabs:-ml-px group-data-vertical/tabs:mb-0 group-data-vertical/tabs:justify-start group-data-vertical/tabs:border-b-0 group-data-vertical/tabs:border-l-2 data-active:border-selected',
  segmented: cn(
    SEGMENT_BOX,
    'px-3 text-label data-active:before:bg-segment data-active:before:inset-ring-[1.5px] data-active:before:inset-ring-segment-edge',
  ),
} as const

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  const look = React.useContext(TabsLookContext)
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors duration-(--duration-fast) hover:text-foreground focus-visible:-outline-offset-2 data-active:text-foreground disabled:pointer-events-none disabled:text-faint-foreground aria-disabled:pointer-events-none aria-disabled:text-faint-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_.lucide]:stroke-[1.8]",
        TRIGGER[look],
        className,
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn('flex-1 text-body', className)}
      {...props}
    />
  )
}

export { Tabs, TabsContent, TabsList, TabsTrigger }
