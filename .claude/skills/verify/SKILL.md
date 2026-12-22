---
name: verify
description: Launch Splitune locally and check a change in the running app (web UI, API route, analysis pipeline) rather than only in tests. Use when asked to run, start or screenshot the app, or to confirm that a change works end to end.
---

# Check a change in the running app

If a story can show the change (look, copy, a component's states), use the UI tier in `.claude/rules/web-ui.md` instead. Start the app for data from the API, routes and loaders, sign-in, or a flow across screens.

1. **Start** with `pnpm dev:web` (Docker must be running; ready in 10–30 s). `pnpm dev` applies no migrations.
2. **Confirm it is up:** `curl -s http://localhost:3000/internal/health` and `/internal/ready` both answer `{"status":"ok"}`. `/v1/me` answers 401 until you sign in.
3. **Sign in.** There is no seeded sign-in: create an account with test values at `/auth/sign-up` (no email is sent).
4. **Exercise the change** in the browser. For UI, use both themes and the keyboard as well as the pointer. Read the browser console and the server log.
5. **Stop the dev server you started;** leave the compose containers running.

When the web app is not enough:
- A real analysis (decode → separate → notes → finalize) needs `pnpm dev:all`. It loads weights and uses the GPU: ask before starting it on a machine that also serves production.
- One component: `pnpm --filter @splitune/web storybook` (port 6006).
- A scripted check: `pnpm --filter @splitune/web e2e:smoke` serves the built app itself on port 3100, beside `pnpm dev:web`.

Report what you opened, what you saw (status codes, a screenshot for UI), and what you could not check here (a real device, audio by ear, a pedal).
