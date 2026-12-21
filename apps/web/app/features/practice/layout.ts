import { useMediaQuery } from '@/lib/use-media-query'

// Practice layouts (27 §3.7, 26 §7): from viewport size, orientation and the pointer — feature
// queries, never the user agent.
export type PracticeLayout =
  | 'tablet-landscape'
  | 'tablet-portrait'
  | 'phone-landscape'
  | 'phone-portrait'
  | 'desktop'

export function usePracticeLayout(): PracticeLayout {
  const coarse = useMediaQuery('(pointer: coarse)', false)
  const narrow = useMediaQuery('(max-width: 640px)', false)
  const short = useMediaQuery('(max-height: 640px)', false)
  const landscape = useMediaQuery('(orientation: landscape)', true)
  // A desktop window narrowed to a phone's width gets the phone's arrangement, not a clipped one.
  if (!coarse) return narrow ? 'phone-portrait' : 'desktop'
  if (narrow && !landscape) return 'phone-portrait'
  if (short && landscape) return 'phone-landscape'
  return landscape ? 'tablet-landscape' : 'tablet-portrait'
}

export const isPhone = (layout: PracticeLayout) =>
  layout === 'phone-portrait' || layout === 'phone-landscape'

/** Under 1280 px one row can't hold the transport with every helper's word (27 §3.7.1): it is two
 * rows, on a phone, a tablet and a narrow window alike, in the same order as the one row. */
export function useTransportStacked(layout: PracticeLayout) {
  const wide = useMediaQuery('(min-width: 1280px)', true)
  return isPhone(layout) || !wide
}

/** From 1024 px the Fix page's inspector stands beside the music, which narrows for it (27 §3.8);
 * below that it is a sheet above the transport. Practice's tool drawer never docks (12 §1.1). */
export function usePanelDocked() {
  return useMediaQuery('(min-width: 1024px)', true)
}

/** The panel as a sheet, and the room the stage gives up for it so the bar being played or fixed
 * stays in view above it; the sheet and the stage read the same value. 45 % rather than the brief's
 * half: on an 812 px phone half left 181 px of music for a 186 px bar (brief §7 keeps the bar in
 * view). Fix's inspector is its one user (inspector.tsx). */
export const PANEL_SHEET = {
  sheet: 'bottom-(--transport-height)! [--bleed:0px] [--drawer-height:min(45dvh,26rem)]',
  stage: 'pb-[min(45dvh,26rem)]',
} as const
