import type { ErrorCode } from '@splitune/contracts'
import { formatDate } from '@/lib/format'
import { m } from '@/lib/i18n'

// Machine codes → catalogue copy (27 §5.6). The UI renders by code only; unknown codes fall back
// to analysis.failed. The pipeline codes are step 09's list ("Machine codes for step 10" in
// `git show f5d2fdc^:docs/progress-log-archive/2026-10.md`).

/** Copy for a fallback the analysis took instead of a failed stage (stage.failed.fallback). */
const FALLBACKS: Record<string, () => string> = {
  stems_unavailable: () => m['analysis.stems_unavailable'](),
  tagger_unavailable: () => m['analysis.reason.tagger_unavailable'](),
  chords_unavailable: () => m['analysis.reason.chords_unavailable'](),
  notes_unavailable: () => m['practice.reason.notes_unavailable'](),
  notes_on_mixture: () => m['analysis.reason.notes_on_mixture'](),
  beats_cpu_small: () => m['analysis.reason.beats_fallback'](),
  beats_mps_failed: () => m['analysis.reason.beats_fallback'](),
  separation_fallback_model: () => m['analysis.reason.separation_fallback'](),
  video_unavailable: () => m['analysis.reason.video_unavailable'](),
}

/** Copy for an error code that ends a stage (or the analysis) without a fallback. */
const FAILURES: Record<string, () => string> = {
  queued_waiting_for_worker: () => m['analysis.queued_offline'](),
  url_unsupported: () => m['import.url_unsupported'](),
  url_download_failed: () => m['import.url_failed'](),
  url_bot_check: () => m['import.url_bot_check'](),
  too_long: () => m['analysis.reason.too_long'](),
  file_too_large: () => m['import.too_large'](),
  input_too_large: () => m['import.too_large'](),
  unsupported_media: () => m['import.unreadable'](),
  decode_failed: () => m['import.unreadable'](),
  decode_timeout: () => m['import.unreadable'](),
  audio_empty: () => m['analysis.reason.audio_empty'](),
  beats_not_found: () => m['analysis.reason.beats_not_found'](),
  ...FALLBACKS,
}

/** A failed stage; `fallback` is what the analysis does instead (06 §6), absent when it ends it. */
export type StageFailure = {
  stage: string
  errorCode?: string | undefined
  fallback?: string | undefined
}

/** The failed stages of an analysis, as GET /v1/analyses/{id} lists them. */
export function stageFailures(
  analysis:
    | {
        stages: Record<
          string,
          {
            status: string
            error_code?: string | undefined
            fallback_reason?: string | undefined
          }
        >
      }
    | null
    | undefined,
): StageFailure[] {
  return Object.entries(analysis?.stages ?? {})
    .filter(([, state]) => state.status === 'failed')
    .map(([stage, state]) => ({
      stage,
      errorCode: state.error_code,
      fallback: state.fallback_reason,
    }))
}

/** The failure that ended an analysis: a stage it could go on without never is, if there is
 * another. */
export const endingFailure = (failures: readonly StageFailure[]) =>
  failures.find(({ fallback }) => !fallback) ?? failures[0]

/** One sentence for the failure that ended an analysis, in the 27 §5.4 formula's "what happened"
 * slot. */
export function stageFailureMessage({ errorCode, fallback }: StageFailure): string {
  const copy =
    (fallback ? FALLBACKS[fallback] : undefined) ?? (errorCode ? FAILURES[errorCode] : undefined)
  return copy ? copy() : m['analysis.failed']()
}

/** What the learner is told about a stage the analysis went on without; undefined when there is
 * nothing to say (a fallback no part of the app shows, such as an old song's sections). It never
 * reads as if the analysis itself had failed. */
export function fallbackMessage({ fallback }: StageFailure): string | undefined {
  return fallback ? FALLBACKS[fallback]?.() : undefined
}

// What lies in the song or its link: the same analysis would fail the same way (27 §3.11).
const PERMANENT = new Set([
  'too_long',
  'file_too_large',
  'input_too_large',
  'url_unsupported',
  'beats_not_found',
  'unsupported_media',
  'decode_failed',
  'decode_timeout',
  'audio_empty',
])

/** Whether running a failed analysis again can help; if not, another file or link can. */
export function canRetry(failures: readonly StageFailure[]): boolean {
  return !failures.some(({ fallback, errorCode }) => !fallback && PERMANENT.has(errorCode ?? ''))
}

/** Copy for an API error (ErrorEnvelope code, 27 §5.6 "Codes from the contracts"). */
export function apiErrorMessage(
  code: ErrorCode | undefined,
  data: Record<string, unknown> = {},
): string {
  const { type, limit, resets_at, retry_after_s, reason } = data
  switch (code) {
    case 'invalid_input':
      return m['error.invalid_input']()
    case 'unauthenticated':
      return m['error.unauthenticated']()
    case 'forbidden':
    case 'not_found':
      return m['error.not_found']()
    case 'conflict':
      return m['error.conflict']()
    case 'file_too_large':
      return m['import.too_large']()
    case 'too_long':
      return m['analysis.reason.too_long']()
    case 'unsupported_media':
      return m['import.unreadable']()
    case 'url_unsupported':
      // Link import switched off (flag `import.url`, 16 §5).
      return reason === 'import_disabled' ? m['import.url_broken']() : m['import.url_unsupported']()
    case 'url_download_failed':
      return m['import.url_failed']()
    case 'url_bot_check':
      return m['import.url_bot_check']()
    case 'analysis_cap_reached': {
      // The cap comes from /v1/me (callers merge it in); the details carry the reset.
      const values = {
        limit: String(limit ?? ''),
        date: typeof resets_at === 'string' ? formatDate(new Date(resets_at)) : '',
      }
      // No published limit (Plus Lite, Ultra): what ran out is the plan's fair-use bound.
      if (type !== 'welcome' && (limit === undefined || limit === null)) {
        return m['plan.cap_fair_use']({ date: values.date })
      }
      // `full` is Plus' monthly allowance; a Free account's full analysis is its Welcome one.
      return type === 'lite'
        ? m['plan.cap_lite'](values)
        : type === 'full'
          ? m['plan.cap_full_plus'](values)
          : m['plan.cap_full']()
    }
    case 'rate_limited':
      return m['error.rate_limited']({ seconds: String(retry_after_s ?? 60) })
    case 'pipeline_unavailable':
      return m['analysis.queued_offline']()
    default:
      return m['system.error']()
  }
}
