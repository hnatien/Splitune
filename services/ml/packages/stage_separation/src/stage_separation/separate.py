"""`separate` stage (torch island): decoded mixture → separation.json, with the raw stems written to
the worker's local cache (25 §5: separated audio stays on this machine's disk).

One run covers the whole song (29 §3.2): the first model of the chain whose weights verify against
the register and whose run succeeds, every output mapped to an instrument kept with the role `part`.
A later model than the first gives status `fallback` (`separation_fallback_model`); no model gives
`stems_unavailable`, a permanent failure after which the analysis continues without stems (06 §6).

The map's `rules` are for songs on that instrument only (`params.part`, the song's current part):
- `solo_check`: a fast model first. With its drums, bass and vocals near silent the song is the
  instrument alone: the chain is skipped, the song has one part and its stem is the mixture.
- `fallback_when_silent` (piano, step 29): SW outputs no piano for synth- and organ-heavy keys. When
  its stem is near silent and the tagger (tagger.py) hears keys, another model's outputs mapped to
  the instrument, summed, replace the stem, and the kept "other" becomes the rest of the mixture
  (step s40a), so those keys aren't heard twice.

separation.json also records the stems' lag against the mixture and which of them are empty
(presence.py), so the chord and notes stages start as soon as this one ends, beside `stem_post`.

Raw stems are cached as 24-bit FLAC, or as float32 WAV when they peak above full scale (a loud
master's stems do, though its mixture doesn't), so `mixture - stem` stays exact (step 28).
"""

from __future__ import annotations

import hashlib
import logging
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
from numpy.typing import NDArray
from splitune_ml_core import contracts
from splitune_ml_core.device import device_class
from splitune_ml_core.errors import StageError
from splitune_ml_core.keys import canonical_json
from splitune_ml_core.stage_api import StageDescription, StageJob, StageOutput

from . import config, dsp, models, presence, tagger
from .config import ModelSpec, SeparationConfig

log = logging.getLogger("splitune.separate")

SONG = "song"
# One model run: its name, map entry, register ref and output files.
type SeparationRun = tuple[str, ModelSpec, contracts.ModelRef, models.Result]
# A model may pad or trim a few samples at the end; anything bigger means a broken run.
MAX_LENGTH_DRIFT = 0.01
# Raw stems written at once (each is a FLAC encode): the graphics card waits for them.
MAX_WRITERS = 4


def plan(cfg: SeparationConfig, params: dict[str, Any]) -> dict[str, Any]:
    """The effective params (so the cache key) of a run. `rules` are only those of the song's
    current part, so songs on the other parts share one key."""
    if params.get("scope") != SONG:
        raise StageError("invalid_params", retry=False)
    planned: dict[str, Any] = {
        "scope": SONG,
        "chain": cfg.chain,
        # Part of the cache key: other inference settings never reuse old stems.
        "inference": {name: cfg.models[name].inference for name in cfg.chain},
        "presence": presence.RULE,
        "config_version": cfg.version,
        "stem_store": STEM_STORE,
    }
    part = params.get("part")
    rules = next((r for i, r in cfg.rules.items() if i == part), None)
    if rules is None:
        return planned
    planned["part"] = part
    if rules.solo_check is not None:
        check = rules.solo_check
        planned["solo_check"] = {
            **check.model_dump(),
            "inference": cfg.models[check.model].inference,
        }
    if rules.fallback_when_silent is not None:
        fallback = rules.fallback_when_silent
        planned["fallback_when_silent"] = {
            **fallback.model_dump(),
            "inference": cfg.models[fallback.model].inference,
            "tagger": tagger.model_ref().weights_sha256,
        }
    return planned


def uses_autocast(params: dict[str, Any]) -> bool:
    """Whether a model the plan may run sets `autocast` (fp16 on CUDA, `models.py`)."""
    inferences: list[dict[str, Any]] = list(params["inference"].values())
    for rule in ("solo_check", "fallback_when_silent"):
        if rule in params:
            inferences.append(params[rule]["inference"])
    return any(inference.get("autocast") for inference in inferences)


