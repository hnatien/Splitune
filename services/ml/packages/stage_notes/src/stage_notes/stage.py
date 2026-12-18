"""`notes.<instrument>` stages: the instrument's isolated stem (or the mixture) → notes.json.

Source audio: the raw separated stem for the instrument from `separation.json` (target or kept
extra, aligned by `stems.json`'s offset), so transcription never sees the AAC encode. Without a
separation (stems_unavailable) or without a stem for this instrument the decoded mixture is used
and the stage reports `fallback` / `notes_on_mixture`. Confidence = the transcriber's raw
confidence through `config/calibration/<record>@<version>[.<instrument>].json`. Bass notes also
carry `low_band_energy` for music-core's octave correction (07 §3). With `a4_compensation` the
source's offset from A440 is estimated (tuning.py), the transcriber compensates it and the artefact
records it under `tuning`, with the likely open-string tuning when `tuning_suggestion` is on.
In a song-level analysis (29 §3.4) every part has a notes stage, and one with nothing to
transcribe ends `skipped` without an artefact: `part_absent` when `stem_post` found the part's stem
empty, `stems_unavailable` when separation failed and the stage is not the `required` one (the
song's current part, which alone gets the mixture fallback).
With `string_cue` guitar notes carry `string_probs`: a tab model's own (Guitab) or the string
classifier's (strings.py). Guitab's `bends` run a Basic Pitch pass, recorded among the models.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from datetime import UTC, datetime
from functools import cache
from pathlib import Path
from typing import Any, cast

import numpy as np
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
from numpy.typing import NDArray
from splitune_ml_core import calibration, contracts, register
from splitune_ml_core.errors import StageError
from splitune_ml_core.stage_api import StageDescription, StageJob, StageOutput
from stage_separation import dsp
from stage_separation.stem_post import load_raw

from . import strings, transcribers, tuning
from .f0 import Curve
from .lowband import low_band_energy

MIXTURE = "mixture"
SOLO = "solo"
STRING_CUE_RECORD = "string-cue"
# Tab models: their notes carry string probabilities already.
OWN_STRING_PROBS = {"guitab", "guitab_fl"}


def read_separation(inputs: dict[str, str] | None) -> contracts.Separation | None:
    if not inputs or "separation" not in inputs:
        return None
    return contracts.Separation.model_validate_json(
        Path(inputs["separation"]).read_text(encoding="utf-8")
    )


def read_stems(inputs: dict[str, str] | None) -> contracts.Stems | None:
    if not inputs or "stems" not in inputs:
        return None
    return contracts.Stems.model_validate_json(Path(inputs["stems"]).read_text(encoding="utf-8"))


def read_offset(inputs: dict[str, str] | None) -> int:
    stems = read_stems(inputs)
    return 0 if stems is None else stems.alignment_offset_samples


def source_stem(
    separation: contracts.Separation | None, instrument: str
) -> contracts.SeparatedStem | None:
    if separation is None:
        return None
    return next(
        (
            s
            for s in separation.stems
            if s.instrument == instrument and s.role in ("target", "extra", "part")
        ),
        None,
    )


def solo(separation: contracts.Separation | None, instrument: str) -> bool:
    """The separation found the song to be this instrument alone (solo bypass): its notes come
    from the mixture with the stem transcriber, and that is not a fallback."""
    if separation is None or separation.solo_bypass is None:
        return False
    bypass = separation.solo_bypass
    return bypass.applied and (bypass.instrument or separation.target) == instrument


def skip_reason(
    separation: contracts.Separation | None,
    stems: contracts.Stems | None,
    instrument: str,
    params: dict[str, Any],
) -> str | None:
    """Why this stage has nothing to transcribe (29 §3.4), or None. Without a separation only the
    `required` stage (the default) transcribes the mixture. In a song-level run a part whose stem
    `stem_post` left out of stems.json is absent from the song; without stems.json nothing is
    known and the raw stem is transcribed."""
    if separation is None:
        return None if params.get("required", True) else "stems_unavailable"
    if separation.scope != "song" or stems is None or solo(separation, instrument):
        return None
    present = any(s.kind == "isolated" and s.instrument == instrument for s in stems.stems)
    return None if present else "part_absent"


def skip_description(
    params: dict[str, Any], inputs: dict[str, str] | None, instrument: str
) -> StageDescription | None:
    """The description of a stage with nothing to transcribe. It is decided here, before any model
    is looked up (the worker may lack one it won't run), and `run` acts on its `skip` param."""
    reason = skip_reason(read_separation(inputs), read_stems(inputs), instrument, params)
    if reason is None:
        return None
    return StageDescription(model_refs=[], params={"instrument": instrument, "skip": reason})


def skipped(params: dict[str, Any]) -> StageOutput | None:
    if "skip" not in params:
        return None
    return StageOutput(
        status="skipped", files={}, model_refs=[], fallback_reason=str(params["skip"])
    )


def source_kind(has_stem: bool, bypass: bool) -> str:
    """Which config entry transcribes: `solo` when the solo check skipped separation, the stem
    one, or `mixture` when there is no stem."""
    return SOLO if bypass else "stem" if has_stem else MIXTURE


def string_cue_ref() -> contracts.ModelRef:
    return transcribers.ref_for(STRING_CUE_RECORD, "splitune/string_cue")


@cache
def string_model() -> strings.StringModel:
    record = register.model(STRING_CUE_RECORD)
    (path,) = register.verify(record, transcribers.models_dir() / "string-cue")
    return strings.StringModel.load(path)


def uses_string_cue(instrument: str, params: dict[str, Any]) -> bool:
    return instrument == "guitar" and bool(params.get("string_cue"))


def uses_string_classifier(instrument: str, transcriber: str, params: dict[str, Any]) -> bool:
    return uses_string_cue(instrument, params) and transcriber not in OWN_STRING_PROBS


def f0_track(curve: Curve) -> dict[str, Any]:
    """The contract's `f0` (05 §notes): Hz to one decimal and the voicing probability to two,
    every frame, so the curve also shows where the voice was only probably there."""
    return {
        "hop_s": curve.hop_s,
        "hz": [round(float(v), 1) for v in curve.hz],
        "voicing_prob": [round(float(v), 2) for v in np.clip(curve.voicing, 0.0, 1.0)],
    }


def uses_bend_pass(transcriber: str, params: dict[str, Any]) -> bool:
    """Guitab's bends come from a Basic Pitch pass on the same stem (guitab.with_bends)."""
    return transcriber in ("guitab", "guitab_fl") and bool(params.get("bends"))


def extra_refs(
    instrument: str, transcriber: str, params: dict[str, Any]
) -> list[contracts.ModelRef]:
    """Models besides the transcriber that shape the notes: the string classifier, the bend pass."""
    named = transcribers.get(transcriber)
    return [
        *(named.extra_refs(params) if isinstance(named, transcribers.CurveTranscriber) else []),
        *([string_cue_ref()] if uses_string_classifier(instrument, transcriber, params) else []),
        # guitab_fl: the CRNN names the notes, Guitab E25 their strings.
        *([transcribers.get("guitab").model_ref()] if transcriber == "guitab_fl" else []),
        *(
            [transcribers.get("basic_pitch").model_ref()]
            if uses_bend_pass(transcriber, params)
            else []
        ),
    ]


def bind(
    instrument: str,
) -> tuple[Callable[..., StageDescription], Callable[[StageJob], StageOutput]]:
    """describe/run for one instrument (the `notes.<instrument>` stage modules)."""

    def describe(params: dict[str, Any], inputs: dict[str, str] | None = None) -> StageDescription:
        skip = skip_description(params, inputs, instrument)
        if skip is not None:
            return skip
        separation = read_separation(inputs)
        stem = None if solo(separation, instrument) else source_stem(separation, instrument)
        transcriber, effective = transcribers.for_instrument(
            instrument, source_kind(stem is not None, solo(separation, instrument))
        )
        ref = transcriber.model_ref()
        table = calibration.load(transcriber.record, ref.version, instrument)
        hands = transcribers.hands_model(instrument)
        refs = [ref, *extra_refs(instrument, transcriber.name, effective)]
        if hands == "pm2s":
            from . import pm2s_hands

            refs.append(pm2s_hands.model_ref())
        return StageDescription(
            model_refs=refs,
            params={
                "instrument": instrument,
                "transcriber": transcriber.name,
                **effective,
                "calibration": calibration.describe(table),
                # The key follows the audio actually transcribed.
                "source": stem.sha256 if stem is not None else MIXTURE,
                "alignment_offset_samples": read_offset(inputs),
                "hands": hands,
            },
        )

    def run(job: StageJob) -> StageOutput:
        return transcribe(job, instrument)

    return describe, run


def load_source(job: StageJob, instrument: str) -> tuple[str, NDArray[np.float32]]:
    if job.decoded_path is None:
        raise StageError("decoded_audio_missing", retry=False)
    data, _ = sf.read(job.decoded_path, dtype="float32", always_2d=True)
    mixture = np.asarray(data, dtype=np.float32)
    separation = read_separation(job.inputs)
    stem = source_stem(separation, instrument)
    if stem is None or solo(separation, instrument):
        return MIXTURE, mixture
    raw = load_raw(Path(job.cache_dir), stem, len(mixture))
    return instrument, dsp.shift(raw, int(job.params["alignment_offset_samples"]))


DOWN_TUNINGS = ("half_step_down", "full_step_down")


def down_tuning(
    transcriber: transcribers.NoteTranscriber,
    mono: NDArray[np.float32],
    params: dict[str, Any],
    instrument: str,
) -> tuning.TuningSuggestion | None:
    """The whole-semitone down-tuning a transcriber that can measure it (Guitab: tuning_shift)
    finds, or None (standard or unknown): step 27, so a half/full-step-down song gets its frets."""
    measure = getattr(transcriber, "tuning_shift", None)
    if measure is None:
        return None
    shift, confidence = cast(tuple[int, float], measure(mono, params))
    if not 1 <= shift <= len(DOWN_TUNINGS):
        return None
    name = DOWN_TUNINGS[shift - 1]
    return tuning.TuningSuggestion(name, tuning.TUNINGS[instrument][name], confidence)


def transcribe(job: StageJob, instrument: str) -> StageOutput:
    if job.audio_hash is None or job.duration_s is None:
        raise StageError("decoded_audio_missing", retry=False)
    started = time.process_time()
    params = job.params
    nothing = skipped(params)
    if nothing is not None:
        return nothing
    stem_id, audio = load_source(job, instrument)
    bypass = solo(read_separation(job.inputs), instrument)
    transcriber, _ = transcribers.for_instrument(
        instrument, source_kind(stem_id != MIXTURE, bypass)
    )
    ref = transcriber.model_ref()
    table = calibration.load(transcriber.record, ref.version, instrument)
    mono = audio.mean(axis=1).astype(np.float32)
    recording: dict[str, Any] | None = None
    if params.get("a4_compensation"):
        offset = tuning.a4_offset(mono)
        params = {**params, "a4_cents": offset.cents}
        recording = {"a4_cents": offset.cents, "a4_strength": offset.strength}
    shifted: tuning.TuningSuggestion | None = None
    if params.get("downtune") and recording is not None and instrument in tuning.TUNINGS:
        shifted = down_tuning(transcriber, mono, params, instrument)
        if shifted is not None:
            params = {**params, "tuning_shift": DOWN_TUNINGS.index(shifted.name) + 1}
    # Transcribers with a `stereo` param take the channels and decide themselves (Transkun).
    source = audio.astype(np.float32) if "stereo" in params else mono
    sustain: list[tuple[float, float]] | None = None
    curve: Curve | None = None
    if isinstance(transcriber, transcribers.PedalTranscriber):
        found, sustain = transcriber.transcribe_with_pedal(source, params)
    elif isinstance(transcriber, transcribers.CurveTranscriber):
        found, curve = transcriber.transcribe_with_curve(source, params)
    else:
        found = transcriber.transcribe(source, params)
    events = sorted(found, key=lambda e: (e.onset_s, e.pitch_midi))
    if shifted is not None and recording is not None:
        recording["suggested"] = {
            "name": shifted.name,
            "tuning_midi": list(shifted.tuning_midi),
            "confidence": shifted.confidence,
        }
    elif recording is not None and params.get("tuning_suggestion") and instrument in tuning.TUNINGS:
        suggestion = tuning.suggest_tuning(
            [
                tuning.NoteLike(
                    e.pitch_midi,
                    e.offset_s - e.onset_s,
                    calibration.calibrate(e.confidence_raw, table),
                )
                for e in events
            ],
            instrument,
            min_low_notes=int(params["tuning_min_low_notes"]),
            min_confidence=float(params["tuning_min_confidence"]),
            min_duration_s=float(params["tuning_min_duration_s"]),
        )
        recording["suggested"] = {
            "name": suggestion.name,
            "tuning_midi": list(suggestion.tuning_midi),
            "confidence": suggestion.confidence,
        }
    probs: list[list[float]] | None = None
    if uses_string_classifier(instrument, transcriber.name, params):
        cue = string_model().probs(mono, [(e.onset_s, e.pitch_midi) for e in events])
        probs = [[round(float(v), 4) for v in row] for row in cue]
    elif uses_string_cue(instrument, params):
        probs = [list(e.string_probs or (0.0,) * 6) for e in events]
    notes: list[dict[str, Any]] = []
    for i, e in enumerate(events):
        if e.offset_s <= e.onset_s:
            continue
        note: dict[str, Any] = {
            "id": f"n{i:06d}",
            "onset_s": round(e.onset_s, 4),
            "offset_s": round(e.offset_s, 4),
            "pitch_midi": e.pitch_midi,
            "velocity": e.velocity,
            "confidence": round(calibration.calibrate(e.confidence_raw, table), 4),
            "confidence_raw": round(e.confidence_raw, 4),
            "stem_id": stem_id,
        }
        if probs is not None:
            note["string_probs"] = probs[i]
        if e.bend_cents:
            note["bend_cents"] = [list(point) for point in e.bend_cents]
        if instrument == "bass":
            note["low_band_energy"] = round(
                low_band_energy(mono, e.onset_s, e.offset_s, e.pitch_midi), 4
            )
        notes.append(note)
    refs = [ref, *extra_refs(instrument, transcriber.name, params)]
    if params.get("hands") == "pm2s" and notes:
        from . import pm2s_hands

        refs.append(pm2s_hands.model_ref())
        for note, hand in zip(
            notes,
            pm2s_hands.hands(
                [n["onset_s"] for n in notes],
                [n["offset_s"] for n in notes],
                [n["pitch_midi"] for n in notes],
                [n["velocity"] for n in notes],
            ),
            strict=True,
        ):
            note["hand"] = hand
    fallback = "notes_on_mixture" if stem_id == MIXTURE and not bypass else None
    document = contracts.Notes.model_validate(
        {
            "schema_version": contracts.SCHEMA_VERSION,
            "artefact": f"notes.{instrument}",
            "artefact_version": job.artefact_version,
            "analysis_id": job.analysis_id,
            "user_id": job.user_id,
            "audio_hash": job.audio_hash,
            "sample_rate": 44100,
            "duration_s": job.duration_s,
            "models": [r.model_dump(mode="json") for r in refs],
            "params": job.params,
            "created_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "instrument": instrument,
            "notes": notes,
            **(
                {
                    "sustain": [
                        {"on_s": round(a, 4), "off_s": round(b, 4)} for a, b in sustain if b > a
                    ]
                }
                if sustain is not None
                else {}
            ),
            **({} if recording is None else {"tuning": recording}),
            **({} if curve is None else {"f0": f0_track(curve)}),
        }
    )
    out = Path(job.workdir) / f"notes.{instrument}.json"
    out.write_text(contracts.dump_json(document), encoding="utf-8")
    return StageOutput(
        status="fallback" if fallback else "done",
        files={"notes": str(out)},
        model_refs=refs,
        metrics={"cpu_s": time.process_time() - started, "audio_s": float(job.duration_s)},
        fallback_reason=fallback,
    )
