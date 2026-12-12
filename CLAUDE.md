@AGENTS.md

<!-- Maintainers: AGENTS.md is the one copy of the project instructions; this file only imports it,
     so the two can no longer drift. Area rules load on demand from .claude/rules/ (web UI, ML,
     contracts and database); procedures are skills in .claude/skills/. Keep this file to
     Claude-Code-only lines. -->

## Claude Code
- Area rules load by path from `.claude/rules/`; `/new-worktree`, `/finish-step` and `/verify` are project skills.
- Hooks format each edited file, block edits to generated files and run `pnpm check fast` (lint) before a turn ends with a changed tree.
