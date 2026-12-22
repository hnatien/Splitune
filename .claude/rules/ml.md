---
paths:
  - "services/ml/**"
---

# ML service (services/ml, a uv workspace)

- Run from `services/ml`, always with `--no-sync` (a sync can replace the torch build the workers use):
  `uv run --no-sync ruff check && uv run --no-sync ruff format --check && uv run --no-sync pyright && uv run --no-sync pytest`
- pytest leaves out tests marked `models` (real weights). Run `uv run --no-sync pytest -m models` only on a worker machine.
- Never download weights yourself; ask the owner.
- Heavy model dependencies live in separate uv projects under `islands/` (torch, onnx-cpu, legacy). After changing one: `uv lock --check --project islands/<name>`.
- After changing `stage_separation`, `config/separation.personal.yaml`, the audio-separator or torch pins, or weights, run `pnpm eval:regression` (`--smoke` is the CPU check).
- Separation experiments: candidates are in `eval/separation.eval.yaml` (the owner fetches their weights with `scripts/fetch_models.py --eval`); usage is in the docstrings of `eval/sep_matrix.py` and `eval/sep_improve.py`.
