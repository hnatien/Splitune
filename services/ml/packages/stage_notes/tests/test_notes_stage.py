"""`notes.<instrument>` stage: source selection, calibration, contract output."""

from __future__ import annotations

import hashlib
import json
import uuid
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
from splitune_ml_core import calibration, contracts, register
from splitune_ml_core.errors import StageError
from splitune_ml_core.stage_api import StageJob
from splitune_ml_core.stages import STAGES
from stage_notes import bass, guitar, piano, stage, transcribers
from stage_notes.guitab import BEND_PASS
from stage_notes.strings import FEATURES, StringModel

from .synth import PHRASE, phrase

RATE = 44100
AUDIO_HASH = "ab" * 32


def require_weights(*records: str) -> None:
    """Skips when a record's weights are not installed; damaged ones still fail."""
    try:
        for record in records:
            register.verify(
                register.model(record), transcribers.models_dir() / register.WEIGHTS_DIRS[record]
            )
    except StageError as error:
        if error.code != "weights_missing":
            raise
        pytest.skip(f"weights not installed (scripts/fetch_models.py): {', '.join(records)}")


@pytest.fixture
def guitar_weights() -> None:
    require_weights("kong-crnn-guitar-fl", "guitab-e25", "basic-pitch")


@pytest.fixture
def bass_weights() -> None:
    require_weights("kong-crnn-filobass")


@pytest.fixture
def basic_pitch_weights() -> None:
    require_weights("basic-pitch")


@pytest.fixture
def piano_weights() -> None:
    require_weights("transkun-v2", "pm2s-hand-part")


@pytest.fixture
def solo_piano_weights() -> None:
    require_weights("transkun-v2-pop", "pm2s-hand-part")


def write_stereo(path: Path, mono: np.ndarray[Any, Any]) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(path), np.stack([mono, mono], axis=1), RATE, subtype="PCM_24")  # pyright: ignore[reportUnknownMemberType]
    return path


def separation(
    tmp: Path,
    cache: Path,
    instrument: str,
    mono: np.ndarray[Any, Any],
    solo_bypass: dict[str, Any] | None = None,
) -> Path:
    raw = write_stereo(cache / "separated" / ("a1" * 8) / f"{instrument}.flac", mono)
    doc: dict[str, Any] = {
        "schema_version": contracts.SCHEMA_VERSION,
        "artefact": "separation",
        "artefact_version": 1,
        "analysis_id": str(uuid.uuid4()),
        "user_id": "u1",
        "audio_hash": AUDIO_HASH,
        "sample_rate": 44100,
        "duration_s": len(mono) / RATE,
        "models": [],
        "params": {},
        "created_at": "2026-10-21T00:00:00Z",
        "target": instrument,
        "provider": "htdemucs_6s",
        "mix_minus": "subtract",
        "device": "cpu",
        "stems": [
            {
                "name": instrument,
                "instrument": instrument,
                "role": "target",
                "file": f"{'a1' * 8}/{instrument}.flac",
                "sha256": hashlib.sha256(raw.read_bytes()).hexdigest(),
                "frames": len(mono),
            }
        ],
        "failed_attempts": [],
    }
    if solo_bypass is not None:
        doc["solo_bypass"] = solo_bypass
    path = tmp / "inputs" / "separation"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc), encoding="utf-8")
    return path


def job(tmp: Path, module: Any, inputs: dict[str, str], decoded: Path, frames: int) -> StageJob:
    description = module.describe({}, inputs)
    return StageJob(
        stage="notes.x",
        analysis_id=str(uuid.uuid4()),
        user_id="u1",
        artefact_version=1,
        params=description.params,
        inputs=inputs,
        workdir=str(tmp),
        cache_dir=str(tmp / "cache"),
        audio_hash=AUDIO_HASH,
        duration_s=frames / RATE,
        decoded_path=str(decoded),
    )


