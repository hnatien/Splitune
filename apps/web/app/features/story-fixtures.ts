import type {
  Analysis,
  BillingHistoryEntry,
  BillingPlan,
  LibrarySong,
  SongDetail,
  SystemStats,
  WorkerStatus,
} from '@splitune/contracts'
import type { z } from 'zod'
import type { MeData } from '@/lib/session'

// Story data for the feature screens (28 §2: realistic content — long titles, every status).

type Song = z.infer<typeof LibrarySong>

export const ME: MeData = {
  id: 'user-story',
  email: 'ana@users.splitune.invalid',
  username: 'Ana',
  display_name: 'Ana',
  primary_instrument: 'guitar',
  level: 'few_songs',
  handedness: 'right',
  training_opt_in: false,
  marketing_opt_in: false,
  plan: 'free',
  subscription: null,
  usage: {
    welcome_available: true,
    full: { used: 0, cap: 0, resets_at: '2026-12-01T00:00:00Z' },
    lite: { used: 1, cap: 5, resets_at: '2026-12-01T00:00:00Z' },
  },
  entitlements: ['practice.core', 'analysis.welcome', 'analysis.lite'],
  flags: {},
}

export const ME_CAPPED: MeData = {
  ...ME,
  usage: {
    welcome_available: false,
    full: { used: 0, cap: 0, resets_at: '2026-12-01T00:00:00Z' },
    lite: { used: 5, cap: 5, resets_at: '2026-12-01T00:00:00Z' },
  },
}

const PLUS_ENTITLEMENTS: MeData['entitlements'] = [
  'practice.core',
  'analysis.full',
  'analysis.lite',
  'analysis.extra_instrument',
  'processing.priority',
  'mic.scoring',
  'midi.wait_mode',
  'offline',
  'export',
  'embed.view',
]

export const ME_PLUS: MeData = {
  ...ME,
  plan: 'paid_monthly',
  subscription: {
    plan: 'paid_monthly',
    status: 'active',
    current_period_end: '2026-11-22T10:00:00Z',
    cancel_at_period_end: false,
    next_plan: null,
  },
  usage: {
    welcome_available: false,
    full: { used: 3, cap: 15, resets_at: '2026-11-22T10:00:00Z' },
    lite: { used: 12, cap: null, resets_at: '2026-11-22T10:00:00Z' },
  },
  entitlements: PLUS_ENTITLEMENTS,
}

export const ME_PLUS_CANCELLING: MeData = {
  ...ME_PLUS,
  subscription: {
    ...(ME_PLUS.subscription as NonNullable<MeData['subscription']>),
    cancel_at_period_end: true,
    next_plan: null,
  },
}

export const ME_PLUS_PAST_DUE: MeData = {
  ...ME_PLUS,
  plan: 'paid_yearly',
  subscription: {
    plan: 'paid_yearly',
    status: 'past_due',
    current_period_end: '2027-10-22T10:00:00Z',
    cancel_at_period_end: false,
    next_plan: null,
  },
}

export const ME_PLUS_CAPPED: MeData = {
  ...ME_PLUS,
  usage: { ...ME_PLUS.usage, full: { used: 15, cap: 15, resets_at: '2026-11-22T10:00:00Z' } },
}

export const ME_ULTRA: MeData = {
  ...ME_PLUS,
  plan: 'ultra_monthly',
  subscription: {
    plan: 'ultra_monthly',
    status: 'active',
    current_period_end: '2026-11-22T10:00:00Z',
    cancel_at_period_end: false,
    next_plan: null,
  },
  usage: {
    welcome_available: false,
    full: { used: 41, cap: null, resets_at: '2026-11-22T10:00:00Z' },
    lite: { used: 12, cap: null, resets_at: '2026-11-22T10:00:00Z' },
  },
}

/** Ultra until its period ends, then Plus (23 §7). */
export const ME_ULTRA_MOVING: MeData = {
  ...ME_ULTRA,
  subscription: {
    ...(ME_ULTRA.subscription as NonNullable<MeData['subscription']>),
    next_plan: 'paid_monthly',
  },
}

export const ME_PLUS_YEARLY: MeData = {
  ...ME_PLUS,
  plan: 'paid_yearly',
  subscription: {
    plan: 'paid_yearly',
    status: 'active',
    current_period_end: '2027-10-22T10:00:00Z',
    cancel_at_period_end: false,
    next_plan: null,
  },
}

/** Plus ran out at its period end: Free again, with the subscription's history kept. */
export const ME_LAPSED: MeData = {
  ...ME_CAPPED,
  subscription: {
    plan: 'paid_monthly',
    status: 'expired',
    current_period_end: '2026-10-22T10:00:00Z',
    cancel_at_period_end: true,
    next_plan: null,
  },
}

