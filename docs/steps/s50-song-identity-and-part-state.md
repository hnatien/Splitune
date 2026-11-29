# Step s50 — One song per audio, state per part

Second step of `docs/specs/29-song-level-analysis.md` (owner's request of 2026-11-28). Read `docs/steps/00-shared-context.md` first. s49 made an analysis cover every part; this step makes the song, its saved state and the library agree with that, without changing any screen.

| | |
|---|---|
| Branch | `impl/50-song-identity-and-part-state` from the latest `dev` |
| Hard deps | s49 merged into `dev` |
| Owned | `packages/contracts/src/api/{songs,analytics}.ts` and the practice-session input, fixtures, generated contracts; `packages/db` (migrations from `0018`, `songs` and `practice_sessions` schema, `repo/songs.ts`, `repo/examples.ts`, the practice repo); `apps/api/src/routes/{songs,uploads,practice,examples}.ts` and their tests; the web only where a changed type stops it compiling (smallest change, no new UI) |
| Not yours | `apps/web/**` beyond compile fixes (s51), `services/ml/**`, `apps/node-worker/**` |
| Effort | high |

## Before you start
- `docs/specs/29-song-level-analysis.md` §4, §5, §7; `03-data-model-and-storage.md` (songs, practice tables, deletion cascade); `04-api-contract.md`; `15-privacy-dmca-and-data-lifecycle.md` (export and deletion paths); `16-observability-analytics-experiments.md` §2.
- Only one unmerged step at a time may change contracts, the DB schema or migrations: check `docs/status.md` and `git branch --list 'impl/*'`.

## Goal
The same audio is one song whatever part is open, the part can change without an analysis, and the view and mix are remembered per part.

## Deliverables
1. **Count duplicates first (Stop point 1).** Songs sharing `(user_id, audio_hash)`: count them in the local database and give the owner the read-only query to run against production. Post the groups (titles, instruments, last opened, clips and sessions each) and the proposed merge of 29 §4. Wait for the answer.
2. **Migration:** the merge the owner approved (or none), then unique `(user_id, audio_hash)` in place of the three-column key; `practice_sessions.instrument` nullable. The merge runs in one transaction and is covered by a test on a seeded database; bucket objects of deleted songs go through the existing deletion path, never a raw delete.
3. **Contracts and API** (29 §5, the s50 rows): optional `instrument` on `songs.create` and `songs.importUrl` with the default rule; `findByAudioHash` without the instrument; `PlayerState.parts`; `LibrarySong.parts`; the instrument filter; the session's `instrument`; the `part_switched` event.
4. **Examples and onboarding claim** (`repo/examples.ts`, `routes/examples.ts`): a claimed example is found again by `(user, audio_hash)`.
5. **Docs:** "Implementation notes (step s50)" in docs 03, 04, 13 and 16.

## Acceptance criteria
- Uploading audio that is already in the library returns the existing song whatever its current part; two concurrent uploads of the same audio create one song (test).
- `songs.update { instrument }` changes the current part, starts no analysis and uses no allowance (test).
- `PlayerState` with and without `parts` round-trips; older state reads unchanged.
- The library filter by instrument returns songs where that part is present, and songs without `part_views` by their `instrument`.
- The web compiles and its unit, story and e2e suites pass unchanged in behaviour.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm contracts:check`, `pnpm --filter @splitune/db check` pass.

## Stop points
1. The duplicate report (always), and any deletion of a song row.
2. A contract change that breaks a stored `player_state` or an existing client call.
3. Another unmerged contracts or migration step.
4. Anything billable; any file outside "Owned".

## Git
Subject-only Conventional Commits; stage exact paths; don't push, merge or open a PR unless the owner asks. Append the progress-log entry and update the s50 row in `docs/status.md`. **Owner actions to list:** the production duplicate query and its answer; the deploy that runs the migration; a database backup before it (`25` §7).
