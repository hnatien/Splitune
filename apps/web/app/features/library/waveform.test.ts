import { describe, expect, it } from 'vitest'
import { resample } from './waveform'

describe('resample', () => {
  it('keeps the loudest level of each slice when there are fewer bars than levels', () => {
    expect(resample([10, 90, 20, 30], 2)).toEqual([90, 30])
  })

  it('draws a straight line between levels when there are more bars than levels', () => {
    expect(resample([0, 100], 5)).toEqual([0, 25, 50, 75, 100])
  })

  it('leaves a matching count alone and an empty waveform empty', () => {
    expect(resample([5, 50, 100], 3)).toEqual([5, 50, 100])
    expect(resample([], 8)).toEqual([])
  })
})
