import { FileAudioIcon } from 'lucide-react'
import { useId, useRef } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'

// Large file target (27 §3.6, `.drop`). Dragging turns the dashed edge solid: shape, not a shade.
// The page accepts drops anywhere and passes `dragging`. The button is the non-drag alternative
// (WCAG 2.5.7); a click elsewhere on the zone opens the picker too, so it is not a second tab stop.

type DropZoneProps = {
  prompt: string
  chooseLabel: string
  hint: string
  /** Shown while a file is dragged over the page. */
  dropLabel: string
  dragging?: boolean
  accept?: string
  disabled?: boolean
  onFiles: (files: File[]) => void
  className?: string
}

function DropZone({
  prompt,
  chooseLabel,
  hint,
  dropLabel,
  dragging = false,
  accept,
  disabled = false,
  onFiles,
  className,
}: DropZoneProps) {
  const input = useRef<HTMLInputElement>(null)
  const hintId = useId()
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: a pointer shortcut; the "choose a file" button inside is the keyboard and assistive path
    <div
      data-slot="drop-zone"
      data-dragging={dragging || undefined}
      onClick={(event) => {
        if (disabled || dragging) return
        // The button opens the picker itself; the input's own click bubbles back up through here.
        if (event.target instanceof Element && event.target.closest('button, input')) return
        input.current?.click()
      }}
      className={cn(
        'flex min-h-56 flex-col items-center justify-center gap-3 rounded-panel border border-dashed border-edge bg-panel px-6 py-10 text-center transition-[scale,background-color,border-color,box-shadow] duration-(--duration-base) ease-enter data-dragging:scale-[1.01] data-dragging:border-solid data-dragging:border-selected data-dragging:bg-wash data-dragging:inset-ring-[0.5px] data-dragging:inset-ring-selected forced-colors:data-dragging:bg-raised',
        !disabled && 'cursor-pointer',
        className,
      )}
    >
      <span className="grid size-14 place-items-center text-muted-foreground [&_svg]:size-8">
        <FileAudioIcon aria-hidden strokeWidth={1.8} />
      </span>
      {dragging ? (
        <p className="text-title text-foreground">{dropLabel}</p>
      ) : (
        <p className="text-title">
          {prompt}{' '}
          <Button
            variant="link"
            // Inline in the sentence, with a 44 px tall hit area for fingers (26 §8).
            className="min-h-0 px-0 align-baseline text-title after:absolute after:inset-x-0 after:top-1/2 after:h-target after:-translate-y-1/2"
            aria-describedby={hintId}
            disabled={disabled}
            onClick={() => input.current?.click()}
          >
            {chooseLabel}
          </Button>
        </p>
      )}
      <p id={hintId} className="text-body-sm text-faint-foreground">
        {hint}
      </p>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (files.length > 0) onFiles(files)
        }}
      />
    </div>
  )
}

export { DropZone }
