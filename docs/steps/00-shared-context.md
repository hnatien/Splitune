# Splitune — shared context for every step

> Every step prompt sends you here first. The rules of `AGENTS.md` (commands, checks, generated files, git) apply and are not repeated.

## Current mode: personal (binding)
Source: `docs/specs/25-personal-mode.md`. The other specs already describe this mode; research docs may not, and then the specs hold.
- **Infrastructure:** Railway project `splitune` (Hobby workspace; project id `b54dcab4-7140-43f7-a8a4-67398ebe70b7`, environment `production` id `44e23f0b-d4b3-4397-9748-54683296894a`) hosts one `app` service (web + API) and Postgres. Audio and artefacts live in the **Cloudflare R2** bucket `splitune-media` (free tier; Cloudflare account `00423f5f54075f03f785f8c7675a0a6f`). Heavy work runs on the owner's **Mac (Apple Silicon, PyTorch MPS)** or **Windows PC (CUDA)**: a Python ML worker and a Node worker, connected to Railway Postgres through its TCP proxy. Local development uses Docker Compose (Postgres 18, SeaweedFS in place of R2; no mail server: sign-in is username + password).
- **Money:** no new paid services beyond Railway Hobby and the R2 free tier. **Never create, scale or enable billable Railway or Cloudflare resources** (databases, buckets, services, replicas, volumes, containers) without asking the user first in chat. Read-only Railway and `cf` commands are fine. Use the `cf` CLI for Cloudflare (no Wrangler config in the repo). Never print API tokens or S3 secrets.
- **Payments are mocked** (`MockBillingProvider`). Never render or collect card fields, even fake ones. Plan features are real (`docs/specs/23-plans-free-and-paid.md`).
- **Copyright and licensing are out of scope.** Any model or dataset may be used; URL import via `yt-dlp` is allowed; the licence register is a provenance record, not a gate.

## Current state
Before you start, read `docs/status.md` ("Production" and "Waiting on the owner" too) and the `docs/progress-log.md` entries that bear on your step.

## The owner
The owner doesn't play an instrument. Never plan work that needs the owner to play, record a performance or transcribe by ear; use datasets, published tabs and scores, virtual MIDI, reference audio through a speaker, and scripted tests. The owner can choose songs, look at screens and run things on their devices.

## Stack gotchas
Versions are in `package.json` and `services/ml/pyproject.toml`; check the latest stable before adding a dependency. Not visible there: no cross-origin isolation (`docs/specs/24` §5; a test asserts it); basic-pitch runs its bundled ONNX and is installed **without** TensorFlow; the Signalsmith WASM build is SIMD without threads.

## Rules beyond `AGENTS.md`
- **UI:** `docs/specs/26-design-system.md` in both themes, Dark and Light; screens, states and copy per `docs/specs/27-screens-flows-and-content.md` (every user-facing string from the message catalogue); every UI change passes the checklist in `docs/specs/28-ui-quality-and-design-review.md` §5.
- **Practice route JS budget:** 360 KB gzip (`pnpm --filter @splitune/web budget --enforce`; `BUDGET_BYTES` in `apps/web/scripts/bundle-budget.mjs`). New practice UI loads lazily outside it; report bytes before and after, built the same way. Raising it needs the owner.
- **Timeline and corrections:** `docs/specs/05-analysis-schema.md`. **Browsers:** `docs/specs/24-browser-compatibility.md`.

## Progress
- Commit spec, step-prompt, `docs/status.md` and `docs/progress-log.md` changes with the step they describe. If git ignores a new file under `docs/` (a local `.git/info/exclude` rule), add it with `git add -f`.
- Append an entry to the end of `docs/progress-log.md`: decisions and why, deviations from the docs, pitfalls, open ends. Only what a later agent can't read from the code, the specs or the commit; check results go in your report to the owner, not here. Then update the step's row in `docs/status.md` (open items only).
- When a step is merged, delete its prompt and its row in `docs/steps/README.md`.

## When you are blocked
Ask the user only for decisions that are genuinely theirs: spending money, creating Railway or Cloudflare resources, choosing between product options the docs leave open. Otherwise pick the most reasonable default, record it in `docs/progress-log.md`, and continue.

## Redesign steps (s41b–s45)
The steps still open from the redesign. They run one at a time, in the order of `docs/steps/README.md`. s44 and s45 have no prompt yet ("Later steps" there); s44 is deferred until the owner asks for it.

The redesign's report and mockups are in git history: `git show 5a0d2a2^:redesign/<path>`. They show structure only: docs 26–28, Storybook and the code decide how a thing looks.

