// What moves in a loop of How it works (27 §3.2), as data: where an element is at which second.
// Only `transform` and `opacity` may move, so a loop never asks for layout. A track's first entry
// is the picture at rest, the element's own style, and every loop ends back on it: the restart has
// nothing to show, and a page without scripts or without motion shows the finished picture.

export interface Pose {
  opacity?: number
  transform?: string
}
/** [second, pose, easing towards the next entry] */
export type Beat = readonly [at: number, pose: Pose, ease?: string]
export type Track = readonly [Beat, ...Beat[]]

/** Things that travel: they leave and arrive gently. */
export const TRAVEL = 'cubic-bezier(0.5, 0, 0.1, 1)'
/** Things that fall: they arrive fast and stop where they land. */
export const FALL = 'cubic-bezier(0.5, 0, 0.8, 0.6)'
/** Things that open or appear: they start at once and settle. */
export const SETTLE = 'cubic-bezier(0.2, 0, 0, 1)'

/** A track as keyframes of a loop `seconds` long, closed on its first pose. */
export function toKeyframes(track: Track, seconds: number): Keyframe[] {
  const [rest] = track
  const last = track[track.length - 1] ?? rest
  if (rest[0] !== 0) throw new Error('a track starts at second 0, on the picture at rest')
  track.forEach(([at], i) => {
    if (at > seconds || at < (track[i - 1]?.[0] ?? 0))
      throw new Error(`second ${at} is out of order`)
  })
  return [...track, ...(last[0] < seconds ? [[seconds, rest[1]] as const] : [])].map(
    ([at, pose, easing]) => ({ ...pose, offset: at / seconds, easing: easing ?? 'linear' }),
  )
}
