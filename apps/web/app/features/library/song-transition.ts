import type { CSSProperties } from 'react'
import { isCurrent } from '../shell/paths'

// Going between the library and a song (27 §3.5, 26 §10). The names are given in styles.css, only
// during such a transition. A browser without transition types cross-fades.

type Place = { pathname: string } | undefined

const PRACTICE = /^\/songs\/([^/]+)\/practice\/?$/
const FIX = /^\/songs\/([^/]+)\/edit\/?$/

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
  // Settings is a dialog over the library, with its own fade (26 §10).
  const home = (path: string | undefined) =>
    path !== undefined && (path === '/library' || isCurrent(path, '/settings'))
  if (home(from) && home(to)) {
    returning = null
    return false
  }
  if (from === '/library' && PRACTICE.test(to)) return ['song-open']
  // Practice and its Fix page (12 §4) have none: going back lands on Practice's cached match, which
  // the router shows and then commits again, and the second transition would cut the first off.
  if (from && ((PRACTICE.test(from) && FIX.test(to)) || (FIX.test(from) && PRACTICE.test(to)))) {
    returning = null
    return false
  }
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
