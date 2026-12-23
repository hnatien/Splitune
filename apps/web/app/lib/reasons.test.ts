import { describe, expect, it } from 'vitest'
import {
  apiErrorMessage,
  canRetry,
  endingFailure,
  fallbackMessage,
  stageFailureMessage,
  stageFailures,
} from './reasons'

describe('apiErrorMessage', () => {
  it('says link import is broken when it was switched off, unsupported otherwise', () => {
    expect(apiErrorMessage('url_unsupported', { reason: 'import_disabled' })).toBe(
      'Link import is temporarily broken. Upload a file instead.',
    )
    expect(apiErrorMessage('url_unsupported')).toBe(
      "We can't import from this link. Try uploading the audio file instead.",
    )
  })

  it('says a site asked for a robot check', () => {
    expect(apiErrorMessage('url_bot_check')).toContain('robot check')
  })
})

describe('stage failures', () => {
  const stages = {
    decode: { status: 'done' },
    chords: { status: 'failed', error_code: 'stage_error', fallback_reason: 'chords_unavailable' },
    sections: { status: 'failed', error_code: 'boom', fallback_reason: 'sections_novelty' },
    beats: { status: 'failed', error_code: 'beats_not_found' },
  }

  it('reads what failed and what the analysis did instead', () => {
    expect(stageFailures({ stages })).toEqual([
      { stage: 'chords', errorCode: 'stage_error', fallback: 'chords_unavailable' },
      { stage: 'sections', errorCode: 'boom', fallback: 'sections_novelty' },
      { stage: 'beats', errorCode: 'beats_not_found', fallback: undefined },
    ])
    expect(endingFailure(stageFailures({ stages }))?.stage).toBe('beats')
  })

  it('never says the song failed for a fallback without words of its own', () => {
    const failure = { stage: 'sections', errorCode: 'boom', fallback: 'sections_novelty' }
    expect(fallbackMessage(failure)).toBeUndefined()
    expect(fallbackMessage({ stage: 'chords', fallback: 'chords_unavailable' })).toBeDefined()
    expect(stageFailureMessage({ stage: 'decode', errorCode: 'never_seen' })).toBe(
      "We couldn't analyse this song. This didn't use an analysis.",
    )
  })

  it('offers another run only where one can end differently', () => {
    for (const errorCode of ['too_long', 'file_too_large', 'url_unsupported', 'beats_not_found']) {
      expect(canRetry([{ stage: 'decode', errorCode }]), errorCode).toBe(false)
    }
    expect(canRetry([{ stage: 'url_import', errorCode: 'url_bot_check' }])).toBe(true)
    expect(canRetry([{ stage: 'separate', errorCode: 'worker_lost' }])).toBe(true)
    // The analysis went on without that stage: it isn't what stopped it.
    expect(canRetry([{ stage: 'x', errorCode: 'too_long', fallback: 'stems_unavailable' }])).toBe(
      true,
    )
  })
})