@pytest.mark.usefixtures("guitar_weights")
def test_guitar_notes_from_the_isolated_stem(tmp_path: Path) -> None:
    stem = phrase(RATE)
    noise = 0.05 * np.random.default_rng(0).standard_normal(len(stem)).astype(np.float32)
    decoded = write_stereo(tmp_path / "decoded.flac", stem + noise)
    inputs = {"separation": str(separation(tmp_path, tmp_path / "cache", "guitar", stem))}
    out = guitar.run(job(tmp_path, guitar, inputs, decoded, len(stem)))
    assert out.status == "done"
    notes = contracts.Notes.model_validate_json(Path(out.files["notes"]).read_text())
    assert notes.artefact == "notes.guitar"
    # The CRNN names the notes, Guitab their strings; Basic Pitch runs the bend pass.
    assert [m.model_id for m in notes.models] == [
        "kong-crnn/guitar-fl",
        "guitab/e25",
        "basic_pitch/icassp_2022",
    ]
    pitches = {n.pitch_midi for n in notes.notes}
    assert {45, 52, 57, 60, 64} <= pitches
    assert all(n.stem_id == "guitar" for n in notes.notes)
    assert all(n.low_band_energy is None for n in notes.notes)
    assert [n.id for n in notes.notes] == sorted(n.id for n in notes.notes)
    assert all(0 <= n.confidence <= 1 and n.confidence_raw is not None for n in notes.notes)
    assert all(n.string_probs is not None and len(n.string_probs) == 6 for n in notes.notes)
    # The bands are recorded for finalize.
    assert notes.params["calibration"]["bands"] == {"high": 0.7, "medium": 0.4}
    assert notes.params["source"] != "mixture"
    assert notes.tuning is not None
    assert abs(notes.tuning.a4_cents) < 5
    assert notes.tuning.suggested is not None
    assert notes.tuning.suggested.name == "standard"


@pytest.mark.usefixtures("guitar_weights")
def test_guitar_notes_compensate_a_recording_off_a440(tmp_path: Path) -> None:
    stem = phrase(RATE, cents=30.0)
    decoded = write_stereo(tmp_path / "decoded.flac", stem)
    inputs = {"separation": str(separation(tmp_path, tmp_path / "cache", "guitar", stem))}
    out = guitar.run(job(tmp_path, guitar, inputs, decoded, len(stem)))
    notes = contracts.Notes.model_validate_json(Path(out.files["notes"]).read_text())
    assert notes.tuning is not None
    assert notes.tuning.a4_cents == pytest.approx(30, abs=5)
    assert {45, 52, 57, 60, 64} <= {n.pitch_midi for n in notes.notes}
    onsets = sorted(n.onset_s for n in notes.notes if n.pitch_midi == 60)
    assert onsets
    assert onsets[0] == pytest.approx(2.0, abs=0.05)  # times mapped back


@pytest.mark.usefixtures("bass_weights")
def test_mixture_fallback_and_bass_low_band_energy(tmp_path: Path) -> None:
    audio = phrase(RATE)
    decoded = write_stereo(tmp_path / "decoded.flac", audio)
    out = bass.run(job(tmp_path, bass, {}, decoded, len(audio)))
    assert (out.status, out.fallback_reason) == ("fallback", "notes_on_mixture")
    notes = contracts.Notes.model_validate_json(Path(out.files["notes"]).read_text())
    assert notes.notes
    assert all(n.stem_id == "mixture" for n in notes.notes)
    assert all(n.low_band_energy is not None for n in notes.notes)
    assert all(n.pitch_midi <= 79 for n in notes.notes)  # 600 Hz ceiling for bass


@pytest.mark.models
@pytest.mark.usefixtures("piano_weights")
def test_piano_notes_from_the_isolated_stem_with_transkun(tmp_path: Path) -> None:
    stem = phrase(RATE)
    decoded = write_stereo(tmp_path / "decoded.flac", stem)
    inputs = {"separation": str(separation(tmp_path, tmp_path / "cache", "piano", stem))}
    out = piano.run(job(tmp_path, piano, inputs, decoded, len(stem)))
    assert out.status == "done"
    notes = contracts.Notes.model_validate_json(Path(out.files["notes"]).read_text())
    assert notes.artefact == "notes.piano"
    assert notes.models[0].model_id == "transkun/2.0"
    # Synthetic plucks, not a piano: most of the phrase is found (accuracy is P2's job, 08).
    assert len({n.pitch_midi for n in notes.notes} & {p for _, _, p in PHRASE}) >= 4
    assert all(21 <= n.pitch_midi <= 108 and n.stem_id == "piano" for n in notes.notes)
    # Per-note scores (onset marginal + velocity peak) through the P2p table, and PM2S hands.
    assert len({n.confidence_raw for n in notes.notes}) > 1
    assert all(0.0 <= (n.confidence_raw or 0.0) <= 1.0 for n in notes.notes)
    assert all(0.0 <= n.confidence <= 1.0 for n in notes.notes)
    assert {n.hand for n in notes.notes} <= {"left", "right"}
    assert None not in {n.hand for n in notes.notes}
    assert notes.sustain is not None
    assert [m.model_id for m in notes.models] == ["transkun/2.0", "pm2s/hand_part"]


