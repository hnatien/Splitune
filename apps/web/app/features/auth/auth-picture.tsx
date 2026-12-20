import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { DemoClockProvider } from '../marketing/demo-clock'
import { LiveView, Transport } from '../marketing/live-player'
import { SHEET, Stage } from '../marketing/page-kit'

// The auth page's second half (27 §3.4; design_reference/claude-com/sign-in.md §1): what is
// behind the door. The example riff plays in practice's own Notes view on a plate, silent, over
// the practice transport, whose Play is the picture's pause.
export default function AuthPicture() {
  return (
    <DemoClockProvider>
      <Stage plate="teal" className="arrive grid h-full content-center p-8 xl:p-12">
        <section
          aria-label={m['home.player_label']()}
          className={cn(SHEET, 'mx-auto w-full max-w-lg')}
        >
          <div className="flex min-h-12 items-center gap-3 border-b border-border px-4 py-2">
            <span className="text-label">{m['home.still_title']()}</span>
            <span className="ml-auto text-body-sm text-muted-foreground">
              {m['home.demo_label']()}
            </span>
          </div>
          <LiveView part="guitar" className="h-80 xl:h-96" />
          <Transport />
        </section>
      </Stage>
    </DemoClockProvider>
  )
}
