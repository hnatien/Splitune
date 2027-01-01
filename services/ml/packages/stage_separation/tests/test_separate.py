"""`separate` stage: the model map's fallback chain, what is kept, and real separation models."""

from __future__ import annotations

import hashlib
import json
import os
import sys
import uuid
from collections.abc import Generator
from pathlib import Path
from types import SimpleNamespace
from typing import Any, ClassVar

import numpy as np
import pytest
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
import yaml
from numpy.typing import NDArray
from pydantic import ValidationError
from splitune_ml_core import contracts, register
from splitune_ml_core.errors import StageError
from splitune_ml_core.keys import cache_key, canonical_json
from splitune_ml_core.stage_api import StageJob
from stage_separation import config, dsp, models, presence, separate, stem_post, tagger
from stage_separation.config import ModelSpec

AUDIO_HASH = "cd" * 32
RATE = 44100


@pytest.fixture(autouse=True)
def default_model_map() -> Generator[None]:
    """A test that points ML_SEPARATION_CONFIG elsewhere leaves that map cached in config.load;
    the next test starts from the shipped one (this teardown runs after monkeypatch's)."""
    yield
    config.load.cache_clear()


def mixture(path: Path, seconds: float = 3.0) -> Path:
    t = np.arange(int(seconds * RATE)) / RATE
    audio = 0.2 * np.sin(2 * np.pi * 220 * t) + 0.1 * np.sin(2 * np.pi * 55 * t)
    sf.write(str(path), np.stack([audio, audio], axis=1).astype(np.float32), RATE, subtype="PCM_24")  # pyright: ignore[reportUnknownMemberType]
    return path


def make_job(tmp_path: Path, params: dict[str, Any], seconds: float = 3.0) -> StageJob:
    decoded = mixture(tmp_path / "decoded.flac", seconds)
    work = tmp_path / "work"
    work.mkdir(exist_ok=True)
    return StageJob(
        stage="separate",
        analysis_id=str(uuid.uuid4()),
        user_id="pytest-separate",
        artefact_version=1,
        params=params,
        inputs={},
        workdir=str(work),
        cache_dir=str(tmp_path / "cache"),
        audio_hash=AUDIO_HASH,
        duration_s=seconds,
        decoded_path=str(decoded),
    )


SONG = {"scope": "song"}
ON_PIANO = {"scope": "song", "part": "piano"}  # the song's current part is piano
SIX = {"bass", "drums", "guitar", "piano", "vocals", "other"}


@pytest.fixture(autouse=True)
def keys(monkeypatch: pytest.MonkeyPatch) -> dict[str, float | None]:
    """What the tagger hears: `keys["prob"]`, or None when its weights are missing."""
    heard: dict[str, float | None] = {"prob": 0.0}

    def prob(_audio: NDArray[np.float32]) -> float:
        value = heard["prob"]
        if value is None:
            raise StageError("weights_missing", retry=False)
        return value

    monkeypatch.setattr(tagger, "keys_prob", prob)
    return heard


def with_inference(name: str, inference: dict[str, Any]) -> ModelSpec:
    spec = config.load().models[name]
    return ModelSpec.model_validate({**spec.model_dump(), "inference": inference})


def test_inference_settings_reject_unknown_and_foreign_keys() -> None:
    assert with_inference("bs_roformer_sw", {"overlap": 4}).inference == {"overlap": 4}
    assert with_inference("htdemucs_6s", {"shifts": 1}).inference == {"shifts": 1}
    wrapper = {"chunk": 588800, "shifts": 3, "autocast": True, "gain": {"target_lufs": -14}}
    assert with_inference("bs_roformer_sw", wrapper).inference == wrapper
    bad_settings: tuple[tuple[str, dict[str, Any]], ...] = (
        ("bs_roformer_sw", {"overlapp": 4}),
        ("bs_roformer_sw", {"segment_size": 10}),  # library keys only through map keys
        ("bs_roformer_sw", {"shifts": 0}),
        ("bs_roformer_sw", {"overlap": 0}),
        ("bs_roformer_sw", {"gain": {}}),
        ("bs_roformer_sw", {"gain": {"db": -6, "target_lufs": -14}}),
        ("bs_roformer_sw", {"gain": {"db": -6, "min_input_lufs": -10}}),
        ("bs_roformer_sw", {"sample_rate": 22050}),
        ("htdemucs_6s", {"overlap": 1.5}),  # Demucs overlap is a fraction
        ("htdemucs_6s", {"segment_size": 10}),
        ("htdemucs_6s", {"chunk": 4096}),  # an MDXC key on a Demucs model
    )
    for name, bad in bad_settings:
        with pytest.raises(ValidationError):
            with_inference(name, bad)


def test_the_shipped_map_uses_wrapper_settings_only_where_step_29_measured_them() -> None:
    """Step 29 ships the chunk of piano's fallback model, SW's 13.35 s chunk and fp16 (the
    fallback model's since 2027-01-01);
    every RoFormer states its overlap, the Demucs model is what it was, and wrapper settings never
    reach the library."""
    cfg = config.load()
    wrapped = {
        name: keys
        for name, spec in cfg.models.items()
        if (keys := set(spec.inference) & models.WRAPPER_KEYS[spec.arch])
    }
    assert wrapped == {
        "mega53_keys": {"chunk", "autocast"},
        "bs_roformer_sw": {"chunk", "autocast"},
    }
    for name, spec in cfg.models.items():
        library = {k: v for k, v in spec.inference.items() if k not in wrapped.get(name, set())}
        assert models.library_params(spec) == {**models.LIBRARY_PARAMS[spec.arch], **library}
        if spec.arch == "mdxc":
            assert "overlap" in spec.inference, name
    sw = {"chunk": 588800, "overlap": 11.5, "autocast": True}
    assert cfg.models["bs_roformer_sw"].inference == sw
    assert separate.plan(cfg, SONG)["inference"]["bs_roformer_sw"] == sw


def describe_key(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, inference: dict[str, Any]
) -> tuple[str, dict[str, Any]]:
    document = default_document()
    document["models"]["htdemucs_6s"]["inference"] = inference
    return described_with(tmp_path, monkeypatch, document)


def default_document() -> dict[str, Any]:
    return yaml.safe_load(config.DEFAULT_PATH.read_text(encoding="utf-8"))


def described_with(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, document: dict[str, Any]
) -> tuple[str, dict[str, Any]]:
    """`separate`'s cache key and effective params under this model map."""
    path = tmp_path / f"separation-{len(list(tmp_path.iterdir()))}.yaml"
    path.write_text(yaml.safe_dump(document), encoding="utf-8")
    monkeypatch.setenv("ML_SEPARATION_CONFIG", str(path))
    config.load.cache_clear()
    try:
        described = separate.describe(SONG)
    finally:
        config.load.cache_clear()
    key = cache_key(
        scope="global",
        audio_id=AUDIO_HASH,
        stage="separate",
        model_refs=described.model_refs,
        params=described.params,
    )
    return key, described.params


