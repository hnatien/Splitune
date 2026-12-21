import { type RefObject, useLayoutEffect, useRef } from 'react'

// The hand-off (26 §10): at a chord change every name on the chord line travels from where it stood
// to where it now stands. The line is measured once per change (never per frame) and the moves are
// transforms, so nothing is laid out while it plays. Durations and curves are the tokens, read from
// the line, so reduced motion (every duration 0) makes it instant.
//
// A name takes part by carrying `data-chord` (the chord's id) on an inline-flex or inline-block
// box; the one that is Now also carries `data-chord-now`.

const NAME = 'hand-off'

interface Stood {
  rect: DOMRect
  /** The type size the name was set at there. */
  size: number
}

const ms = (value: string) => {
  const number = Number.parseFloat(value)
  if (!Number.isFinite(number)) return 0
  return value.trim().endsWith('ms') ? number : number * 1000
}

const sizeOf = (mark: HTMLElement) =>
  Number.parseFloat(getComputedStyle(mark.querySelector('[data-timing]') ?? mark).fontSize) || 1

/** The chord that was Now, as a picture of itself: not a control, not in the reading order. */
function pictureOf(mark: HTMLElement) {
  const picture = mark.cloneNode(true) as HTMLElement
  picture.querySelector('[data-slot=chord-drain]')?.remove()
  for (const node of [picture, ...picture.querySelectorAll<HTMLElement>('*')]) {
    node.removeAttribute('data-chord')
    node.removeAttribute('data-chord-now')
    node.removeAttribute('data-slot')
    node.removeAttribute('aria-current')
    node.removeAttribute('aria-label')
    node.removeAttribute('id')
  }
  picture.setAttribute('aria-hidden', 'true')
  picture.inert = true
  return picture
}

/**
 * Runs the hand-off on `line` whenever `change` (the chords on the line, as one string) changes.
 * `ghosts` is an empty, absolutely placed box inside the line that covers it, where the leaving
 * chord fades out.
 */
export function useHandOff(
  line: RefObject<HTMLElement | null>,
  ghosts: RefObject<HTMLElement | null>,
  change: string,
) {
  const stood = useRef(new Map<string, Stood>())
  const was = useRef<{ id: string; picture: HTMLElement; rect: DOMRect } | null>(null)
  // `change` is the trigger: the effect reads the DOM, which the string stands for.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useLayoutEffect(() => {
    const root = line.current
    if (!root) return
    const style = getComputedStyle(root)
    const duration = ms(style.getPropertyValue('--duration-slow'))
    const leave = ms(style.getPropertyValue('--duration-base'))
    const enter = style.getPropertyValue('--ease-enter').trim() || 'linear'
    const exit = style.getPropertyValue('--ease-exit').trim() || 'linear'
    const before = stood.current
    const after = new Map<string, Stood>()
    const marks = Array.from(root.querySelectorAll<HTMLElement>('[data-chord]'))
    // Only a new Now is a hand-off. The line also changes when a view shows more or fewer chords
    // ahead (Notes opening); then names simply stand where they now are (26 §10: a paper switched
    // to only fades in).
    const nowMark = marks.find((mark) => mark.hasAttribute('data-chord-now'))
    const moved = was.current !== null && was.current.id !== nowMark?.getAttribute('data-chord')
    const first = before.size === 0 || !moved
    // A change that comes while the last one is still moving starts from where things belong.
    for (const mark of marks) {
      for (const animation of mark.getAnimations()) {
        if (animation.id === NAME) animation.cancel()
      }
    }
    let now: HTMLElement | undefined
    for (const mark of marks) {
      const id = mark.getAttribute('data-chord') ?? ''
      const rect = mark.getBoundingClientRect()
      // Not drawn at this width.
      if (rect.width === 0) continue
      const size = sizeOf(mark)
      after.set(id, { rect, size })
      if (mark.hasAttribute('data-chord-now')) now = mark
      if (first || duration === 0) continue
      const from = before.get(id)
      if (!from) {
        mark.animate(
          [
            { opacity: 0, transform: 'translateX(1rem)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration, easing: enter, id: NAME },
        )
        continue
      }
      const x = from.rect.left - rect.left
      const y = from.rect.top - rect.top
      const scale = from.size / size
      if (Math.abs(x) < 1 && Math.abs(y) < 1 && Math.abs(scale - 1) < 0.01) continue
      mark.animate(
        [
          { transformOrigin: 'left top', transform: `translate(${x}px, ${y}px) scale(${scale})` },
          { transformOrigin: 'left top', transform: 'none' },
        ],
        { duration, easing: enter, id: NAME },
      )
    }
    // The chord that was Now and has left the line fades out where it stood.
    const left = was.current
    const box = ghosts.current
    if (left && box && !first && leave > 0 && !after.has(left.id)) {
      const frame = box.getBoundingClientRect()
      const picture = left.picture
      picture.style.position = 'absolute'
      picture.style.left = `${left.rect.left - frame.left}px`
      picture.style.top = `${left.rect.top - frame.top}px`
      box.replaceChildren(picture)
      const fade = picture.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: leave,
        easing: exit,
        id: NAME,
      })
      const clear = () => picture.remove()
      fade.finished.then(clear, clear)
    }
    const nowId = now?.getAttribute('data-chord')
    const nowStood = nowId ? after.get(nowId) : undefined
    was.current =
      now && nowId && nowStood ? { id: nowId, picture: pictureOf(now), rect: nowStood.rect } : null
    stood.current = after
  }, [change])
}