@pytest.mark.usefixtures("basic_pitch_weights")
def test_basic_pitch_guitar_notes_carry_the_string_classifier_cue(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config = transcribers.NotesConfig(
        version=1,
        instruments={
            "guitar": transcribers.InstrumentSpec(
                transcriber="basic_pitch",
                params=dict(BEND_PASS),  # the P2 guitar thresholds
            )
        },
    )

    def load_config(path: Path | None = None) -> transcribers.NotesConfig:
        return config

    monkeypatch.setattr(transcribers, "load_config", load_config)
    rng = np.random.default_rng(0)
    model = StringModel(
        (
            (rng.normal(size=(8, FEATURES)).astype(np.float32), np.zeros(8, dtype=np.float32)),
            (rng.normal(size=(6, 8)).astype(np.float32), np.zeros(6, dtype=np.float32)),
        )
    )
    cue_ref = contracts.ModelRef(
        model_id="splitune/string_cue",
        version="test",
        weights_sha256="cd" * 32,
        provider="self_hosted",
        register_tier="green",
    )
    monkeypatch.setattr(stage, "string_model", lambda: model)
    monkeypatch.setattr(stage, "string_cue_ref", lambda: cue_ref)
    stem = phrase(RATE)
    decoded = write_stereo(tmp_path / "decoded.flac", stem)
    inputs = {"separation": str(separation(tmp_path, tmp_path / "cache", "guitar", stem))}
    run = job(tmp_path, guitar, inputs, decoded, len(stem))
    run.params = {**run.params, "string_cue": True}
    notes = contracts.Notes.model_validate_json(Path(guitar.run(run).files["notes"]).read_text())
    assert [m.model_id for m in notes.models] == ["basic_pitch/icassp_2022", "splitune/string_cue"]
    assert notes.notes
    for n in notes.notes:
        assert n.string_probs is not None
        assert sum(n.string_probs) == pytest.approx(1.0, abs=1e-3)


def test_calibration_table_is_applied(tmp_path: Path) -> None:
    table = contracts.CalibrationTable(
        model_id="basic-pitch",
        version="0.4.0",
        method="isotonic",
        knots=[(0.0, 0.1), (1.0, 0.3)],
        bands=contracts.Bands(high=0.8, medium=0.5),
    )
    root = tmp_path / "calibration"
    root.mkdir()
    (root / "basic-pitch@0.4.0.guitar.json").write_text(contracts.dump_json(table))
    loaded = calibration.load("basic-pitch", "0.4.0", "guitar", root)
    assert loaded.method == "isotonic"
    assert calibration.calibrate(0.5, loaded) == pytest.approx(0.2)
    assert calibration.calibrate(-1, loaded) == pytest.approx(0.1)
    assert calibration.calibrate(2, loaded) == pytest.approx(0.3)
    # Instrument-specific table wins; other instruments fall back to the shared one or identity.
    assert calibration.load("basic-pitch", "0.4.0", "bass", root).method == "identity"


def test_specs_follow_the_notes_config() -> None:
    for instrument in ("guitar", "bass", "piano", "vocals"):
        spec = STAGES[f"notes.{instrument}"]
        assert spec.module == f"stage_notes.{instrument}"
        # Every shipped notes chain runs in the GPU slot: the guitar and bass CRNNs, Transkun
        # (piano) and the sung chain (vocals).
        assert (spec.island, spec.slot) == ("torch", "gpu")
        assert spec.outputs == {"notes": f"notes.{instrument}"}
        assert spec.optional_downloads == ("separation", "stems")


def notes_config(tmp: Path, piano: dict[str, Any]) -> Path:
    base = transcribers.load_config(transcribers.CONFIG_PATH).model_dump()
    base["instruments"]["piano"] = piano
    path = tmp / "notes.yaml"
    path.write_text(json.dumps(base), encoding="utf-8")
    return path


def test_the_mixture_gets_its_own_transcriber_in_the_same_island(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from splitune_ml_core.stages import notes_placement

    config = notes_config(
        tmp_path, {"transcriber": "transkun", "mixture": {"transcriber": "yourmt3"}}
    )
    monkeypatch.setenv("ML_NOTES_CONFIG", str(config))
    transcribers.load_config.cache_clear()
    try:
        assert transcribers.for_instrument("piano")[0].name == "transkun"
        assert transcribers.for_instrument("piano", "mixture")[0].name == "yourmt3"
        assert notes_placement("piano") == ("torch", "gpu")
        config.write_text(
            json.dumps(
                {
                    **json.loads(config.read_text()),
                    "instruments": {
                        "piano": {
                            "transcriber": "transkun",
                            "mixture": {"transcriber": "basic_pitch"},
                        }
                    },
                }
            )
        )
        with pytest.raises(ValueError, match="another island"):
            notes_placement("piano")
    finally:
        transcribers.load_config.cache_clear()


def test_the_solo_path_gets_its_own_transcriber_in_the_same_island(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from splitune_ml_core.stages import notes_placement

    config = notes_config(
        tmp_path,
        {
            "transcriber": "transkun",
            "params": {"gate_db": 45},
            "solo": {"transcriber": "transkun_pop", "params": {"gate_db": 30}},
        },
    )
    monkeypatch.setenv("ML_NOTES_CONFIG", str(config))
    transcribers.load_config.cache_clear()
    try:
        stem, stem_params = transcribers.for_instrument("piano", stage.source_kind(True, False))
        solo, solo_params = transcribers.for_instrument("piano", stage.source_kind(True, True))
        assert (stem.name, stem_params["gate_db"]) == ("transkun", 45)
        assert (solo.name, solo_params["gate_db"]) == ("transkun_pop", 30)
        assert solo.model_ref().model_id != stem.model_ref().model_id
        # No mixture entry: the mixture keeps the stem transcriber.
        assert transcribers.for_instrument("piano", "mixture")[0].name == "transkun"
        assert notes_placement("piano") == ("torch", "gpu")
        config.write_text(
            json.dumps(
                {
                    **json.loads(config.read_text()),
                    "instruments": {
                        "piano": {"transcriber": "transkun", "solo": {"transcriber": "guitab"}}
                    },
                }
            )
        )
        with pytest.raises(ValueError, match="solo transcriber runs in another island"):
            notes_placement("piano")
    finally:
        transcribers.load_config.cache_clear()


def test_the_source_kind_follows_the_solo_check() -> None:
    assert stage.source_kind(has_stem=True, bypass=False) == "stem"
    assert stage.source_kind(has_stem=False, bypass=False) == "mixture"
    assert stage.source_kind(has_stem=True, bypass=True) == "solo"
    assert stage.source_kind(has_stem=False, bypass=True) == "solo"


@pytest.mark.models
@pytest.mark.usefixtures("solo_piano_weights")
def test_solo_bypass_transcribes_the_mixture_without_a_fallback(tmp_path: Path) -> None:
    audio = phrase(RATE)
    decoded = write_stereo(tmp_path / "decoded.flac", audio)
    silent = np.zeros_like(audio)  # a stem that lost everything: the bypass must ignore it
    inputs = {
        "separation": str(
            separation(
                tmp_path,
                tmp_path / "cache",
                "piano",
                silent,
                {"rhythm_db": -60.0, "applied": True},
            )
        )
    }
    description = piano.describe({}, inputs)
    assert description.params["source"] == "mixture"
    # notes.personal.yaml: the pop fine-tune transcribes when separation was skipped.
    assert description.params["transcriber"] == "transkun_pop"
    out = piano.run(job(tmp_path, piano, inputs, decoded, len(audio)))
    assert (out.status, out.fallback_reason) == ("done", None)
    notes = contracts.Notes.model_validate_json(Path(out.files["notes"]).read_text())
    assert notes.models[0].model_id == "transkun/2.0-pop-ft2"
    assert notes.notes
    assert all(n.stem_id == "mixture" for n in notes.notes)
    assert notes.sustain is not None


def test_down_tuning_names_the_shift_a_transcriber_measures() -> None:
    class Measured:
        def __init__(self, shift: int) -> None:
            self.shift = shift

        def tuning_shift(self, mono: Any, params: Any) -> tuple[int, float]:
            return self.shift, 0.4

    mono = np.zeros(100, dtype=np.float32)
    half = stage.down_tuning(Measured(1), mono, {}, "guitar")  # pyright: ignore[reportArgumentType]
    assert half is not None
    assert half.name == "half_step_down"
    assert half.confidence == 0.4
    full = stage.down_tuning(Measured(2), mono, {}, "guitar")  # pyright: ignore[reportArgumentType]
    assert full is not None
    assert full.tuning_midi == stage.tuning.TUNINGS["guitar"]["full_step_down"]
    assert stage.down_tuning(Measured(0), mono, {}, "guitar") is None  # pyright: ignore[reportArgumentType]
    assert stage.down_tuning(transcribers.get("basic_pitch"), mono, {}, "guitar") is None
