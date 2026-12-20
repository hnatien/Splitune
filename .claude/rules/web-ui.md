---
paths:
  - "apps/web/**"
  - "packages/ui-tokens/**"
---

# Web UI (apps/web, packages/ui-tokens)

- Design system: the black-and-white system of `docs/specs/26-design-system.md` (no accent colour; pills, hairlines, Figtree at 400/500) in both themes, Dark and Light. The `--plate-*` colours (26 §4.8) are the grounds a public page stages the product on, never a button, state or text colour. Use semantic tokens from `@splitune/ui-tokens` and components from `apps/web/app/ui`; `node scripts/check-ui-tokens.mjs` (part of `pnpm lint`) fails raw colours, ad-hoc sizes and extra weights.
- User-facing strings come from the message catalogue (`apps/web/messages/en.json`, doc 27). Add a key inside its area's existing group, never at the end.
- Every UI change gets stories for each of its states in both themes. Check it once, when the change is done, not after every edit (the Stop hook already lints):
  1. `pnpm --filter @splitune/web test:stories <changed story files> [-t <name>]`: Chromium with axe, about 15 s a folder.
  2. `pnpm --filter @splitune/web shots [<path or story id>]`: with no argument, the stories beside the files git shows changed; `--viewports phone,tablet,desktop`, `--themes light,dark,stage`, `--full`. Read a few of the PNGs (or the `index.html` it prints) and say what you saw.
  WebKit (`--webkit`, or `--project=storybook-webkit` alone), every story file, `e2e:visual` and `e2e` are slow: they belong to `/finish-step` and CI. On Windows WebKit runs in the Playwright Linux image, so Docker must be running. A run can fail when Vite optimises a dependency late (fresh worktree): rerun once.
- Accessibility (WCAG 2.2 AA): never show confidence by colour alone; every practice action works from the keyboard and a pedal.
- Browsers (doc 24): feature-detect, never read the user agent (only the in-app-browser banner may). No cross-origin isolation: it breaks the YouTube embed in Safari and Firefox.
- Practice-route JS budget: 320 KB gzip. After `pnpm --filter @splitune/web build`, run `pnpm --filter @splitune/web budget --enforce`. Raising it needs the owner.
- `typecheck` and `test` run `generate` first (Paraglide messages and `routeTree.gen.ts`, both gitignored); in a fresh worktree run `pnpm --filter @splitune/web generate` once.
- Ports are fixed (Vite and e2e 3000, Storybook 6006, visual 6106/3334, shots 6116): run one browser test run at a time across sessions.
- A package script that needs an environment variable sets it through `node scripts/with-env.mjs NAME=value <command>` (see `e2e:smoke`): pnpm runs scripts in cmd.exe on Windows, where `NAME=value command` fails.
