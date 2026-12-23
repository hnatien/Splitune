import pg from 'pg'
import { KEEPALIVE_IDLE_MS } from '../client.ts'
import type { JobRunner } from '../schema/index.ts'
import { channelFor } from './queue.ts'

export interface JobListener {
  close(): Promise<void>
}

// Workers wake up on NOTIFY jobs_<runner>, on a dedicated connection (pooled connections can't hold
// a LISTEN). `onError` gets a dropped connection, after which the caller reconnects and relies on
// its poll interval meanwhile.
export async function listenForJobs(
  url: string,
  runner: JobRunner,
  onNotify: () => void,
  onError: (error: Error) => void,
): Promise<JobListener> {
  const client = new pg.Client({
    connectionString: url,
    application_name: `${runner}-listener`,
    // An idle LISTEN sends nothing, so without keepalive a dead socket would never error.
    keepAlive: true,
    keepAliveInitialDelayMillis: KEEPALIVE_IDLE_MS,
  })
  client.on('notification', () => onNotify())
  client.on('error', onError)
  await client.connect()
  await client.query(`LISTEN ${channelFor(runner)}`)
  return {
    close: async () => {
      client.removeAllListeners('error')
      client.on('error', () => {})
      await client.end()
    },
  }
}