def describe(params: dict[str, Any], inputs: dict[str, str] | None = None) -> StageDescription:
    """`model_refs` name the chain's first model: the cache key follows the configured map. The
    device class says whether this worker runs the plan in fp16 (CUDA autocast) or fp32."""
    cfg = config.load()
    effective = plan(cfg, params)
    return StageDescription(
        model_refs=[models.model_ref(cfg.models[effective["chain"][0]])],
        params=effective,
        device=device_class(models.device(), half=uses_autocast(effective)),
    )


def warm() -> None:
    """Loads the chain's first model, so the first song doesn't wait for it."""
    cfg = config.load()
    models.warm(cfg.chain[0], cfg.models[cfg.chain[0]])


def parts(spec: ModelSpec) -> list[str]:
    """The model outputs a song keeps: those mapped to an instrument."""
    return [name for name, instrument in spec.outputs.items() if instrument is not None]


RHYTHM = ("drums", "bass", "vocals")
# How raw stems are cached; part of the cache key, so stems an older version stored (24-bit FLAC
# clipped at full scale, after the library's rescaling) are separated again.
STEM_STORE = "flac24-or-wav-f32"
FULL_SCALE = 1.0 - 2.0**-23  # the largest 24-bit sample


def solo_bypass(
    spec: ModelSpec,
    files: dict[str, Path],
    target: str,
    frames: int,
    mixture_energy: float,
    threshold_db: float,
) -> dict[str, Any]:
    """Energy of the model's drums, bass and vocals outputs (whichever it has, never the target)
    relative to the mixture; below `threshold_db` the song is the target instrument alone."""
    rhythm = [
        load_stem(files.get(stem), frames)
        for stem, instrument in spec.outputs.items()
        if instrument in RHYTHM and instrument != target
    ]
    if not rhythm:
        return {"rhythm_db": 0.0, "applied": False}
    level = level_db(np.sum(rhythm, axis=0), mixture_energy)
    return {"rhythm_db": round(level, 1), "applied": level < threshold_db}


def level_db(audio: NDArray[np.float32], mixture_energy: float) -> float:
    """Energy of `audio` relative to the mixture's, in dB."""
    energy = float(np.sum(np.square(audio, dtype=np.float64)))
    return float(10.0 * np.log10((energy + 1e-12) / (mixture_energy + 1e-12)))


def summed_outputs(
    spec: ModelSpec, files: dict[str, Path], instrument: str, frames: int
) -> NDArray[np.float32]:
    """The sum of a model's outputs mapped to `instrument`."""
    parts = [load_stem(files.get(s), frames) for s, i in spec.outputs.items() if i == instrument]
    return np.sum(parts, axis=0, dtype=np.float32)


def residual(
    mixture: NDArray[np.float32], stems: dict[str, NDArray[np.float32]], name: str
) -> NDArray[np.float32]:
    """The mixture minus every kept stem but `name`. When the fallback replaced the piano, the
    chain's "other" still holds the keys it didn't call piano, now in both (step s40a): the rest of
    the mixture replaces it, so the kept stems sum to the song."""
    rest = [audio for stem, audio in stems.items() if stem != name]
    return mixture - np.sum(rest, axis=0, dtype=np.float32)


def load_stem(path: Path | None, frames: int) -> NDArray[np.float32]:
    """A model output as [frames, 2]; a stem the library skipped as silent is zeros."""
    if path is None:
        return np.zeros((frames, 2), dtype=np.float32)
    data, rate = sf.read(str(path), dtype="float32", always_2d=True)
    audio = np.asarray(data, dtype=np.float32)
    if int(rate) != 44100 or audio.shape[1] != 2 or not np.isfinite(audio).all():
        raise StageError("separation_output_invalid")
    if abs(len(audio) - frames) > MAX_LENGTH_DRIFT * frames:
        raise StageError("separation_output_invalid")
    if len(audio) >= frames:
        return audio[:frames]
    return np.pad(audio, ((0, frames - len(audio)), (0, 0)))


