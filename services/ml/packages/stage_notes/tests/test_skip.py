"""`notes.<instrument>` in a song-level analysis (29 §3.4): a stage with nothing to transcribe
ends `skipped` before any model is looked up, so these tests need no weights."""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

import pytest
from splitune_ml_core import contracts
from splitune_ml_core.stage_api import StageJob
from stage_notes import bass, drums, guitar, piano, stage, vocals

AUDIO_HASH = "ab" * 32
HEADER: dict[str, Any] = {
    "schema_version": contracts.SCHEMA_VERSION,
    "artefact_version": 1,
    "analysis_id": str(uuid.uuid4()),
    "user_id": "u1",
    "audio_hash": AUDIO_HASH,
    "sample_rate": 44100,
    "duration_s": 4.0,
    "models": [],
    "params": {},
    "created_at": "2026-11-29T00:00:00Z",
}
PARTS = ("bass", "drums", "guitar", "piano", "vocals", "other")


def separation(
    absent: tuple[str, ...] | None = (), solo: str | None = None, part_level: bool = False
) -> contracts.Separation:
    """A song's raw stems, the `absent` parts empty (None: from before `separate` recorded it).
    `solo`: the recording is this part alone. `part_level`: a guitar learner's target and extras,
    as analyses made before song-level ones had them."""
    document: dict[str, Any] = {
        **HEADER,
        "artefact": "separation",
        **(
            {"target": "guitar", "mix_minus": "subtract"}
            if part_level
            else {"scope": "song", "mix_minus": "none"}
        ),
        "provider": "bs_roformer:BS-Roformer-SW",
        "device": "cpu",
        "stems": [
            {
                "name": name,
                "instrument": name,
                "role": "part" if not part_level else "target" if name == "guitar" else "extra",
                "file": f"{'a1' * 8}/{name}.flac",
                "sha256": "cd" * 32,
                "frames": 176400,
                **({} if absent is None else {"empty": name in absent}),
            }
            for name in (PARTS if solo is None else (solo,))
        ],
        "failed_attempts": [],
    }
    if solo is not None:
        document["solo_bypass"] = {"rhythm_db": -31.0, "applied": True, "instrument": solo}
    return contracts.Separation.model_validate(document)


@pytest.mark.parametrize(
    ("document", "instrument", "params", "expected"),
    [
        # Separation failed: only the required stage (the default) transcribes the mixture.
        (None, "guitar", {}, None),
        (None, "guitar", {"required": True}, None),
        (None, "bass", {"required": False}, "stems_unavailable"),
        # A part `separate` found empty isn't in the song.
        (separation(("piano",)), "piano", {"required": False}, "part_absent"),
        (separation(("piano",)), "piano", {"required": True}, "part_absent"),
        (separation(("piano",)), "bass", {"required": False}, None),
        # Not recorded: nothing is known, and the raw stem is transcribed.
        (separation(None), "piano", {"required": False}, None),
        # A solo piano song: its notes come from the mixture; it has no other part.
        (separation(solo="piano"), "piano", {}, None),
        (separation(solo="piano"), "bass", {}, "part_absent"),
        # A part-level run never skips.
        (separation(part_level=True), "bass", {"required": False}, None),
    ],
)
def test_a_stage_with_nothing_to_transcribe_says_why(
    document: contracts.Separation | None,
    instrument: str,
    params: dict[str, Any],
    expected: str | None,
) -> None:
    assert stage.skip_reason(document, instrument, params) == expected


def test_the_solo_bypass_of_a_song_level_run_names_its_instrument() -> None:
    assert stage.solo(separation(solo="piano"), "piano")
    assert not stage.solo(separation(solo="piano"), "guitar")
    assert not stage.solo(separation(), "piano")
    assert stage.source_stem(separation(), "vocals") is not None  # a `part` is a source


def inputs_in(tmp: Path, separated: bool) -> dict[str, str]:
    """Downloaded inputs of a notes stage: only "other" plays, or no separation succeeded."""
    if not separated:
        return {}
    path = tmp / "separation.json"
    absent = tuple(name for name in PARTS if name != "other")
    path.write_text(contracts.dump_json(separation(absent)), encoding="utf-8")
    return {"separation": str(path)}


@pytest.mark.parametrize(
    ("module", "instrument"),
    [(guitar, "guitar"), (bass, "bass"), (piano, "piano"), (vocals, "vocals"), (drums, "drums")],
)
@pytest.mark.parametrize(
    ("separated", "reason"), [(True, "part_absent"), (False, "stems_unavailable")]
)
def test_every_notes_stage_skips_without_a_model_or_an_artefact(
    tmp_path: Path, module: Any, instrument: str, separated: bool, reason: str
) -> None:
    inputs = inputs_in(tmp_path, separated)
    description = module.describe({"required": False}, inputs)
    assert description.model_refs == []
    assert description.params == {"instrument": instrument, "skip": reason}
    out = module.run(
        StageJob(
            stage=f"notes.{instrument}",
            analysis_id=str(uuid.uuid4()),
            user_id="u1",
            artefact_version=1,
            params=description.params,
            inputs=inputs,
            workdir=str(tmp_path),
            cache_dir=str(tmp_path / "cache"),
            audio_hash=AUDIO_HASH,
            duration_s=4.0,
            decoded_path=str(tmp_path / "decoded.flac"),  # never opened
        )
    )
    assert (out.status, out.fallback_reason) == ("skipped", reason)
    assert (out.files, out.blobs, out.model_refs) == ({}, {}, [])
    assert json.loads(out.model_dump_json())["status"] == "skipped"  # travels the island RPC
