"""`sections` stage (legacy island, GPU slot): decoded mixture + beats.json → sections.json.

allin1 (`harmonix-all`, through all-in-one-infer) analyses the decoded mixture, split by its own
htdemucs (owner decision, s41a: the input it was trained on, and it works in Lite and without
stems). Its segments get `SectionLabel`s and boundaries on the downbeats of beats.json (`snap`).
Params come from `services/ml/config/sections.personal.yaml`, overridable per request; with the
beat grid's hash they make the cache key. Missing weights or island, or a worker without CUDA
(the Mac), fail for good, and finalize then writes the music-core fallback (`failure_fallback`:
sections_novelty).
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from functools import cache
from pathlib import Path
from typing import Any, Literal

import numpy as np
import yaml
from pydantic import BaseModel, ConfigDict, Field
from splitune_ml_core import contracts
from splitune_ml_core.errors import StageError
from splitune_ml_core.keys import beat_grid_hash
from splitune_ml_core.paths import ML_ROOT
from splitune_ml_core.stage_api import StageDescription, StageJob, StageOutput

from . import allin1, snap

CONFIG_PATH = ML_ROOT / "config" / "sections.personal.yaml"

ANALYZER: allin1.Analyzer = allin1.Allin1()


class SectionsConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: int
    model: Literal[
        "harmonix-all",
        "harmonix-fold0",
        "harmonix-fold1",
        "harmonix-fold2",
        "harmonix-fold3",
        "harmonix-fold4",
        "harmonix-fold5",
        "harmonix-fold6",
        "harmonix-fold7",
    ]
    demucs_overlap: float = Field(ge=0, lt=1)
    demucs_fp16: bool
    min_bars: int = Field(ge=1)
    confidence_window_s: float = Field(ge=0)


@cache
def load_config() -> SectionsConfig:
    return SectionsConfig.model_validate(yaml.safe_load(CONFIG_PATH.read_text(encoding="utf-8")))


def effective_params(params: dict[str, Any]) -> dict[str, Any]:
    base = load_config()
    merged = {**base.model_dump(), **params, "version": base.version}
    try:
        cfg = SectionsConfig.model_validate(merged)
    except ValueError as exc:
        raise StageError("invalid_params", retry=False) from exc
    return {k: v for k, v in cfg.model_dump().items() if k != "version"}


def read_beats(inputs: dict[str, str] | None) -> str:
    if not inputs or "beats" not in inputs:
        raise StageError("invalid_request", retry=False)
    return Path(inputs["beats"]).read_text(encoding="utf-8")


def describe(params: dict[str, Any], inputs: dict[str, str] | None = None) -> StageDescription:
    effective = effective_params(params)
    beats = read_beats(inputs)
    return StageDescription(
        model_refs=[allin1.model_ref(str(effective["model"]))],
        # The boundaries snap to this beat grid, so the key follows it.
        params={**effective, "beats": beat_grid_hash(contracts.Beats.model_validate_json(beats))},
    )


def boundary_confidence(analysis: allin1.Analysis, window_s: float) -> Callable[[float], float]:
    """Highest boundary activation within ±window_s of a time (0 outside the activation)."""

    def at(t: float) -> float:
        lo = max(0, int(np.floor((t - window_s) * analysis.fps)))
        hi = min(analysis.boundary.size, int(np.ceil((t + window_s) * analysis.fps)) + 1)
        return float(analysis.boundary[lo:hi].max()) if hi > lo else 0.0

    return at


def build(
    job: StageJob,
    analysis: allin1.Analysis,
    beats: contracts.Beats,
    refs: list[contracts.ModelRef],
) -> contracts.Sections:
    assert job.duration_s is not None
    params = job.params
    # The beats stage flags the downbeats it infers (pickups, no downbeat found), so these are the
    # bar starts of music-core's beat grid, which the fallback sections and the web's bars use.
    downbeats = [b.t for b in beats.beats if b.is_downbeat]
    if not downbeats:
        raise StageError("downbeats_missing", retry=False)
    segments = snap.build(
        analysis.segments,
        downbeats,
        float(job.duration_s),
        min_bars=int(params["min_bars"]),
        confidence=boundary_confidence(analysis, float(params["confidence_window_s"])),
    )
    if not segments:
        raise StageError("sections_not_found", retry=False)
    return contracts.Sections.model_validate(
        {
            "schema_version": contracts.SCHEMA_VERSION,
            "artefact": "sections",
            "artefact_version": job.artefact_version,
            "analysis_id": job.analysis_id,
            "user_id": job.user_id,
            "audio_hash": job.audio_hash,
            "sample_rate": beats.sample_rate,
            "duration_s": job.duration_s,
            "models": [r.model_dump(mode="json") for r in refs],
            "params": params,
            "created_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "segments": segments,
        }
    )


def run(job: StageJob) -> StageOutput:
    if job.decoded_path is None or job.audio_hash is None or job.duration_s is None:
        raise StageError("decoded_audio_missing", retry=False)
    beats = contracts.Beats.model_validate_json(read_beats(job.inputs))
    refs = [allin1.model_ref(str(job.params["model"]))]
    analysis = ANALYZER.analyze(Path(job.decoded_path), Path(job.workdir), job.params)
    document = build(job, analysis, beats, refs)
    out = Path(job.workdir) / "sections.json"
    out.write_text(contracts.dump_json(document), encoding="utf-8")
    return StageOutput(
        status="done",
        files={"sections": str(out)},
        model_refs=refs,
        metrics={"gpu_s": analysis.seconds, "audio_s": float(job.duration_s)},
    )