type HistoryEntry = z.infer<typeof BillingHistoryEntry>
const entry = (n: number, kind: HistoryEntry['kind'], at: string, plan: HistoryEntry['plan']) => ({
  id: `evt_story_${n}`,
  kind,
  at,
  plan,
})

// Billing histories (27 §3.10), newest first, as GET /v1/billing/history returns them. Every
// date is at or before the visual matrix's clock (e2e/visual/story.ts FIXED_NOW, 22 Oct 10:00).
export const HISTORY_PLUS = {
  entries: [
    entry(2, 'renewed', '2026-10-22T06:00:00Z', 'paid_monthly'),
    entry(1, 'started', '2026-09-22T10:00:00Z', 'paid_monthly'),
  ],
}
export const HISTORY_CANCELLING = {
  entries: [entry(3, 'cancelled', '2026-10-22T09:12:00Z', 'paid_monthly'), ...HISTORY_PLUS.entries],
}
export const HISTORY_PAST_DUE = {
  entries: [
    entry(4, 'payment_failed', '2026-10-22T06:00:00Z', 'paid_yearly'),
    entry(3, 'switched', '2026-10-05T16:40:00Z', 'paid_yearly'),
    entry(1, 'started', '2026-09-22T10:00:00Z', 'paid_monthly'),
  ],
}
export const HISTORY_REFUNDED = {
  entries: [entry(5, 'refunded', '2026-10-22T08:30:00Z', 'paid_monthly'), ...HISTORY_PLUS.entries],
}
export const HISTORY_LAPSED = {
  entries: [
    entry(4, 'ended', '2026-10-22T10:00:00Z', 'paid_monthly'),
    entry(3, 'cancelled', '2026-10-02T09:12:00Z', 'paid_monthly'),
    entry(2, 'renewed', '2026-09-22T10:00:00Z', 'paid_monthly'),
    entry(1, 'started', '2026-08-22T10:00:00Z', 'paid_monthly'),
  ],
}
/** A long-standing subscriber: more entries than the page lists before "Show all". */
export const HISTORY_LONG = {
  entries: [
    entry(9, 'renewed', '2026-10-22T10:00:00Z', 'ultra_monthly'),
    entry(8, 'started', '2026-09-22T10:00:00Z', 'ultra_monthly'),
    entry(7, 'resumed', '2026-09-12T18:02:00Z', 'paid_monthly'),
    entry(6, 'cancelled', '2026-09-10T07:45:00Z', 'paid_monthly'),
    entry(5, 'renewed', '2026-08-22T10:00:00Z', 'paid_monthly'),
    entry(4, 'refunded', '2026-07-25T11:00:00Z', 'paid_monthly'),
    entry(3, 'payment_failed', '2026-07-22T10:00:00Z', 'paid_monthly'),
    entry(2, 'renewed', '2026-06-22T10:00:00Z', 'paid_monthly'),
    entry(1, 'started', '2026-05-22T10:00:00Z', 'paid_monthly'),
  ],
}