**Decisions the prompts cite by number:**
- **D1:** phone QA compares against the `Phone-*` boards, tablet QA against `Stand`; structure only. The 390 px renders of desktop boards are not phone references.
- **D3:** the speed ladder steps up after 3 clean passes by default (a setting).
- **D4:** Stand view is the default practice layout on tablets. Not built, and `27` §3.7.2 gives tablets the normal two-row transport: s43 asks the owner which stands.
- **D5:** where a mockup value fails a minimum (lines, borders, focus ring, piano keys, danger text), doc 26 stands. Minimums are never lowered.
- **D6:** the practice-route budget above.
- **D8:** a step changes an existing `apps/web/app/ui/` file only if its prompt lists it ("Owned" or "Ask the owner first").
- **D10:** add `en.json` keys inside your area's existing group, never at the end. Additive changes to `copy-keys.test.ts`'s CATALOGUE and `apps/web/e2e/helpers.ts` are fine. New e2e cases go in the step's own spec file.
- **D13:** `apps/web/app/lib/display-store.ts` belongs to the practice step that needs it next; settings controls build their options from what it exports.
- **D15:** show only the stems and sections an analysis has; build against fixtures and story data where real data is missing.
- **D17:** G4 is approved once its checks are green, but still show the owner the evidence; the physical checks (listening by ear, devices) are the owner's.
- **D21:** one redesign step at a time. Only one unmerged step may change `packages/contracts/**`, generated contracts, `packages/db/src/schema/**` or migrations.

**Owner gates still open:**
- **G4:** real devices at desk and music-stand distance, in both themes, after the practice steps.
- **G5:** before the redesign is called done: the music-stand legibility test (0.5 / 0.75 / 1.5 m), which decides the default theme for Practice; pedal hardware (AirTurn modes 2/3/5, iRig BlueTurn); iPad Safari and the installed PWA (wake lock); audio latency by ear on wired and Bluetooth headphones.

**Every redesign step also:**
- has a story for every new state (28 §2), with axe clean in Chromium (WebKit runs nightly in CI);
- passes the raw-value rules on its own area: `node scripts/check-ui-tokens.mjs --path <dir>` (28 §3);
- regenerates only the visual rows its change shows in (`pnpm --filter @splitune/web e2e:visual:update -g "<row>"`, Docker) and lists each intended difference; new rows are s45's;
- runs, besides `pnpm check`: `pnpm --filter @splitune/web test:stories`, then `build`, `budget --enforce` and `css-floor` of the same package, `e2e:smoke`, and `perf:record` when it touches the practice screen.

**Every redesign step stops** (report 2–3 options and a recommendation, then wait) when:
1. the specs, or a spec and a mockup, disagree;
2. the budget would be exceeded with the new surface lazy;
3. it needs a file outside its "Owned" list and the extras the owner approved;
4. an existing e2e spec would break. Report the exact edit (file, line, old → new, and the 27 or 12 §8 reason); merge `dev` into your branch before making it.

## On the owner's Windows PC
- **The shared ML venv** `D:/Projects/Splitune/services/ml/.venv` holds CUDA torch: never `uv sync` it. Contracts commands and e2e's mock ML worker use it read-only through `UV_PROJECT_ENVIRONMENT=D:/Projects/Splitune/services/ml/.venv UV_NO_SYNC=1`.
- **Shells:** package scripts run under cmd.exe, so set env vars in Git Bash before `pnpm exec`, e.g. `cd apps/web && E2E_SMOKE=1 pnpm exec playwright test`.
- **Weights and data:** never fetch model weights (the owner does) and never connect to a production database or bucket.
- **Ports are fixed** (vite 3000, e2e, `perf` and Lighthouse 3100, Storybook 6006, visual 6106/3334, shots 6116), so run one browser test run at a time. If Windows has reserved the stories port (`listen EACCES`), set `STORIES_BROWSER_PORT=<free port>`.

## Known failures on `dev`
- Not run in CI or by a plain `pytest`, by the owner's choice: the `models` pytest tests (`uv run --no-sync pytest -m models` on a worker machine) and the WebKit audio-engine browser tests (run on the Mac).
- The fix-flow story guards the redraw at 300 ms in CI and at 12 §10's 150 ms elsewhere.
- A `test:stories` run can fail when Vite optimises a dependency late (a fresh checkout, or mid-run in Chromium); rerun once.
- On Windows, the first `pnpm check` after `pnpm-lock.yaml` changes can fail with `EPERM … .vitest-cache`: the suites clear the shared cache at once. Rerun once.
- The visual baselines of Settings → Display and Privacy and of the form side by side may differ: last seen on 2026-12-21, from settings changes.
