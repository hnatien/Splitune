---
paths:
  - "packages/contracts/**"
  - "packages/db/**"
  - "apps/api/src/**"
---

# Contracts and database

- Anything that crosses a process boundary is a Zod schema in `packages/contracts/src`. After changing one, run `pnpm contracts:gen` (JSON Schema in `packages/contracts/schema`, Pydantic in `services/ml`), then `pnpm contracts:check`. Never edit the generated files.
- After changing the Drizzle schema (`packages/db/src/schema`), run `pnpm --filter @splitune/db generate` and commit the new migration; `pnpm db:check` fails without it.
- `pnpm db:migrate`, `pnpm db:roles` and `pnpm seed` act on the `DATABASE_URL` of `.env` and stop when its host is not this machine. Never set `SPLITUNE_ALLOW_REMOTE_DB=1` to get past that without asking.
- User-scoped queries go through the repository helpers that take a `userId` (`packages/db/src/repo`); `node scripts/check-db-access.mjs` (part of `pnpm lint`) fails raw queries elsewhere. Row-level security is defence in depth, not the access check.
- The job queue has two implementations of one SQL protocol (`packages/db/README.md`): `packages/db/src/jobs/` and `services/ml/packages/splitune_ml_core/src/splitune_ml_core/queue.py`. Change both together.
- Integration tests in `packages/db`, `packages/storage` and `apps/api` need the compose stack: `docker compose -f infra/docker-compose.yml up -d --wait`. Each run creates and drops its own database.
- Times are seconds on the decoded-PCM timeline; quantization is a separate, re-runnable stage; user corrections are overlays, never edits of the analysis.
