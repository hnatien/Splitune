import { client } from '@/lib/api'
import { m } from '@/lib/i18n'
import { barAt } from './model/grid'
import type { LoopBars } from './model/keymap'
import { barRange } from './model/loops'
import { phraseAtTime } from './model/phrases'
import type { usePractice } from './practice-context'
import { showHud } from './practice-store'

// The loop's one-press actions (12 §5, 27 §3.7.6), shared by the transport's buttons, their keys
// and the panel's empty states, so a button and its key are one path.

type Practice = ReturnType<typeof usePractice>

/** A loop's bars in words, from its 0-based bars: "Bar 25", or "Bars 25–28". */
export const barsLabel = (startBar: number, endBar: number) =>
  startBar === endBar
    ? m['practice.bar']({ bar: String(startBar + 1) })
    : m['practice.loop_bars']({ bars: `${startBar + 1}–${endBar + 1}` })

/**
 * 1, 2, 4 or 8 bars become the loop, and it is on. With a loop the playhead is inside, the loop
 * keeps its first bar and changes length; anywhere else the bars start at the bar that is playing.
 */
export function loopBars(practice: Practice, bars: LoopBars) {
  const { grid, player, audio } = practice
  if (!grid) {
    showHud(m['practice.hud_no_beats']())
    return
  }
  const now = barAt(grid, audio.position())
  const loop = player.loop
  const inside = loop !== null && now >= loop.startBar && now <= loop.endBar
  const start = inside ? loop.startBar : now
  const end = Math.min(grid.lastBar, start + bars - 1)
  practice.setLoop(barRange(grid, start, end), 'numeric')
  showHud(
    start === end
      ? m['practice.hud_loop_bar']({ bar: String(start + 1) })
      : m['nav.loop_bars']({ start: String(start + 1), end: String(end + 1) }),
  )
}

/** L: the loop on or off. With no loop yet, the bar that is playing becomes one (a sung song
 * loops the phrase being sung). */
export function toggleLoop(practice: Practice) {
  const { player, grid } = practice
  if (player.loop) {
    practice.send({ type: 'SET_LOOP_ON', on: !player.loopOn })
    showHud(player.loopOn ? m['practice.hud_loop_off']() : m['practice.hud_loop_on']())
    return
  }
  if (practice.layers.melody && grid) {
    const phrases = practice.music?.melody?.phrases ?? []
    const index = phraseAtTime(grid, phrases, practice.audio.position())
    if (index >= 0) {
      practice.loopPhrase(index)
      return
    }
  }
  loopBars(practice, 1)
}

/** Count-in in bars (0 = off). The clip being looped keeps it, as it keeps its rest; a save that
 * fails (offline) leaves the clip's stored value, never an unhandled error. */
export function setCountIn(practice: Practice, bars: number) {
  practice.send({ type: 'SET_COUNT_IN', on: bars > 0, ...(bars > 0 ? { bars } : {}) })
  if (practice.clip) {
    void client.loops
      .update({ id: practice.songId, loop_id: practice.clip.id, count_in_bars: bars })
      .catch(() => undefined)
  }
}

/** I and the transport's Count-in: Off, then 1 bar, then 2 bars, said in the HUD. */
export function cycleCountIn(practice: Practice) {
  const { player, layers } = practice
  if (!layers.beats) {
    showHud(m['practice.hud_no_beats']())
    return
  }
  const bars = !player.countIn ? 1 : player.countInBars === 1 ? 2 : 0
  setCountIn(practice, bars)
  showHud(
    bars === 0
      ? m['practice.hud_count_in_off']()
      : bars === 1
        ? m['practice.hud_count_in_one']()
        : m['practice.hud_count_in_two'](),
  )
}
