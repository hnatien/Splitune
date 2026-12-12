// Runs before `pnpm db:migrate`, `db:roles`, `seed` and `seed:dashboards` (package.json): stops
// when DATABASE_URL names a host other than this machine, so a production URL left in .env or in
// the shell cannot be migrated or seeded by accident. SPLITUNE_ALLOW_REMOTE_DB=1 allows it for one
// command. The Railway pre-deploy runs scripts/migrate.ts directly and never passes through here.
import { requireEnv } from './env.ts'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const { SPLITUNE_ALLOW_REMOTE_DB } = process.env

let host: string
try {
  host = new URL(requireEnv('DATABASE_URL')).hostname
} catch {
  console.error('DATABASE_URL is not a valid URL.')
  process.exit(1)
}
if (!LOCAL_HOSTS.has(host) && SPLITUNE_ALLOW_REMOTE_DB !== '1') {
  console.error(`DATABASE_URL points at ${host}, not at this machine: stopped.`)
  console.error(
    'If that database is the one you mean, run the command with SPLITUNE_ALLOW_REMOTE_DB=1.',
  )
  process.exit(1)
}
