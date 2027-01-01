"""`stem_post` stage (onnx-cpu island): raw stems from `separate` → stems.json + presence.json and
the browser encodes (06 §4 stem_post).

1. Align every stem to the mixture by the run's lag, and leave out the empty ones, as
   separation.json says (presence.py). An empty part stays in presence.json but gets no stem: the
   mixer hides it, the CBR AAC of silence costs as much storage as music (step s40a), and its
   absence tells finalize that the part isn't in the song (29 §3.3).
2. Loudness: one shared `mix_gain_db` brings the mixture to -14 LUFS; `gain_to_unity_db` brings a
   soloed stem to -14 LUFS (it replaces the shared gain while soloing).
3. Encode AAC (always) and Opus (optional), verify each against the PCM, write the JSON.

Each stem goes through all of it in a thread of its own (each encode and its verifying decode is an
ffmpeg process): encoding one at a time, seven stems took a bass analysis 42 % longer than three
(step s40a, G3).
"""

from __future__ import annotations

import hashlib
import logging
import os
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
from splitune_ml_core import contracts
from splitune_ml_core.errors import StageError
from splitune_ml_core.stage_api import StageDescription, StageJob, StageOutput

from . import dsp, encode, presence
from .dsp import Audio

log = logging.getLogger("splitune.stem_post")

DEFAULTS: dict[str, Any] = {
    "opus": False,  # Chromium decodes it 22 samples early at 44.1 kHz (encode.py)
    "max_unity_gain_db": 20.0,
}
# Stems handled at once; not a param, so the cache key doesn't follow the machine.
MAX_ENCODES = 8


def read_separation(inputs: dict[str, str] | None) -> contracts.Separation:
    if not inputs or "separation" not in inputs:
        raise StageError("invalid_request", retry=False)
    text = Path(inputs["separation"]).read_text(encoding="utf-8")
    return contracts.Separation.model_validate_json(text)


def describe(params: dict[str, Any], inputs: dict[str, str] | None = None) -> StageDescription:
    """The key follows the raw stems' content and what `separate` recorded about them, so a
    different model, or a re-run of the same one, gives a different stems.json."""
    separation = read_separation(inputs)
    effective = {**DEFAULTS, **{k: v for k, v in params.items() if k in DEFAULTS}}
    stems = sorted(f"{s.name}:{s.role}:{s.sha256}:{s.empty}" for s in separation.stems)
    effective["separation"] = hashlib.sha256("\n".join(stems).encode()).hexdigest()
    effective["lag"] = separation.alignment_offset_samples
    effective["presence"] = presence.RULE
    fallback = separation.fallback_when_silent
    effective["replaced"] = fallback.provider if fallback and fallback.applied else None
    return StageDescription(model_refs=separation.models, params=effective)


def load_raw(cache_dir: Path, stem: contracts.SeparatedStem, frames: int) -> Audio:
    path = cache_dir / "separated" / stem.file
    if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != stem.sha256:
        raise StageError("separated_audio_missing", retry=False)
    data, rate = sf.read(str(path), dtype="float32", always_2d=True)
    audio = np.asarray(data, dtype=np.float32)
    if int(rate) != dsp.RATE or len(audio) != frames or stem.frames != frames:
        raise StageError("separated_audio_missing", retry=False)
    return audio


def encode_stem(
    stem_id: str, audio: Audio, workdir: Path, opus: bool
) -> tuple[list[dict[str, Any]], dict[str, str]]:
    """Encodes and verifies one stem; returns its `files` entries and blobs. A failed Opus check
    drops only the optional variant; a failed AAC check fails the stage."""
    pcm = workdir / "pcm" / f"{stem_id}.wav"
    pcm.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(pcm), audio, dsp.RATE, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
    files: list[dict[str, Any]] = []
    blobs: dict[str, str] = {}
    aac = workdir / "stems" / f"{stem_id}.m4a"
    aac.parent.mkdir(parents=True, exist_ok=True)
    encode.encode_aac(pcm, aac)
    encode.verify_aac(aac, audio)
    files.append(
        {"codec": "aac", "container": "mp4", "path": f"stems/{aac.name}", "bitrate_kbps": 160}
    )
    blobs[f"stems/{aac.name}"] = str(aac)
    if opus:
        webm = workdir / "stems" / f"{stem_id}.webm"
        encode.encode_opus(pcm, webm)
        try:
            encode.verify_opus(webm, audio)
        except StageError:
            log.warning("opus variant dropped", extra={"error_code": "opus_verification_failed"})
        else:
            files.append(
                {
                    "codec": "opus",
                    "container": "webm",
                    "path": f"stems/{webm.name}",
                    "bitrate_kbps": 96,
                }
            )
            blobs[f"stems/{webm.name}"] = str(webm)
    pcm.unlink()
    return files, blobs


