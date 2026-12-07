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


def scenario(
    tmp_path: Path, *, mix_minus: str, guitar_lag: int = 0, tag_guitar: float = 0.6
) -> tuple[StageJob, NDArray[np.float32], NDArray[np.float32]]:
    """Guitar plays 2-8 s over drums; the model's guitar comes back `guitar_lag` samples early
    and its drums are silent-bleed-free; bass is silent."""
    seconds = 10.0
    drums = tone(seconds, 90, 0.15, seed=3)
    guitar = np.zeros_like(drums)
    guitar[2 * RATE : 8 * RATE] = tone(6, 523, 0.15, seed=4)
    mixture = drums + guitar
    cache = tmp_path / "cache"
    run = "0123456789abcdef0123456789abcdef"
    returned = dsp.shift(guitar, -guitar_lag)
    stems = [
        {**write_raw(cache, run, "guitar", returned), "instrument": "guitar", "role": "target"},
        {**write_raw(cache, run, "drums", drums), "instrument": "drums", "role": "extra"},
        {
            **write_raw(cache, run, "bass", np.zeros_like(drums)),
            "instrument": "bass",
            "role": "extra",
        },
    ]
    if mix_minus == "complement":
        stems.append({**write_raw(cache, run, "other", np.zeros_like(drums)), "role": "complement"})
    probs = {"guitar": tag_guitar, "drums": 0.4, "bass": 0.05, "vocals": 0.02}
    job = stage_job(tmp_path, mixture, stems, mix_minus=mix_minus, probs=probs)
    return job, mixture, drums


def stage_job(
    tmp_path: Path,
    mixture: NDArray[np.float32],
    stems: list[dict[str, Any]],
    *,
    mix_minus: str,
    probs: dict[str, float],
    target: str | None = "guitar",
    provider: str = "htdemucs_6s",
) -> StageJob:
    """A stem_post job over raw stems already in `tmp_path/cache`, with separation.json, tags.json
    (guitar subtype electric) and the decoded mixture. Without a target the separation is a
    song-level one."""
    seconds = len(mixture) / RATE
    separation = {
        **header("separation", seconds),
        **({"scope": "song"} if target is None else {"target": target}),
        "provider": provider,
        "mix_minus": mix_minus,
        "device": "cpu",
        "stems": stems,
        "failed_attempts": [],
    }
    tags = {
        **header("tags", seconds),
        "models": [],
        "window_s": 10,
        "windows": 1,
        "instruments": [
            {
                "instrument": k,
                "present_prob": v,
                **({"subtype": "electric_guitar"} if k == "guitar" else {}),
            }
            for k, v in probs.items()
        ],
    }
    inputs = {"separation": tmp_path / "separation.json", "tags": tmp_path / "tags.json"}
    inputs["separation"].write_text(json.dumps(separation))
    inputs["tags"].write_text(json.dumps(tags))
    decoded = tmp_path / "decoded.flac"
    sf.write(str(decoded), mixture, RATE, format="FLAC", subtype="PCM_24")  # pyright: ignore[reportUnknownMemberType]
    named = {k: str(v) for k, v in inputs.items()}
    work = tmp_path / "work"
    work.mkdir()
    return StageJob(
        stage="stem_post",
        analysis_id=str(uuid.uuid4()),
        user_id="pytest-stem-post",
        artefact_version=1,
        params=stem_post.describe({}, named).params,
        inputs=named,
        workdir=str(work),
        cache_dir=str(tmp_path / "cache"),
        audio_hash=AUDIO_HASH,
        duration_s=seconds,
        decoded_path=str(decoded),
    )


def load(out_path: str) -> dict[str, Any]:
    return json.loads(Path(out_path).read_text())