def test_inference_settings_are_part_of_the_cache_key(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """htdemucs_6s is the fallback: its settings change the key although it is not first."""
    one, params = describe_key(tmp_path, monkeypatch, {"shifts": 1})
    two, _ = describe_key(tmp_path, monkeypatch, {"shifts": 2})
    same, _ = describe_key(tmp_path, monkeypatch, {"shifts": 1})
    gained, gained_params = describe_key(tmp_path, monkeypatch, {"shifts": 1, "gain": {"db": -6}})
    assert params["inference"]["htdemucs_6s"] == {"shifts": 1}
    assert gained_params["inference"]["htdemucs_6s"] == {"shifts": 1, "gain": {"db": -6}}
    assert one != two
    assert one == same
    assert gained != one
    job = make_job(tmp_path, params)
    ref = models.model_ref(config.load().models["htdemucs_6s"])
    kept = ["bass"]
    assert separate.run_id(
        job, "htdemucs_6s", with_inference("htdemucs_6s", {"shifts": 1}), ref, kept
    ) != separate.run_id(job, "htdemucs_6s", with_inference("htdemucs_6s", {}), ref, kept)


class FakeSeparator:
    """Records how audio-separator would be constructed."""

    built: ClassVar[list[dict[str, Any]]] = []

    def __init__(self, **kwargs: Any) -> None:
        FakeSeparator.built.append(kwargs)
        self.model_instance = self

    def load_model(self, model_filename: str) -> None:
        self.model_filename = model_filename


@pytest.fixture
def fake_separator(monkeypatch: pytest.MonkeyPatch) -> Generator[list[dict[str, Any]]]:
    FakeSeparator.built = []
    monkeypatch.setattr(models, "Separator", FakeSeparator)
    monkeypatch.setattr(register, "verify", lambda *_: None)  # pyright: ignore[reportUnknownLambdaType, reportUnknownArgumentType]
    models.release()
    yield FakeSeparator.built
    models.release()


def test_inference_settings_reach_the_separator_over_library_defaults(
    tmp_path: Path, fake_separator: list[dict[str, Any]]
) -> None:
    models._separator("bs_roformer_sw", with_inference("bs_roformer_sw", {"overlap": 4}), tmp_path)  # pyright: ignore[reportPrivateUsage]
    models._separator("htdemucs_6s", with_inference("htdemucs_6s", {"shifts": 1}), tmp_path)  # pyright: ignore[reportPrivateUsage]
    mdxc, demucs = fake_separator
    assert mdxc["mdxc_params"] == {**models.LIBRARY_PARAMS["mdxc"], "overlap": 4}
    assert mdxc["mdxc_params"]["segment_size"] == 256  # other library defaults kept
    assert mdxc["demucs_params"] == models.LIBRARY_PARAMS["demucs"]
    assert demucs["demucs_params"] == {**models.LIBRARY_PARAMS["demucs"], "shifts": 1}
    assert demucs["demucs_params"]["overlap"] == 0.25


@pytest.mark.parametrize(("accelerator", "fp16"), [("cuda", True), ("mps", False), ("cpu", False)])
def test_autocast_runs_on_cuda_only(
    tmp_path: Path,
    fake_separator: list[dict[str, Any]],
    monkeypatch: pytest.MonkeyPatch,
    accelerator: str,
    fp16: bool,
) -> None:
    monkeypatch.setattr(models, "device", lambda: accelerator)
    autocast = with_inference("bs_roformer_sw", {"autocast": True})
    models._separator("bs_roformer_sw", autocast, tmp_path)  # pyright: ignore[reportPrivateUsage]
    models.release()
    models._separator("bs_roformer_sw", with_inference("bs_roformer_sw", {}), tmp_path)  # pyright: ignore[reportPrivateUsage]
    assert [b["use_autocast"] for b in fake_separator] == [fp16, False]


def test_the_warm_model_reloads_when_its_settings_change(
    tmp_path: Path, fake_separator: list[dict[str, Any]]
) -> None:
    four = with_inference("bs_roformer_sw", {"overlap": 4})
    first = models._separator("bs_roformer_sw", four, tmp_path / "a")  # pyright: ignore[reportPrivateUsage]
    assert models._separator("bs_roformer_sw", four, tmp_path / "b") is first  # pyright: ignore[reportPrivateUsage]
    eight = with_inference("bs_roformer_sw", {"overlap": 8})
    assert models._separator("bs_roformer_sw", eight, tmp_path / "c") is not first  # pyright: ignore[reportPrivateUsage]
    assert [b["mdxc_params"]["overlap"] for b in fake_separator] == [4, 8]


def test_the_last_two_models_stay_loaded(
    tmp_path: Path, fake_separator: list[dict[str, Any]]
) -> None:
    """A piano song runs the solo check's model, then the chain's."""
    models.release()
    spec = with_inference("bs_roformer_sw", {"overlap": 4})
    load = models._separator  # pyright: ignore[reportPrivateUsage]
    built = len(fake_separator)
    a, b = load("a", spec, tmp_path), load("b", spec, tmp_path)
    assert (load("a", spec, tmp_path), load("b", spec, tmp_path)) == (a, b)
    assert len(fake_separator) == built + 2
    load("c", spec, tmp_path)  # frees "a", used longest ago
    assert load("b", spec, tmp_path) is b
    assert load("a", spec, tmp_path) is not a
    models.release()


class FunctionSeparator:
    """audio-separator stand-in for the wrapper passes: output `a` is tanh of the input (level
    matters), `b` the input weighted by the sample's position in the file (time shifts matter).
    Like the library, it switches its MDXC instance to the 256 segment for input under 10 s."""

    built: ClassVar[list[dict[str, Any]]] = []
    instances: ClassVar[list[FunctionSeparator]] = []

    def __init__(self, **kwargs: Any) -> None:
        FunctionSeparator.built.append(kwargs)
        FunctionSeparator.instances.append(self)
        self.rate = int(kwargs["sample_rate"])
        cfg = SimpleNamespace(model=SimpleNamespace(stft_hop_length=512), audio=SimpleNamespace())
        self.model_instance = SimpleNamespace(
            model_data_cfgdict=cfg,
            is_roformer=True,
            override_model_segment_size=kwargs["mdxc_params"]["override_model_segment_size"],
            segment_size=kwargs["mdxc_params"]["segment_size"],
            output_dir="",
        )
        self.segments: list[tuple[bool, int]] = []
        self.lengths: list[int] = []

    def load_model(self, model_filename: str) -> None:
        self.model_filename = model_filename

    def _separate_file(self, audio: str, names: dict[str, str]) -> list[str]:
        instance = self.model_instance
        data, rate = sf.read(audio, dtype="float64", always_2d=True)
        assert rate == self.rate
        self.lengths.append(len(data))
        if len(data) < 10 * rate:
            instance.override_model_segment_size = True
        self.segments.append((instance.override_model_segment_size, instance.segment_size))
        weight = (np.arange(len(data)) % 1000 / 1000.0)[:, None]
        out = Path(instance.output_dir)
        out.mkdir(parents=True, exist_ok=True)
        for name, audio_out in (("a", np.tanh(data)), ("b", data * weight)):
            sf.write(
                str(out / f"{names[name]}.wav"), audio_out.astype(np.float32), rate, subtype="FLOAT"
            )  # pyright: ignore[reportUnknownMemberType]
        return [f"{names[n]}.wav" for n in ("a", "b")]


def two_outputs(inference: dict[str, Any]) -> ModelSpec:
    return ModelSpec.model_validate(
        {
            "record": "bs-roformer-sw",
            "filename": "fake.ckpt",
            "provider": "bs_roformer:fake",
            "arch": "mdxc",
            "outputs": {"a": "guitar", "b": None},
            "inference": inference,
        }
    )


@pytest.fixture
def function_separator(monkeypatch: pytest.MonkeyPatch) -> Generator[list[dict[str, Any]]]:
    FunctionSeparator.built = []
    FunctionSeparator.instances = []
    monkeypatch.setattr(models, "Separator", FunctionSeparator)
    monkeypatch.setattr(register, "verify", lambda *_: None)  # pyright: ignore[reportUnknownLambdaType, reportUnknownArgumentType]
    models.release()
    yield FunctionSeparator.built
    models.release()


def loud_input(path: Path, seconds: float = 3.0) -> NDArray[np.float64]:
    t = np.arange(int(seconds * RATE)) / RATE
    audio = 0.9 * np.sin(2 * np.pi * 110 * t) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.7 * t))
    stereo = np.stack([audio, 0.8 * audio], axis=1)
    sf.write(str(path), stereo.astype(np.float32), RATE, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
    data, _ = sf.read(str(path), dtype="float64", always_2d=True)
    return np.asarray(data, dtype=np.float64)


def outputs_of(result: models.Result) -> dict[str, NDArray[np.float64]]:
    out: dict[str, NDArray[np.float64]] = {}
    for stem, path in result.files.items():
        data, rate = sf.read(str(path), dtype="float64", always_2d=True)
        assert rate == RATE
        out[stem] = np.asarray(data, dtype=np.float64)
    return out


def test_gain_scales_the_model_input_and_undoes_it_on_every_output(
    tmp_path: Path, function_separator: list[dict[str, Any]]
) -> None:
    x = loud_input(tmp_path / "in.wav")
    plain = outputs_of(models.separate("f", two_outputs({}), tmp_path / "in.wav", tmp_path / "p"))
    gained = models.separate(
        "f", two_outputs({"gain": {"db": -6}}), tmp_path / "in.wav", tmp_path / "g"
    )
    scale = 10 ** (-6 / 20)
    out = outputs_of(gained)
    assert gained.gain_db == -6
    np.testing.assert_allclose(out["a"], np.tanh(x * scale) / scale, atol=1e-6)
    np.testing.assert_allclose(out["b"], plain["b"], atol=1e-6)  # linear in level: unchanged
    assert np.max(np.abs(out["a"] - plain["a"])) > 0.05  # tanh is not: the level mattered


def test_a_loudness_target_applies_only_above_the_input_floor(
    tmp_path: Path, function_separator: list[dict[str, Any]]
) -> None:
    x = loud_input(tmp_path / "in.wav")
    lufs = dsp.loudness_lufs(x.astype(np.float32))
    assert lufs is not None
    target = models.separate(
        "f", two_outputs({"gain": {"target_lufs": -20}}), tmp_path / "in.wav", tmp_path / "t"
    )
    assert target.gain_db == pytest.approx(-20 - lufs)
    floor = {"gain": {"target_lufs": -20, "min_input_lufs": lufs + 1}}
    skipped = models.separate("f", two_outputs(floor), tmp_path / "in.wav", tmp_path / "s")
    plain = models.separate("f", two_outputs({}), tmp_path / "in.wav", tmp_path / "p")
    assert skipped.gain_db == 0.0
    np.testing.assert_array_equal(outputs_of(skipped)["a"], outputs_of(plain)["a"])


def test_shifts_roll_the_input_roll_the_outputs_back_and_average_them(
    tmp_path: Path, function_separator: list[dict[str, Any]]
) -> None:
    x = loud_input(tmp_path / "in.wav")
    n = len(x)
    out = outputs_of(
        models.separate("f", two_outputs({"shifts": 3}), tmp_path / "in.wav", tmp_path / "s")
    )
    # Output a is pointwise: rolling and rolling back changes nothing.
    np.testing.assert_allclose(out["a"], np.tanh(x), atol=1e-6)
    # Output b weights by position: pass k sees x rolled by k * (n // 3), so sample i was at
    # position (i + k * (n // 3)) % n.
    positions = (np.arange(n)[None, :] + (np.arange(3) * (n // 3))[:, None]) % n
    weight = (positions % 1000 / 1000.0).mean(axis=0)[:, None]
    np.testing.assert_allclose(out["b"], x * weight, atol=1e-6)
    again = outputs_of(
        models.separate("f", two_outputs({"shifts": 3}), tmp_path / "in.wav", tmp_path / "r")
    )
    np.testing.assert_array_equal(again["b"], out["b"])
    assert not (tmp_path / "s" / ".passes").exists()


def test_a_48_khz_model_gets_48_khz_input_and_returns_44_1_khz(
    tmp_path: Path, function_separator: list[dict[str, Any]]
) -> None:
    x = loud_input(tmp_path / "in.wav")
    result = models.separate(
        "f", two_outputs({"sample_rate": 48000}), tmp_path / "in.wav", tmp_path / "r"
    )
    assert function_separator[0]["sample_rate"] == 48000
    out = outputs_of(result)
    assert out["a"].shape == x.shape
    error = out["a"][1000:-1000] - np.tanh(x)[1000:-1000]
    assert 10 * np.log10(np.sum(np.tanh(x) ** 2) / np.sum(error**2)) > 60


def test_the_chunk_sets_the_segment_and_a_short_input_does_not_stick(
    tmp_path: Path, function_separator: list[dict[str, Any]]
) -> None:
    short = tmp_path / "short.wav"
    long = tmp_path / "long.wav"
    loud_input(short, seconds=2.0)
    loud_input(long, seconds=11.0)
    spec = two_outputs({"chunk": 588800})
    for audio in (short, long, short, long):
        models.separate("f", spec, audio, tmp_path / audio.stem)
    default = two_outputs({})
    for audio in (short, long):
        models.separate("f", default, audio, tmp_path / f"d-{audio.stem}")
    chunked, plain = (s.segments for s in FunctionSeparator.instances)
    assert chunked == [(True, 1151)] * 4
    # The library's own switch for short input applies to that run only.
    assert plain == [(True, 256), (False, 256)]
    with pytest.raises(StageError) as err:
        models.separate("f", two_outputs({"chunk": 588801}), long, tmp_path / "bad")
    assert err.value.code == "separation_config_invalid"


def test_input_shorter_than_the_chunk_is_padded_for_the_model_and_trimmed_back(
    tmp_path: Path, function_separator: list[dict[str, Any]]
) -> None:
    """audio-separator 0.44.5 fails on input shorter than its chunk."""
    x = loud_input(tmp_path / "in.wav", seconds=3.0)
    out = outputs_of(
        models.separate("f", two_outputs({"chunk": 588800}), tmp_path / "in.wav", tmp_path / "c")
    )
    assert FunctionSeparator.instances[0].lengths == [588800]
    np.testing.assert_allclose(out["a"], np.tanh(x), atol=1e-6)
    long = tmp_path / "long.wav"
    loud_input(long, seconds=14.0)
    models.separate("f", two_outputs({"chunk": 588800}), long, tmp_path / "l")
    assert FunctionSeparator.instances[0].lengths[-1] == 14 * RATE  # long enough: untouched


class FakeModels:
    """Stands in for audio-separator: fails the models in `broken`, else writes each output as
    a scaled copy of the input."""

    def __init__(self, broken: dict[str, str], silent: tuple[str, ...] = ()) -> None:
        self.broken = broken
        self.silent = silent  # outputs written as silence (a solo instrument has no drums)
        self.calls: list[str] = []

    def separate(self, name: str, spec: ModelSpec, audio: Path, output_dir: Path) -> models.Result:
        self.calls.append(name)
        if name in self.broken:
            raise StageError(self.broken[name])
        output_dir.mkdir(parents=True, exist_ok=True)
        data, _ = sf.read(str(audio), dtype="float32", always_2d=True)
        files: dict[str, Path] = {}
        for stem in spec.outputs:
            path = output_dir / f"{stem}.wav"
            level = 0.0 if stem in self.silent else 1 / len(spec.outputs)
            sf.write(str(path), data * level, RATE, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
            files[stem] = path
        return models.Result(files=files, seconds=0.5, peak_mb=0.0)


def run_with(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, broken: dict[str, str]
) -> tuple[FakeModels, StageJob]:
    fake = FakeModels(broken)
    monkeypatch.setattr(models, "separate", fake.separate)
    return fake, make_job(tmp_path, separate.plan(config.load(), SONG))


def test_first_model_failing_falls_back_to_the_next(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake, job = run_with(tmp_path, monkeypatch, {"bs_roformer_sw": "separation_oom"})
    out = separate.run(job)
    assert fake.calls == ["bs_roformer_sw", "htdemucs_6s"]
    assert (out.status, out.fallback_reason) == ("fallback", "separation_fallback_model")
    doc = contracts.Separation.model_validate(json.loads(Path(out.files["separation"]).read_text()))
    assert doc.provider == "htdemucs_6s"
    assert [m.model_id for m in doc.models] == ["htdemucs_6s"]
    assert [(a.model, a.error_code) for a in doc.failed_attempts] == [
        ("bs_roformer_sw", "separation_oom")
    ]
    assert {s.name for s in doc.stems} == SIX
    for stem in doc.stems:
        path = Path(job.cache_dir) / "separated" / stem.file
        assert hashlib.sha256(path.read_bytes()).hexdigest() == stem.sha256
        assert sf.info(str(path)).frames == stem.frames == 3 * RATE  # pyright: ignore[reportUnknownMemberType]


@pytest.mark.parametrize(
    ("second", "retry"), [("separation_failed", True), ("weights_missing", False)]
)
def test_every_model_failing_means_stems_unavailable(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, second: str, retry: bool
) -> None:
    """Retried (in a new process) unless the weights are simply not there."""
    broken = {"bs_roformer_sw": "weights_missing", "htdemucs_6s": second}
    fake, job = run_with(tmp_path, monkeypatch, broken)
    with pytest.raises(StageError) as err:
        separate.run(job)
    assert (err.value.code, err.value.retry) == ("stems_unavailable", retry)
    assert fake.calls == ["bs_roformer_sw", "htdemucs_6s"]


def stems_after(job: StageJob, separation: str) -> contracts.Stems:
    """stem_post over a separate run's output, in the same cache."""
    inputs = {"separation": separation}
    work = Path(job.workdir).parent / "stem_post"
    work.mkdir()
    post = StageJob(
        stage="stem_post",
        analysis_id=job.analysis_id,
        user_id=job.user_id,
        artefact_version=1,
        params=stem_post.describe({}, inputs).params,
        inputs=inputs,
        workdir=str(work),
        cache_dir=job.cache_dir,
        audio_hash=job.audio_hash,
        duration_s=job.duration_s,
        decoded_path=job.decoded_path,
    )
    out = stem_post.run(post)
    stems = contracts.Stems.model_validate_json(Path(out.files["stems"]).read_text())
    assert set(out.blobs) == {f.path for s in stems.stems for f in s.files}
    return stems


def test_a_skipped_silent_output_becomes_zeros_and_a_short_one_is_padded(tmp_path: Path) -> None:
    short = tmp_path / "short.wav"
    sf.write(str(short), np.ones((RATE - 10, 2), dtype=np.float32) * 0.1, RATE, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
    padded = separate.load_stem(short, RATE)
    assert padded.shape == (RATE, 2)
    assert float(np.abs(padded[-10:]).max()) == 0.0
    assert float(np.abs(separate.load_stem(None, RATE)).max()) == 0.0
    with pytest.raises(StageError):
        separate.load_stem(short, 2 * RATE)  # 50% short: a broken run


def test_tampered_weights_are_refused(tmp_path: Path) -> None:
    record = register.model("htdemucs-6s")
    for entry in record.weights.files:
        (tmp_path / entry.name).write_bytes(b"not the weights")
    with pytest.raises(StageError) as err:
        register.verify(record, tmp_path)
    assert err.value.code == "weights_mismatch"
    with pytest.raises(StageError) as err:
        register.verify(record, tmp_path / "empty")
    assert err.value.code == "weights_missing"


def models_dir_with(tmp_path: Path, record_ids: list[str]) -> Path:
    """A models dir that holds only these register entries (links to the real weights), plus
    the library's model list, which it would otherwise download on every load."""
    source = models.models_dir() / "audio-separator"
    target = tmp_path / "models" / "audio-separator"
    target.mkdir(parents=True)
    for name in ["download_checks.json"] + [
        entry.name for record_id in record_ids for entry in register.model(record_id).weights.files
    ]:
        try:
            os.symlink(source / name, target / name)
        except OSError:
            # Windows creates symlinks only in Developer Mode; a hard link needs no privilege.
            os.link(source / name, target / name)
    return target.parent


@pytest.mark.models
def test_real_chain_skips_missing_weights_and_runs_htdemucs_6s(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ML_MODELS_DIR", str(models_dir_with(tmp_path, ["htdemucs-6s"])))
    models.release()
    params = separate.plan(config.load(), SONG)
    out = separate.run(make_job(tmp_path, params, seconds=6.0))
    doc = contracts.Separation.model_validate(json.loads(Path(out.files["separation"]).read_text()))
    assert (out.status, doc.provider) == ("fallback", "htdemucs_6s")
    assert [(a.model, a.error_code) for a in doc.failed_attempts] == [
        ("bs_roformer_sw", "weights_missing")
    ]
    assert doc.device == models.device()
    assert {s.name for s in doc.stems} == SIX
    assert all(s.frames == 6 * RATE for s in doc.stems)
    models.release()


@pytest.mark.models
def test_a_warm_model_writes_each_run_into_its_own_directory(tmp_path: Path) -> None:
    """Regression: the loaded model kept the first run's output directory, so a second job in a
    warm island wrote its stems into the previous (deleted) workdir."""
    models.release()
    spec = config.load().models["htdemucs_6s"]
    audio = mixture(tmp_path / "mix.wav", seconds=4.0)
    first = models.separate("htdemucs_6s", spec, audio, tmp_path / "first")
    second = models.separate("htdemucs_6s", spec, audio, tmp_path / "second")
    assert {p.parent.name for p in first.files.values()} == {"first"}
    assert {p.parent.name for p in second.files.values()} == {"second"}
    assert set(second.files) == set(first.files)
    models.release()


def test_solo_bypass_measures_the_rhythm_outputs_against_the_mixture(tmp_path: Path) -> None:
    frames = 44100
    rng = np.random.default_rng(0)
    mixture = rng.standard_normal((frames, 2)).astype(np.float32)
    quiet = (1e-3 * mixture).astype(np.float32)  # -60 dB
    files: dict[str, Path] = {}
    for name, audio in (("drums", quiet), ("bass", quiet), ("piano", mixture)):
        files[name] = tmp_path / f"{name}.wav"
        sf.write(str(files[name]), audio, 44100, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
    spec = config.load().models["bs_roformer_sw"]
    energy = float(np.sum(np.square(mixture, dtype=np.float64)))
    solo = separate.solo_bypass(spec, files, "piano", frames, energy, -20.0)
    assert solo["applied"]
    assert solo["rhythm_db"] < -50
    files["drums"] = files["piano"]  # a loud drum output: a band
    band = separate.solo_bypass(spec, files, "piano", frames, energy, -20.0)
    assert not band["applied"]
    assert band["rhythm_db"] > -1


def test_a_rule_model_must_have_the_instrument() -> None:
    for rule in ("solo_check", "fallback_when_silent"):
        raw = default_document()
        raw["models"]["guitar_only"] = {
            **raw["models"]["bs_roformer_sw"],
            "outputs": {"guitar": "guitar", "other": None},
        }
        raw["rules"]["piano"][rule]["model"] = "guitar_only"
        with pytest.raises(ValidationError, match="guitar_only"):
            config.SeparationConfig.model_validate(raw)


def test_the_fallback_gets_its_own_cache_directory(tmp_path: Path) -> None:
    cfg = config.load()
    job = make_job(tmp_path, {})
    sw, keys = cfg.models["bs_roformer_sw"], cfg.models["mega53_keys"]
    sw_ref, keys_ref = models.model_ref(sw), models.model_ref(keys)
    kept = ["piano", "drums"]
    plain = separate.run_id(job, "bs_roformer_sw", sw, sw_ref, kept)
    result = models.Result(files={}, seconds=0.0, peak_mb=0.0)
    replaced = separate.run_id(
        job, "bs_roformer_sw", sw, sw_ref, kept, ("mega53_keys", keys, keys_ref, result)
    )
    assert plain != replaced
    # The directory a song-level run had before the roles were dropped (stored stems stay valid).
    roles = [("drums", "part"), ("piano", "part")]
    key = [AUDIO_HASH, "bs_roformer_sw", sw_ref.weights_sha256, sw.inference, roles]
    assert plain == hashlib.sha256(canonical_json(key).encode()).hexdigest()[:32]


def test_a_stem_within_full_scale_is_cached_as_flac_and_a_louder_one_as_float_wav(
    tmp_path: Path,
) -> None:
    """Step 28: on a loud master a stem peaks above full scale while the mixture doesn't; the
    cache must keep it exactly, or `mixture - stem` breaks."""
    t = np.arange(RATE) / RATE
    quiet = np.repeat((0.5 * np.sin(2 * np.pi * 110 * t))[:, None], 2, axis=1).astype(np.float32)
    loud = quiet * np.float32(3.2)
    path, _ = separate.store(quiet, tmp_path / "run" / "bass")
    assert path.name == "bass.flac"
    path, sha = separate.store(loud, tmp_path / "run" / "drums")
    assert path.name == "drums.wav"
    back, _ = sf.read(str(path), dtype="float32", always_2d=True)  # pyright: ignore[reportUnknownMemberType]
    assert np.array_equal(back, loud)  # nothing clipped or rescaled
    assert hashlib.sha256(path.read_bytes()).hexdigest() == sha
    contracts.SeparatedStem.model_validate(
        {
            "name": "drums",
            "role": "part",
            "file": f"{'ab' * 8}/drums.wav",
            "sha256": sha,
            "frames": RATE,
        }
    )


@pytest.mark.parametrize(
    ("accelerator", "autocast", "expected"),
    [
        ("cuda", True, "cuda-fp16"),
        ("cuda", False, "cuda-fp32"),
        ("mps", True, "mps-fp32"),
        ("cpu", True, "cpu-fp32"),
    ],
)
def test_the_device_class_follows_the_device_and_autocast(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    accelerator: str,
    autocast: bool,
    expected: str,
) -> None:
    """Step 52: a CUDA worker running the map under autocast (fp16) and the Mac (fp32) write
    different stems, so they must not share a cache key."""
    document = default_document()
    for model in document["models"].values():
        model.setdefault("inference", {})["autocast"] = autocast
    path = tmp_path / "separation.yaml"
    path.write_text(yaml.safe_dump(document), encoding="utf-8")
    monkeypatch.setenv("ML_SEPARATION_CONFIG", str(path))
    monkeypatch.setattr(models, "device", lambda: accelerator)
    config.load.cache_clear()
    try:
        assert separate.describe(SONG).device == expected
        assert separate.describe(ON_PIANO).device == expected
    finally:
        config.load.cache_clear()


def test_a_solo_check_or_fallback_model_under_autocast_makes_the_run_fp16() -> None:
    plain: dict[str, Any] = {"inference": {"htdemucs_6s": {}}}
    rule = {"inference": {"autocast": True}}
    assert not separate.uses_autocast(plain)
    assert separate.uses_autocast({**plain, "solo_check": rule})
    assert separate.uses_autocast({**plain, "fallback_when_silent": rule})


def test_the_shipped_map_runs_in_fp16_on_cuda_only(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(models, "device", lambda: "cuda")
    assert separate.describe(SONG).device == "cuda-fp16"
    monkeypatch.setattr(models, "device", lambda: "mps")
    assert separate.describe(SONG).device == "mps-fp32"


def test_the_stem_store_is_part_of_the_cache_key() -> None:
    params = separate.plan(config.load(), SONG)
    assert params["stem_store"] == separate.STEM_STORE


def test_the_library_peak_normalisation_is_off(
    tmp_path: Path, fake_separator: list[dict[str, Any]]
) -> None:
    import math

    spec = with_inference("bs_roformer_sw", {})  # a set chunk would read the fake's model config
    separator = models._separator("bs_roformer_sw", spec, tmp_path)  # pyright: ignore[reportPrivateUsage]
    assert fake_separator[0]["normalization_threshold"] == 1.0  # the most its constructor takes
    assert separator.normalization_threshold == math.inf


class LoudModels:
    """audio-separator stand-in whose drums output peaks at +10 dBFS and whose bass cancels it."""

    def separate(self, name: str, spec: ModelSpec, audio: Path, output_dir: Path) -> models.Result:
        output_dir.mkdir(parents=True, exist_ok=True)
        data, _ = sf.read(str(audio), dtype="float32", always_2d=True)  # pyright: ignore[reportUnknownMemberType]
        files: dict[str, Path] = {}
        for stem in spec.outputs:
            level = {"drums": 10.0, "bass": -9.0}.get(stem, 0.0)
            path = output_dir / f"{stem}.wav"
            sf.write(str(path), data * level, RATE, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
            files[stem] = path
        return models.Result(files=files, seconds=0.1, peak_mb=0.0)


def test_a_loud_stem_reaches_the_cache_unchanged(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(models, "separate", LoudModels().separate)
    params = separate.plan(config.load(), SONG)
    job = make_job(tmp_path, params)
    out = separate.run(job)
    doc = contracts.Separation.model_validate(json.loads(Path(out.files["separation"]).read_text()))
    stems = {s.name: s for s in doc.stems}
    drums = Path(job.cache_dir) / "separated" / stems["drums"].file
    assert drums.suffix == ".wav"
    mixture, _ = sf.read(str(job.decoded_path), dtype="float32", always_2d=True)  # pyright: ignore[reportUnknownMemberType]
    stored, _ = sf.read(str(drums), dtype="float32", always_2d=True)  # pyright: ignore[reportUnknownMemberType]
    assert float(np.abs(stored).max()) > 1.0
    assert np.allclose(stored, 10.0 * mixture, atol=1e-5)  # mixture - stem stays exact


def loud_fixture() -> Path:
    base = os.environ.get("SPLITUNE_DATASETS_DIR", str(Path("~/datasets").expanduser()))
    return Path(base) / "musdb18hq-p1" / "loud-master" / "fixtures" / "xl-punkdisco-oral-hygiene"


@pytest.mark.models
def test_a_hot_master_separates_without_rescaling_or_clipping(tmp_path: Path) -> None:
    """A limit-XL MUSDB window (eval/loud_master.py fixture): mixture at -1 dBTP, drums and bass
    stems above full scale. Before step 28 BS-Roformer-SW's drums came back rescaled to 1.0 and
    mixture - Σ outputs was only 16 dB below the mixture."""
    fixture = loud_fixture()
    if not (fixture / "mixture.wav").is_file():
        pytest.skip(f"loud fixture not built ({fixture}; eval/loud_master.py run)")
    try:
        register.verify(register.model("bs-roformer-sw"), models.models_dir() / "audio-separator")
    except StageError:
        pytest.skip("BS-Roformer-SW weights not installed")
    mixture, _ = sf.read(str(fixture / "mixture.wav"), dtype="float32", always_2d=True)  # pyright: ignore[reportUnknownMemberType]
    job = make_job(tmp_path, separate.plan(config.load(), SONG), 30.0)
    sf.write(str(job.decoded_path), mixture, RATE, format="FLAC", subtype="PCM_24")  # pyright: ignore[reportUnknownMemberType]
    models.release()
    out = separate.run(job)
    doc = contracts.Separation.model_validate(json.loads(Path(out.files["separation"]).read_text()))
    raw_dir = Path(job.workdir) / "separated" / "bs_roformer_sw"
    outputs = {
        p.stem: sf.read(str(p), dtype="float32", always_2d=True)[0] for p in raw_dir.glob("*.wav")
    }  # pyright: ignore[reportUnknownMemberType]
    for stem in doc.stems:
        stored, _ = sf.read(
            str(Path(job.cache_dir) / "separated" / stem.file), dtype="float32", always_2d=True
        )  # pyright: ignore[reportUnknownMemberType]
        assert np.allclose(stored, outputs[stem.name][: len(stored)], atol=2**-22)
    assert float(np.abs(outputs["drums"]).max()) > 1.0  # not rescaled to full scale
    fed, _ = sf.read(str(job.decoded_path), dtype="float32", always_2d=True)  # pyright: ignore[reportUnknownMemberType]
    total = np.sum([a[: len(fed)] for a in outputs.values()], axis=0)
    residual = 10 * np.log10(np.sum((fed - total) ** 2) / np.sum(fed**2))
    assert residual < -25  # -31.5 dB measured; -16.5 dB with the library's rescaling
    models.release()


@pytest.mark.models
def test_a_synth_keys_window_sw_misses_gets_the_fallback(
    tmp_path: Path, keys: dict[str, float | None]
) -> None:
    """MoisesDB window 765d5131-piano (eval/p1_moisesdb.py): synth keys that BS-Roformer-SW
    outputs as silence; the tagger scores piano 0.0615 there. Step 29 measured the fallback's
    keys + synth at 4.46 dB uSDR against the piano + other_keys reference."""
    base = os.environ.get("SPLITUNE_DATASETS_DIR", str(Path("~/datasets").expanduser()))
    window = Path(base) / "moisesdb-p1" / "765d5131-piano"
    if not (window / "mixture.wav").is_file():
        pytest.skip(f"MoisesDB window absent ({window}; eval/p1_moisesdb.py)")
    try:
        for record in ("htdemucs-6s", "bs-roformer-sw", "bs-roformer-mega53-keys5"):
            register.verify(register.model(record), models.models_dir() / "audio-separator")
    except StageError:
        pytest.skip("separation weights not installed (scripts/fetch_models.py)")
    mixture, _ = sf.read(str(window / "mixture.wav"), dtype="float32", always_2d=True)  # pyright: ignore[reportUnknownMemberType]
    keys["prob"] = 0.0615
    job = make_job(tmp_path, separate.plan(config.load(), ON_PIANO), 30.0)
    sf.write(str(job.decoded_path), mixture, RATE, format="FLAC", subtype="PCM_24")  # pyright: ignore[reportUnknownMemberType]
    models.release()
    out = separate.run(job)
    models.release()
    doc = contracts.Separation.model_validate(json.loads(Path(out.files["separation"]).read_text()))
    check = doc.fallback_when_silent
    assert check is not None
    assert check.applied
    assert check.target_db < -40
    assert check.provider == "bs_roformer:mega53-keys"
    target = next(s for s in doc.stems if s.name == "piano")
    stem, _ = sf.read(str(Path(job.cache_dir) / "separated" / target.file), always_2d=True)  # pyright: ignore[reportUnknownMemberType]
    reference, _ = sf.read(str(window / "piano.wav"), always_2d=True)  # pyright: ignore[reportUnknownMemberType]
    n = min(len(stem), len(reference))
    usdr = 10 * np.log10(np.sum(reference[:n] ** 2) / np.sum((reference[:n] - stem[:n]) ** 2))
    assert usdr > 3  # 4.46 dB in the step 29 matrix (the stage's 24-bit decode feeds it here)


def band_mix(path: Path, seconds: float) -> Path:
    """A deterministic little band: bass line, pulsed noise drums and a chord pad."""
    rng = np.random.default_rng(29)
    n = int(seconds * RATE)
    t = np.arange(n) / RATE
    bass = 0.3 * np.sin(2 * np.pi * 55 * t) * (np.sin(2 * np.pi * 2 * t) > 0)
    drums = 0.4 * rng.standard_normal(n) * np.exp(-((t * 4) % 1) * 30)
    pad = 0.1 * sum(np.sin(2 * np.pi * f * t) for f in (261.6, 329.6, 392.0))
    mix = bass + drums + pad
    sf.write(
        str(path), np.stack([mix, 0.9 * mix], axis=1).astype(np.float32), RATE, subtype="FLOAT"
    )  # pyright: ignore[reportUnknownMemberType]
    return path


@pytest.mark.models
def test_wrapper_settings_change_a_real_roformer_and_stay_deterministic(tmp_path: Path) -> None:
    """BS-Roformer-SW on 15 s: a run is bit-identical to a repeat; `chunk`, `shifts` and (CUDA)
    `autocast` change the output and repeat bit-identically; a short input in between leaves the
    next long run as it was (the library's under-10 s switch no longer sticks to the warm
    model)."""
    try:
        register.verify(register.model("bs-roformer-sw"), models.models_dir() / "audio-separator")
    except StageError:
        pytest.skip("BS-Roformer-SW weights not installed")
    long = band_mix(tmp_path / "long.wav", 15.0)
    short = band_mix(tmp_path / "short.wav", 5.0)
    spec = with_inference("bs_roformer_sw", {})  # the library's defaults, not the map's

    def bass(run: str, model: ModelSpec, audio: Path = long) -> NDArray[np.float64]:
        result = models.separate("bs_roformer_sw", model, audio, tmp_path / run)
        data, _ = sf.read(str(result.files["bass"]), dtype="float64", always_2d=True)
        return np.asarray(data, dtype=np.float64)

    models.release()
    first = bass("first", spec)
    bass("short", spec, short)
    np.testing.assert_array_equal(bass("after-short", spec), first)
    chunked = bass("chunk", with_inference("bs_roformer_sw", {"chunk": 588800}))
    shifted = bass("shifts", with_inference("bs_roformer_sw", {"shifts": 2}))
    np.testing.assert_array_equal(
        bass("shifts-again", with_inference("bs_roformer_sw", {"shifts": 2})), shifted
    )
    others = [chunked, shifted]
    if models.device() == "cuda":  # fp16 autocast; measured -52 to -75 dB from fp32
        autocast = with_inference("bs_roformer_sw", {"autocast": True})
        others.append(bass("autocast", autocast))
        np.testing.assert_array_equal(bass("autocast-again", autocast), others[-1])
    for other in others:
        difference = 10 * np.log10(np.sum((other - first) ** 2) / np.sum(first**2))
        assert -90 < difference < -10  # a different run of the same separation
    models.release()


# --- the plan and what a run keeps (29 §3.2) --------------------------------------------------


def test_a_plan_has_the_chain_and_only_the_current_parts_rules() -> None:
    cfg = config.load()
    planned = separate.plan(cfg, ON_PIANO)
    rules = cfg.rules["piano"]
    assert rules.solo_check is not None
    assert rules.fallback_when_silent is not None
    base = {
        "scope": "song",
        "chain": ["bs_roformer_sw", "htdemucs_6s"],
        "inference": {
            "bs_roformer_sw": cfg.models["bs_roformer_sw"].inference,
            "htdemucs_6s": cfg.models["htdemucs_6s"].inference,
        },
        "presence": presence.RULE,
        "config_version": cfg.version,
        "stem_store": separate.STEM_STORE,
    }
    assert planned == {
        **base,
        "part": "piano",
        "solo_check": {
            **rules.solo_check.model_dump(),
            "inference": cfg.models["htdemucs_6s"].inference,
        },
        "fallback_when_silent": {
            **rules.fallback_when_silent.model_dump(),
            "inference": cfg.models["mega53_keys"].inference,
            "tagger": tagger.model_ref().weights_sha256,
        },
    }
    # Learners of the other parts share one cache entry.
    for part in ("guitar", "bass", "drums", "vocals", "other", None):
        assert separate.plan(cfg, {"scope": "song", "part": part}) == base, part


def test_a_request_without_the_song_scope_is_refused() -> None:
    with pytest.raises(StageError) as err:
        separate.plan(config.load(), {"instrument": "guitar"})
    assert (err.value.code, err.value.retry) == ("invalid_params", False)


def test_the_chain_is_checked_against_the_parts() -> None:
    raw = default_document()
    del raw["models"]["htdemucs_6s"]["outputs"]["piano"]
    with pytest.raises(ValidationError, match="htdemucs_6s"):
        config.SeparationConfig.model_validate(raw)


def test_every_mapped_output_is_a_part() -> None:
    cfg = config.load()
    for model in cfg.chain:
        assert set(separate.parts(cfg.models[model])) == SIX
    assert separate.parts(two_outputs({})) == ["a"]  # `b` maps to no instrument


def song_run(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    fake: FakeModels,
    request: dict[str, Any] = SONG,
) -> tuple[StageJob, contracts.Separation, str]:
    monkeypatch.setattr(models, "separate", fake.separate)
    job = make_job(tmp_path, separate.plan(config.load(), request))
    path = separate.run(job).files["separation"]
    return job, contracts.Separation.model_validate_json(Path(path).read_text()), path


@pytest.mark.parametrize(
    ("broken", "provider"),
    [
        ({}, "bs_roformer:BS-Roformer-SW"),
        ({"bs_roformer_sw": "separation_oom"}, "htdemucs_6s"),
    ],
)
def test_a_run_keeps_six_parts_and_writes_no_mix_minus(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, broken: dict[str, str], provider: str
) -> None:
    fake = FakeModels(broken)
    job, doc, path = song_run(tmp_path, monkeypatch, fake)
    assert "htdemucs_6s" not in fake.calls or broken  # no solo check: the song is not on piano
    assert (doc.scope, doc.target, doc.mix_minus, doc.provider) == ("song", None, "none", provider)
    assert "target" not in json.loads(Path(path).read_text())
    assert {(s.name, s.instrument, s.role) for s in doc.stems} == {(i, i, "part") for i in SIX}
    assert (doc.solo_bypass, doc.fallback_when_silent) == (None, None)
    assert (doc.alignment_offset_samples, {s.empty for s in doc.stems}) == (0, {False})
    stems = stems_after(job, path)
    assert [(s.stem_id, s.kind, s.instrument) for s in stems.stems] == [
        (i, "isolated", i) for i in ("bass", "drums", "guitar", "piano", "vocals", "other")
    ]
    assert stems.alignment_offset_samples == 0
    hint = "rough" if broken else "good"  # the chain's second model is worse on every part
    assert all(not s.empty and s.quality_hint == hint for s in stems.stems)


def test_a_late_run_records_its_lag_and_its_empty_parts(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """What the notes and chords stages read instead of waiting for stem_post."""

    class Late(FakeModels):
        def separate(
            self, name: str, spec: ModelSpec, audio: Path, output_dir: Path
        ) -> models.Result:
            result = super().separate(name, spec, audio, output_dir)
            for path in result.files.values():
                data, _ = sf.read(str(path), dtype="float32", always_2d=True)
                late = dsp.shift(np.asarray(data, dtype=np.float32), 100)
                sf.write(str(path), late, RATE, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
            return result

    # Noise, so that one lag fits best (a steady tone repeats itself).
    noise = 0.1 * np.random.default_rng(1).standard_normal((3 * RATE, 2)).astype(np.float32)

    def noisy(path: Path, seconds: float = 3.0) -> Path:
        sf.write(str(path), noise[: int(seconds * RATE)], RATE, subtype="PCM_24")  # pyright: ignore[reportUnknownMemberType]
        return path

    monkeypatch.setattr(sys.modules[__name__], "mixture", noisy)
    job, doc, path = song_run(tmp_path, monkeypatch, Late({}, ("vocals",)))
    assert doc.alignment_offset_samples == -100
    assert {s.name for s in doc.stems if s.empty} == {"vocals"}
    stems = stems_after(job, path)
    assert stems.alignment_offset_samples == -100
    assert {s.stem_id for s in stems.stems} == SIX - {"vocals"}


def test_a_solo_piano_song_has_one_part_and_it_is_the_recording_itself(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, keys: dict[str, float | None]
) -> None:
    """A model's split of a solo piano leaves some of it in other outputs (htdemucs_6s put a
    third in "other" and a guitar part in the list, step s49): the song's one part is the piano
    and its stem is the mixture, bit for bit what the notes stage transcribes."""
    keys["prob"] = 0.65
    fake = FakeModels({}, ("drums", "bass", "vocals"))
    job, doc, path = song_run(tmp_path, monkeypatch, fake, ON_PIANO)
    assert fake.calls == ["htdemucs_6s"]  # the solo check decides and the chain is skipped
    assert doc.solo_bypass is not None
    assert (doc.solo_bypass.applied, doc.solo_bypass.instrument) == (True, "piano")
    assert doc.provider == "htdemucs_6s"
    assert [(s.name, s.instrument, s.role) for s in doc.stems] == [("piano", "piano", "part")]
    assert doc.fallback_when_silent is None  # a solo piano needs no keys fallback
    stored, _ = sf.read(
        str(Path(job.cache_dir) / "separated" / doc.stems[0].file), dtype="float32", always_2d=True
    )
    mix, _ = sf.read(job.decoded_path or "", dtype="float32", always_2d=True)
    np.testing.assert_allclose(stored, mix, atol=2.0**-23)  # the 24-bit FLAC of the mixture
    stems = stems_after(job, path)
    assert [(s.stem_id, s.quality_hint) for s in stems.stems] == [("piano", "good")]
    assert stems.stems[0].energy_ratio_to_mix == pytest.approx(1.0, abs=1e-3)
    assert stems.alignment_offset_samples == 0


def test_a_band_song_on_piano_runs_the_solo_check_and_then_the_chain(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = FakeModels({})
    _, doc, _ = song_run(tmp_path, monkeypatch, fake, ON_PIANO)
    assert fake.calls == ["htdemucs_6s", "bs_roformer_sw"]
    assert doc.provider == "bs_roformer:BS-Roformer-SW"
    assert doc.solo_bypass is not None
    assert (doc.solo_bypass.applied, doc.solo_bypass.instrument) == (False, "piano")
    assert [m.model_id for m in doc.models] == [
        models.model_ref(config.load().models["bs_roformer_sw"]).model_id
    ]


def test_a_silent_piano_the_tagger_hears_gets_the_fallback_and_is_rough(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, keys: dict[str, float | None]
) -> None:
    keys["prob"] = 0.65
    fake = FakeModels({}, ("piano",))
    job, doc, path = song_run(tmp_path, monkeypatch, fake, ON_PIANO)
    assert fake.calls == ["htdemucs_6s", "bs_roformer_sw", "mega53_keys"]
    check = doc.fallback_when_silent
    assert check is not None
    assert (check.applied, check.instrument, check.present_prob) == (True, "piano", 0.65)
    assert check.provider == "bs_roformer:mega53-keys"
    cfg = config.load()
    assert [m.model_id for m in doc.models] == [
        models.model_ref(cfg.models[name]).model_id for name in ("bs_roformer_sw", "mega53_keys")
    ]
    stored = {
        s.name: sf.read(str(Path(job.cache_dir) / "separated" / s.file), always_2d=True)[0]
        for s in doc.stems
    }
    mix, _ = sf.read(job.decoded_path or "", always_2d=True)
    # FakeModels writes each output as mixture / len(outputs); keys + synth are summed.
    outputs = cfg.models["mega53_keys"].outputs
    mapped = sum(1 for i in outputs.values() if i == "piano")
    assert mapped == 2
    np.testing.assert_allclose(stored["piano"], mix * mapped / len(outputs), atol=1e-6)
    np.testing.assert_allclose(sum(stored.values()), mix, atol=1e-5)  # "other" is the rest
    stems = {s.stem_id: s for s in stems_after(job, path).stems}
    # FakeModels leaves next to nothing for the rest of the mixture: "other" is empty, so left out.
    assert set(stems) == SIX - {"other"}
    assert (stems["piano"].quality_hint, stems["piano"].provider) == (
        "rough",
        "bs_roformer:mega53-keys",
    )
    rest = ("bass", "drums", "guitar", "vocals")
    assert {stems[i].quality_hint for i in rest} == {"good"}
    assert {stems[i].provider for i in rest} == {"bs_roformer:BS-Roformer-SW"}


@pytest.mark.parametrize(
    ("request_", "silent", "prob", "broken", "last"),
    [
        (ON_PIANO, ("piano",), 0.01, {}, "bs_roformer_sw"),  # no keys: SW's silence stays
        (ON_PIANO, ("piano",), None, {}, "bs_roformer_sw"),  # the tagger can't tell
        (ON_PIANO, (), 0.65, {}, "bs_roformer_sw"),  # SW has the piano
        (ON_PIANO, ("piano",), 0.65, {"mega53_keys": "weights_missing"}, "mega53_keys"),
        # The tagger hears a piano in whole songs that have none: only for songs on piano.
        ({**SONG, "part": "bass"}, ("piano",), 0.65, {}, "bs_roformer_sw"),
    ],
)
def test_the_chain_stem_stays_without_a_reason_to_replace_it(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    keys: dict[str, float | None],
    request_: dict[str, Any],
    silent: tuple[str, ...],
    prob: float | None,
    broken: dict[str, str],
    last: str,
) -> None:
    keys["prob"] = prob
    fake = FakeModels(broken, silent)
    job, doc, path = song_run(tmp_path, monkeypatch, fake, request_)
    assert fake.calls[-1] == last
    check = doc.fallback_when_silent
    assert (check is not None) is (request_ is ON_PIANO)
    assert check is None or (check.applied, check.provider) == (False, None)
    assert len(doc.models) == 1
    assert {s.name for s in doc.stems if s.empty} == set(silent)
    stems = {s.stem_id: s for s in stems_after(job, path).stems}
    assert set(stems) == SIX - set(silent)
    assert {s.quality_hint for s in stems.values()} == {"good"}
