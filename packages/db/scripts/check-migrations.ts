// pnpm db:check — fails if the Drizzle schema has changes that no migration in migrations/ covers
// (02-repo-tooling-and-ci.md, `migrations` job). Generates into a temp copy, so the working tree is
// never touched, and needs no database.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'

// Inside the package, not the OS temp dir: drizzle-kit prefixes './' to --out, so the path must be
// relative, and a temp dir on another drive (Windows) has no relative path from here.
const out = mkdtempSync('.migrations-drift-')
try {
  cpSync('migrations', out, { recursive: true })
  const before = new Set(readdirSync(out))
  const report = execFileSync(
    'pnpm',
    [
      'exec',
      'drizzle-kit',
      'generate',
      '--dialect=postgresql',
      '--schema=./src/schema/index.ts',
      `--out=${out}`,
      '--name=drift',
    ],
    { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' },
  )
  const added = readdirSync(out).filter((file) => !before.has(file))
  if (added.length > 0) {
    console.error(`Schema changes without a migration (would generate ${added.join(', ')}).`)
    console.error('Run `pnpm --filter @splitune/db generate`, review the SQL and commit it.')
    process.exit(1)
  }
  // drizzle-kit exits 0 even when it fails to read the migrations, so a run that neither wrote a
  // migration nor reported "no changes" did not check anything.
  if (!report.includes('No schema changes')) {
    console.error('drizzle-kit did not finish the comparison; its output:')
    console.error(report)
    process.exit(1)
  }
  console.log('Migrations match the schema.')
} finally {
  rmSync(out, { recursive: true, force: true })
}