def test_stem_post_aligns_derives_mix_minus_and_writes_presence(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pcm = encoder_inputs(monkeypatch)
    job, mixture, drums = scenario(tmp_path, mix_minus="subtract", guitar_lag=64)
    out = stem_post.run(job)
    stems = contracts.Stems.model_validate(load(out.files["stems"]))
    presence = contracts.Presence.model_validate(load(out.files["presence"]))
    assert stems.alignment_offset_samples == 64
    by_id = {s.stem_id: s for s in stems.stems}
    # The silent bass extra is left out of stems.json (s40a) but stays in presence.json.
    assert set(by_id) == {"guitar", "drums", "mix_minus_guitar"}
    assert by_id["mix_minus_guitar"].kind == "mix_minus"
    assert not by_id["guitar"].empty
    assert by_id["guitar"].quality_hint == "good"
    mix_loudness = dsp.loudness_lufs(mixture)
    assert mix_loudness is not None
    assert stems.mix_gain_db == pytest.approx(dsp.TARGET_LUFS - mix_loudness, abs=0.05)
    assert set(out.blobs) == {f.path for s in stems.stems for f in s.files}
    assert all(f.codec == "aac" for s in stems.stems for f in s.files)  # opus is off by default

    # mixture - aligned guitar is the drums, exactly up to the 24-bit raw stems
    derived = pcm["mix_minus_guitar"][: len(drums)]
    residual = 10 * np.log10(((derived - drums) ** 2).sum() / (drums**2).sum())
    assert residual < -100

    p = {i.instrument: i for i in presence.instruments}
    assert p["guitar"].subtype == "electric_guitar"
    (t0, t1) = (p["guitar"].activity[0].t0, p["guitar"].activity[0].t1)
    assert 1.4 <= t0 <= 2.1
    assert 7.9 <= t1 <= 8.6
    assert not p["guitar"].bleed_suspected
    assert p["bass"].present_prob <= 0.1
    assert p["vocals"].activity == []  # tagger-only entry
    assert p["vocals"].present_prob == pytest.approx(0.02)


def test_complement_mix_minus_sums_the_other_outputs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pcm = encoder_inputs(monkeypatch)
    job, _, drums = scenario(tmp_path, mix_minus="complement")
    out = stem_post.run(job)
    assert "stems/mix_minus_guitar.m4a" in out.blobs
    derived = pcm["mix_minus_guitar"][: len(drums)]
    residual = 10 * np.log10(((derived - drums) ** 2).sum() / (drums**2).sum())
    assert residual < -100


def test_energy_the_tagger_cannot_hear_is_bleed_under_a_threshold(tmp_path: Path) -> None:
    job, _, _ = scenario(tmp_path, mix_minus="subtract", tag_guitar=0.005)
    job.params = stem_post.describe({"tag_absent_below": 0.01}, job.inputs).params
    out = stem_post.run(job)
    stems = {s["stem_id"]: s for s in load(out.files["stems"])["stems"]}
    presence = {p["instrument"]: p for p in load(out.files["presence"])["instruments"]}
    assert presence["guitar"]["bleed_suspected"]
    assert presence["guitar"]["present_prob"] <= 0.5
    assert stems["guitar"]["quality_hint"] == "rough"


@pytest.mark.parametrize("applied", [True, False])
def test_a_target_the_fallback_model_replaced_is_rough_and_credited_to_it(
    tmp_path: Path, applied: bool
) -> None:
    job, mixture, _ = scenario(tmp_path, mix_minus="subtract")
    path = Path(job.inputs["separation"])
    separation = load(str(path))
    separation["fallback_when_silent"] = {"target_db": -80.0, "present_prob": 0.6, "applied": False}
    if applied:
        separation["fallback_when_silent"] |= {"applied": True, "provider": "bs_roformer:keys"}
    run = "0123456789abcdef0123456789abcdef"
    other = tone(len(mixture) / RATE, 330, 0.1, seed=5)
    separation["stems"].append(
        {
            **write_raw(tmp_path / "cache", run, "other", other),
            "instrument": "other",
            "role": "extra",
        }
    )
    path.write_text(json.dumps(separation))
    job.params = stem_post.describe({}, job.inputs).params
    out = stem_post.run(job)
    stems = {s["stem_id"]: s for s in load(out.files["stems"])["stems"]}
    for stem_id in ("guitar", "mix_minus_guitar"):
        assert stems[stem_id]["provider"] == ("bs_roformer:keys" if applied else "htdemucs_6s")
        assert stems[stem_id]["quality_hint"] == ("rough" if applied else "good")
    assert stems["drums"]["provider"] == "htdemucs_6s"  # extras came from the chain's run
    assert stems["drums"]["quality_hint"] == "good"
    # "other" is the rest of the mixture once the fallback applied (separate, s40a): rough too.
    assert stems["other"]["quality_hint"] == ("rough" if applied else "good")


def test_missing_or_changed_raw_stems_fail_permanently(tmp_path: Path) -> None:
    job, _, _ = scenario(tmp_path, mix_minus="subtract")
    raw = next((Path(job.cache_dir) / "separated").glob("*/drums.flac"))
    raw.write_bytes(raw.read_bytes()[:-100])
    with pytest.raises(StageError) as err:
        stem_post.run(job)
    assert (err.value.code, err.value.retry) == ("separated_audio_missing", False)


def test_cache_key_follows_the_raw_stems(tmp_path: Path) -> None:
    job, _, _ = scenario(tmp_path, mix_minus="subtract")
    first = stem_post.describe({}, job.inputs).params["separation"]
    separation = load(job.inputs["separation"])
    separation["stems"][0]["sha256"] = "0" * 64
    Path(job.inputs["separation"]).write_text(json.dumps(separation))
    assert stem_post.describe({}, job.inputs).params["separation"] != first


def test_cache_key_follows_the_kept_outputs(tmp_path: Path) -> None:
    """s40a: a separation that keeps more outputs gets a new stems.json."""
    job, _, _ = scenario(tmp_path, mix_minus="subtract")
    every = stem_post.describe({}, job.inputs).params["separation"]
    separation = load(job.inputs["separation"])
    separation["stems"] = [s for s in separation["stems"] if s["name"] != "bass"]
    Path(job.inputs["separation"]).write_text(json.dumps(separation))
    assert stem_post.describe({}, job.inputs).params["separation"] != every


def stem_post_key(inputs: dict[str, str]) -> str:
    described = stem_post.describe({}, inputs)
    return cache_key(
        scope="global",
        audio_id=AUDIO_HASH,
        stage="stem_post",
        model_refs=described.model_refs,
        params=described.params,
    )


def test_cache_key_follows_the_target_the_roles_and_the_mix_minus_mode(tmp_path: Path) -> None:
    """The same raw stems serve a guitar and a bass learner (s40a keeps every output), but their
    stems.json differ: the target, its mix-minus and the alignment follow the learner."""
    job, _, _ = scenario(tmp_path, mix_minus="subtract")
    path = Path(job.inputs["separation"])
    guitar = load(job.inputs["separation"])
    key = stem_post_key(job.inputs)
    assert stem_post_key(job.inputs) == key  # the same learner again reuses it
    roles = {"guitar": "extra", "drums": "extra", "bass": "target"}
    bass = {
        **guitar,
        "target": "bass",
        "stems": [{**s, "role": roles[s["name"]]} for s in guitar["stems"]],
    }
    path.write_text(json.dumps(bass))
    assert stem_post_key(job.inputs) != key
    path.write_text(json.dumps({**guitar, "mix_minus": "complement"}))
    assert stem_post_key(job.inputs) != key
    path.write_text(json.dumps(guitar))
    assert stem_post_key(job.inputs) == key


def band(
    tmp_path: Path, *, mix_minus: str
) -> tuple[StageJob, NDArray[np.float32], NDArray[np.float32]]:
    """A six-stem run for a guitarist: guitar 2-8 s over bass, drums, vocals and "other"; the
    piano output is silent; the tagger can't hear the vocals. Returns the job, the mixture and
    the mixture without the guitar."""
    seconds = 10.0
    guitar = np.zeros((int(seconds * RATE), 2), dtype=np.float32)
    guitar[2 * RATE : 8 * RATE] = tone(6, 523, 0.15, seed=4)
    parts = {
        "guitar": guitar,
        "bass": tone(seconds, 55, 0.15, seed=5),
        "drums": tone(seconds, 90, 0.15, seed=3),
        "piano": np.zeros_like(guitar),
        "vocals": tone(seconds, 880, 0.1, seed=6),
        "other": tone(seconds, 1320, 0.1, seed=7),
    }
    mixture = np.sum(list(parts.values()), axis=0, dtype=np.float32)
    run = "fedcba9876543210fedcba9876543210"
    stems = [
        {
            **write_raw(tmp_path / "cache", run, name, audio),
            "instrument": name,
            "role": "target" if name == "guitar" else "extra",
        }
        for name, audio in parts.items()
    ]
    probs = {"guitar": 0.6, "bass": 0.05, "drums": 0.4, "piano": 0.2, "vocals": 0.005}
    job = stage_job(
        tmp_path,
        mixture,
        stems,
        mix_minus=mix_minus,
        probs=probs,
        provider="bs_roformer:BS-Roformer-SW",
    )
    return job, mixture, mixture - guitar


@pytest.mark.parametrize("mix_minus", ["subtract", "complement"])
def test_every_kept_output_gets_a_stem_and_an_empty_extra_is_left_out(
    tmp_path: Path, mix_minus: str
) -> None:
    job, mixture, backing = band(tmp_path, mix_minus=mix_minus)
    out = stem_post.run(job)
    stems = contracts.Stems.model_validate(load(out.files["stems"]))
    presence = {
        p.instrument: p
        for p in contracts.Presence.model_validate(load(out.files["presence"])).instruments
    }
    assert [(s.stem_id, s.kind, s.instrument) for s in stems.stems] == [
        ("guitar", "isolated", "guitar"),
        ("bass", "isolated", "bass"),
        ("drums", "isolated", "drums"),
        ("vocals", "isolated", "vocals"),
        ("other", "isolated", "other"),
        ("mix_minus_guitar", "mix_minus", None),
    ]
    by_id = {s.stem_id: s for s in stems.stems}
    assert not any(s.empty for s in stems.stems)
    # the shipped threshold is 0: a stem the tagger can't hear is not bleed (s40a G3)
    assert not presence["vocals"].bleed_suspected
    assert presence["vocals"].present_prob > 0.5
    assert not any(s.quality_hint == "rough" for s in stems.stems)
    # the empty piano: presence only, no stem and no file
    assert presence["piano"].present_prob <= 0.1
    assert presence["piano"].activity == []
    assert presence["other"].present_prob > 0.5
    assert set(out.blobs) == {f.path for s in stems.stems for f in s.files}
    assert "stems/piano.m4a" not in out.blobs
    # both mix-minus modes give the mixture without the guitar (every other output summed)
    expected = dsp.energy(backing) / dsp.energy(mixture)
    assert by_id["mix_minus_guitar"].energy_ratio_to_mix == pytest.approx(expected, abs=2e-4)


def test_stems_encode_at_once_and_each_keeps_its_own_files(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Six stems one after another took a bass analysis 42 % longer (s40a G3): they encode in
    parallel, and each stem still gets the files encoded from its own audio."""
    job, _, _ = band(tmp_path, mix_minus="subtract")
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


def test_an_empty_target_stays_listed_as_silence(tmp_path: Path) -> None:
    """The learner's stem and the mix-minus are always in stems.json, empty or not."""
    seconds = 10.0
    drums = tone(seconds, 90, 0.15, seed=3)
    cache = tmp_path / "cache"
    run = "00112233445566778899aabbccddeeff"
    stems = [
        {
            **write_raw(cache, run, "guitar", np.zeros_like(drums)),
            "instrument": "guitar",
            "role": "target",
        },
        {**write_raw(cache, run, "drums", drums), "instrument": "drums", "role": "extra"},
    ]
    job = stage_job(tmp_path, drums, stems, mix_minus="subtract", probs={"guitar": 0.05})
    out = stem_post.run(job)
    by_id = {s.stem_id: s for s in contracts.Stems.model_validate(load(out.files["stems"])).stems}
    assert set(by_id) == {"guitar", "drums", "mix_minus_guitar"}
    guitar = by_id["guitar"]
    assert guitar.empty
    assert guitar.quality_hint == "rough"
    assert guitar.gain_to_unity_db == 0.0
    assert guitar.loudness_lufs == dsp.SILENCE_LUFS


def test_a_raw_stem_above_full_scale_is_read_back_unclipped(tmp_path: Path) -> None:
    """Step 28: separate caches a stem that peaks above full scale as float WAV; stem_post's
    mix-minus must see it exactly."""
    from stage_separation import separate

    t = np.arange(RATE) / RATE
    stem = np.repeat((1.6 * np.sin(2 * np.pi * 55 * t))[:, None], 2, axis=1).astype(np.float32)
    run = "ab" * 8
    path, sha = separate.store(stem, tmp_path / "separated" / run / "drums")
    entry = contracts.SeparatedStem.model_validate(
        {
            "name": "drums",
            "instrument": "drums",
            "role": "target",
            "file": f"{run}/{path.name}",
            "sha256": sha,
            "frames": RATE,
        }
    )
    raw = stem_post.load_raw(tmp_path, entry, RATE)
    assert np.array_equal(raw, stem)


def test_a_song_level_separation_aligns_on_the_sum_and_writes_no_mix_minus(tmp_path: Path) -> None:
    """No target to take the lag from: the kept stems together give it. Each stem with sound is
    listed, the silent bass only in presence.json, and nothing named mix_minus is encoded."""
    seconds = 10.0
    drums = tone(seconds, 90, 0.15, seed=3)
    guitar = np.zeros_like(drums)
    guitar[2 * RATE : 8 * RATE] = tone(6, 523, 0.15, seed=4)
    cache = tmp_path / "cache"
    run = "0123456789abcdef0123456789abcdef"
    stems = [
        {**write_raw(cache, run, name, dsp.shift(audio, -64)), "instrument": name, "role": "part"}
        for name, audio in (("guitar", guitar), ("drums", drums), ("bass", np.zeros_like(drums)))
    ]
    probs = {"guitar": 0.6, "drums": 0.4, "bass": 0.05}
    job = stage_job(tmp_path, drums + guitar, stems, mix_minus="none", probs=probs, target=None)
    assert job.params["scope"] == "song"
    assert "target" not in job.params
    assert "mix_minus" not in job.params
    out = stem_post.run(job)
    stems_doc = contracts.Stems.model_validate(load(out.files["stems"]))
    assert stems_doc.alignment_offset_samples == 64
    assert [(s.stem_id, s.kind, s.empty) for s in stems_doc.stems] == [
        ("guitar", "isolated", False),
        ("drums", "isolated", False),
    ]
    assert set(out.blobs) == {"stems/guitar.m4a", "stems/drums.m4a"}
    presence = contracts.Presence.model_validate(load(out.files["presence"]))
    by_name = {p.instrument: p for p in presence.instruments}
    assert set(by_name) == {"guitar", "drums", "bass"}
    assert by_name["bass"].present_prob <= 0.1
    assert by_name["bass"].activity == []


def test_a_part_level_separation_without_a_target_stem_is_refused(tmp_path: Path) -> None:
    drums = tone(4.0, 90, 0.15, seed=3)
    cache = tmp_path / "cache"
    stems = [{**write_raw(cache, "0123456789abcdef", "drums", drums), "instrument": "drums"}]
    stems[0]["role"] = "extra"
    job = stage_job(tmp_path, drums, stems, mix_minus="subtract", probs={"drums": 0.4})
    with pytest.raises(StageError) as err:
        stem_post.run(job)
    assert (err.value.code, err.value.retry) == ("separation_output_invalid", False)
