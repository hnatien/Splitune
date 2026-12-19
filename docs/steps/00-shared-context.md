# Splitune — shared context for every implementation agent

> Every step prompt in this folder starts by sending you here. Read it fully first. The rules of `CLAUDE.md` / `AGENTS.md` (repo root: commands, architecture, engineering rules, git) apply and are not repeated here.

## Current mode: personal (binding)
Source: `docs/specs/25-personal-mode.md`. It **overrides** conflicting guidance in `docs/specs/00–24` and in the research docs.
- **Infrastructure:** Railway project `splitune` (Hobby workspace; project id `b54dcab4-7140-43f7-a8a4-67398ebe70b7`, environment `production` id `44e23f0b-d4b3-4397-9748-54683296894a`) hosts one `app` service (web + API) and Postgres. Audio and artefacts live in the **Cloudflare R2** bucket `splitune-media` (free tier; Cloudflare account `00423f5f54075f03f785f8c7675a0a6f`). Heavy work runs on the owner's **Mac (Apple Silicon, PyTorch MPS)** or **Windows PC (WSL2, CUDA)**: a Python ML worker and a Node worker, connected to Railway Postgres via its TCP proxy. Local development uses Docker Compose (Postgres 18, SeaweedFS standing in for R2; no mail server: sign-in is username + password).
- **Money:** no new paid services beyond Railway Hobby and the R2 free tier. **Never create, scale or enable billable Railway or Cloudflare resources** (databases, buckets, services, replicas, volumes, containers) without asking the user first in chat. Read-only Railway and `cf` commands are fine. Use the `cf` CLI for Cloudflare (no Wrangler config in the repo). Never print API tokens or S3 secrets.
- **Payments are mocked** (`MockBillingProvider`). Never render or collect card fields, even fake ones. Free vs Plus features are real (`docs/specs/23-plans-free-and-paid.md`).
- **Copyright and licensing are out of scope.** Any model or dataset may be used; URL import via `yt-dlp` is allowed; the licence register is a provenance record, not a gate.

