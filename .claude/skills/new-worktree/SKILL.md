---
name: new-worktree
description: Create and bootstrap a git worktree for a Splitune step or change (branch impl/<id>-<name> from dev) under .claude/worktrees/. Use before changing code on the owner's Windows PC, where the main checkout must stay on dev untouched, or whenever work should not happen in the main checkout.
argument-hint: <id>-<short-name>   (for example 58-loop-export)
---

# New worktree for `impl/$ARGUMENTS`

`MAIN` is the main checkout (`git worktree list`, first line; `D:/Projects/Splitune` on the Windows PC). Never switch branches, stash, reset, clean, add or commit in `MAIN`; fast-forwarding `dev` is the only change allowed there.

1. Bring `dev` up to date. If it cannot fast-forward (`dev` and `origin/dev` have diverged), stop and ask the owner.
   ```bash
   git -C MAIN fetch origin
   git -C MAIN merge --ff-only origin/dev
   ```
2. Create the worktree on a new branch from `dev`, never from another `impl/*` branch.
   ```bash
   git -C MAIN worktree add -b impl/$ARGUMENTS MAIN/.claude/worktrees/$ARGUMENTS dev
   cd MAIN/.claude/worktrees/$ARGUMENTS
   ```
3. Install and generate. Check: `pnpm --filter @splitune/music-core test test/build-tab.test.ts` passes.
   ```bash
   pnpm install --frozen-lockfile
   pnpm --filter @splitune/web generate
   ```
4. Copy the WASM build (gitignored; building it needs the Emscripten image) and check its hash against the committed one.
   ```bash
   mkdir -p packages/audio-dsp/dist && cp MAIN/packages/audio-dsp/dist/dsp.wasm packages/audio-dsp/dist/
   sha256sum packages/audio-dsp/dist/dsp.wasm && cat packages/audio-dsp/dsp.wasm.sha256
   ```
5. Only for a dev server or e2e: `cp MAIN/.env .env`. Never read it aloud, never stage it. Unit and integration tests fall back to `.env.example`.
6. Python:
   - A step that does not change Python uses the shared venv read-only: prefix commands with `UV_PROJECT_ENVIRONMENT=MAIN/services/ml/.venv UV_NO_SYNC=1`.
   - A step that changes Python gets its own venv: `cd services/ml && uv sync --extra cpu`. Never `uv sync` in `MAIN`: its venv holds the CUDA torch build the workers use.
7. Never fetch model weights and never connect to a production database or bucket from a worktree.

Done when `git -C MAIN status --porcelain` shows no change in `MAIN`, `git worktree list` shows the new worktree on `impl/$ARGUMENTS`, and the test in step 3 is green. Work in the worktree from here on.

Ports are fixed (Vite and e2e 3000, Storybook 6006, visual 6106/3334), so run one browser test run at a time across worktrees.
