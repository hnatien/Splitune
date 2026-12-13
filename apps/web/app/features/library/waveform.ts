/** `levels` redrawn as `count` bars: the loudest of the levels a bar stands for, or, where there
 * are more bars than levels, a straight line between its two neighbours. */
export function resample(levels: readonly number[], count: number): number[] {
  if (levels.length === 0 || count <= 0) return []
  if (levels.length > count) {
    return Array.from({ length: count }, (_, bar) => {
      const from = Math.floor((bar * levels.length) / count)
      const to = Math.max(from + 1, Math.floor(((bar + 1) * levels.length) / count))
      return Math.max(...levels.slice(from, to))
    })
  }
  return Array.from({ length: count }, (_, bar) => {
    const at = count === 1 ? 0 : (bar * (levels.length - 1)) / (count - 1)
    const left = Math.floor(at)
    const from = levels[left] ?? 0
    const to = levels[Math.min(levels.length - 1, left + 1)] ?? from
    return from + (to - from) * (at - left)
  })
}
