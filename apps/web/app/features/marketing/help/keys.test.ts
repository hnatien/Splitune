import { describe, expect, it } from 'vitest'
import { type Action, actionFor, LOOP_BARS } from '../../practice/model/keymap'
import { KEYS } from './keys'

/** What the app does for a key Help prints, in the order it prints them (27 §3.7.6). */
const DOES: Record<string, Action> = {
  ' ': 'playPause',
  ArrowLeft: 'restart',
  ArrowRight: 'next',
  l: 'toggleLoop',
  ',': 'slower',
  '.': 'faster',
  c: 'clean',
  n: 'notYet',
  i: 'countIn',
  t: 'click',
  m: 'mutePart',
  v: 'view',
  b: 'nextPart',
}

describe('the keys on Help', () => {
  it('do in the app what the page says', () => {
    const pressed = KEYS.flatMap(({ press }) => press)
    const lengths = LOOP_BARS.map(String)
    expect(pressed.filter((key) => /\d/.test(key))).toEqual(lengths)
    const actions = pressed.filter((key) => key !== '?' && !lengths.includes(key))
    expect(actions).toEqual(Object.keys(DOES))
    for (const key of actions) expect(actionFor(key, {})).toBe(DOES[key])
  })

  it('has a cap for every key', () => {
    for (const { caps, press } of KEYS) expect(caps()).toHaveLength(press.length)
  })
})
