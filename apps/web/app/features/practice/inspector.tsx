import { Suspense, useEffect } from 'react'
import { m } from '@/lib/i18n'
import { Drawer, DrawerContent, DrawerTitle } from '@/ui/drawer'
import { Panel, PanelHeader, PanelTitle } from '@/ui/panel'
import { Skeleton } from '@/ui/skeleton'
import { PANEL_SHEET } from './layout'
import { usePracticeUi } from './practice-store'
import { preloadable, whenIdle } from './preloadable'

// The body loads when it is first shown (12 §10, D6), fetched once the page is idle, so the panel
// opens with its content rather than placeholders.
const FixTab = preloadable(
  () => import('./fix-tab'),
  (module) => module.FixTab,
)
const FixListenChoice = preloadable(
  () => import('./fix-mode'),
  (module) => module.FixListenChoice,
)

// The Fix page's inspector (27 §3.8): what is selected in the music and what can be done to it,
// docked beside the music from 1024 px, a non-modal sheet over the transport's top edge below. A
// tap in the music selects there and never closes it. Practice's Loop and Mix are dialogs now
// (tool-dialog.tsx, 12 §1.1).

// Fix's spot header is sticky at the body's top; the scroll padding keeps what a focus brings
// into view below it (motion review, Fix).
const BODY =
  'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain border-t border-border p-4 has-[[data-slot=fix-queue]]:scroll-pt-28'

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

export function Inspector({ docked }: { docked: boolean }) {
  useEffect(() => {
    whenIdle(() => {
      for (const body of [FixTab, FixListenChoice]) void body.fetch()
    })
  }, [])
  return <FixPanel docked={docked} />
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