export const PLANS = {
  provider: 'mock' as const,
  plans: [
    { plan: 'paid_monthly', tier: 'plus', interval: 'month', price_minor: 999, currency: 'USD' },
    { plan: 'paid_yearly', tier: 'plus', interval: 'year', price_minor: 7999, currency: 'USD' },
    { plan: 'ultra_monthly', tier: 'ultra', interval: 'month', price_minor: 1999, currency: 'USD' },
    { plan: 'ultra_yearly', tier: 'ultra', interval: 'year', price_minor: 15999, currency: 'USD' },
  ] satisfies z.infer<typeof BillingPlan>[],
  allowances: {
    welcome: 1,
    free_lite_per_month: 5,
    plus_full_per_period: 15,
    plus_lite_fair_use: 200,
    ultra_fair_use: 1000,
  },
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

function song(
  n: number,
  patch: Partial<Song>,
  analysis?: Partial<NonNullable<Song['latest_analysis']>>,
): Song {
  const finished =
    analysis !== undefined && (analysis.status === undefined || analysis.status === 'partial')
  return {
    id: id(n),
    title: 'Untitled',
    artist: null,
    instrument: 'guitar',
    source_kind: 'upload',
    source_url: null,
    duration_s: 214,
    status: 'ready',
    player_state: {},
    last_opened_at: null,
    created_at: daysAgo(n),
    latest_analysis:
      analysis === undefined
        ? null
        : {
            id: id(100 + n),
            type: 'full',
            status: 'done',
            stages_done: 9,
            stages_total: 9,
            recommended_view: 'tab',
            ...analysis,
          },
    // A song still on its first run has no finished analysis, and so no stems.
    has_finished_analysis: finished,
    stems: finished ? 'available' : 'none',
    best_clean: null,
    waveform: null,
    parts: [],
    ...patch,
  }
}

export const LIBRARY: Song[] = [
  song(
    1,
    {
      title: 'Riff in A minor',
      last_opened_at: daysAgo(0),
      best_clean: { tempo_pct: 85, start_bar: 16, end_bar: 19 },
    },
    {},
  ),
  song(
    2,
    { title: 'Walking bass in F', instrument: 'bass', status: 'analysing' },
    { status: 'running', stages_done: 3, stages_total: 8 },
  ),
  song(
    3,
    { title: 'Campfire strumming', status: 'analysing' },
    { status: 'queued', stages_done: 0, stages_total: 8 },
  ),
  song(
    4,
    { title: 'Ballad with a capo', last_opened_at: daysAgo(3) },
    { recommended_view: 'chords_only' },
  ),
  song(
    5,
    {
      title:
        'Indie Rock - Breathe In Breathe Out (Official Video) [Live at the Old Mill, Remastered 2026 Edition]',
      source_kind: 'url',
      status: 'partial',
      last_opened_at: daysAgo(12),
    },
    { status: 'partial' },
  ),
  song(6, { title: 'Old practice take', stems: 'expired', last_opened_at: daysAgo(200) }, {}),
  song(
    7,
    { title: 'Corrupted voice memo', status: 'failed' },
    { status: 'failed', stages_done: 1, stages_total: 8 },
  ),
  song(8, { title: 'Song from the bus', status: 'importing' }),
]

const at = (secondsAgo: number) =>
  new Date(Date.now() - secondsAgo * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z')

export function analysis(
  n: number,
  status: 'running' | 'queued' | 'failed' | 'done',
): z.infer<typeof Analysis> {
  const done = { status: 'done' as const, started_at: at(60), finished_at: at(50) }
  const stages: z.infer<typeof Analysis>['stages'] =
    status === 'done'
      ? Object.fromEntries(
          [
            'decode',
            'beats',
            'tag',
            'separate',
            'stem_post',
            'chords',
            'notes.guitar',
            'finalize',
          ].map((s) => [s, done]),
        )
      : status === 'failed'
        ? {
            decode: { status: 'failed', error_code: 'unsupported_media' },
            beats: { status: 'skipped' },
            finalize: { status: 'skipped' },
          }
        : status === 'queued'
          ? Object.fromEntries(
              [
                'decode',
                'beats',
                'tag',
                'separate',
                'stem_post',
                'chords',
                'notes.guitar',
                'finalize',
              ].map((s) => [s, { status: 'pending' as const }]),
            )
          : {
              decode: done,
              beats: done,
              tag: done,
              separate:
                status === 'running'
                  ? { status: 'running', started_at: at(40) }
                  : { status: 'pending' },
              stem_post: { status: 'pending' },
              chords: { status: 'pending' },
              'notes.guitar': { status: 'pending' },
              finalize: { status: 'pending' },
            }
  return {
    id: id(100 + n),
    song_id: id(n),
    version: 1,
    type: 'full',
    requested_instrument: 'guitar',
    status: status === 'done' ? 'done' : status === 'failed' ? 'failed' : status,
    progress: 0.4,
    pipeline_version: 'dev',
    stages,
    artefacts: [],
    created_at: at(120),
    finished_at: status === 'done' || status === 'failed' ? at(5) : null,
  }
}

export function detail(
  n: number,
  run: z.infer<typeof Analysis> | null,
): z.infer<typeof SongDetail> {
  const entry = LIBRARY[n - 1]
  if (!entry) throw new Error(`no library fixture ${n}`)
  const {
    latest_analysis: _latest,
    stems: _stems,
    best_clean: _best,
    waveform: _waveform,
    ...base
  } = entry
  return { ...base, latest_analysis: run, finished_analysis: null, artefacts: [], youtube: null }
}

export const STATS: z.infer<typeof SystemStats> = {
  stages: [
    { stage: 'decode', median_s: 2, runs: 20 },
    { stage: 'beats', median_s: 4, runs: 20 },
    { stage: 'tag', median_s: 6, runs: 20 },
    { stage: 'separate', median_s: 150, runs: 20 },
    { stage: 'stem_post', median_s: 10, runs: 20 },
    { stage: 'chords', median_s: 9, runs: 20 },
    { stage: 'notes.guitar', median_s: 4, runs: 20 },
    { stage: 'finalize', median_s: 1, runs: 20 },
  ],
}

export const WORKER_ONLINE: z.infer<typeof WorkerStatus> = {
  online: true,
  runners: {
    python: { online: true, last_heartbeat_at: at(10) },
    node: { online: true, last_heartbeat_at: at(10) },
  },
}

export const WORKER_OFFLINE: z.infer<typeof WorkerStatus> = {
  online: false,
  runners: {
    python: { online: false, last_heartbeat_at: at(3600) },
    node: { online: false, last_heartbeat_at: at(3600) },
  },
}
