---
paths:
  - "apps/web/**"
  - "packages/ui-tokens/**"
---

# Web UI

- Follow `docs/specs/26-design-system.md` in both themes, Dark and Light. Use semantic tokens from `@splitune/ui-tokens` and components from `apps/web/app/ui`; `pnpm lint` fails raw colours, extra weights and one-off motion everywhere, but ad-hoc sizes, radii and shadows only in `app/ui` (28 §3: `--path` checks another folder). The `--plate-*` colours (26 §4.8) are only grounds for the product on public pages.
- User-facing strings live in `apps/web/messages/en.json` (doc 27). Add a key inside its area's group, never at the end.
- Stories (28 §2): one per state, in Dark, the default. One Light story per file, of its main state. Another theme or viewport gets its own story only when its `play` asserts something that differs there, or a visual baseline uses it.
- Accessibility (WCAG 2.2 AA): never show confidence by colour alone; every practice action works from the keyboard and a pedal.
- Browsers (doc 24): feature-detect. Only the in-app-browser banner and telemetry read the user agent. No cross-origin isolation: nothing needs it, and a test asserts that no COOP or COEP is sent (24 §5).
- Practice-route JS budget: 360 KB gzip (`pnpm --filter @splitune/web build`, then `budget --enforce`). Raising it needs the owner.
- A package script that needs an environment variable sets it through `node scripts/with-env.mjs NAME=value <command>`: pnpm runs scripts in cmd.exe on Windows.

## Checks for a UI-only change
UI-only means components, styles, stories, copy, tokens and their docs. It does not need `pnpm check`. A change that also touches `apps/web/app/server`, another package (except `packages/ui-tokens`), a dependency or a config file is not UI-only: run `pnpm check` too.

**After a fix** (about a minute). Nothing else, whatever the size of the fix:
```bash
pnpm --filter @splitune/web test:stories <story file> -t "<story name>"
pnpm --filter @splitune/web shots <story id>     # --viewports phone,tablet,desktop when the layout changed
```
Open the PNGs and say what you saw. When props, types or logic changed, also run `pnpm --filter @splitune/web typecheck`; when logic changed, its unit test file too.

**Once, before the work is committed or pushed** (one run covers every fix since the last):
```bash
pnpm lint
pnpm --filter @splitune/web typecheck
pnpm --filter @splitune/web test             # unit: copy keys, view models
pnpm --filter @splitune/web test:stories <story files of the screens you touched>
pnpm --filter @splitune/ui-tokens test       # only when the tokens changed
```
When `app/ui`, `app/styles.css` or the tokens changed, run every story instead (`test:stories` with no file, about 2 min): they can break a screen you did not look at. Otherwise CI runs the rest on push.

**Only when it applies:**
- A changed story has a baseline (`apps/web/e2e/visual/*.spec.ts`), or `app/styles.css`, `app/ui` or the tokens changed: `pnpm --filter @splitune/web e2e:visual --project=chromium -g "<name>"` (Docker). For an intended change, `e2e:visual:update`, look at the new PNGs and commit them with the code.
- A route, loader or form flow changed: `pnpm --filter @splitune/web build`, then `e2e:smoke`.

CI runs the rest. On every push: lint, typecheck and unit tests, every story and the whole visual matrix in Chromium, build budgets, the CSS floor, smoke and Lighthouse. Nightly: WebKit stories and visuals, the full `e2e` matrix and `perf`.

- Always name what `shots` should render; with no argument it takes the stories beside every changed file.
- Every test runs beside a dev server on 3000: never stop it to test. Test ports are fixed (e2e, `perf` and Lighthouse 3100, Storybook 6006, stories 23315, visual 6106/3334, shots 6116), so one browser test run at a time.
- A story run can fail when Vite optimises a dependency late (fresh checkout): rerun once.
