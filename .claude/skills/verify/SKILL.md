---
name: verify
description: Launch Splitune locally and check a change in the running app (web UI, API route, analysis pipeline) rather than only in tests. Use when asked to run, start or screenshot the app, or to confirm that a change works end to end.
---

# Run Splitune and check a change

A change you can see in a story (look, copy, a component's states) needs no running app: its tier in AGENTS.md "Check your work" (`shots` of the stories you changed, seconds) is the check. Start the app for what stories cannot show: data from the API, a route or loader, sign-in, a flow across screens.

1. **Start the stack and the web app** (Docker must be running). One command starts compose (Postgres :5432, SeaweedFS S3 :8333), applies migrations to the local database and serves the app:
   ```bash
   pnpm dev:web
   ```
   It is ready in 10–30 s at `http://localhost:3000` (fixed port; the API is mounted in the same server). `pnpm dev` starts the web app and the node-worker too, but applies no migrations.
2. **Confirm it is up** before looking at anything else:
   ```bash
   curl -s http://localhost:3000/internal/health    # {"status":"ok"}
   curl -s http://localhost:3000/internal/ready     # {"status":"ok"} once the database answers
   ```
   `/v1/me` answers 401 until you sign in; that is correct.
3. **Sign in.** There is no seeded sign-in. Create a local account at `http://localhost:3000/auth/sign-up` (username and password; no email is sent) with test values, and reuse it for the session. Never use a real password.
4. **Exercise the change** in the browser: the route you changed, in both themes (Dark and Light) when it is UI, with the keyboard as well as the pointer. Read the browser console and the server log for errors.
5. **What needs more than the web app:**
   - An analysis that really runs (decode → separate → notes → finalize) needs the workers: `pnpm dev:all` instead of `pnpm dev:web`. The ML worker loads model weights and uses the GPU; ask before starting it on a machine that also serves production.
   - One component in isolation: Storybook, `pnpm --filter @splitune/web storybook` at `http://localhost:6006`.
   - A scripted browser check: `pnpm --filter @splitune/web e2e:smoke` (it builds and serves the app itself on port 3000, so stop `pnpm dev:web` first).
6. **Stop what you started** (the dev server by its task or process id) and leave the compose containers running. Ports 3000 and 6006 are shared by every worktree: one running app or browser test run at a time.

Report what you opened, what you saw (status codes, a screenshot for UI), and anything you could not check here (a real device, audio by ear, a pedal).
