import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { queue } from '@splitune/db'
import nodemailer from 'nodemailer'
import type { LifecycleConfig } from './config.ts'
import type { LifecycleServices } from './lifecycle.ts'

// Daily digest (16 §4 at personal scale), with the R2 bucket against its 10 GB-month free tier
// (25 §1). Counts, sizes and machine codes only: no titles, emails or keys. It runs whether or not
// email is configured: findings go to schedule_runs and, when there is something to look at, to a
// structured warning in the log.

type Digest = LifecycleConfig['digest']
type Facts = Awaited<ReturnType<typeof queue.lifecycle.digestFacts>>

export const R2_FREE_BYTES = 10 * 1000 ** 3
const OFFLINE_AFTER_S = 120
const BACKLOG_STALE_S = 30 * 60
const DUMP_STALE_S = 48 * 3600
const DAY_MS = 86_400_000

export interface Sizes {
  database_bytes: number
  bucket_bytes: number
  bucket_objects: number
  cache_bytes: number | null
  dumps_bytes: number | null
}

async function directoryBytes(path: string): Promise<number | null> {
  try {
    let total = 0
    for (const entry of await readdir(path, { withFileTypes: true, recursive: true })) {
      if (entry.isFile()) total += (await stat(join(entry.parentPath, entry.name))).size
    }
    return total
  } catch {
    return null // not there (yet): reported as unknown
  }
}

const formatBytes = (bytes: number) => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = Math.abs(bytes)
  let unit = 0
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000
    unit += 1
  }
  const sign = bytes < 0 ? '−' : ''
  return `${sign}${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`
}

const growth = (now: number | null, before: unknown) =>
  now === null
    ? 'unknown'
    : typeof before === 'number'
      ? `${formatBytes(now)} (${now - before >= 0 ? '+' : ''}${formatBytes(now - before)} in a day)`
      : formatBytes(now)

