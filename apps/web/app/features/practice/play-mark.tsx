/** The player's states in which the button says Pause. */
export const PLAYING: ReadonlySet<string> = new Set(['countIn', 'playing', 'loopRest', 'assess'])

/** Play and Pause as one mark: the triangle's two halves open into the two bars (styles.css). */
export function PlayMark({ playing }: { playing: boolean }) {
  return (
    <span
      aria-hidden
      data-slot="play-mark"
      data-playing={playing || undefined}
      className="play-mark relative block size-8"
    >
      <span />
      <span />
    </span>
  )
}
