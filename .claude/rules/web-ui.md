---
paths:
  - "apps/web/**"
  - "packages/ui-tokens/**"
---

# Web UI (apps/web, packages/ui-tokens)

- Design system: the black-and-white system of `docs/specs/26-design-system.md` (no accent colour; pills, hairlines, Figtree at 400/500) in both themes, Dark and Light. The `--plate-*` colours (26 §4.8) are the grounds a public page stages the product on, never a button, state or text colour. Use semantic tokens from `@splitune/ui-tokens` and components from `apps/web/app/ui`; `node scripts/check-ui-tokens.mjs` (part of `pnpm lint`) fails raw colours, ad-hoc sizes and extra weights.
- User-facing strings come from the message catalogue (`apps/web/messages/en.json`, doc 27). Add a key inside its area's existing group, never at the end.
- Every UI change gets stories for each of its states in both themes. Check it once, when the change is done, not after every edit (the Stop hook already lints), with the Small, Medium or Large tier of AGENTS.md "Check your work".
  - `test:stories` runs Chromium with axe: about 5 s for one story file, a few minutes for all of them. `-t "<story name>"` narrows a file to one story.
  - `shots <story id | story file | folder>`: phone and desktop × Light and Dark by default; `--viewports phone,tablet,desktop`, `--themes light,dark,stage`, `--full`. Story ids are the Storybook ids (`base-button--outline`); a part of one picks every id containing it. After an edit it rebuilds Storybook first (about 10 s), then about 1 s per story. Name what you changed: with no argument it takes the stories beside every file git shows changed, which in a shared checkout is other work too, and it stops past 40 stories.
  On Windows WebKit runs in the Playwright Linux image, so Docker must be running. A run can fail when Vite optimises a dependency late (fresh worktree): rerun once.
- Accessibility (WCAG 2.2 AA): never show confidence by colour alone; every practice action works from the keyboard and a pedal.
- Browsers (doc 24): feature-detect, never read the user agent (only the in-app-browser banner may). No cross-origin isolation: it breaks the YouTube embed in Safari and Firefox.
- Practice-route JS budget: 360 KB gzip. After `pnpm --filter @splitune/web build`, run `pnpm --filter @splitune/web budget --enforce`. Raising it needs the owner.
- `typecheck` and `test` run `generate` first (Paraglide messages and `routeTree.gen.ts`, both gitignored); in a fresh worktree run `pnpm --filter @splitune/web generate` once.
- Ports are fixed (Vite and e2e 3000, Storybook 6006, visual 6106/3334, shots 6116): run one browser test run at a time across sessions.
- A package script that needs an environment variable sets it through `node scripts/with-env.mjs NAME=value <command>` (see `e2e:smoke`): pnpm runs scripts in cmd.exe on Windows, where `NAME=value command` fails.
