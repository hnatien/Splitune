import { m } from '@/lib/i18n'
import { PopoverContent } from '@/ui/popover-content'
import { DisplayTab } from './display-tab'

// The Aa popover's contents (12 §1.1, 27 §3.7.1): Display is set once and seldom while playing, so
// it opens beside the music, which stays whole to judge each change by; on a phone it is as wide
// as the screen and scrolls within itself.
export function DisplayPanel() {
  return (
    <PopoverContent
      align="end"
      aria-label={m['nav.display_reading']()}
      data-slot="display-panel"
      className="max-h-[min(36rem,calc(100dvh-8rem))] w-[min(24rem,calc(100vw-1rem))] overflow-y-auto px-4 py-3"
    >
      <DisplayTab />
    </PopoverContent>
  )
}
