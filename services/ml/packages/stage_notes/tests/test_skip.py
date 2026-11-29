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


def separation(scope: str | None, solo: str | None = None) -> contracts.Separation:
    """Six raw stems: the parts of a song-level run, or a guitar learner's target and extras."""
    stems = [
        {
            "name": name,
            "instrument": name,
            "role": "part" if scope == "song" else "target" if name == "guitar" else "extra",
            "file": f"{'a1' * 8}/{name}.flac",
            "sha256": "cd" * 32,
            "frames": 176400,
        }
        for name in PARTS
    ]
    document: dict[str, Any] = {
        **HEADER,
        "artefact": "separation",
        **(
            {"scope": "song", "mix_minus": "none"}
            if scope == "song"
            else {"target": "guitar", "mix_minus": "subtract"}
        ),
        "provider": "bs_roformer:BS-Roformer-SW",
        "device": "cpu",
        "stems": stems,
        "failed_attempts": [],
    }
    if solo is not None:
        document["solo_bypass"] = {"rhythm_db": -31.0, "applied": True, "instrument": solo}
    return contracts.Separation.model_validate(document)


def stems(present: tuple[str, ...]) -> contracts.Stems:
    return contracts.Stems.model_validate(
        {
            **HEADER,
            "artefact": "stems",
            "alignment_offset_samples": 0,
            "mix_gain_db": 0.0,
            "stems": [
                {
                    "stem_id": name,
                    "kind": "isolated",
                    "instrument": name,
                    "provider": "bs_roformer:BS-Roformer-SW",
                    "loudness_lufs": -20.0,
                    "gain_to_unity_db": 6.0,
                    "energy_ratio_to_mix": 0.2,
                    "quality_hint": "good",
                    "empty": False,
                    "files": [
                        {
                            "codec": "aac",
                            "container": "mp4",
                            "path": f"stems/{name}.m4a",
                            "bitrate_kbps": 160,
                        }
                    ],
                }
                for name in present
            ],
        }
    )


BAND = ("bass", "drums", "guitar", "vocals", "other")  # no piano in this song


@pytest.mark.parametrize(
    ("document", "listed", "instrument", "params", "expected"),
    [
        # Separation failed: only the required stage (the default) transcribes the mixture.
        (None, None, "guitar", {}, None),
        (None, None, "guitar", {"required": True}, None),
        (None, None, "bass", {"required": False}, "stems_unavailable"),
        # A song-level run: the part stem_post left out of stems.json isn't in the song.
        (separation("song"), stems(BAND), "piano", {"required": False}, "part_absent"),
        (separation("song"), stems(BAND), "piano", {"required": True}, "part_absent"),
        (separation("song"), stems(BAND), "bass", {"required": False}, None),
        # Without stems.json (stem_post failed) nothing is known: the raw stem is transcribed.
        (separation("song"), None, "piano", {"required": False}, None),
        # A solo piano song: its notes come from the mixture, whatever the stems are.
        (separation("song", "piano"), stems(("guitar", "other")), "piano", {}, None),
        (separation("song", "piano"), stems(("guitar", "other")), "bass", {}, "part_absent"),
        # A part-level run never skips: its extras have no notes stage, its target is listed.
        (separation(None), stems(("guitar",)), "bass", {"required": False}, None),
    ],
)
def test_a_stage_with_nothing_to_transcribe_says_why(
    document: contracts.Separation | None,
    listed: contracts.Stems | None,
    instrument: str,
    params: dict[str, Any],
    expected: str | None,
) -> None:
    assert stage.skip_reason(document, listed, instrument, params) == expected


def test_the_solo_bypass_of_a_song_level_run_names_its_instrument() -> None:
    assert stage.solo(separation("song", "piano"), "piano")
    assert not stage.solo(separation("song", "piano"), "guitar")
    assert not stage.solo(separation("song"), "piano")
    assert stage.source_stem(separation("song"), "vocals") is not None  # a `part` is a source


def inputs_in(tmp: Path, listed: tuple[str, ...] | None) -> dict[str, str]:
    """Downloaded inputs of a notes stage after a song-level separation (None: none succeeded)."""
    if listed is None:
        return {}
    folder = tmp / "inputs"
    folder.mkdir()
    (folder / "separation").write_text(contracts.dump_json(separation("song")), encoding="utf-8")
    (folder / "stems").write_text(contracts.dump_json(stems(listed)), encoding="utf-8")
    return {"separation": str(folder / "separation"), "stems": str(folder / "stems")}


@pytest.mark.parametrize(
    ("module", "instrument"),
    [(guitar, "guitar"), (bass, "bass"), (piano, "piano"), (vocals, "vocals"), (drums, "drums")],
)
@pytest.mark.parametrize(
    ("listed", "reason"), [(("other",), "part_absent"), (None, "stems_unavailable")]
)
def test_every_notes_stage_skips_without_a_model_or_an_artefact(
    tmp_path: Path, module: Any, instrument: str, listed: tuple[str, ...] | None, reason: str
) -> None:
    inputs = inputs_in(tmp_path, listed)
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
