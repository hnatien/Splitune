import type { GuitarRollTheme, RollTheme, ScoreTheme } from '@splitune/notation'
import { readColor, type TokenName } from '@splitune/ui-tokens'
import { useEffect, useState } from 'react'

// The score's fonts and colours from the tokens in effect where the score is drawn (12 §3,
// 26 §2/§6.3): re-read when the appearance, contrast, distance, reading font or calibration
// changes. Sizes come from a probe element, because the reading tokens are calc() expressions.

export function readScoreTheme(element: HTMLElement): ScoreTheme {
  const token = (name: TokenName) => readColor(name, element)
  const probe = document.createElement('span')
  probe.style.position = 'absolute'
  probe.style.visibility = 'hidden'
  element.append(probe)
  const px = (token: string) => {
    probe.style.fontSize = `var(${token})`
    return Number.parseFloat(getComputedStyle(probe).fontSize) || 16
  }
  probe.style.fontFamily = 'var(--font-reading)'
  const family = getComputedStyle(probe).fontFamily
  // At least 18 px fret digits even at Desk (26 §6.3).
  const theme: ScoreTheme = {
    family,
    tabPx: Math.max(18, px('--read-tab')),
    barNumberPx: px('--read-bar-number'),
    ink: { high: token('--ink'), medium: token('--conf-medium'), low: token('--conf-low') },
    staff: token('--staff'),
  }
  probe.remove()
  return theme
}

/** The falling-notes roll's colours and bar-number size where it is drawn. */
export function readPianoRollTheme(element: HTMLElement): RollTheme {
  const token = (name: TokenName) => readColor(name, element)
  const style = getComputedStyle(element)
  return {
    family: style.fontFamily,
    barNumberPx: Number.parseFloat(style.fontSize) || 14,
    ink: token('--ink'),
    staff: token('--staff'),
    playhead: token('--score-playhead'),
    loopFill: token('--score-loop-fill'),
    loopEdge: token('--score-loop-edge'),
    barLabel: token('--faint-foreground'),
    medium: token('--conf-medium-edge'),
    low: token('--conf-low'),
    left: token('--key-left'),
    leftFg: token('--key-left-fg'),
    right: token('--key-right'),
    rightFg: token('--key-right-fg'),
  }
}

/** The guitar or bass lanes' colours and sizes where they are drawn. */
export function readGuitarRollTheme(element: HTMLElement, bass: boolean): GuitarRollTheme {
  const score = readScoreTheme(element)
  return {
    family: score.family,
    tabPx: score.tabPx,
    barNumberPx: score.barNumberPx,
    paper: readColor('--paper', element),
    ink: score.ink.high,
    staff: score.staff,
    playhead: readColor('--score-playhead', element),
    loopFill: readColor('--score-loop-fill', element),
    loopEdge: readColor('--score-loop-edge', element),
    medium: score.ink.medium,
    low: score.ink.low,
    accent: readColor(bass ? '--fret-bass' : '--fret-guitar', element),
  }
}

export function useScoreTheme(element: HTMLElement | null): ScoreTheme | undefined {
  return useTokens(element, readScoreTheme)
}

/** Values read from the tokens in effect at `element`, re-read whenever they may have changed. */
export function useTokens<T>(element: HTMLElement | null, read: (element: HTMLElement) => T) {
  const [theme, setTheme] = useState<T | undefined>(undefined)
  useEffect(() => {
    if (!element) return
    const apply = () =>
      setTheme((previous) => {
        const next = read(element)
        return previous && JSON.stringify(previous) === JSON.stringify(next) ? previous : next
      })
    apply()
    const observer = new MutationObserver(apply)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        'data-appearance',
        'data-contrast',
        'data-distance',
        'data-motion',
        'data-reading-font',
        'data-score',
        'style',
      ],
    })
    void document.fonts?.ready.then(apply)
    return () => observer.disconnect()
  }, [element, read])
  return theme
}
