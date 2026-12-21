import { useRef } from 'react'
import { m } from '@/lib/i18n'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/ui/dialog'
import { closeProgress, openProgress, usePracticeUi } from './practice-store'
import { ProgressTab } from './progress-tab'

// Progress (12 §1.1, 27 §3.7.4): read between passes, not adjusted while playing, so it is a
// dialog over the screen rather than a tool beside the music. Opened from the Loop drawer and ⌘K;
// it takes the drawer's place and gives it back on close (practice-store.ts).
export function ProgressDialog() {
  const open = usePracticeUi((s) => s.progressOpen)
  const popup = useRef<HTMLDivElement>(null)
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? openProgress() : closeProgress())}>
      <DialogContent
        data-slot="progress-dialog"
        ref={popup}
        // The dialog itself, so it opens at its top: its first control is the weekly goal at the
        // foot, and focusing that scrolled the chart and the heading out of view.
        initialFocus={popup}
        closeLabel={m['system.close']()}
        className="max-h-[90dvh] sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{m['practice.tab_progress']()}</DialogTitle>
        </DialogHeader>
        <ProgressTab />
      </DialogContent>
    </Dialog>
  )
}
