import type { LibrarySong, LoopClip } from '@splitune/contracts'
import { useQueries } from '@tanstack/react-query'
import type { z } from 'zod'
import { orpc } from '@/lib/api'
import { barNumber, formatPercent, formatRelativeDate } from '@/lib/format'
import { m } from '@/lib/i18n'
import { instrumentLabel } from '@/lib/instruments'
import { openSessionId } from '../practice/model/practice-sync'
import {
  clipSessions,
  daysAgo,
  latestClip,
  latestFirstClean,
  type Clip as ProgressClip,
  revisits,
  sessionStats,
  weekSummary,
} from '../practice/model/progress-metrics'
import { formatPracticeTime } from '../practice/progress-copy'
import { useProgressData } from '../practice/progress-data'
import type { LeadSummary } from './lead-song'
import type { RevisitClip } from './revisit-list'
import type { WeekDay } from './week-strip'

// The library's progress (27 §3.5, §5.5; s39): the lead song's clip and notes, This week and Worth
// a revisit, from the progress the Progress tab uses (GET /v1/progress plus passes not sent yet).
// Clip bars and ladders come from each song's loop list,
// revisit titles from the song; only the songs these strips name are asked for.

type Song = z.infer<typeof LibrarySong>
type Loop = z.infer<typeof LoopClip>

const bars = (loop: Loop) => `${barNumber(loop.start_bar)}–${barNumber(loop.end_bar)}`

/** The clip's name, or its bars when it was never named ("Bars 25–28"). */
const clipLabel = (clip: ProgressClip, loop: Loop | undefined) =>
  clip.name ?? (loop ? m['practice.loop_bars']({ bars: bars(loop) }) : null)

function firstCleanBadge(first: { pct: number; at: Date }, now: Date): string {
  const pct = formatPercent(first.pct)
  const ago = daysAgo(first.at, now)
  if (ago === 0) return m['library.first_clean_today']({ pct })
  if (ago === 1) return m['library.first_clean_yesterday']({ pct })
  return m['library.first_clean_ago']({ when: formatRelativeDate(first.at, now), pct })
}

/** Before any progress (27 §3.5): the song, its part and its best clean tempo from the list. */
function songSummary(song: Song, now: Date): LeadSummary {
  const best = song.best_clean
  return {
    meta: [
      song.artist,
      instrumentLabel(song.instrument),
      formatRelativeDate(new Date(song.last_opened_at ?? song.created_at), now),
    ]
      .filter(Boolean)
      .join(' · '),
    clip: undefined,
    notes: best
      ? [
          {
            label: m['practice.loop_bars']({
              bars: `${barNumber(best.start_bar)}–${barNumber(best.end_bar)}`,
            }),
            lead: true,
          },
          { label: m['library.best_clean']({ pct: formatPercent(best.tempo_pct) }), lead: false },
        ]
      : [],
  }
}

export type LibraryProgress = {
  lead: (song: Song) => LeadSummary
  week: { days: WeekDay[]; total: string; notes: string[] } | null
  revisit: (RevisitClip & { songId: string; loop: string })[]
}

