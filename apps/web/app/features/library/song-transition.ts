import type { CSSProperties } from 'react'

// Going between the library and a song (27 §3.5, 26 §10). Pressing a song marks its entry; the
// "song-open" view transition lifts that cover towards the learner while the waveform of the lead
// travels to the song map in Practice, and "song-close" plays it back. The names are given in
// styles.css, only during such a transition. A browser without transition types cross-fades.

type Place = { pathname: string } | undefined

const PRACTICE = /^\/songs\/([^/]+)\/practice\/?$/

/** The song the learner has just come back from: its entry takes the transition's names. */
let returning: string | null = null
export const returningSong = () => returning

/** The router's default view transition types: false runs none. */
export function navigationTypes({
  fromLocation,
  toLocation,
}: {
  fromLocation?: Place
  toLocation: { pathname: string }
}): string[] | false {
  const from = fromLocation?.pathname.replace(/\/$/, '')
  const to = toLocation.pathname.replace(/\/$/, '')
  // Filtering and sorting move the songs themselves once the new list is in (useGlide).
  if (from === '/library' && to === '/library') return false
  if (from === '/library' && PRACTICE.test(to)) return ['song-open']
  const left = from?.match(PRACTICE)?.[1]
  returning = to === '/library' && left ? left : null
  return returning ? ['song-close'] : []
}

/** Marks the pressed song's entry, so only its cover takes part. */
export function markOpening(event: { currentTarget: Element }) {
  for (const marked of document.querySelectorAll('[data-opening]')) {
    marked.removeAttribute('data-opening')
  }
  event.currentTarget.closest('[data-song]')?.setAttribute('data-opening', '')
}

/** An entry's own name while the list rearranges itself (styles.css reads it). */
export const glideName = (part: 'cover' | 'words', songId: string) =>
  ({ '--vt-song': `song-${part}-${songId}` }) as CSSProperties