## Current state
Before you start, read `docs/status.md` (its "Production" and "Waiting on the owner" sections too) and the entries of `docs/progress-log.md` that bear on your step (entries before s49 are in `docs/progress-log-archive/`; search by heading, don't read a whole file). Some log headings use ad-hoc numbers that are not step numbers (log "Step 18" is piano work for s19): `docs/README.md` "Numbers and names" explains.

## The owner
The owner doesn't play an instrument. Never plan work that needs the owner to play, record a performance or transcribe by ear; use datasets, published tabs/scores, virtual MIDI, recorded reference audio through a speaker, and scripted tests instead. The owner can choose songs, look at screens and run things on their devices.

## Where the truth lives
1. `docs/specs/25-personal-mode.md` — current mode
2. `docs/specs/README.md` — index and binding rules
3. The spec(s) in `docs/specs/` named in your prompt (`29-song-level-analysis.md` overrides the specs it lists)
4. Research docs in `docs/research/` (evidence and rationale), cross-linked from the specs

If two docs disagree, the order above wins. If your work forces a decision to change, update the relevant doc in the same change and say so in your summary.

## Stack (pinned lines; re-verify exact versions with `npm view <pkg> version` / PyPI before installing)
- **TS:** Node 24 LTS, pnpm 12, Turborepo 2, TypeScript 7 (`tsc`) + `@typescript/typescript6` for tools needing the TS API, Biome 2.5, Vitest 5, Playwright 1.64.
- **Web:** TanStack Start 1.x (Vite 8), React 19.3 + React Compiler, Tailwind v4, shadcn/ui CLI v4 on Base UI, XState 5, Zustand 5, TanStack Query 5, alphaTab 1.8 (`@coderline/alphatab`), Mediabunny, Serwist, Uppy 6.
- **API:** Hono 4 + oRPC 1 + Zod 4, Better Auth 1.7, Drizzle ORM 0.45 + drizzle-kit, PostgreSQL 18.
- **Audio:** custom AudioWorklet + Signalsmith Stretch C++ compiled to WASM (Emscripten, SIMD, no threads). No cross-origin isolation (it breaks the YouTube embed in Safari/Firefox).
- **ML:** Python 3.12, uv 0.13 workspace, ruff, pyright, pytest 9, PyTorch 2.14.1 (MPS on the Mac), ONNX Runtime 1.31, FFmpeg 8.1, beat_this 1.1.0, basic-pitch 0.4.0 (run its bundled ONNX; install **without** TensorFlow), python-audio-separator 0.44.x, yt-dlp + Deno + yt-dlp-ejs.

If a pinned line has moved (new major, or a package is broken), choose the latest stable that fits, note it in your summary, and update `docs/specs/00-tech-stack.md`.

## Rules beyond `CLAUDE.md`
- **UI:** the black-and-white system of `docs/specs/26-design-system.md` as rebuilt in s47 ("calm workspace"), in both themes, Dark and Light. Screens, states and copy per `docs/specs/27-screens-flows-and-content.md` (all user-facing strings from its message catalogue); every UI change passes the design QA checklist in `docs/specs/28-ui-quality-and-design-review.md` §5. Where a step prompt written before s46 says "Night Rehearsal", amber or Instrument Sans, docs 26–28 and the code win; the mockups are for structure only (git history, see "Redesign steps").
- **Practice route JS budget:** 320 KB gzip (`pnpm --filter @splitune/web budget --enforce`; `BUDGET_BYTES` in `apps/web/scripts/bundle-budget.mjs`), measured 311.3 KB after s51. New practice UI loads lazily outside it; report before/after bytes built the same way. Raising it needs the owner.
- **Timeline and corrections:** `docs/specs/05-analysis-schema.md`. **Browsers:** `docs/specs/24-browser-compatibility.md`.

## Verification (required)
- Run `pnpm check` (lock files, contracts and migrations drift, lint, typecheck, then every test; `pnpm check static` is the part without tests), the builds relevant to your step, and any verification commands listed in your prompt. Report the exact commands and results.
- Never claim something works if you didn't run it. If something can't be verified (a real device, a GPU you don't have), say so plainly.
- Don't weaken or skip tests to get a green run; fix the cause.

## Git and progress
- Work on a new branch `impl/<NN>-<short-name>` from the latest `dev` (there is no `main`), never from another `impl/*` branch. Commit when verification passes, using Conventional Commits that explain *why*. Don't push, open PRs or merge unless the user asks.
- `docs/` is tracked: commit spec, step-prompt, `docs/status.md` and `docs/progress-log.md` changes with the step they describe. If git ignores a new file under `docs/` (an old `.git/info/exclude` rule on the owner's machine), add it with `git add -f`.
- Append an entry to the end of `docs/progress-log.md`: date, step number and name, what was built, deviations from the docs and why, verification commands and results, known gaps, what the next step needs to know. Keep it to what a later agent can't read from the code or the commit. Then update the step's row in `docs/status.md` (open items only).
- When a step is done and merged, delete its prompt from `docs/steps/` and its row from `docs/steps/README.md`.

## When you are blocked
Ask the user only for decisions that are genuinely theirs: spending money, creating Railway or Cloudflare resources, choosing between product options the docs leave open. Otherwise pick the most reasonable default, record it in `docs/progress-log.md`, and continue.

## Redesign steps (s41b–s45)
What is left of the redesign that began as "Night Rehearsal" (s32–s40b and s41a are done; s46 and s47 replaced its look). The steps run one at a time, in the order of `docs/steps/README.md`. The environment and the known failures the prompts mention are the last two sections of this file.

`redesign/` and `scripts/redesign/` have been removed. Read the report, research and mockups the prompts name with `git show 096b9d2^:<path>`. The mockup renderer and probe no longer exist: review against doc 26 and Storybook instead.

**Decisions the prompts cite by number** (numbers not listed here belonged to finished steps):
- **D1:** the 390 px renders of the desktop-only mockup boards (Main, Practice-*) aren't phone references. Phone QA compares against the Phone-* boards, tablet QA against Stand; structure only.
- **D3:** the speed ladder steps up after 3 clean passes by default (a setting).
- **D4:** Stand view is the default practice layout on tablets.
- **D5:** where a mockup value fails an existing minimum (lines, borders, focus ring, piano keys, danger text, stem palette), doc 26 stands. Minimums are never lowered.
- **D6:** the practice-route budget above. Every UI step reports bytes before and after.
- **D7:** raised reading-size literals (doc 26 §6.3) are value changes by design.
- **D8:** a step changes an existing `apps/web/app/ui/` file only if its prompt lists it (rows "Owned globs" / "Ask the owner first").
- **D10:** add `en.json` keys inside your area's existing group, never at the end. Additive changes to `copy-keys.test.ts`'s CATALOGUE and `apps/web/e2e/helpers.ts` are fine. New e2e cases go in the step's own spec file.
- **D11:** s44 (deferred) would also own the api router and config wiring, one new db repo file, and `pnpm-lock.yaml` if a dependency is justified.
- **D13:** `apps/web/app/lib/display-store.ts` belongs to the practice step that needs it next; settings controls build their options from what it exports.
- **D14:** s45 widens `scripts/check-ui-tokens.mjs` (the 28 §3 rules) from `ui/**` to `apps/web/app`; s42 changes the ±0.15 s offset clamp in `packages/audio-engine`.
- **D15:** UI steps show only the stems and sections an analysis has; build against fixtures and story data where real data is missing.
- **D17:** G4 is approved once its checks are green, but still show the owner the evidence; the physical checks (listening by ear, G4/G5 on devices) are the owner's.
- **D19 (sections, built in s41a):** `sections` runs allin1 on CUDA workers only; otherwise finalize writes the "Part A/B/C" fallback: segments with `label: "unknown"` and ids `part-<letter><n>`. No contract change.
- **D21:** one redesign step at a time. Only one unmerged step may change `packages/contracts/**`, generated contracts, `packages/db/src/schema/**` or migrations.
- **s44 (Web Push) is deferred** until the owner asks for it.

**Owner gates still open:**
- **G4:** real devices at desk and music-stand distance, in both themes, after the screens and after the practice steps.
- **G5:** before the redesign is called done: the music-stand legibility test (0.5 / 0.75 / 1.5 m), which decides the default theme for Practice; pedal hardware (AirTurn modes 2/3/5, iRig BlueTurn); iPad Safari and the installed PWA (wake lock); audio latency by ear on wired and Bluetooth headphones.

## On the owner's Windows PC
- The main checkout `D:/Projects/Splitune` stays on `dev`. Work in a worktree under `D:/Projects/Splitune/.claude/worktrees/`. In the main checkout, never switch branches, stash, reset, clean, add or commit; fast-forwarding `dev` (below) is the only change allowed there. If `dev` and `origin/dev` have diverged, stop and ask the owner.
- **Worktree setup:**
  ```bash
  git -C D:/Projects/Splitune fetch origin
  git -C D:/Projects/Splitune merge --ff-only origin/dev   # the main checkout is on dev; brings it up to date
  git -C D:/Projects/Splitune worktree add -b impl/<id>-<name> D:/Projects/Splitune/.claude/worktrees/<id>-<name> dev
  cd D:/Projects/Splitune/.claude/worktrees/<id>-<name> && pnpm install --frozen-lockfile
  mkdir -p packages/audio-dsp/dist && cp D:/Projects/Splitune/packages/audio-dsp/dist/dsp.wasm packages/audio-dsp/dist/   # check it against dsp.wasm.sha256
  cp D:/Projects/Splitune/.env .env      # only for a dev server or e2e; never stage it
  pnpm --filter @splitune/web generate
  cd services/ml && uv sync --extra cpu   # Python-changing steps: the worktree's own venv
  ```
- **The shared ML venv** `D:/Projects/Splitune/services/ml/.venv` holds CUDA torch: never `uv sync` it. Contracts commands and e2e's mock ML worker use it read-only through `UV_PROJECT_ENVIRONMENT=D:/Projects/Splitune/services/ml/.venv UV_NO_SYNC=1` (the prompts write `<shared ML venv>`).
- **Shells:** package scripts run under cmd.exe, so set env vars in Git Bash before `pnpm exec`, e.g. `cd apps/web && E2E_SMOKE=1 pnpm exec playwright test`.
- **Weights and data:** never fetch model weights (the owner does) and never connect to a production database or bucket.
- **Commits:** subject only (no body, no trailers).
- **Ports are fixed** (vite/e2e 3000, Storybook 6006, visual 6106/3334), so run one browser test run at a time.

## Known failures on `dev`
The current list is in `docs/status.md` ("Production", row CI) and the newest progress-log entries. Standing ones as of s56:
- Not run in CI or by a plain `pytest`, by the owner's choice: the `models` pytest tests (`uv run --no-sync pytest -m models` on a worker machine) and the WebKit audio-engine browser tests (run on the Mac).
- The fix-flow story guards the redraw at 300 ms in CI and at 12 §10's 150 ms elsewhere.
- A `test:stories` run can fail when Vite optimises a dependency late (a fresh worktree, or mid-run in Chromium); rerun once.
