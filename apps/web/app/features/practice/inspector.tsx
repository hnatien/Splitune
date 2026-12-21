import { Suspense, useEffect } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Drawer, DrawerContent, DrawerTitle } from '@/ui/drawer'
import { Panel, PanelHeader, PanelTitle } from '@/ui/panel'
import { Skeleton } from '@/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/tabs'
import { PANEL_SHEET, type PracticeLayout, toolSheet } from './layout'
import { usePractice } from './practice-context'
import {
  closePanel,
  INSPECTOR_TABS,
  type InspectorTab,
  openTab,
  usePracticeUi,
} from './practice-store'
import { preloadable, whenIdle } from './preloadable'

// Each tool's body loads when it is first shown (12 §10, D6), fetched once the page is idle, so the
// drawer rises with its content rather than placeholders.
const LoopTab = preloadable(
  () => import('./loop-tab'),
  (module) => module.LoopTab,
)
const MixTab = preloadable(
  () => import('./mix-tab'),
  (module) => module.MixTab,
)
const FixTab = preloadable(
  () => import('./fix-tab'),
  (module) => module.FixTab,
)
const FixListenChoice = preloadable(
  () => import('./fix-mode'),
  (module) => module.FixListenChoice,
)

// Practice's tool drawer (12 §1.1, 27 §3.7.4, 26 §12.2): Loop or Mix, one at a time, closed until
// asked for. At every width it is a non-modal drawer between the music and the transport, as wide
// as the screen: the music above stays in view, plays and takes taps (a tap on a bar sets the loop
// while Loop is open), and the transport below and every key and pedal keep working. It never
// covers the transport (2.4.11). On the Fix page the same place is the inspector for what is
// selected, docked beside the music from 1024 px. The Mix dot is also given in words for
// assistive technology (12 §7).

const LABEL: Record<InspectorTab, () => string> = {
  loop: () => m['practice.tab_loop'](),
  mix: () => m['practice.tab_mix'](),
}

// Fix's spot header is sticky at the body's top; the scroll padding keeps what a focus brings
// into view below it (motion review, Fix).
const BODY =
  'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain border-t border-border p-4 has-[[data-slot=fix-queue]]:scroll-pt-28'

function ToolTabs() {
  const tab = usePracticeUi((s) => s.tab)
  const { mixChanged } = usePractice()
  return (
    <Tabs
      value={tab}
      onValueChange={(next) => openTab(next as InspectorTab)}
      className="flex min-h-0 flex-1 flex-col gap-0"
    >
      <PanelHeader
        className="pr-1 pl-2 sm:px-4"
        onClose={closePanel}
        closeLabel={m['practice.close_tools']()}
      >
        <TabsList className="border-b-0">
          {INSPECTOR_TABS.map((value) => (
            <TabsTrigger key={value} value={value}>
              {LABEL[value]()}
              {value === 'mix' && mixChanged && (
                <span data-slot="mix-changed" className="size-1.5 rounded-full bg-foreground">
                  <span className="sr-only">{m['practice.mix_changed']()}</span>
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </PanelHeader>
      <TabsContent value={tab} data-slot="inspector-body" className={cn(BODY, 'sm:px-6')}>
        {/* Wide screens set the tool out in columns, so every control is in view at once. */}
        <div className="w-full">
          <Suspense fallback={<BodySkeleton />}>
            {tab === 'loop' && <LoopTab />}
            {tab === 'mix' && <MixTab />}
          </Suspense>
        </div>
      </TabsContent>
    </Tabs>
  )
}

/** Fix mode's inspector: what is selected in the music, and what can be done to it. */
function FixInspector({ sheet }: { sheet: boolean }) {
  return (
    <>
      {/* Close only puts the panel away; Done in the top bar goes back to Practice. */}
      <PanelHeader
        onClose={() => usePracticeUi.setState({ inspectorOpen: false })}
        closeLabel={m['practice.close_tools']()}
      >
        <PanelTitle>{m['practice.tab_fix']()}</PanelTitle>
      </PanelHeader>
      <div data-slot="inspector-body" className={BODY}>
        <Suspense fallback={<BodySkeleton />}>
          <FixTab />
          {/* A phone's transport has no room for "Listen to": it ends the sheet, after the spot
              and its decision, which come first at every width (brief §7). */}
          {sheet && <FixListenChoice className="border-t border-border pt-4 sm:hidden" />}
        </Suspense>
      </div>
    </>
  )
}

function BodySkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  )
}

export function Inspector({ docked, layout }: { docked: boolean; layout: PracticeLayout }) {
  const fixing = usePracticeUi((s) => s.fixing)
  useEffect(() => {
    whenIdle(() => {
      const bodies = fixing ? [FixTab, FixListenChoice] : [LoopTab, MixTab]
      for (const body of bodies) void body.fetch()
    })
  }, [fixing])
  return fixing ? <FixPanel docked={docked} /> : <ToolDrawer layout={layout} />
}

function ToolDrawer({ layout }: { layout: PracticeLayout }) {
  const open = usePracticeUi((s) => s.inspectorOpen)
  const tool = usePracticeUi((s) => s.tab)
  return (
    <Drawer
      open={open}
      onOpenChange={(next) => !next && closePanel()}
      swipeDirection="down"
      modal={false}
      // The music and the transport are used with it open (a tap on a bar sets the loop, Play
      // plays): only ×, X, Esc or a swipe put it away (12 §1.1).
      disablePointerDismissal
      showSwipeHandle
    >
      <DrawerContent
        data-slot="inspector"
        data-mode="practice"
        data-tool={tool}
        data-practice-keys=""
        // Above the transport, never over it (2.4.11), so the drawer has no bleed under it either.
        className={toolSheet(tool, layout).sheet}
        // Focus lands on the open tool's tab, which names where the learner is, never the ×.
        initialFocus={() =>
          document.querySelector<HTMLElement>(
            '[data-slot=inspector] [role=tab][aria-selected=true]',
          ) ?? true
        }
      >
        <DrawerTitle className="sr-only">{m['practice.tools_label']()}</DrawerTitle>
        <ToolTabs />
      </DrawerContent>
    </Drawer>
  )
}

function FixPanel({ docked }: { docked: boolean }) {
  const open = usePracticeUi((s) => s.inspectorOpen)
  const label = m['edit.inspector']()
  if (docked) {
    if (!open) return null
    return (
      <Panel aria-label={label} data-slot="inspector" data-mode="fix" className="w-80 xl:w-96">
        <FixInspector sheet={false} />
      </Panel>
    )
  }
  return (
    <Drawer
      open={open}
      onOpenChange={(next) => !next && usePracticeUi.setState({ inspectorOpen: false })}
      swipeDirection="down"
      modal={false}
      // Selecting in the music is how the inspector is used: a tap there never closes it.
      disablePointerDismissal
      showSwipeHandle
    >
      <DrawerContent
        data-slot="inspector"
        data-mode="fix"
        data-practice-keys=""
        className={PANEL_SHEET.sheet}
        // Its spot heading, never the ×, which Enter would take as "close".
        initialFocus={() =>
          document.querySelector<HTMLElement>('[data-slot=inspector] [data-slot=fix-queue] h3') ??
          true
        }
      >
        <DrawerTitle className="sr-only">{label}</DrawerTitle>
        <FixInspector sheet />
      </DrawerContent>
    </Drawer>
  )
}
