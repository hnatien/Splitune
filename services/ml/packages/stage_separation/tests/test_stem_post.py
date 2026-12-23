"""`stem_post`: alignment, activity, encodes verified against the PCM, and the stage output."""

from __future__ import annotations

import hashlib
import json
import threading
import time
import uuid
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
from numpy.typing import NDArray
from splitune_ml_core import contracts
from splitune_ml_core.errors import StageError
from splitune_ml_core.keys import cache_key
from splitune_ml_core.stage_api import StageJob
from stage_separation import dsp, encode, stem_post

RATE = 44100
AUDIO_HASH = "ef" * 32


def tone(seconds: float, hz: float, level: float, *, seed: int = 0) -> NDArray[np.float32]:
    rng = np.random.default_rng(seed)
    t = np.arange(int(seconds * RATE)) / RATE
    wave = level * (np.sin(2 * np.pi * hz * t) + 0.3 * rng.standard_normal(t.size))
    return np.stack([wave, 0.8 * wave], axis=1).astype(np.float32)


def encoder_inputs(monkeypatch: pytest.MonkeyPatch) -> dict[str, NDArray[np.float32]]:
    """The PCM `stem_post` hands the AAC encoder, by stem id. A derived stem is checked there: the
    AAC's error depends on the encoder (AudioToolbox on the Mac, ffmpeg elsewhere), and
    `verify_aac` already holds each encode to its PCM's length and start."""
    seen: dict[str, NDArray[np.float32]] = {}
    real = encode.encode_aac

    def spy(wav: Path, out: Path) -> encode.Encoder:
        data, _ = sf.read(str(wav), dtype="float32", always_2d=True)  # pyright: ignore[reportUnknownMemberType, reportUnknownVariableType]
        seen[out.stem] = np.asarray(data, dtype=np.float32)
        return real(wav, out)

    monkeypatch.setattr(encode, "encode_aac", spy)
    return seen


def test_alignment_recovers_a_shift() -> None:
    mixture = tone(8, 330, 0.2)
    late = dsp.shift(mixture, 137)  # the stem arrives 137 samples late
    assert dsp.alignment_lag(mixture, late) == -137
    assert dsp.alignment_lag(mixture, dsp.shift(mixture, -50)) == 50
    assert dsp.alignment_lag(mixture, np.zeros_like(mixture)) == 0
    np.testing.assert_array_equal(dsp.shift(dsp.shift(mixture, 137), -137)[:-137], mixture[:-137])


def test_activity_finds_the_section_where_a_stem_plays() -> None:
    bed = tone(12, 110, 0.2, seed=1)
    part = np.zeros_like(bed)
    part[4 * RATE : 8 * RATE] = tone(4, 660, 0.2, seed=2)
    act = dsp.activity(part, bed + part)
    assert len(act.spans) == 1
    t0, t1, ratio = act.spans[0]
    assert 3.4 <= t0 <= 4.1
    assert 7.9 <= t1 <= 8.6
    assert 0.3 < ratio < 0.7
    assert dsp.activity(np.zeros_like(bed), bed).spans == []
    assert dsp.loudness_lufs(np.zeros_like(bed)) is None
    loud = dsp.loudness_lufs(bed)
    assert loud is not None
    assert -30 < loud < -5


