import { useQuery } from '@tanstack/react-query'
import { XIcon } from 'lucide-react'
import { useState } from 'react'
import { m } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/use-media-query'
import { Button } from '@/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/ui/drawer'
import { examplesQuery } from './examples'
import type { ExampleChoice } from './open-example'
import { InstrumentSwitch, SongShelf } from './song-shelf'
import { useStepViewed } from './step-viewed'

// Change, on an example song (27 §3.3): /start's shelf again, once the music is playing. A centred
// dialog from 640 px, a sheet from the bottom on phones, like "Save your progress?".

export function ExampleChooser({
  open,
  onClose,
  signedIn,
  current,
}: {
  open: boolean
  onClose: () => void
  signedIn: boolean
  current: ExampleChoice
}) {
  const wide = useMediaQuery('(min-width: 40rem)')
  const title = m['start.choose_title']()
  const body = m['start.hint']()
  const choices = <Choices signedIn={signedIn} current={current} onClose={onClose} />
  if (wide) {
    return (
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
        <DialogContent
          closeLabel={m['system.close']()}
          className="gap-5 sm:max-w-[min(56rem,calc(100%-2rem))] [@media(max-height:40rem)]:gap-3 [@media(max-height:40rem)]:p-4"
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="sr-only">{body}</DialogDescription>
          </DialogHeader>
          {choices}
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Drawer
      open={open}
      onOpenChange={(next) => !next && onClose()}
      swipeDirection="down"
      showSwipeHandle
    >
      <DrawerContent>
        <div className="flex min-h-0 flex-col gap-3">
          <DrawerHeader className="flex-row items-center justify-between gap-3 text-left">
            <DrawerTitle>{title}</DrawerTitle>
            <DrawerClose
              aria-label={m['system.close']()}
              render={<Button variant="quiet" size="icon" className="-my-2 -mr-2" />}
            >
              <XIcon aria-hidden />
            </DrawerClose>
            <DrawerDescription className="sr-only">{body}</DrawerDescription>
          </DrawerHeader>
          <div className="px-6 pb-[calc(1rem+env(safe-area-inset-bottom))]">{choices}</div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}

function Choices({
  signedIn,
  current,
  onClose,
}: {
  signedIn: boolean
  current: ExampleChoice
  onClose: () => void
}) {
  const [instrument, setInstrument] = useState(current.instrument)
  const examples = useQuery(examplesQuery)
  useStepViewed('instrument', current.instrument)
  return (
    <div className="flex flex-col gap-5">
      <InstrumentSwitch value={instrument} onChange={setInstrument} />
      <SongShelf
        examples={examples.data?.items ?? []}
        instrument={instrument}
        signedIn={signedIn}
        // The same song for another instrument is another part to practise, so it stays open to press.
        current={instrument === current.instrument ? current.example.id : undefined}
        onCurrent={onClose}
      />
    </div>
  )
}
