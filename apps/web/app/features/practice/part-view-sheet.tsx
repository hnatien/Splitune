import { XIcon } from 'lucide-react'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { Drawer, DrawerClose, DrawerContent, DrawerHeader, DrawerTitle } from '@/ui/drawer'
import { usePracticeLayout } from './layout'
import { useScreen } from './notation-pane'
import { PartRows } from './part-switcher'
import { usePractice } from './practice-context'
import { usePracticeUi } from './practice-store'
import { ViewSwitch } from './status-controls'

// A phone's Part and view sheet (27 §3.7.7): the 48 px bar has room for one control that says
// what is on screen ("Guitar · Tab ▾"), so the part and the view are chosen here, the part first.
// A choice closes the sheet, so the music it changes is seen at once.
export function PartViewSheet() {
  const open = usePracticeUi((s) => s.partSheetOpen)
  const layout = usePracticeLayout()
  const screen = useScreen(layout)
  const { data, parts, setPart, findParts, findingParts } = usePractice()
  const close = () => usePracticeUi.setState({ partSheetOpen: false })
  return (
    <Drawer open={open} onOpenChange={(next) => !next && close()} swipeDirection="down">
      <DrawerContent data-slot="part-view-sheet">
        <div className="flex flex-col overflow-y-auto">
          <div className="flex items-start gap-2 pr-3">
            <DrawerHeader className="flex-1 group-data-[swipe-axis=y]/drawer-popup:text-left">
              <DrawerTitle>{m['practice.part_and_view']()}</DrawerTitle>
            </DrawerHeader>
            <DrawerClose
              aria-label={m['system.close']()}
              render={<Button variant="quiet" size="icon" className="mt-3" />}
            >
              <XIcon aria-hidden />
            </DrawerClose>
          </div>
          <div className="flex flex-col gap-4 px-4 pb-6">
            <PartRows
              list={parts}
              current={data.instrument}
              finding={findingParts}
              onChoose={(instrument) => {
                close()
                setPart(instrument)
              }}
              onFindParts={findParts}
            />
            {screen.viewSwitch && (
              <section aria-labelledby="view-rows" className="flex flex-col gap-2">
                <h2 id="view-rows" className="px-3 text-caption text-faint-foreground">
                  {m['practice.view']()}
                </h2>
                <ViewSwitch
                  viewSwitch={screen.viewSwitch}
                  notationEvent={screen.notationEvent}
                  layout={layout}
                  onChosen={close}
                />
              </section>
            )}
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
