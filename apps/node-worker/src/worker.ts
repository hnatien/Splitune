import { execFileSync } from 'node:child_process'
import { inSpan } from '@splitune/analytics/tracing'
import { queue } from '@splitune/db'
import type { WorkerConfig } from './config.ts'
import { errorName, executeJob, type Services } from './execute.ts'
import { DELETE_ACCOUNT_KIND, EXPORT_KIND } from './privacy.ts'
import type { Scheduler } from './scheduler.ts'

// One slot claiming `finalize` and `delete_prefix` jobs (runner `node`), plus the privacy jobs
// when the worker has its maintenance login. stop() finishes the running job and scheduled run
// before resolving.

export const KINDS = ['finalize', 'delete_prefix']
export const PRIVACY_KINDS = [EXPORT_KIND, DELETE_ACCOUNT_KIND]

/** worker_heartbeats.version: the checkout's commit, so a worker's code can be compared with the
 * app's deploy (status.md "Production"); the package version where git can't tell. */
export function codeVersion(): string {
  try {
    const commit = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
      cwd: import.meta.dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
    }).trim()
    return commit || '0.0.0'
  } catch {
    return '0.0.0'
  }
}

export const WORKER_VERSION = codeVersion()

export class NodeWorker {
  private stopping = false
  private wake: (() => void) | undefined
  private listener: queue.JobListener | undefined
  private housekeeping: NodeJS.Timeout | undefined
  private reconnect: NodeJS.Timeout | undefined
  private loop: Promise<void> | undefined

  private readonly services: Services
  private readonly config: WorkerConfig
  private readonly hostname: string
  private readonly scheduler: Scheduler | undefined
  private readonly kinds: string[]

  constructor(services: Services, config: WorkerConfig, hostname: string, scheduler?: Scheduler) {
    this.services = services
    this.config = config
    this.hostname = hostname
    this.scheduler = scheduler
    this.kinds = services.privacy ? [...KINDS, ...PRIVACY_KINDS] : KINDS
  }

  async start(): Promise<void> {
    await this.writePresence(true)
    await this.listen()
    this.housekeeping = setInterval(() => void this.tick(), this.config.workerHeartbeatMs)
    this.loop = this.run()
    this.scheduler?.start()
  }

  async stop(): Promise<void> {
    this.stopping = true
    this.wake?.()
    clearInterval(this.housekeeping)
    clearTimeout(this.reconnect)
    await Promise.all([this.loop, this.scheduler?.stop()])
    await this.listener?.close()
  }

  private async run(): Promise<void> {
    const { db, log, workerId } = this.services
    while (!this.stopping) {
      let job: queue.Job | undefined
      try {
        job = await queue.claim(db, 'node', workerId, { kinds: this.kinds })
      } catch (error) {
        log.warn('claim failed', { error_code: errorName(error) })
      }
      if (job !== undefined) {
        const claimed = job
        await inSpan(
          `job ${claimed.kind}`,
          {
            'job.id': claimed.id,
            'job.kind': claimed.kind,
            ...(claimed.analysisId ? { analysis_id: claimed.analysisId } : {}),
          },
          async (span) => {
            span.setAttribute('job.status', await executeJob(this.services, claimed))
          },
        )
        continue
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, this.config.pollIntervalMs)
        this.wake = () => {
          clearTimeout(timer)
          resolve()
        }
      })
      this.wake = undefined
    }
  }

  private async listen(): Promise<void> {
    try {
      this.listener = await queue.listenForJobs(
        this.config.databaseUrl,
        'node',
        () => this.wake?.(),
        (error) => {
          this.services.log.warn('listener lost', { error_code: errorName(error) })
          this.listener = undefined
          this.scheduleReconnect()
        },
      )
    } catch (error) {
      this.services.log.warn('listen failed', { error_code: errorName(error) })
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect(): void {
    if (this.stopping) return
    clearTimeout(this.reconnect)
    this.reconnect = setTimeout(() => void this.listen(), this.config.pollIntervalMs)
  }

  private async writePresence(first: boolean): Promise<void> {
    await queue.writeWorkerHeartbeat(
      this.services.db,
      {
        workerId: this.services.workerId,
        runner: 'node',
        hostname: this.hostname,
        version: WORKER_VERSION,
      },
      { first },
    )
  }

  private async tick(): Promise<void> {
    try {
      await this.writePresence(false)
      const { requeued, failed } = await queue.requeueStale(this.services.db, {
        staleAfterSeconds: this.config.staleAfterS,
      })
      if (requeued.length > 0 || failed.length > 0) {
        this.services.log.info('stale jobs swept', { requeued, failed })
      }
      // Either runner's jobs: a Python worker that died on its last attempt can't report it.
      const settled = await queue.settleFailedJobs(this.services.db)
      if (settled.length > 0) {
        this.services.log.warn('failed jobs settled', { settled })
      }
    } catch (error) {
      this.services.log.warn('housekeeping failed', { error_code: errorName(error) })
    }
  }
}
