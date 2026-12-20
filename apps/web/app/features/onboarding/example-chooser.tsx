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
import { type Draft, ExampleChoices } from './example-choices'
import { examplesQuery } from './examples'
import type { ExampleChoice } from './open-example'
import { useStepViewed } from './song-parts'

// Change, on an example song (27 §3.3): the choices /start offered, again, once the music is
// playing, to try another part, level or song. A centred dialog from 640 px, a sheet from the
// bottom on phones, like "Save your progress?".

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
  const body = m['start.choose_body']()
  const choices = <Choices signedIn={signedIn} current={current} onClose={onClose} />
  if (wide) {
    return (
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
        <DialogContent
          closeLabel={m['system.close']()}
          className="gap-5 sm:max-w-[min(48rem,calc(100%-2rem))] [@media(max-height:40rem)]:gap-3 [@media(max-height:40rem)]:p-4"
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="[@media(max-height:40rem)]:sr-only">
              {body}
            </DialogDescription>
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
        {/* Sized to fit a phone without scrolling (27 §3.3): the description is the dialog's alone. */}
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
  const [draft, setDraft] = useState<Draft>({
    instrument: current.instrument,
    level: current.level,
  })
  const examples = useQuery(examplesQuery)
  useStepViewed('instrument', { instrument: current.instrument, level: current.level })
  return (
    <ExampleChoices
      examples={examples.data?.items ?? []}
      draft={draft}
      onDraft={setDraft}
      signedIn={signedIn}
      same={current}
      onSame={onClose}
    />
  )
}
