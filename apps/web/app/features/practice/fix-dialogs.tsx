import { useEffect, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog'
import { EditHistory } from './fix-history'
import { type FixDialog, useFix } from './fix-session'
import { beatFix } from './model/edits'
import { usePractice } from './practice-context'

// The Fix page's rarer tools (27 §3.8), each behind its name in the top bar: what was changed so
// far, and a beat counted wrong for the whole song.

const close = () => useFix.setState({ dialog: null })

export function FixDialogs({ dialog: asked }: { dialog: FixDialog | null }) {
  // The one shown stays while it fades out (26 §10).
  const [dialog, setDialog] = useState(asked)
  if (asked && asked !== dialog) setDialog(asked)
  return (
    <Dialog open={asked !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent
        closeLabel={m['system.close']()}
        className={dialog === 'edits' ? 'sm:max-w-xl' : 'sm:max-w-lg'}
      >
        <DialogHeader className="pr-10">
          <DialogTitle>
            {dialog === 'edits' ? m['edit.history']() : m['fix.beat_off']()}
          </DialogTitle>
          <DialogDescription>
            {dialog === 'edits' ? m['fix.edits_hint']() : m['fix.beat_hint']()}
          </DialogDescription>
        </DialogHeader>
        {dialog === 'edits' ? <EditHistory onDone={close} /> : <BeatFixes />}
      </DialogContent>
    </Dialog>
  )
}

const FIXES = [
  { kind: 'half', name: () => m['fix.beat_half'](), hint: () => m['fix.beat_half_hint']() },
  { kind: 'double', name: () => m['fix.beat_double'](), hint: () => m['fix.beat_double_hint']() },
  { kind: 'shift', name: () => m['fix.beat_shift'](), hint: () => m['fix.beat_shift_hint']() },
] as const

// Beat fixes (12 §4, §10): one press halves or doubles the beat or moves where bars start; the
// song is re-barred in the browser and a line says what that did, with Undo.
function BeatFixes() {
  const { edit, undo, grid } = usePractice()
  const started = useRef<number | null>(null)
  const [result, setResult] = useState<{ bars: number; ms: number } | null>(null)
  useEffect(() => {
    if (started.current === null || !grid) return
    setResult({ bars: grid.bars.length, ms: performance.now() - started.current })
    started.current = null
  }, [grid])
  return (
    <div data-slot="beat-fixes" className="flex flex-col">
      <ul className="m-0 flex list-none flex-col p-0">
        {FIXES.map(({ kind, name, hint }) => (
          <li
            key={kind}
            className="flex items-center gap-4 border-t border-border py-3 first:border-t-0"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-label">{name()}</span>
              <span className="text-body-sm text-pretty text-muted-foreground">{hint()}</span>
            </span>
            <Button
              size="practice"
              aria-label={`${m['fix.beat_apply']()}: ${name()}`}
              onClick={() => {
                started.current = performance.now()
                setResult(null)
                edit([beatFix(kind)])
              }}
            >
              {m['fix.beat_apply']()}
            </Button>
          </li>
        ))}
      </ul>
      <div role="status" className="flex min-h-target-practice items-center gap-2">
        {result && (
          <p
            data-slot="rebarred"
            data-requantize-ms={result.ms.toFixed(0)}
            className="flex flex-1 items-center gap-2 text-body-sm text-muted-foreground tabular-nums"
          >
            <span className="flex-1">{m['fix.rebarred']({ n: String(result.bars) })}</span>
            <Button
              size="practice"
              variant="quiet"
              onClick={() => {
                undo()
                setResult(null)
              }}
            >
              {m['editor.undo']()}
            </Button>
          </p>
        )}
      </div>
    </div>
  )
}
