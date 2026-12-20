---
title: Model licence register and release gates
---

# Model licence register and release gates

Personal mode (`25-personal-mode.md`): copyright and licensing are out of scope. The register is a **provenance and reproducibility record** (which model, which weights hash, trained on what), not a gate. The active profile is `personal` and allows every tier. Tier gating, counsel sign-off, dependency-licence allow-lists, banned-package rules, ML-BOM and copyleft-obligation tracking are the dormant commercial profile (`25` §8); `pnpm compliance:check` does not exist.

## Record format
One YAML file per model or dataset: `compliance/register/models/<id>.yaml`, `compliance/register/datasets/<id>.yaml` (first line a comment naming this doc). The model schema is the pydantic `ModelRecord` in `services/ml/packages/splitune_ml_core/src/splitune_ml_core/register.py`; copy a neighbouring record.

Model fields: `id` (`[a-z0-9-]`), `kind: model`, `name`, `version`, `repo_url`, `code_spdx`, `weights` (`licence`, `url`, `sha256`, `files[]` of `name`/`sha256`/`bytes`/optional `url`), `training_data[]` (`name`, `licence`, `commercial_ok`), `eval[]` (`dataset`, `metric`, `value`, `date`, `source`), `tier` (green | amber | red), `tier_reason`, `used_in` (stage ids), `profiles`, `notes`, `reviewer`, `reviewed`.
- A multi-file model lists every file; `weights.sha256` is the sha256 of the sorted `<file>:<sha256>` lines (`aggregate_sha256`).
- Tier: green = permissive code, weights and training data; amber = weights licence unstated or non-commercial data in the training mix; red = non-commercial weights or training data. Datasets use `kind: dataset`, `licence`, `use: [eval_only | training_ok]`.

## Enforcement
1. **Stages bind to register ids.** A stage reads its model's version, tier and weights hashes from the record (`register.py`, weights under `ML_MODELS_DIR` via `scripts/fetch_models.py`) and refuses to load weights whose sha256 differs. A model with no record does not load.
2. **Runtime stamping:** each artefact's `models[]` carries `register_tier` (`05-analysis-schema.md`), so a later licence change can find the affected artefacts.
3. **Re-tiering** (if this ever goes public): change the record's tier, swap the stage to its fallback by config, list affected artefacts by `models[].model_id` + `register_tier`, offer re-analysis; never delete user edits.
4. A dataset marked `eval_only` must not appear in a training config (`services/ml/train/`).