@pytest.mark.parametrize("frames", [3 * RATE + 1, 2 * RATE, 1024 * 77])
def test_aac_encode_declares_and_decodes_the_exact_length(tmp_path: Path, frames: int) -> None:
    audio = tone(4, 440, 0.2)[:frames]
    wav = tmp_path / "in.wav"
    sf.write(str(wav), audio, RATE, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
    out = tmp_path / "out.m4a"
    encode.encode_aac(wav, out)
    assert encode.declared_frames(out) == frames
    encode.verify_aac(out, audio)
    decoded = encode.decode(out)
    assert 0 <= len(decoded) - frames < 2048  # ffmpeg keeps the end padding; browsers trim it
    assert encode.start_lag(decoded, audio) == 0


def test_verification_rejects_a_shifted_or_short_encode(tmp_path: Path) -> None:
    audio = tone(4, 440, 0.2)
    wav = tmp_path / "in.wav"
    sf.write(str(wav), dsp.shift(audio, 300), RATE, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
    encode.encode_aac(wav, tmp_path / "shifted.m4a")
    with pytest.raises(StageError) as err:
        encode.verify_aac(tmp_path / "shifted.m4a", audio)
    assert err.value.code == "encode_verification_failed"
    sf.write(str(wav), audio[:-RATE], RATE, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
    encode.encode_aac(wav, tmp_path / "short.m4a")
    with pytest.raises(StageError):
        encode.verify_aac(tmp_path / "short.m4a", audio)


def test_opus_encode_is_within_one_sample(tmp_path: Path) -> None:
    audio = tone(3, 440, 0.2)[: 3 * RATE - 7]
    wav = tmp_path / "in.wav"
    sf.write(str(wav), audio, RATE, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
    encode.encode_opus(wav, tmp_path / "out.webm")
    encode.verify_opus(tmp_path / "out.webm", audio)


def write_raw(cache: Path, run: str, name: str, audio: NDArray[np.float32]) -> dict[str, Any]:
    path = cache / "separated" / run / f"{name}.flac"
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(path), audio, RATE, format="FLAC", subtype="PCM_24")  # pyright: ignore[reportUnknownMemberType]
    return {
        "name": name,
        "file": f"{run}/{name}.flac",
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "frames": len(audio),
    }


def header(kind: str, seconds: float) -> dict[str, Any]:
    return {
        "schema_version": contracts.SCHEMA_VERSION,
        "artefact": kind,
        "artefact_version": 1,
        "analysis_id": str(uuid.uuid4()),
        "user_id": "pytest-stem-post",
        "audio_hash": AUDIO_HASH,
        "sample_rate": 44100,
        "duration_s": seconds,
        "models": [
            {
                "model_id": "htdemucs_6s",
                "version": "4.0.1",
                "weights_sha256": "5a" * 32,
                "provider": "self_hosted",
                "register_tier": "amber",
            }
        ],
        "params": {},
        "created_at": "2026-10-21T00:00:00Z",
    }


RUN = "0123456789abcdef0123456789abcdef"


def stage_job(
    tmp_path: Path,
    mixture: NDArray[np.float32],
    parts: dict[str, NDArray[np.float32]],
    *,
    lag: int | None = 0,
    empty: tuple[str, ...] = (),
    provider: str = "htdemucs_6s",
) -> StageJob:
    """A stem_post job over these raw stems. `lag` None: a separation.json from before `separate`
    recorded the lag and the empty parts."""
    seconds = len(mixture) / RATE
    stems = [
        {
            **write_raw(tmp_path / "cache", RUN, name, audio),
            "instrument": name,
            "role": "part",
            **({} if lag is None else {"empty": name in empty}),
        }
        for name, audio in parts.items()
    ]
    separation = {
        **header("separation", seconds),
        "scope": "song",
        "provider": provider,
        "mix_minus": "none",
        "device": "cpu",
        "stems": stems,
        "failed_attempts": [],
        **({} if lag is None else {"alignment_offset_samples": lag}),
    }
    path = tmp_path / "separation.json"
    path.write_text(json.dumps(separation))
    decoded = tmp_path / "decoded.flac"
    sf.write(str(decoded), mixture, RATE, format="FLAC", subtype="PCM_24")  # pyright: ignore[reportUnknownMemberType]
    inputs = {"separation": str(path)}
    work = tmp_path / "work"
    work.mkdir()
    return StageJob(
        stage="stem_post",
        analysis_id=str(uuid.uuid4()),
        user_id="pytest-stem-post",
        artefact_version=1,
        params=stem_post.describe({}, inputs).params,
        inputs=inputs,
        workdir=str(work),
        cache_dir=str(tmp_path / "cache"),
        audio_hash=AUDIO_HASH,
        duration_s=seconds,
        decoded_path=str(decoded),
    )


def band(seconds: float = 10.0) -> dict[str, NDArray[np.float32]]:
    """Guitar 2-8 s over bass, drums, vocals and "other"; the piano output is silent."""
    guitar = np.zeros((int(seconds * RATE), 2), dtype=np.float32)
    guitar[2 * RATE : 8 * RATE] = tone(6, 523, 0.15, seed=4)
    return {
        "guitar": guitar,
        "bass": tone(seconds, 55, 0.15, seed=5),
        "drums": tone(seconds, 90, 0.15, seed=3),
        "piano": np.zeros_like(guitar),
        "vocals": tone(seconds, 880, 0.1, seed=6),
        "other": tone(seconds, 1320, 0.1, seed=7),
    }


def mix_of(parts: dict[str, NDArray[np.float32]]) -> NDArray[np.float32]:
    return np.sum(list(parts.values()), axis=0, dtype=np.float32)


def load(out_path: str) -> dict[str, Any]:
    return json.loads(Path(out_path).read_text())


@pytest.mark.parametrize("recorded", [True, False])
def test_stem_post_aligns_the_parts_and_leaves_the_empty_one_out(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, recorded: bool
) -> None:
    """The stems come back 64 samples early. `separate` recorded that and the silent piano; for a
    separation from before it did, stem_post measures the same."""
    pcm = encoder_inputs(monkeypatch)
    parts = band()
    mixture = mix_of(parts)
    early = {name: dsp.shift(audio, -64) for name, audio in parts.items()}
    lag = 64 if recorded else None
    job = stage_job(tmp_path, mixture, early, lag=lag, empty=("piano",))
    out = stem_post.run(job)
    stems = contracts.Stems.model_validate(load(out.files["stems"]))
    assert stems.alignment_offset_samples == 64
    assert [(s.stem_id, s.kind, s.instrument) for s in stems.stems] == [
        (name, "isolated", name) for name in ("guitar", "bass", "drums", "vocals", "other")
    ]
    assert all(not s.empty and s.quality_hint == "good" for s in stems.stems)
    mix_loudness = dsp.loudness_lufs(mixture)
    assert mix_loudness is not None
    assert stems.mix_gain_db == pytest.approx(dsp.TARGET_LUFS - mix_loudness, abs=0.05)
    assert set(out.blobs) == {f.path for s in stems.stems for f in s.files}
    assert all(f.codec == "aac" for s in stems.stems for f in s.files)  # opus is off by default
    # What is encoded is the part where the mixture has it, up to the 24-bit raw stems.
    residual = pcm["guitar"][:-64] - parts["guitar"][: len(pcm["guitar"]) - 64]
    assert 10 * np.log10((residual**2).sum() / (parts["guitar"] ** 2).sum()) < -100

    document = contracts.Presence.model_validate(load(out.files["presence"]))
    p = {i.instrument: i for i in document.instruments}
    assert set(p) == set(parts)
    (t0, t1) = (p["guitar"].activity[0].t0, p["guitar"].activity[0].t1)
    assert 1.4 <= t0 <= 2.1
    assert 7.9 <= t1 <= 8.6
    assert p["vocals"].present_prob > 0.5
    # the empty piano: presence only, no stem and no file
    assert p["piano"].present_prob <= 0.1
    assert p["piano"].activity == []


def test_the_recorded_empty_parts_win_over_a_second_measurement(tmp_path: Path) -> None:
    """The notes stage skipped the part `separate` called empty: the mixer must agree."""
    parts = {k: v for k, v in band().items() if k in ("guitar", "drums")}
    job = stage_job(tmp_path, mix_of(parts), parts, empty=("guitar",))
    stems = load(stem_post.run(job).files["stems"])["stems"]
    assert [s["stem_id"] for s in stems] == ["drums"]


@pytest.mark.parametrize("applied", [True, False])
def test_a_part_the_fallback_model_replaced_is_rough_and_credited_to_it(
    tmp_path: Path, applied: bool
) -> None:
    parts = {k: v for k, v in band().items() if k in ("drums", "other")}
    parts["piano"] = tone(10.0, 330, 0.1, seed=8)
    job = stage_job(tmp_path, mix_of(parts), parts)
    path = Path(job.inputs["separation"])
    separation = load(str(path))
    check = {"instrument": "piano", "target_db": -80.0, "present_prob": 0.6, "applied": False}
    if applied:
        check |= {"applied": True, "provider": "bs_roformer:keys"}
    path.write_text(json.dumps({**separation, "fallback_when_silent": check}))
    job.params = stem_post.describe({}, job.inputs).params
    stems = {s["stem_id"]: s for s in load(stem_post.run(job).files["stems"])["stems"]}
    assert stems["piano"]["provider"] == ("bs_roformer:keys" if applied else "htdemucs_6s")
    assert stems["piano"]["quality_hint"] == ("rough" if applied else "good")
    assert stems["drums"]["provider"] == "htdemucs_6s"  # the other parts came from the chain's run
    assert stems["drums"]["quality_hint"] == "good"
    # "other" is the rest of the mixture once the fallback applied (separate, s40a): rough too.
    assert stems["other"]["quality_hint"] == ("rough" if applied else "good")


def small_job(tmp_path: Path) -> StageJob:
    parts = {"drums": tone(4.0, 90, 0.15, seed=3), "bass": tone(4.0, 55, 0.15, seed=5)}
    return stage_job(tmp_path, mix_of(parts), parts)


def test_missing_or_changed_raw_stems_fail_permanently(tmp_path: Path) -> None:
    job = small_job(tmp_path)
    raw = next((Path(job.cache_dir) / "separated").glob("*/drums.flac"))
    raw.write_bytes(raw.read_bytes()[:-100])
    with pytest.raises(StageError) as err:
        stem_post.run(job)
    assert (err.value.code, err.value.retry) == ("separated_audio_missing", False)


def test_cache_key_follows_the_raw_stems_and_what_separate_recorded(tmp_path: Path) -> None:
    job = small_job(tmp_path)
    path = Path(job.inputs["separation"])
    separation = load(str(path))

    def key(document: dict[str, Any]) -> str:
        path.write_text(json.dumps(document))
        described = stem_post.describe({}, job.inputs)
        return cache_key(
            scope="global",
            audio_id=AUDIO_HASH,
            stage="stem_post",
            model_refs=described.model_refs,
            params=described.params,
        )

    first, *rest = separation["stems"]
    same = key(
        {**separation, "analysis_id": str(uuid.uuid4()), "created_at": "2026-12-23T00:00:00Z"}
    )
    assert key(separation) == same  # another analysis of the same audio
    changed = [
        {**separation, "stems": [{**first, "sha256": "0" * 64}, *rest]},
        {**separation, "stems": [{**first, "empty": True}, *rest]},
        {**separation, "stems": rest},
        {**separation, "alignment_offset_samples": 12},
    ]
    assert len({same, *(key(document) for document in changed)}) == 5


def test_stems_encode_at_once_and_each_keeps_its_own_files(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Six stems one after another took a bass analysis 42 % longer (s40a G3): they encode in
    parallel, and each stem still gets the files encoded from its own audio."""
    parts = band()
    job = stage_job(tmp_path, mix_of(parts), parts, empty=("piano",))
    lock = threading.Lock()
    running: list[int] = [0, 0]  # now, most at once
    original = encode.encode_aac

    def slow_encode(wav: Path, out: Path) -> encode.Encoder:
        with lock:
            running[0] += 1
            running[1] = max(running[1], running[0])
        time.sleep(0.2)
        try:
            return original(wav, out)
        finally:
            with lock:
                running[0] -= 1

    monkeypatch.setattr(encode, "encode_aac", slow_encode)
    out = stem_post.run(job)
    stems = contracts.Stems.model_validate(load(out.files["stems"]))
    assert running[1] > 1
    for s in stems.stems:
        assert [f.path for f in s.files] == [f"stems/{s.stem_id}.m4a"]
        assert Path(out.blobs[f"stems/{s.stem_id}.m4a"]).name == f"{s.stem_id}.m4a"


def test_a_raw_stem_above_full_scale_is_read_back_unclipped(tmp_path: Path) -> None:
    """Step 28: separate caches a stem that peaks above full scale as float WAV; stem_post
    must see it exactly."""
    from stage_separation import separate

    t = np.arange(RATE) / RATE
    stem = np.repeat((1.6 * np.sin(2 * np.pi * 55 * t))[:, None], 2, axis=1).astype(np.float32)
    run = "ab" * 8
    path, sha = separate.store(stem, tmp_path / "separated" / run / "drums")
    entry = contracts.SeparatedStem.model_validate(
        {
            "name": "drums",
            "instrument": "drums",
            "role": "part",
            "file": f"{run}/{path.name}",
            "sha256": sha,
            "frames": RATE,
        }
    )
    raw = stem_post.load_raw(tmp_path, entry, RATE)
    assert np.array_equal(raw, stem)