export function renderDigest(
  facts: Facts,
  sizes: Sizes,
  previous: Record<string, unknown> | null,
  day: string,
): { subject: string; text: string; problems: number; warnings: string[] } {
  const before = (key: keyof Sizes) => previous?.[key]
  const lines: string[] = []
  const offline = facts.workers.filter((w) => w.heartbeat_age_s > OFFLINE_AFTER_S)
  // Two checkouts at work: one of them was not updated, and its results differ.
  const versions = new Set(
    facts.workers.filter((w) => w.heartbeat_age_s <= OFFLINE_AFTER_S).map((w) => w.version),
  )
  const mixedCode = versions.size > 1
  const stalled = facts.backlog.filter((row) => row.oldestS > BACKLOG_STALE_S)
  const failed = facts.failedJobs.reduce((sum, row) => sum + row.count, 0)
  const bucketPct = (100 * sizes.bucket_bytes) / R2_FREE_BYTES
  const dumpStale = facts.lastDump === null || facts.lastDump.ageS > DUMP_STALE_S
  // One short line per problem: the log's warning, for a reader without the email.
  const warnings = [
    ...(failed > 0 ? [`${failed} failed jobs`] : []),
    ...facts.failedSchedules.map((row) => `${row.name} failed: ${row.errorCode ?? 'no code'}`),
    ...offline.map((w) => `${w.worker_id} offline ${hoursOrMinutes(w.heartbeat_age_s)}`),
    ...(mixedCode ? ['workers run different code versions'] : []),
    ...stalled.map((row) => `${row.runner} backlog waiting ${hoursOrMinutes(row.oldestS)}`),
    ...(dumpStale
      ? [
          facts.lastDump === null
            ? 'no database dump has ever finished'
            : `last database dump ${hoursOrMinutes(facts.lastDump.ageS)} ago`,
        ]
      : []),
    ...(bucketPct >= 80 ? [`R2 bucket at ${bucketPct.toFixed(1)} % of the free tier`] : []),
  ]
  const problems =
    failed +
    facts.failedSchedules.length +
    offline.length +
    (mixedCode ? 1 : 0) +
    stalled.length +
    (dumpStale ? 1 : 0) +
    (bucketPct >= 80 ? 1 : 0)

  lines.push(`Splitune daily digest for ${day} (last 24 hours).`, '')
  lines.push('Analyses finished')
  if (facts.analysesByStatus.length === 0) lines.push('  none')
  for (const row of facts.analysesByStatus) lines.push(`  ${row.status}: ${row.count}`)
  lines.push('', `Failed jobs: ${failed}`)
  for (const row of facts.failedJobs) {
    lines.push(`  ${row.kind} — ${row.errorCode ?? 'no code'}: ${row.count}`)
  }
  if (facts.failedSchedules.length > 0) {
    lines.push('', 'Lifecycle jobs whose last run failed')
    for (const row of facts.failedSchedules)
      lines.push(`  ${row.name} — ${row.errorCode ?? 'no code'}`)
  }
  lines.push('', 'Queue backlog (runnable now)')
  if (facts.backlog.length === 0) lines.push('  empty')
  for (const row of facts.backlog) {
    const flag = row.oldestS > BACKLOG_STALE_S ? ' — WAITING OVER 30 MIN' : ''
    lines.push(
      `  ${row.runner}: ${row.queued} queued, oldest ${Math.round(row.oldestS / 60)} min${flag}`,
    )
  }
  lines.push('', 'Workers')
  if (facts.workers.length === 0) lines.push('  none has ever reported')
  for (const w of facts.workers) {
    const state = w.heartbeat_age_s > OFFLINE_AFTER_S ? 'OFFLINE' : 'online'
    lines.push(
      `  ${w.worker_id} (${w.runner}): ${state}, last heartbeat ${Math.round(w.heartbeat_age_s / 60)} min ago, code ${w.version ?? 'unknown'}`,
    )
  }
  if (mixedCode) lines.push('  WARNING: the online workers run different code versions')
  lines.push(`  Analyses that waited for an offline worker: ${facts.waitingEvents}`)
  lines.push('', 'Database backup (nightly pg-dump on the worker with PG_DUMP_DIR)')
  if (facts.lastDump === null) {
    lines.push('  WARNING: no dump has ever finished')
  } else {
    const outcome = facts.lastDump.status === 'done' ? 'succeeded' : 'failed'
    const age = hoursOrMinutes(facts.lastDump.ageS)
    lines.push(
      dumpStale
        ? `  WARNING: the last run (${outcome}) finished ${age} ago, over 48 h`
        : `  Last run ${outcome}, ${age} ago`,
    )
  }
  lines.push('', 'Storage')
  lines.push(`  Database: ${growth(sizes.database_bytes, before('database_bytes'))}`)
  lines.push(
    `  R2 bucket: ${growth(sizes.bucket_bytes, before('bucket_bytes'))}, ${sizes.bucket_objects} objects, ${bucketPct.toFixed(1)} % of the 10 GB-month free tier`,
  )
  lines.push(`  ML cache on the Mac: ${growth(sizes.cache_bytes, before('cache_bytes'))}`)
  if (sizes.dumps_bytes !== null || before('dumps_bytes') !== undefined) {
    lines.push(`  Database dumps: ${growth(sizes.dumps_bytes, before('dumps_bytes'))}`)
  }
  const subject = `Splitune digest ${day}: ${problems === 0 ? 'all quiet' : `${problems} to look at`}`
  return { subject, text: `${lines.join('\n')}\n`, problems, warnings }
}

const hoursOrMinutes = (seconds: number) =>
  seconds >= 7200 ? `${Math.round(seconds / 3600)} h` : `${Math.round(seconds / 60)} min`

export async function runDigest(s: LifecycleServices, digest: Digest, now = new Date()) {
  const { lifecycle } = queue
  const facts = await lifecycle.digestFacts(s.maintenance, new Date(now.getTime() - DAY_MS))
  const bucket = await s.storage.usage()
  const sizes: Sizes = {
    database_bytes: facts.databaseBytes,
    bucket_bytes: bucket.bytes,
    bucket_objects: bucket.objects,
    cache_bytes: await directoryBytes(digest.cacheDir),
    dumps_bytes: s.config.dump ? await directoryBytes(s.config.dump.dir) : null,
  }
  // The previous digest's sizes (this run is claimed but not finished yet).
  const previous =
    (await lifecycle.scheduledRuns(s.maintenance)).find((r) => r.name === 'daily-digest')
      ?.lastResult ?? null
  const { subject, text, problems, warnings } = renderDigest(
    facts,
    sizes,
    previous,
    now.toISOString().slice(0, 10),
  )
  if (problems > 0) s.log.warn('daily digest has problems', { problems, warnings })
  const { email } = digest
  if (email) {
    const transport = nodemailer.createTransport({
      host: email.smtp.host,
      port: email.smtp.port,
      secure: email.smtp.secure,
      ...(email.smtp.user && email.smtp.password
        ? { auth: { user: email.smtp.user, pass: email.smtp.password } }
        : {}),
    })
    try {
      await transport.sendMail({ from: email.from, to: email.to, subject, text })
    } finally {
      transport.close()
    }
  }
  return { ...sizes, problems, warnings, emailed: email !== undefined }
}
