---
paths:
  - "packages/contracts/**"
  - "packages/db/**"
  - "apps/api/src/**"
---

# Contracts and database

- Anything that crosses a process boundary is a Zod schema in `packages/contracts/src`. After changing one: `pnpm contracts:gen`, then `pnpm contracts:check`.
- After changing the Drizzle schema, generate and commit the migration; `pnpm db:check` fails without it.
- `pnpm db:migrate`, `pnpm db:roles` and `pnpm seed` stop when `DATABASE_URL` is not this machine. Never set `SPLITUNE_ALLOW_REMOTE_DB=1` to get past that without asking.
- User-scoped queries go through the repository helpers that take a `userId` (`packages/db/src/repo`); `pnpm lint` fails raw queries elsewhere. Row-level security is defence in depth, not the access check.
- Integration tests in `packages/db`, `packages/storage` and `apps/api` need the compose stack. Each run creates and drops its own database.
- Times are seconds on the decoded-PCM timeline; quantization is a separate, re-runnable stage; user corrections are overlays, never edits of the analysis.
