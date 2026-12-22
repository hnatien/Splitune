import { PauseIcon, PlayIcon } from 'lucide-react'
import type * as React from 'react'
import { useRef } from 'react'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/ui/dialog'
import { PLAYING } from './play-mark'
import { usePractice } from './practice-context'
import { closeTool, openTool, type Tool, usePracticeUi } from './practice-store'
import { Position } from './transport'

// Loop and Mix are each one large dialog (12 §1.1, owner's decision of 2026-12-22; design in
// docs/research/loop-mix-dialogs.md). It appears and leaves at once (26 §10). The head says what is
// set now; the body runs in columns across the width; the foot is for listening: Play (the
// dialog's one filled control) with the place in the song, and Done. The popup carries
// data-practice-keys, so Space, the arrows, the loop and speed keys and the pedal act while it is
// open: the learner hears every change without closing it. Esc first lets go of a loop being
// chosen, then closes. On a phone it is the whole screen.

export function ToolDialog({
  tool,
  title,
  summary,
  aside,
  children,
}: {
  tool: Tool
  title: string
  /** What is set now, in words ("Bars 25–28 · 4 bars", "Your part loud"). */
  summary: React.ReactNode
  /** The head's own control (Loop's switch). */
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  const open = usePracticeUi((s) => s.tool === tool)
  const popup = useRef<HTMLDivElement>(null)
  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        if (next) {
          openTool(tool)
          return
        }
        // A first bar tapped and waiting for its last: Esc lets go of that, and the dialog stays.
        if (
          details.reason === 'escape-key' &&
          usePracticeUi.getState().selection.kind === 'armed'
        ) {
          details.cancel()
          details.event.preventDefault()
          usePracticeUi.setState({ selection: { kind: 'none' } })
          return
        }
        closeTool()
      }}
    >
      <DialogContent
        ref={popup}
        data-slot="tool-dialog"
        data-tool={tool}
        data-practice-keys=""
        // The dialog itself, so it opens at its top and Space still plays.
        initialFocus={popup}
        className={cn(
          'flex h-[min(46rem,calc(100dvh-3rem))] w-[min(72rem,calc(100vw-3rem))] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none',
          'max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0',
        )}
      >
        <header className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-b border-border px-6 py-4 max-sm:px-4 max-sm:pt-[max(env(safe-area-inset-top),--spacing(4))]">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription
              data-slot="tool-summary"
              className="text-body-sm text-muted-foreground tabular-nums"
            >
              {summary}
            </DialogDescription>
          </div>
          {aside}
        </header>
        <div
          data-slot="tool-body"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 max-sm:px-4"
        >
          {children}
        </div>
        <footer className="flex shrink-0 items-center gap-3 border-t border-border px-6 py-3 max-sm:px-4 max-sm:pb-[max(env(safe-area-inset-bottom),--spacing(3))]">
          <Listen />
          <Button variant="outline" size="practice" onClick={closeTool}>
            {m['practice.tool_done']()}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  )
}

/** Play or Pause in words, and where the song is: the dialog's one filled control. */
function Listen() {
  const practice = usePractice()
  const playing = PLAYING.has(practice.state)
  const ready = practice.audioStatus === 'ready' && practice.state !== 'loading'
  return (
    <fieldset
      aria-label={m['practice.listen']()}
      className="m-0 flex min-w-0 flex-1 items-center gap-4 border-0 p-0"
    >
      <Button
        variant="primary"
        size="practice"
        className="min-w-32"
        disabled={!ready}
        aria-keyshortcuts={m['practice.key_space']()}
        onClick={() => practice.togglePlay()}
      >
        {playing ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
        {playing ? m['practice.pause']() : m['practice.play']()}
      </Button>
      <Position part="bars" className="min-w-0 max-sm:[&_[data-slot=beat-pips]]:hidden" />
    </fieldset>
  )
}
