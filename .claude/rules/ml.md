---
paths:
  - "services/ml/**"
---

# ML service (services/ml, a uv workspace)

- Run from `services/ml`, always with `--no-sync` (the workers run from this `.venv`, and a sync can replace its torch build):
  `uv run --no-sync ruff check && uv run --no-sync ruff format --check && uv run --no-sync pyright && uv run --no-sync pytest`
- One file: `uv run --no-sync ruff check <file>`, `uv run --no-sync pyright <file>`, `uv run --no-sync pytest packages/stage_notes/tests/test_bends.py -q` (or `-k <name>`).
- Tests marked `models` load real model weights. pytest leaves them out by default (`pyproject.toml`, `addopts`). Run `uv run --no-sync pytest -m models` only on a worker machine, and never download weights yourself (the owner does).
- Heavy model dependencies live in separate uv projects under `islands/` (torch, onnx-cpu, legacy), each with its own lock. After changing one: `uv lock --check --project islands/<name>` (CI runs it).
- `splitune_ml_core/queue.py` implements the same queue protocol as `packages/db/src/jobs/` (SQL in `packages/db/README.md`). Change both sides together.
- Contracts in `splitune_ml_core/contracts/_generated.py` are generated from Zod: edit `packages/contracts/src`, then `pnpm contracts:gen`.
- After changing `stage_separation`, `config/separation.personal.yaml`, the audio-separator or torch pins, or weights, run `pnpm eval:regression` (`--smoke` is the CPU check).
- Separation experiments (step 29): `uv run --no-sync python scripts/fetch_models.py --eval` fetches the eval-only candidates of `eval/separation.eval.yaml`; `eval/sep_matrix.py run` scores a model per condition (`combine` builds ensembles from `--keep-outputs` stems); `eval/sep_improve.py <phase>` writes the reports.
