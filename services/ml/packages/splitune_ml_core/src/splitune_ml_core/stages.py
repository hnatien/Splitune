"""Stage registry: where each job kind runs and what it reads and writes (06 §0, §2)."""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal, cast

import yaml

from .paths import CONTRACT_SCHEMA_DIR, ML_ROOT

Island = Literal["torch", "onnx-cpu", "legacy"]
Slot = Literal["gpu", "cpu"]


@dataclass(frozen=True)
class StageSpec:
    name: str
    module: str  # stage module imported inside the island
    island: Island
    slot: Slot
    timeout_s: float  # wall time of one `run` call
    outputs: dict[str, str]  # output name -> artefact kind
    primary: str  # output reported in stage.completed
    downloads: tuple[str, ...] = ()  # inputs fetched to local disk before `run`
    # Fetched when the request names them and an artefact row records the object, i.e. the
    # upstream stage succeeded (no separation when stems_unavailable).
    optional_downloads: tuple[str, ...] = ()
    # Resolves the decoded FLAC (and audio_hash) from the `probe` input, re-decoding `source`
    # when the local cache no longer has it.
    needs_audio: bool = False
    # False: a cached `fallback` result is recomputed instead of reused (the failure that caused
    # it, e.g. an MPS out-of-memory, may be gone by now).
    reuse_fallback: bool = True
    # What the analysis does when this stage fails for good (06 §6), sent as `stage.failed`'s
    # `fallback`. None = critical: nothing downstream can make up for it.
    failure_fallback: str | None = None
    # Outputs are raw objects under the user's raw/ prefix (no artefact rows, no stage cache):
    # url_import's downloaded audio and video.
    raw_outputs: bool = False
    # Raise it when the stage's code changes what it writes for the same models and params: it is
    # part of the cache key, so results of the old code are not reused.
    revision: int = 1
    # GPU stages that need little of the card: they run in a slot of their own beside the heavy
    # ones (Settings.light_slots).
    light: bool = False


STAGES: dict[str, StageSpec] = {
    "url_import": StageSpec(
        name="url_import",
        module="stage_url_import.stage",
        island="onnx-cpu",
        slot="cpu",
        timeout_s=300,  # 06 §0
        outputs={"source": "source", "video": "video"},  # video only when requested
        primary="source",
        raw_outputs=True,
    ),
    "decode": StageSpec(
        name="decode",
        module="stage_decode.stage",
        island="onnx-cpu",
        slot="cpu",
        timeout_s=180,  # download + ffprobe + 120 s decode budget + FLAC encode
        outputs={"probe": "probe"},
        primary="probe",
        downloads=("source",),
    ),
    "beats": StageSpec(
        name="beats",
        module="stage_beats.stage",
        island="torch",
        slot="gpu",
        timeout_s=120,  # 60 s budget (06 §2) + cold model load
        outputs={"beats": "beats"},
        primary="beats",
        needs_audio=True,
        reuse_fallback=False,
        light=True,
    ),
    # Not planned since 2026-12-23 (`separate` asks the tagger itself, 06 §2); kept for jobs an
    # older API planned.
    "tag": StageSpec(
        name="tag",
        module="stage_tagger.stage",
        island="onnx-cpu",
        slot="cpu",
        timeout_s=120,  # 60 s budget (06 §2) + cold model load
        outputs={"tags": "tags"},
        primary="tags",
        needs_audio=True,
        reuse_fallback=False,
        failure_fallback="tagger_unavailable",
    ),
    "separate": StageSpec(
        name="separate",
        module="stage_separation.separate",
        island="torch",
        slot="gpu",
        timeout_s=1500,  # 600 s per model (06 §2) for up to two chain entries + model loads
        outputs={"separation": "separation"},
        primary="separation",
        needs_audio=True,
        reuse_fallback=False,
        failure_fallback="stems_unavailable",
    ),
    "stem_post": StageSpec(
        name="stem_post",
        module="stage_separation.stem_post",
        island="onnx-cpu",
        slot="cpu",
        timeout_s=300,  # 180 s budget (06 §2) + encodes of up to ~6 stems
        outputs={"stems": "stems", "presence": "presence"},
        primary="stems",
        downloads=("separation",),
        needs_audio=True,
        failure_fallback="stems_unavailable",
        revision=2,  # every stem of a fallback separation model is rough
    ),
    "chords": StageSpec(
        name="chords",
        module="stage_chords.stage",
        island="torch",
        slot="gpu",
        timeout_s=300,  # 120 s budget (06 §2) for up to two inputs + key + cold model loads
        outputs={"chords": "chords"},
        primary="chords",
        downloads=("beats",),
        optional_downloads=("separation",),
        needs_audio=True,
        light=True,
        failure_fallback="chords_unavailable",
    ),
    # Not planned until the app shows sections (step s41b).
    # allin1 on the decoded mixture (its own htdemucs split); boundaries snap to beats.json. CUDA
    # only: on a worker without it (the Mac) the stage fails at once and finalize's fallback runs.
    "sections": StageSpec(
        name="sections",
        module="stage_sections.stage",
        island="legacy",
        slot="gpu",
        timeout_s=360,  # 300 s budget (06 §2) + model load
        outputs={"sections": "sections"},
        primary="sections",
        downloads=("beats",),
        needs_audio=True,
        failure_fallback="sections_novelty",  # finalize writes the music-core parts instead
    ),
}