def run_id(
    job: StageJob,
    name: str,
    spec: ModelSpec,
    ref: contracts.ModelRef,
    kept: list[str],
    fallback: SeparationRun | None = None,
) -> str:
    """Cache directory of one separation: same audio, weights, inference settings and kept
    outputs (and the fallback model that replaced a stem, if any) → same files."""
    # The role is spelled out so the directories of stems stored before 2026-12-23 stay valid.
    key: list[Any] = [job.audio_hash, name, ref.weights_sha256, spec.inference]
    key.append(sorted((stem, "part") for stem in kept))
    if fallback is not None:
        key += [fallback[0], fallback[2].weights_sha256, fallback[1].inference]
    return hashlib.sha256(canonical_json(key).encode()).hexdigest()[:32]


def store(audio: NDArray[np.float32], base: Path) -> tuple[Path, str]:
    """`base`.flac (24-bit, like decode's cache) or, when the stem peaks above full scale,
    `base`.wav (float32, nothing clipped); atomic rename. Returns (path, sha256)."""
    loud = float(np.max(np.abs(audio), initial=0.0)) > FULL_SCALE
    dest = base.with_name(f"{base.name}.{'wav' if loud else 'flac'}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    temp = dest.with_name(f".{dest.name}.{os.getpid()}.tmp")
    if loud:
        sf.write(str(temp), audio, 44100, format="WAV", subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]
    else:
        sf.write(str(temp), audio, 44100, format="FLAC", subtype="PCM_24")  # pyright: ignore[reportUnknownMemberType]
    temp.replace(dest)
    return dest, hashlib.sha256(dest.read_bytes()).hexdigest()


def heard_keys(mixture: NDArray[np.float32]) -> float | None:
    """The tagger's probability of keys; None when it can't tell (its weights are missing)."""
    try:
        return tagger.keys_prob(mixture)
    except StageError as exc:
        log.warning("tagger unavailable", extra={"error_code": exc.code})
        return None


def run(job: StageJob) -> StageOutput:
    if job.decoded_path is None or job.audio_hash is None or job.duration_s is None:
        raise StageError("decoded_audio_missing", retry=False)
    cfg = config.load()
    params = job.params
    workdir = Path(job.workdir)
    data, _ = sf.read(job.decoded_path, dtype="float32", always_2d=True)
    mixture = np.asarray(data, dtype=np.float32)
    frames = len(mixture)
    mixture_energy = dsp.energy(mixture)
    feed = workdir / "mixture.wav"
    sf.write(str(feed), mixture, 44100, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]

    def attempt(name: str) -> SeparationRun:
        spec = cfg.models[name]
        ref = models.model_ref(spec)
        return name, spec, ref, models.separate(name, spec, feed, workdir / "separated" / name)

    part = str(params.get("part", ""))
    chosen: SeparationRun | None = None
    bypass: dict[str, Any] | None = None
    seconds = 0.0
    solo: dict[str, Any] | None = params.get("solo_check")
    if solo is not None:
        try:
            checked = attempt(str(solo["model"]))
            seconds += checked[3].seconds
            threshold = float(solo["threshold_db"])
            level = solo_bypass(
                checked[1], checked[3].files, part, frames, mixture_energy, threshold
            )
            bypass = {**level, "instrument": part}
            if bypass["applied"]:
                chosen = checked
        except StageError as exc:
            log.warning("solo check failed", extra={"error_code": exc.code})
    alone = chosen is not None
    attempts: list[dict[str, str]] = []
    if chosen is None:
        for candidate in params["chain"]:
            try:
                chosen = attempt(candidate)
                seconds += chosen[3].seconds
                break
            except StageError as exc:
                log.warning(
                    "separation model failed", extra={"model": candidate, "error_code": exc.code}
                )
                attempts.append({"model": candidate, "error_code": exc.code})
        else:
            # Every model failing at once is how a graphics-driver reset looks: the retry runs in a
            # new process (backends.RESTART_AFTER). Missing weights are missing then too.
            broken = any(a["error_code"] != "weights_missing" for a in attempts)
            raise StageError("stems_unavailable", retry=broken)
    name, spec, ref, result = chosen
    kept = parts(spec)
    if alone:
        # A model's split of a solo piano puts some of it in "guitar" and "other", which would
        # show as parts that aren't there (step s49): the one part is the recording itself.
        kept = [next(stem for stem in kept if spec.outputs[stem] == part)]
        stems = {kept[0]: mixture}
    else:
        stems = {stem: load_stem(result.files.get(stem), frames) for stem in kept}

    refs = [ref]
    peak_mb = result.peak_mb
    replaced: SeparationRun | None = None
    silence: dict[str, Any] | None = None
    rule: dict[str, Any] | None = params.get("fallback_when_silent")
    if rule is not None and not alone:
        target = next(stem for stem in kept if spec.outputs[stem] == part)
        level_of_part = level_db(stems[target], mixture_energy)
        silence = {"instrument": part, "target_db": round(level_of_part, 1), "applied": False}
        prob = heard_keys(mixture) if level_of_part < float(rule["threshold_db"]) else None
        if prob is not None:
            silence["present_prob"] = prob
        if prob is not None and prob >= float(rule["min_present_prob"]):
            try:
                replaced = attempt(str(rule["model"]))
            except StageError as exc:  # the chain's stem stays
                log.warning(
                    "separation fallback failed",
                    extra={"model": rule["model"], "error_code": exc.code},
                )
            else:
                seconds += replaced[3].seconds
                peak_mb = max(peak_mb, replaced[3].peak_mb)
                stems[target] = summed_outputs(replaced[1], replaced[3].files, part, frames)
                silence |= {"applied": True, "provider": replaced[1].provider}
                refs.append(replaced[2])
                other = next((s for s in stems if spec.outputs[s] == "other"), None)
                if other is not None:
                    stems[other] = residual(mixture, stems, other)

    lag = presence.lag(mixture, stems.values(), params["presence"])
    directory = run_id(job, name, spec, ref, kept, replaced)
    cache = Path(job.cache_dir) / "separated"

    def write(stem: str) -> dict[str, Any]:
        path, sha = store(stems[stem], cache / directory / stem)
        measured = presence.measure(
            dsp.shift(stems[stem], lag), mixture, mixture_energy, params["presence"]
        )
        return {
            "name": stem,
            "instrument": spec.outputs[stem],
            "role": "part",
            "file": f"{directory}/{path.name}",
            "sha256": sha,
            "frames": frames,
            "empty": measured.empty,
        }

    with ThreadPoolExecutor(max_workers=MAX_WRITERS) as pool:
        entries = list(pool.map(write, stems))

    device = models.device()
    extra: dict[str, Any] = {} if bypass is None else {"solo_bypass": bypass}
    if silence is not None:
        extra["fallback_when_silent"] = silence
    document = contracts.Separation.model_validate(
        {
            "schema_version": contracts.SCHEMA_VERSION,
            "artefact": "separation",
            "artefact_version": job.artefact_version,
            "analysis_id": job.analysis_id,
            "user_id": job.user_id,
            "audio_hash": job.audio_hash,
            "sample_rate": 44100,
            "duration_s": job.duration_s,
            "models": [r.model_dump(mode="json") for r in refs],
            "params": params,
            "created_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "scope": SONG,
            "mix_minus": "none",
            "provider": spec.provider,
            "device": device,
            "stems": entries,
            "alignment_offset_samples": lag,
            "failed_attempts": attempts,
            **extra,
        }
    )
    out = workdir / "separation.json"
    out.write_text(contracts.dump_json(document), encoding="utf-8")
    fallback = "separation_fallback_model" if attempts else None
    metric = "gpu_s" if device != "cpu" else "cpu_s"
    return StageOutput(
        status="fallback" if fallback else "done",
        files={"separation": str(out)},
        model_refs=refs,
        metrics={
            metric: seconds,
            "peak_vram_mb": peak_mb,
            "audio_s": float(job.duration_s),
        },
        fallback_reason=fallback,
    )
