import { ChartSplineIcon, KeyboardIcon, PencilIcon, VideoIcon } from 'lucide-react'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { Kbd } from '@/ui/kbd'
import { PopoverContent } from '@/ui/popover-content'
import { enterFix, openProgress, usePracticeUi } from './practice-store'
import { useVideoUrl } from './video-url'

// The ⋯ popover (27 §3.7.1): Keyboard shortcuts, Progress, Video and Fix, at every width, and
// nothing else. Progress is read between sessions, not while a loop plays, so it lives here and in
// ⌘K rather than in the Loop dialog (12 §1.1).
// The part, the view, the level and Search have homes of their own (the bar, the phone's Part and
// view sheet, the Aa popover, the shell's Search); pedal setup is Settings → Keyboard & pedal,
// reached from the shortcuts overlay's "Set up a pedal". Video is listed only when the song has
// one (a URL import's download).
export function MorePanel({
  fix,
  onChosen,
}: {
  /** There is a transcription to fix. */
  fix: boolean
  /** A row that opens something over the page was chosen: the popover gets out of its way. */
  onChosen: () => void
}) {
  const video = useVideoUrl()
  const videoOpen = usePracticeUi((s) => s.videoOpen)
  return (
    <PopoverContent
      align="end"
      aria-label={m['practice.more']()}
      data-slot="more-panel"
      className="w-64 gap-1 p-2"
    >
      <Button
        variant="quiet"
        className="justify-start"
        aria-keyshortcuts="?"
        onClick={() => {
          onChosen()
          usePracticeUi.setState({ shortcutsOpen: true })
        }}
      >
        <KeyboardIcon aria-hidden />
        <span className="flex-1 text-left">{m['practice.shortcuts']()}</span>
        <Kbd aria-hidden className="pointer-coarse:hidden">
          ?
        </Kbd>
      </Button>
      <Button
        variant="quiet"
        className="justify-start"
        onClick={() => {
          onChosen()
          openProgress()
        }}
      >
        <ChartSplineIcon aria-hidden />
        <span className="flex-1 text-left">{m['practice.tab_progress']()}</span>
      </Button>
      {video.data && (
        <Button
          variant={videoOpen ? 'selected' : 'quiet'}
          className="justify-start"
          aria-pressed={videoOpen}
          onClick={() => usePracticeUi.setState({ videoOpen: !videoOpen })}
        >
          <VideoIcon aria-hidden />
          <span className="flex-1 text-left">{m['practice.video']()}</span>
        </Button>
      )}
      {fix && (
        <Button
          variant="quiet"
          className="justify-start"
          aria-keyshortcuts="E"
          onClick={() => {
            onChosen()
            enterFix()
          }}
        >
          <PencilIcon aria-hidden />
          <span className="flex-1 text-left">{m['fix.enter_hint']()}</span>
          <Kbd aria-hidden className="pointer-coarse:hidden">
            E
          </Kbd>
        </Button>
      )}
    </PopoverContent>
  )
}
