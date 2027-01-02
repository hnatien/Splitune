---
title: Model licence register and release gates
---

# Model licence register and release gates

Copyright and licensing are out of scope in personal mode (`25-personal-mode.md`). The register is a **provenance and reproducibility record** (which model, which weights hash, trained on what), not a gate: every tier is allowed. Gating and compliance checks belong to a commercial version (`25` §8) and are not built.

## Record format
One YAML file per model (`compliance/register/models/<id>.yaml`) or dataset (`compliance/register/datasets/<id>.yaml`), whose first line is a comment naming this doc. Copy a neighbouring record.
- **Validated model fields:** those of the pydantic `ModelRecord` in `services/ml/packages/splitune_ml_core/src/splitune_ml_core/register.py`. An invalid record fails its stage.
- **Model fields nothing validates,** but every record has: `training_data[]` (`name`, `licence`, `commercial_ok`), `tier_reason`, `profiles`, `notes`, `reviewer`, `reviewed`.
- **Multi-file models** list every file; `weights.sha256` is the sha256 of the sorted `<file>:<sha256>` lines (`aggregate_sha256`).
- **Tier:** green = permissive code, weights and training data; amber = weights licence unstated or non-commercial data in the training mix; red = non-commercial weights or training data.
- **Datasets** use `kind: dataset`, `licence`, `use: [eval_only | training_ok]`; a test checks these values.
- `used_in` also feeds the model list in Settings → About (`apps/web/vite.base.ts`); a model used only in `eval` is left out.

## Enforcement
1. **Stages bind to register ids.** A stage reads its model's version, tier and weights hashes from the record (weights under `ML_MODELS_DIR`, fetched by `scripts/fetch_models.py`). It refuses to load weights whose sha256 differs, or a model with no record.
   **Gap:** Beat This!, which runs on every song, has no record. `stage_beats/model.py` holds its version, tier and sha256 (still checked), its weights go to the torch hub cache, and Settings → About does not list it.
2. **Runtime stamping:** each artefact's `models[]` carries `register_tier` (`05-analysis-schema.md`), so a later licence change can find the affected artefacts.
3. **Re-tiering** (if this ever goes public): change the record's tier, swap the stage to its fallback by config, list affected artefacts by `models[].model_id` + `register_tier`, offer re-analysis; never delete user edits.
4. **`eval_only` does not restrict training in personal mode:** datasets may be used for evaluation and fine-tuning (`25` §3), and nothing enforces the mark.
   **Gap:** the records of MAESTRO and MUSDB18-HQ say `eval_only`, although `services/ml/eval/p2p_finetune.py` trained `transkun-v2-pop` on both.
