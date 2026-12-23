// Waveforms as text, a character a slice in 64 steps: small enough to ship with the page.

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export const encodePeaks = (peaks: readonly number[]) =>
  peaks.map((peak) => DIGITS[Math.round(Math.min(1, Math.max(0, peak)) * 63)]).join('')

/** Back to 0–1 a slice; `group` keeps the loudest of every few, for a narrow picture. */
export function decodePeaks(text: string, group = 1): number[] {
  const all = [...text].map((digit) => DIGITS.indexOf(digit) / 63)
  if (group === 1) return all
  return Array.from({ length: Math.ceil(all.length / group) }, (_, i) =>
    Math.max(...all.slice(i * group, (i + 1) * group)),
  )
}
