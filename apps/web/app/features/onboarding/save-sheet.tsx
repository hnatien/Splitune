import { CloudUploadIcon } from 'lucide-react'
import { useState } from 'react'
import { m } from '@/lib/i18n'
import { useMediaQuery } from '@/lib/use-media-query'
import { Button } from '@/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/ui/drawer'
import { type AuthMode, CredentialsForm } from '../auth/sign-in'

// "Save your progress?" (27 §3.3 step 6): after a completed pass, a username and a password create
// the account (or sign in to an existing one), then /start/saved claims the progress; "Not now"
// keeps practising. Shown only while playback is stopped, so it never interrupts a pass. A centred
// dialog from 640 px, a sheet from the bottom on phones. It opens on what is at stake: the song,
// and the loop, speed and passes made on this device, so the account is asked for after the
// visitor has something worth keeping, and they can see what it is.

export const SAVED_PATH = '/start/saved'

export interface SaveSummary {
  title: string
  /** "7–10" */
  bars: string
  /** "70 %" */
  speed: string
  passes: number
}

export function SaveSheet({
  open,
  onClose,
  summary,
}: {
  open: boolean
  onClose: () => void
  summary?: SaveSummary | undefined
}) {
  const [mode, setMode] = useState<AuthMode>('sign-up')
  const wide = useMediaQuery('(min-width: 40rem)')
  const signUp = mode === 'sign-up'
  const form = (
    <div className="flex flex-col gap-6">
      {summary && <Summary summary={summary} />}
      <CredentialsForm key={mode} mode={mode} next={SAVED_PATH} idPrefix="save" />
      <div className="flex flex-col gap-2">
        <p className="flex flex-wrap items-center gap-x-1 text-body-sm text-muted-foreground">
          {signUp ? m['auth.have_account']() : m['auth.new_here']()}
          <Button variant="link" size="sm" onClick={() => setMode(signUp ? 'sign-in' : 'sign-up')}>
            {signUp ? m['auth.sign_in_title']() : m['auth.sign_up_title']()}
          </Button>
        </p>
        <Button variant="quiet" block onClick={onClose}>
          {m['start.not_now']()}
        </Button>
      </div>
    </div>
  )
  const mark = (
    <span
      aria-hidden
      className="mb-2 flex size-12 animate-pop-in items-center justify-center rounded-full bg-raised text-foreground inset-ring inset-ring-border [&_svg]:size-5.5 [&_svg]:stroke-[1.7]"
    >
      <CloudUploadIcon />
    </span>
  )
  if (wide) {
    return (
      <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
        <DialogContent className="gap-6">
          <DialogHeader>
            {mark}
            <DialogTitle>{m['start.save_title']()}</DialogTitle>
            <DialogDescription>{m['start.save_body']()}</DialogDescription>
          </DialogHeader>
          {form}
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Drawer open={open} onOpenChange={(next) => !next && onClose()} swipeDirection="down">
      <DrawerContent>
        <div className="flex min-h-0 flex-col gap-6 overflow-y-auto">
          <DrawerHeader>
            {mark}
            <DrawerTitle>{m['start.save_title']()}</DrawerTitle>
            <DrawerDescription>{m['start.save_body']()}</DrawerDescription>
          </DrawerHeader>
          <div className="px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">{form}</div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}

/** What will be kept: the song, then its loop, speed and passes in large numbers. */
function Summary({ summary }: { summary: SaveSummary }) {
  const facts = [
    { label: m['start.fact_bars'](), value: summary.bars },
    { label: m['start.save_fact_speed'](), value: summary.speed },
    { label: m['start.save_fact_passes'](), value: String(summary.passes) },
  ]
  return (
    <section
      aria-label={summary.title}
      data-slot="save-summary"
      className="flex flex-col gap-3 rounded-panel bg-panel px-4 py-3.5 inset-ring inset-ring-border"
    >
      <p className="text-label">{summary.title}</p>
      <dl className="grid grid-cols-3 gap-2">
        {facts.map((fact) => (
          <div key={fact.label} className="flex flex-col gap-0.5">
            <dt className="text-caption text-muted-foreground">{fact.label}</dt>
            <dd className="text-title tabular-nums">{fact.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