NOTES_CONFIG = ML_ROOT / "config" / "notes.personal.yaml"
# The transcriber chosen per instrument decides where its notes stage runs.
TRANSCRIBER_ISLANDS: dict[str, tuple[Island, Slot]] = {
    "basic_pitch": ("onnx-cpu", "cpu"),
    "guitab": ("onnx-cpu", "cpu"),
    "yourmt3": ("torch", "gpu"),
    "kong": ("torch", "gpu"),
    "guitab_fl": ("torch", "gpu"),
    "transkun": ("torch", "gpu"),
    "transkun_pop": ("torch", "gpu"),
    "adtof": ("torch", "gpu"),
    "sung": ("torch", "gpu"),
}
# The large sequence models; the CRNNs (guitar, drums) and the pitch curve (vocals) are small.
HEAVY_TRANSCRIBERS = {"transkun", "transkun_pop", "yourmt3", "kong"}


def notes_config(instrument: str) -> dict[str, Any]:
    raw = os.environ.get("ML_NOTES_CONFIG")
    path = Path(raw).expanduser() if raw else NOTES_CONFIG
    config = cast(dict[str, Any], yaml.safe_load(path.read_text(encoding="utf-8")))
    return cast(dict[str, Any], config["instruments"][instrument])


def notes_placement(instrument: str) -> tuple[Island, Slot]:
    spec = notes_config(instrument)
    placement = TRANSCRIBER_ISLANDS[str(spec["transcriber"])]
    # The stage runs in one island, so a mixture or solo transcriber must live in the same one.
    for source in ("mixture", "solo"):
        other = cast(dict[str, Any] | None, spec.get(source))
        if other and TRANSCRIBER_ISLANDS[str(other["transcriber"])] != placement:
            raise ValueError(f"notes.{instrument}: {source} transcriber runs in another island")
    return placement


def notes_spec(instrument: str, reads: tuple[str, ...]) -> StageSpec:
    island, slot = notes_placement(instrument)
    return StageSpec(
        name=f"notes.{instrument}",
        module=f"stage_notes.{instrument}",
        island=island,
        slot=slot,
        # 180 s budget (06 §2) + cold model load; a 20-minute song read by YourMT3 takes longer.
        timeout_s=480,
        outputs={"notes": f"notes.{instrument}"},
        primary="notes",
        optional_downloads=reads,
        needs_audio=True,
        failure_fallback="notes_unavailable",
        light=slot == "gpu"
        and str(notes_config(instrument)["transcriber"]) not in HEAVY_TRANSCRIBERS,
    )


# The notes stages and what each reads, generated from the instrument profiles in
# packages/contracts (src/instruments.ts), which the API plans from.
NOTES_STAGES = CONTRACT_SCHEMA_DIR / "notes-stages.json"


def notes_stages() -> dict[str, tuple[str, ...]]:
    manifest = cast(dict[str, Any], json.loads(NOTES_STAGES.read_text(encoding="utf-8")))
    return {instrument: tuple(spec["reads"]) for instrument, spec in manifest.items()}


for _instrument, _reads in notes_stages().items():
    STAGES[f"notes.{_instrument}"] = notes_spec(_instrument, _reads)

DESCRIBE_TIMEOUT_S = 600.0  # first describe may download model weights


def kinds_for(slot: Slot, light: bool | None = None) -> list[str]:
    """The kinds a slot claims; `light` keeps only the light (True) or the heavy (False) ones."""
    return sorted(
        name
        for name, spec in STAGES.items()
        if spec.slot == slot and (light is None or spec.light == light)
    )