def run(job: StageJob) -> StageOutput:
    if job.decoded_path is None or job.audio_hash is None or job.duration_s is None:
        raise StageError("decoded_audio_missing", retry=False)
    started = time.process_time()
    params = job.params
    separation = read_separation(job.inputs)
    parts = [(s.instrument, s) for s in separation.stems if s.instrument is not None]
    cache_dir, workdir = Path(job.cache_dir), Path(job.workdir)
    data, _ = sf.read(job.decoded_path, dtype="float32", always_2d=True)
    mixture = np.asarray(data, dtype=np.float32)
    frames = len(mixture)
    mix_energy = dsp.energy(mixture)
    mix_loudness = dsp.loudness_lufs(mixture)
    mix_gain_db = round(dsp.TARGET_LUFS - mix_loudness, 2) if mix_loudness is not None else 0.0
    # Unset in a separation from before `separate` recorded it (presence.py): measured here.
    recorded = separation.alignment_offset_samples
    lag = (
        recorded
        if recorded is not None
        else presence.lag(mixture, (load_raw(cache_dir, s, frames) for _, s in parts))
    )
    # A stem the fallback model replaced (step 29) is rough and credited to that model; `separate`
    # then made "other" the rest of the mixture: rough like the stem it is cut from.
    fallback = separation.fallback_when_silent
    replaced = fallback if fallback is not None and fallback.applied else None
    rough = {replaced.instrument, "other"} if replaced is not None else set[str | None]()
    # The chain's first model failed and the next one made every stem: each is worse.
    if separation.failed_attempts:
        rough = {instrument for instrument, _ in parts}

    def finish(
        part: tuple[str, contracts.SeparatedStem],
    ) -> tuple[dict[str, Any], dict[str, Any] | None, dict[str, str]]:
        """One part's presence entry, its stem (None when empty) and the stem's files."""
        instrument, source = part
        audio = dsp.shift(load_raw(cache_dir, source, frames), lag)
        measured = presence.measure(audio, mixture, mix_energy)
        empty = source.empty if source.empty is not None else measured.empty
        present = float(np.clip(measured.activity.active_fraction / 0.25, 0.0, 1.0))
        entry: dict[str, Any] = {
            "instrument": instrument,
            "present_prob": round(min(present, 0.1) if empty else present, 3),
            "activity": [
                {"t0": t0, "t1": t1, "energy_ratio": r} for t0, t1, r in measured.activity.spans
            ],
            "bleed_suspected": False,
        }
        if empty:
            return entry, None, {}
        loudness = dsp.loudness_lufs(audio)
        limit = float(params["max_unity_gain_db"])
        gain = 0.0 if loudness is None else dsp.TARGET_LUFS - loudness
        files, blobs = encode_stem(instrument, audio, workdir, bool(params["opus"]))
        credited = replaced is not None and replaced.instrument == instrument and replaced.provider
        stem: dict[str, Any] = {
            "stem_id": instrument,
            "kind": "isolated",
            "instrument": instrument,
            "provider": credited or separation.provider,
            "loudness_lufs": round(loudness if loudness is not None else dsp.SILENCE_LUFS, 2),
            "gain_to_unity_db": round(float(np.clip(gain, -limit, limit)), 2),
            "energy_ratio_to_mix": round(measured.energy_ratio, 4),
            "quality_hint": "rough" if instrument in rough else "good",
            "empty": False,
            "files": files,
        }
        return entry, stem, blobs

    workers = max(1, min(len(parts), os.cpu_count() or 1, MAX_ENCODES))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        finished = list(pool.map(finish, parts))
    stems = [stem for _, stem, _ in finished if stem is not None]
    blobs = {path: file for _, _, files in finished for path, file in files.items()}

    header: dict[str, Any] = {
        "schema_version": contracts.SCHEMA_VERSION,
        "artefact_version": job.artefact_version,
        "analysis_id": job.analysis_id,
        "user_id": job.user_id,
        "audio_hash": job.audio_hash,
        "sample_rate": 44100,
        "duration_s": job.duration_s,
        "models": [m.model_dump(mode="json") for m in separation.models],
        "params": params,
        "created_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    stems_doc = contracts.Stems.model_validate(
        {
            **header,
            "artefact": "stems",
            "stems": stems,
            "alignment_offset_samples": lag,
            "mix_gain_db": mix_gain_db,
        }
    )
    presence_doc = contracts.Presence.model_validate(
        {**header, "artefact": "presence", "instruments": [entry for entry, _, _ in finished]}
    )
    stems_path, presence_path = workdir / "stems.json", workdir / "presence.json"
    stems_path.write_text(contracts.dump_json(stems_doc), encoding="utf-8")
    presence_path.write_text(contracts.dump_json(presence_doc), encoding="utf-8")
    return StageOutput(
        status="done",
        files={"stems": str(stems_path), "presence": str(presence_path)},
        blobs=blobs,
        model_refs=separation.models,
        metrics={"cpu_s": time.process_time() - started, "audio_s": float(job.duration_s)},
    )
