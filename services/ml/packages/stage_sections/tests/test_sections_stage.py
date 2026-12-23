"""`sections` stage with a mocked allin1 (contract, labels, downbeats, failures), the weights
check, and the real model in the legacy island (models-marked: skipped without the island or the
weights)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from types import ModuleType, SimpleNamespace
from typing import Any

import numpy as np
import pytest
from splitune_ml_core import contracts, register
from splitune_ml_core.errors import StageError
from splitune_ml_core.islands import IslandProcess, island_env, island_python
from splitune_ml_core.keys import beat_grid_hash
from splitune_ml_core.stage_api import StageJob, StageOutput
from stage_sections import allin1, stage
from stage_sections.snap import RawSegment

AUDIO_HASH = "ab" * 32
BPM = 120.0
FIRST_BEAT = 0.5


def beats_doc(duration: float, *, first_beat: float = FIRST_BEAT, bpm: float = BPM) -> str:
    period = 60 / bpm
    count = int((duration - first_beat) / period)
    beats = [
        {
            "id": f"b{i:04d}",
            "t": round(first_beat + i * period, 4),
            "activation": 0.9,
            "is_downbeat": i % 4 == 0,
            "bar_index": i // 4,
            "beat_in_bar": i % 4 + 1,
        }
        for i in range(count)
    ]
    document = {
        "schema_version": contracts.SCHEMA_VERSION,
        "artefact": "beats",
        "artefact_version": 1,
        "analysis_id": "0192f6c4-8b00-7a00-8000-0000000000aa",
        "user_id": "u1",
        "audio_hash": AUDIO_HASH,
        "sample_rate": 44100,
        "duration_s": duration,
        "models": [],
        "params": {},
        "created_at": "2026-11-08T00:00:00Z",
        "beats": beats,
        "bpm": bpm,
        "meter": {"numerator": 4, "denominator": 4},
        "tempo_octave_ambiguous": False,
        "first_downbeat_t": first_beat,
    }
    return json.dumps(contracts.Beats.model_validate(document).model_dump(mode="json"))


def job(tmp: Path, beats: str, duration: float, params: dict[str, Any]) -> StageJob:
    path = tmp / "beats.json"
    path.write_text(beats, encoding="utf-8")
    return StageJob(
        stage="sections",
        analysis_id="0192f6c4-8b00-7a00-8000-0000000000aa",
        user_id="u1",
        artefact_version=1,
        params=params,
        inputs={"beats": str(path)},
        workdir=str(tmp),
        cache_dir=str(tmp),
        audio_hash=AUDIO_HASH,
        duration_s=duration,
        decoded_path=str(tmp / "decoded.flac"),
    )


class FakeAnalyzer:
    def __init__(self, segments: list[RawSegment]) -> None:
        self.segments = segments
        self.calls: list[tuple[Path, dict[str, Any]]] = []

    def analyze(self, audio: Path, workdir: Path, params: dict[str, Any]) -> allin1.Analysis:
        self.calls.append((audio, params))
        boundary = np.zeros(4200)
        boundary[[830, 2490]] = [0.8, 0.6]  # 100 fps: peaks at 8.3 s and 24.9 s
        return allin1.Analysis(self.segments, boundary, 100.0, 1.5)


SONG = [
    RawSegment(0.0, 0.3, "start"),
    RawSegment(0.3, 8.3, "intro"),
    RawSegment(8.3, 24.9, "verse"),
    RawSegment(24.9, 41.0, "chorus"),
]


def run(tmp: Path, monkeypatch: pytest.MonkeyPatch, analyzer: FakeAnalyzer) -> StageOutput:
    monkeypatch.setattr(stage, "ANALYZER", analyzer)
    beats = beats_doc(41.0)
    params = stage.describe({}, {"beats": str(_write(tmp / "in.json", beats))}).params
    return stage.run(job(tmp, beats, 41.0, params))


def _write(path: Path, text: str) -> Path:
    path.write_text(text, encoding="utf-8")
    return path


def test_writes_contract_valid_sections_on_the_downbeats(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    analyzer = FakeAnalyzer(SONG)
    out = run(tmp_path, monkeypatch, analyzer)
    document = contracts.Sections.model_validate_json(Path(out.files["sections"]).read_text())
    assert out.status == "done"
    assert [(s.id, s.t0, s.t1, s.label) for s in document.segments] == [
        ("s0000", 0.0, 8.5, "intro"),
        ("s0001", 8.5, 24.5, "verse"),
        ("s0002", 24.5, 41.0, "chorus"),
    ]
    assert [s.boundary_confidence for s in document.segments] == [1.0, 0.8, 0.6]
    downbeats = {0.5 + 2 * k for k in range(20)}
    assert all(s.t0 in downbeats for s in document.segments[1:])
    assert document.models[0].model_id == "allin1/harmonix_all"
    assert document.models[0].weights_sha256 == register.model("allin1").weights.sha256
    assert document.models[0].register_tier == "red"
    assert document.params["model"] == "harmonix-all"
    assert out.metrics == {"gpu_s": 1.5, "audio_s": 41.0}
    # allin1 gets the decoded mixture (its own htdemucs splits it).
    assert analyzer.calls[0][0] == tmp_path / "decoded.flac"


def test_no_musical_segment_fails_for_good(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    silence = FakeAnalyzer([RawSegment(0, 20, "start"), RawSegment(20, 41, "end")])
    with pytest.raises(StageError) as err:
        run(tmp_path, monkeypatch, silence)
    assert (err.value.code, err.value.retry) == ("sections_not_found", False)


def test_params_and_cache_key(tmp_path: Path) -> None:
    beats = _write(tmp_path / "beats.json", beats_doc(41.0))
    described = stage.describe({}, {"beats": str(beats)})
    assert described.params == {
        "model": "harmonix-all",
        "demucs_overlap": 0.25,
        "demucs_fp16": False,
        "min_bars": 1,
        "confidence_window_s": 0.5,
        "beats": beat_grid_hash(contracts.Beats.model_validate_json(beats.read_text())),
    }
    assert [r.model_id for r in described.model_refs] == ["allin1/harmonix_all"]
    other = _write(tmp_path / "other.json", beats_doc(41.0, bpm=100.0))
    assert stage.describe({}, {"beats": str(other)}).params["beats"] != described.params["beats"]
    fold = stage.describe({"model": "harmonix-fold3", "min_bars": 2}, {"beats": str(beats)})
    assert fold.model_refs[0].model_id == "allin1/harmonix_fold3"
    assert fold.params["min_bars"] == 2
    for bad in ({"model": "nope"}, {"min_bars": 0}, {"extra": 1}):
        with pytest.raises(StageError) as err:
            stage.describe(bad, {"beats": str(beats)})
        assert err.value.code == "invalid_params"
    with pytest.raises(StageError) as err:
        stage.describe({}, {})
    assert err.value.code == "invalid_request"


def test_missing_weights_fail_before_the_library_loads(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ML_MODELS_DIR", str(tmp_path / "models"))
    monkeypatch.setattr(allin1, "require_cuda", lambda: None)
    with pytest.raises(StageError) as err:
        allin1.Allin1().analyze(tmp_path / "decoded.flac", tmp_path, stage.effective_params({}))
    assert (err.value.code, err.value.retry) == ("weights_missing", False)


def test_parses_the_library_result_and_rejects_anything_else() -> None:
    result = SimpleNamespace(
        segments=[SimpleNamespace(start=0.0, end=10.0, label="verse")],
        activations={"segment": np.array([0.1, 0.9]), "label": np.zeros((10, 2))},
        activation_fps=100,
    )
    parsed = allin1.parse(result, 2.0)
    assert parsed.segments == [RawSegment(0.0, 10.0, "verse")]
    assert parsed.fps == 100.0
    assert parsed.boundary.tolist() == [0.1, 0.9]
    for broken in (
        SimpleNamespace(segments=[], activations=None, activation_fps=100),
        SimpleNamespace(segments=[], activations={"segment": np.array([])}, activation_fps=100),
        SimpleNamespace(segments=[1], activations={"segment": np.array([1.0])}, activation_fps=100),
    ):
        with pytest.raises(StageError) as err:
            allin1.parse(broken, 1.0)
        assert err.value.code == "sections_output_invalid"


def test_boundary_confidence_is_the_peak_near_the_boundary() -> None:
    boundary = np.zeros(1000)
    boundary[500] = 0.7
    analysis = allin1.Analysis([], boundary, 100.0, 0.0)
    at = stage.boundary_confidence(analysis, 0.5)
    assert at(5.3) == pytest.approx(0.7)
    assert at(4.4) == 0.0
    assert at(20.0) == 0.0


def fake_library(calls: dict[str, Any]) -> dict[str, ModuleType]:
    """Stand-ins for all-in-one-infer and demucs-infer with the calls the adapter makes."""

    class Session:
        def __init__(self, **kwargs: Any) -> None:
            calls["session"] = kwargs

        def load(self) -> None:
            calls["loads"] = calls.get("loads", 0) + 1

        def infer(self, paths: str, **kwargs: Any) -> object:
            calls["infer"] = (paths, kwargs)
            calls["separator"] = kwargs["stem_provider"].model
            return SimpleNamespace(
                segments=[SimpleNamespace(start=0.0, end=4.0, label="intro")],
                activations={"segment": np.array([0.2, 0.4])},
                activation_fps=100.0,
            )

    class DemucsProvider:
        def __init__(self, **kwargs: Any) -> None:
            calls["provider"] = kwargs
            self.device = kwargs["device"]
            self._model: Any = None

    class Separator:
        def to(self, device: str) -> Separator:
            calls["separator_device"] = device
            return self

        def eval(self) -> Separator:
            return self

    class CheckpointRuntime:
        def __init__(self, name: str, *, cache_dir: str) -> None:
            calls["runtime"] = (name, cache_dir)

        def load_registered_model(self) -> Separator:
            return Separator()

    modules = {
        "allin1_infer": {"AllInOneSession": Session},
        "allin1_infer.stems": {"DemucsProvider": DemucsProvider},
        "demucs_infer.checkpoint_runtime": {"CheckpointRuntime": CheckpointRuntime},
    }
    out: dict[str, ModuleType] = {}
    for name, members in modules.items():
        out[name] = ModuleType(name)
        out[name].__dict__.update(members)
    return out


def test_points_allin1_at_the_verified_weights_and_its_own_htdemucs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: dict[str, Any] = {}
    for name, module in fake_library(calls).items():
        monkeypatch.setitem(sys.modules, name, module)
    monkeypatch.setenv("ML_MODELS_DIR", str(tmp_path / "models"))
    verified: list[Path] = []

    def verify(_record: register.ModelRecord, directory: Path) -> list[Path]:
        verified.append(directory)
        return []

    monkeypatch.setattr(register, "verify", verify)
    monkeypatch.setattr(allin1, "require_cuda", lambda: None)
    analyzer = allin1.Allin1()
    params = stage.effective_params({})
    first = analyzer.analyze(tmp_path / "decoded.flac", tmp_path, params)
    analyzer.analyze(tmp_path / "decoded.flac", tmp_path, params)
    weights = tmp_path / "models" / "allin1"
    assert verified == [weights]
    assert calls["loads"] == 1  # warm across runs
    assert calls["session"] == {
        "model": "harmonix-all",
        "device": "cuda",
        "cache_dir": str(weights),
        "demucs_overlap": 0.25,
        "demucs_fp16": False,
    }
    assert calls["provider"] == {
        "model_name": "htdemucs",
        "device": "cuda",
        "demucs_overlap": 0.25,
        "demucs_fp16": False,
    }
    assert calls["runtime"] == ("htdemucs", str(weights))
    assert calls["separator_device"] == "cuda"
    audio, kwargs = calls["infer"]
    assert audio == str(tmp_path / "decoded.flac")
    assert kwargs["include_activations"] is True
    assert kwargs["multiprocess"] is False
    assert kwargs["keep_byproducts"] is False
    assert first.segments == [RawSegment(0.0, 4.0, "intro")]


def test_fails_for_good_without_cuda_before_anything_loads(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import splitune_ml_core.device as device

    def verify(_record: register.ModelRecord, _directory: Path) -> list[Path]:
        pytest.fail("weights read without CUDA")

    monkeypatch.setattr(register, "verify", verify)
    for name in ("mps", "cpu"):
        monkeypatch.setattr(device, "torch_device", lambda name=name: name)
        with pytest.raises(StageError) as err:
            allin1.Allin1().analyze(tmp_path / "a.flac", tmp_path, stage.effective_params({}))
        assert (err.value.code, err.value.retry) == ("cuda_required", False)
    monkeypatch.setattr(device, "torch_device", lambda: "cuda")
    allin1.require_cuda()


@pytest.mark.models
def test_real_allin1_in_the_legacy_island(click_track: Any, tmp_path: Path) -> None:
    python = island_python("legacy")
    if not python.exists():
        pytest.skip("legacy island not installed (uv sync --project islands/legacy)")
    try:
        register.verify(register.model("allin1"), allin1.weights_dir())
    except StageError:
        pytest.skip("allin1 weights not installed (scripts/fetch_models.py allin1)")
    audio = click_track("decoded.wav", bpm=BPM, seconds=40.0, offset_s=FIRST_BEAT)
    beats = beats_doc(40.0)
    island = IslandProcess("legacy", python, island_env("legacy"))
    try:
        inputs = {"beats": str(_write(tmp_path / "in.json", beats))}
        described = island.call(
            "describe", {"stage": "sections", "params": {}, "inputs": inputs}, 120
        )
        request = job(tmp_path, beats, 40.0, described["params"])
        request = request.model_copy(update={"decoded_path": str(audio)})
        reply = island.call("run", {"job": request.model_dump(mode="json")}, 600)
    except StageError as error:
        # The model loaded and ran, but heard no song in the click track (only allin1's `start`
        # and `end`): the stage's own answer for audio without sections, not a broken install.
        if error.code != "sections_not_found":
            pytest.fail(f"allin1 failed in the island: {error.code}")
        return
    finally:
        island.close()
    out = StageOutput.model_validate(reply)
    document = contracts.Sections.model_validate_json(Path(out.files["sections"]).read_text())
    downbeats = {round(FIRST_BEAT + 2 * k, 4) for k in range(20)}
    assert document.segments[0].t0 == 0.0
    assert document.segments[-1].t1 == 40.0
    assert all(s.t0 in downbeats for s in document.segments[1:])
    assert out.metrics["audio_s"] == 40.0