export function useLibraryProgress(
  last: Song | undefined,
  /** The songs already loaded: a clip's cover may be its song's waveform, which only they carry. */
  loaded: readonly Song[],
  now = new Date(),
): LibraryProgress {
  const { data } = useProgressData()
  const sessions = sessionStats(data, { now, openSessionId: openSessionId() })
  const week = weekSummary(data, sessions, now)
  const toRevisit = revisits(data, now)
  const current = last ? latestClip(data, last.id) : null
  const songIds = [
    ...new Set(
      [last?.id, week.gain?.clip.song_id, ...toRevisit.map((r) => r.clip.song_id)].filter(
        (id): id is string => id !== undefined,
      ),
    ),
  ]
  const loopLists = useQueries({
    queries: songIds.map((id) => orpc.loops.list.queryOptions({ input: { id } })),
  })
  const loops = new Map(
    loopLists.flatMap((list) => list.data?.items ?? []).map((loop) => [loop.id, loop]),
  )
  const revisitSongIds = [...new Set(toRevisit.map((r) => r.clip.song_id))]
  const details = useQueries({
    queries: revisitSongIds.map((id) => orpc.songs.get.queryOptions({ input: { id } })),
  })
  const songs = new Map(details.flatMap((d) => (d.data ? [[d.data.id, d.data] as const] : [])))

  const lead = (song: Song): LeadSummary => {
    const loop = current ? loops.get(current.loop_clip_id) : undefined
    if (!current || !loop) return songSummary(song, now)
    const lastSession = sessions.filter((s) => s.songId === song.id).at(-1)
    const when = lastSession
      ? m['library.when_minutes']({
          when: formatRelativeDate(lastSession.startedAt, now),
          minutes: formatPracticeTime(lastSession.minutes),
        })
      : formatRelativeDate(new Date(song.last_opened_at ?? song.created_at), now)
    const ladder = loop.trainer
    const ladderPct = ladder?.current_pct ?? ladder?.start_pct
    const first = latestFirstClean(clipSessions(current, sessions))
    const best = current.best_clean_tempo_pct
    return {
      meta: [song.artist, instrumentLabel(song.instrument), when].filter(Boolean).join(' · '),
      clip: { start: loop.start_s, end: loop.end_s },
      notes: [
        {
          label:
            current.name === null
              ? m['practice.loop_bars']({ bars: bars(loop) })
              : m['library.clip_bars']({
                  clip: current.name,
                  start: String(barNumber(loop.start_bar)),
                  end: String(barNumber(loop.end_bar)),
                }),
          lead: true,
        },
        ...(ladder && ladderPct !== undefined
          ? [
              {
                label: m['library.ladder_at']({
                  current: formatPercent(ladderPct),
                  goal: formatPercent(ladder.end_pct),
                }),
                lead: false,
              },
            ]
          : []),
        ...(best === null
          ? []
          : [{ label: m['library.best_clean']({ pct: formatPercent(best) }), lead: false }]),
        ...(first ? [{ label: firstCleanBadge(first, now), lead: false }] : []),
      ],
    }
  }

  const gainLabel = week.gain && clipLabel(week.gain.clip, loops.get(week.gain.clip.loop_clip_id))
  const total = formatPracticeTime(week.minutes)

  return {
    lead,
    // Nothing practised in the last seven days: no strip at all, never a row of empty days.
    week:
      week.practisedDays === 0
        ? null
        : {
            days: week.days.map((d) => ({ letter: d.letter, minutes: d.minutes })),
            total,
            // A figure of nothing says nothing: no "0 clean passes".
            notes: [
              ...(week.clean === 0
                ? []
                : [
                    week.clean === 1
                      ? m['library.clean_pass_one']()
                      : m['library.clean_passes']({ n: String(week.clean) }),
                  ]),
              ...(week.gain && gainLabel
                ? [
                    m['library.week_gain_on']({
                      pct: formatPercent(week.gain.pct),
                      clip: gainLabel,
                    }),
                  ]
                : []),
            ],
          },
    revisit: toRevisit.flatMap((r) => {
      const loop = loops.get(r.clip.loop_clip_id)
      const song = songs.get(r.clip.song_id)
      const label = clipLabel(r.clip, loop)
      if (!loop || !song || !label) return []
      return [
        {
          id: r.clip.loop_clip_id,
          songId: song.id,
          loop: `${barNumber(loop.start_bar)}-${barNumber(loop.end_bar)}`,
          song: {
            ...song,
            waveform: loaded.find((entry) => entry.id === song.id)?.waveform ?? null,
          },
          clip: label,
          meta: m['library.revisit_meta']({
            song: song.title,
            when: formatRelativeDate(new Date(r.clip.last_attempt_at ?? 0), now),
            pct: formatPercent(r.best),
          }),
        },
      ]
    }),
  }
}
