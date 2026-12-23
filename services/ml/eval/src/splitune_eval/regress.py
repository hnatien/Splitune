"""Regression suite (08 §4; step 28): `splitune-eval regress`.

The suite is frozen in `eval/regression.yaml`; its baseline values (with the git sha, model weights
and library versions they came from) live next to it in `eval/regression.baseline.json`, written by
`--update-baseline`. The parts, all through shipped code:
- **p1**: a few P1 windows under `clean`, `limit-XL` and `opus128` (`splitune_eval.variants`),
  separated by every model in the map that outputs a MUSDB-referenced stem (vocals, drums, bass),
  scored with `scoring.separation`: the median over clips per model, instrument and variant, and
  the same for each instrument's chain head (so a change of head shows up even when every model
  is unchanged);
- **moisesdb**: the same on a few MoisesDB windows (`eval/p1_moisesdb.py`) for the guitar and
  piano outputs, scored against MoisesDB's real guitar and piano references. Skipped, with its
  baseline values, when the windows are not on this machine (MoisesDB needs a sign-up);
- **notes**: a few held-out clips per instrument, in a band, through `decode` → `separate` →
  `notes.<instrument>` as a song's analysis runs them: mean onset F1 (mir_eval, ±50 ms; the drums
  per class of five);
- **chords**: GuitarSet comping under a band through the same stages and `beats` → `chords`: mean
  WCSR majmin against the lead sheet;
- **beats**: BabySlakh mixes against their beat map (`splitune_eval.beat_grid`);
- **fullsong**: one whole song through the chain's head: the seam ratio of its referenced stems
  (`splitune_eval.seams`) and the time.

A part whose clips are not on this machine is skipped with its baseline values.

A run breaches when a value is worse than its baseline by more than the suite's tolerance (higher
is better for every metric except LOWER_IS_BETTER and time). `--smoke` runs a cheap CPU version
(one clip's first seconds, one model, clean only) against its own baseline, to check the suite
runs; its time is not compared.
"""

from __future__ import annotations

import json
import os
import random
import shutil
import statistics
import subprocess
import tempfile
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from importlib import metadata
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

import numpy as np
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
import yaml
from numpy.typing import NDArray
from splitune_ml_core.stage_api import StageOutput
from splitune_ml_core.stages import STAGES

from . import beat_grid, chord_refs, formats, scoring, seams, variants
from .guitar_refs import GuitarRef
from .local import LocalRun

if TYPE_CHECKING:
    from stage_separation.config import Instrument

EVAL_DIR = Path(__file__).resolve().parents[2]
SUITE = EVAL_DIR / "regression.yaml"
BASELINE = EVAL_DIR / "regression.baseline.json"
RESULTS = EVAL_DIR / "results" / "regression"
RATE = 44100
STEMS = ("vocals", "drums", "bass", "other")
REFERENCED: tuple[Instrument, ...] = ("vocals", "drums", "bass")
MOISESDB_STEMS = ("vocals", "drums", "bass", "guitar", "piano", "other")
MOISESDB_REFERENCED: tuple[Instrument, ...] = ("guitar", "piano")
LOWER_IS_BETTER = ("seam_db", "half_double", "odd_bars")

Array = NDArray[np.float64]


def read(path: Path) -> Array:
    data, _ = sf.read(str(path), dtype="float64", always_2d=True)
    return np.asarray(data, dtype=np.float64)


def write(path: Path, audio: Array) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(path), audio.astype(np.float32), RATE, subtype="FLOAT")  # pyright: ignore[reportUnknownMemberType]


def load_suite(path: Path = SUITE) -> dict[str, Any]:
    return cast(dict[str, Any], yaml.safe_load(path.read_text(encoding="utf-8")))


def root_of(value: str) -> Path:
    """A suite root; `~/datasets` follows SPLITUNE_DATASETS_DIR like the set registry."""
    base = os.environ.get("SPLITUNE_DATASETS_DIR")
    if base and value.startswith("~/datasets"):
        value = base + value.removeprefix("~/datasets")
    return Path(value).expanduser()


@dataclass
class Measured:
    values: dict[str, float]
    seconds: dict[str, float]
    skipped: tuple[str, ...] = ()  # parts without their data: baseline keys not compared


def separated(
    model: str, mixture: Array, work: Path, referenced: tuple[Instrument, ...] = REFERENCED
) -> tuple[dict[str, Array], float]:
    """instrument → estimate of one shipped-wrapper run (the sum of the outputs mapped to it; files
    removed), and its seconds. Demucs draws its time shift from `random` (and torch), so both are
    seeded: a rerun reproduces it."""
    import torch
    from stage_separation import config, models

    random.seed(0)
    torch.manual_seed(0)  # pyright: ignore[reportUnknownMemberType]
    spec = config.load().models[model]
    feed = work / "input.wav"
    write(feed, np.clip(mixture, -1.0, 1.0))
    out = work / "stems"
    shutil.rmtree(out, ignore_errors=True)
    result = models.separate(model, spec, feed, out)
    estimates: dict[str, Array] = {}
    for name, instrument in spec.outputs.items():
        if instrument in referenced:
            path = result.files.get(name)
            audio = read(path) if path is not None else np.zeros_like(mixture)
            audio = np.pad(audio, ((0, max(0, len(mixture) - len(audio))), (0, 0)))
            estimates[instrument] = estimates.get(instrument, 0) + audio[: len(mixture)]
    shutil.rmtree(out, ignore_errors=True)
    return estimates, result.seconds


def referenced_models(referenced: tuple[Instrument, ...] = REFERENCED) -> list[str]:
    from stage_separation import config

    cfg = config.load()
    return sorted(n for n, m in cfg.models.items() if set(m.outputs.values()) & set(referenced))


def heads(referenced: tuple[Instrument, ...] = REFERENCED) -> dict[str, str]:
    from stage_separation import config

    return dict.fromkeys(referenced, config.load().chain[0])


def p1_part(
    part: dict[str, Any],
    work: Path,
    models: list[str],
    seconds: float | None,
    prefix: str = "p1",
    stems: tuple[str, ...] = STEMS,
    referenced: tuple[Instrument, ...] = REFERENCED,
) -> Measured:
    """Medians per model, instrument, variant and metric (keys `<prefix>/...`), and per head."""
    root = root_of(part["root"])
    per_key: dict[str, list[float]] = {}
    times: dict[str, float] = {}
    for clip in part["clips"]:
        mixture = read(root / clip / "mixture.wav")
        refs = {s: read(root / clip / f"{s}.wav") for s in stems}
        if seconds is not None:
            frames = int(seconds * RATE)
            mixture, refs = mixture[:frames], {k: v[:frames] for k, v in refs.items()}
        for variant in part["variants"]:
            ratio = root / clip / "xl_ratio.npy"
            v = variants.apply(
                variant, mixture, refs, xl_ratio=lambda r=ratio: np.load(r).astype(np.float64)
            )
            for model in models:
                estimates, took = separated(model, v.mixture, work, referenced)
                times[f"{prefix}/{model}"] = times.get(f"{prefix}/{model}", 0.0) + took
                for instrument, est in estimates.items():
                    others = [v.references[s] for s in stems if s != instrument]
                    m = scoring.separation(v.references[instrument], est, v.mixture, others=others)
                    if m["silent"]:
                        continue
                    for metric in part["metrics"]:
                        key = f"{prefix}/{model}/{instrument}/{variant}/{metric}"
                        per_key.setdefault(key, []).append(float(m[metric]))
    per_model = {k: statistics.median(v) for k, v in per_key.items()}
    values = dict(per_model)
    for instrument, head in heads(referenced).items():
        for key, value in per_model.items():
            _, model, inst, variant, metric = key.split("/")
            if model == head and inst == instrument:
                values[f"{prefix}-head/{instrument}/{variant}/{metric}"] = value
    return Measured(values, times)


def note_events(notes: list[tuple[float, float, float]]) -> formats.NoteEvents:
    intervals = np.array([[a, max(b, a + 1e-3)] for a, b, _ in notes]).reshape(-1, 2)
    return formats.NoteEvents(intervals, np.array([p for _, _, p in notes]))


def reference_notes(path: Path, instrument: str) -> formats.NoteEvents:
    if path.suffix == ".json":
        ref = GuitarRef.load(path).notes
        return note_events([(n.onset_s, n.offset_s, float(n.pitch_midi)) for n in ref])
    if instrument != "drums":
        return formats.notes(path)
    rows = [line.split(",") for line in path.read_text(encoding="utf-8").splitlines() if line]
    return drum_events([(float(t), int(gm)) for t, gm in rows])


def drum_events(hits: list[tuple[float, int]]) -> formats.NoteEvents:
    """Hits with their class of five as the pitch, so the note scorer can match them."""
    from stage_notes import drum_kit

    classed = [(t, drum_kit.class_of(gm)) for t, gm in hits]
    return note_events([(t, t, 60.0 + drum_kit.CLASSES.index(c)) for t, c in classed if c])


def onset_f1(ref: formats.NoteEvents, notes_json: Path, instrument: str) -> float:
    document = json.loads(notes_json.read_text(encoding="utf-8"))
    if instrument == "drums":
        est = drum_events([(h["onset_s"], h["gm_note"]) for h in document["hits"]])
    else:
        est = note_events(
            [(n["onset_s"], n["offset_s"], float(n["pitch_midi"])) for n in document["notes"]]
        )
    metrics, _ = scoring.notes(ref, est)
    return float(metrics["onset_f1"])


def stage_seconds(out: StageOutput) -> float:
    return float(out.metrics.get("gpu_s", out.metrics.get("cpu_s", 0.0)))


def notes_part(instrument: str, part: dict[str, Any], work: Path) -> Measured:
    root = root_of(part["root"])
    run = LocalRun(work / "notes" / instrument)
    stage = f"notes.{instrument}"
    scores: list[float] = []
    seconds = 0.0
    for clip in part["clips"]:
        mixture = root / clip / part["mixture"]
        decoded = run.decode(mixture)
        song = {"scope": "song", "part": instrument}
        separation = run.run("separate", {"source": str(mixture)}, decoded, song)
        inputs = {"separation": separation.files["separation"]}
        if "beats" in STAGES[stage].optional_downloads:
            inputs["beats"] = run.run("beats", {}, decoded).files["beats"]
        notes = run.run(stage, inputs, decoded)
        seconds += stage_seconds(separation)
        ref = reference_notes(root / clip / part["reference"], instrument)
        scores.append(onset_f1(ref, Path(notes.files["notes"]), instrument))
        shutil.rmtree(run.cache, ignore_errors=True)
    key = f"notes/{instrument}"
    return Measured({f"{key}/onset_f1": statistics.fmean(scores)}, {f"{key}/separate": seconds})


def chords_part(part: dict[str, Any], work: Path) -> Measured:
    root, seconds = root_of(part["root"]), float(part["seconds"])
    run = LocalRun(work / "chords")
    scores: list[float] = []
    for clip in part["clips"]:
        mixture = work / f"chords-{clip}.wav"
        chord_refs.first_seconds(root / clip / "mix.flac", mixture, seconds)
        decoded = run.decode(mixture)
        separation = run.run("separate", {"source": str(mixture)}, decoded, {"scope": "song"})
        beats = run.run("beats", {}, decoded)
        inputs = {"separation": separation.files["separation"], "beats": beats.files["beats"]}
        chords = run.run("chords", inputs, decoded)
        ref = chord_refs.from_midi(root / clip / "all_src.mid", seconds)
        metrics, _ = scoring.chords(ref, formats.chords(Path(chords.files["chords"])))
        scores.append(metrics["majmin"])
        shutil.rmtree(run.cache, ignore_errors=True)
    return Measured({"chords/majmin": statistics.fmean(scores)}, {})


def beats_part(part: dict[str, Any], work: Path) -> Measured:
    return Measured(*beat_grid.regression_values(root_of(part["root"]), part["clips"], work))


def fullsong_part(part: dict[str, Any], work: Path) -> Measured:
    from stage_separation import config

    model = config.load().chain[0]
    (song,) = part["clips"]
    folder = root_of(part["root"]) / song
    mixture = read(folder / "mixture.wav")
    estimates, took = separated(model, mixture, work)
    window = seams.roformer_window()
    values: dict[str, float] = {}
    if window is not None:
        edges = seams.boundaries(len(mixture), *window)
        ratios = [
            seams.seam_ratio_db(read(folder / f"{i}.wav"), est, edges)
            for i, est in estimates.items()
        ]
        values["fullsong/seam_db"] = statistics.median(ratios)
    return Measured(values, {f"fullsong/{model}": took})


def environment() -> dict[str, Any]:
    from stage_separation import config, models

    cfg = config.load()
    sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True)
    dirty = subprocess.run(["git", "status", "--porcelain"], capture_output=True, text=True)
    return {
        "git": (sha.stdout.strip() or "unknown") + ("+dirty" if dirty.stdout.strip() else ""),
        "created": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "device": models.device(),
        "libraries": {
            name: metadata.version(name) for name in ("audio-separator", "torch", "numpy")
        },
        "models": {
            name: {
                "weights_sha256": models.model_ref(spec).weights_sha256,
                "inference": spec.inference,
            }
            for name, spec in sorted(cfg.models.items())
        },
        "heads": heads(),
    }


def measure(suite: dict[str, Any], smoke: bool, only: list[str] | None = None) -> Measured:
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        if smoke:
            part = {**suite["p1"], **suite["smoke"]}
            return p1_part(part, work, [suite["smoke"]["model"]], float(suite["smoke"]["seconds"]))
        moisesdb = referenced_models(MOISESDB_REFERENCED)
        parts: dict[str, tuple[dict[str, Any], str, Callable[[dict[str, Any]], Measured]]] = {
            "p1": (
                suite["p1"],
                "mixture.wav",
                lambda p: p1_part(p, work, referenced_models(), None),
            ),
            "moisesdb": (
                suite["moisesdb"],
                "mixture.wav",
                lambda p: p1_part(
                    p, work, moisesdb, None, "moisesdb", MOISESDB_STEMS, MOISESDB_REFERENCED
                ),
            ),
            "fullsong": (suite["fullsong"], "mixture.wav", lambda p: fullsong_part(p, work)),
            "beats": (suite["beats"], "mix.wav", lambda p: beats_part(p, work)),
            "chords": (suite["chords"], "mix.flac", lambda p: chords_part(p, work)),
            **{
                f"notes/{instrument}": (
                    part,
                    part["mixture"],
                    lambda p, i=instrument: notes_part(i, p, work),
                )
                for instrument, part in suite["notes"].items()
            },
        }
        out = Measured({}, {})
        for name, (part, mixture, run) in parts.items():
            if only is not None and name.split("/")[0] not in only and name not in only:
                out.skipped += (name,)
                continue
            if not all((root_of(part["root"]) / c / mixture).is_file() for c in part["clips"]):
                out.skipped += (name,)
                continue
            measured = run(part)
            out.values |= measured.values
            out.seconds |= measured.seconds
            print(f"{name}: done", flush=True)
        return out


def tolerance(suite: dict[str, Any], key: str) -> float:
    return float(suite["tolerances"][key.rsplit("/", 1)[-1]])


def of_parts(key: str, parts: tuple[str, ...]) -> bool:
    return any(key.startswith((f"{part}/", f"{part}-head/")) for part in parts)


def compare(
    suite: dict[str, Any], base: dict[str, Any], now: Measured, times: bool = True
) -> list[dict[str, Any]]:
    """One row per value (and per time unless `times` is off): baseline, now, allowed and
    whether it breaches."""

    rows: list[dict[str, Any]] = []
    for key, old in sorted(base["values"].items()):
        if of_parts(key, now.skipped):
            continue
        new = now.values.get(key)
        tol = tolerance(suite, key)
        if new is None:
            rows.append({"key": key, "base": old, "now": None, "limit": None, "breach": True})
            continue
        lower = key.rsplit("/", 1)[-1] in LOWER_IS_BETTER
        limit = old + tol if lower else old - tol
        breach = new > limit if lower else new < limit
        rows.append({"key": key, "base": old, "now": new, "limit": limit, "breach": breach})
    ratio = float(suite["tolerances"]["time_ratio"])
    for key, old in sorted(base["seconds"].items() if times else []):
        if of_parts(key, now.skipped):
            continue
        new = now.seconds.get(key)
        breach = new is None or new > old * ratio
        rows.append(
            {"key": f"time/{key}", "base": old, "now": new, "limit": old * ratio, "breach": breach}
        )
    return rows


def report(
    rows: list[dict[str, Any]], env: dict[str, Any], base: dict[str, Any], skipped: tuple[str, ...]
) -> str:
    def fmt(value: float | None) -> str:
        return "missing" if value is None else f"{value:.3f}"

    breaches = [r for r in rows if r["breach"]]
    lines = [
        f"# Regression suite ({datetime.now(UTC).date().isoformat()})",
        "",
        f"**{'FAIL' if breaches else 'PASS'}**: {len(breaches)} of {len(rows)} values outside "
        "tolerance.",
        "",
        f"- Now: git `{env['git']}`, device `{env['device']}`, "
        + ", ".join(f"{k} {v}" for k, v in env["libraries"].items())
        + f"; chain heads {env['heads']}",
        f"- Baseline: git `{base['env']['git']}` ({base['env']['created']}), device "
        f"`{base['env']['device']}`; chain heads {base['env']['heads']}",
        f"- Metrics: {scoring.SEPARATION_VARIANT}",
    ]
    if skipped:
        lines.append(f"- Skipped (data not on this machine, or `--only`): {', '.join(skipped)}")
    lines += [
        "",
        "| value | baseline | now | limit | |",
        "|---|---:|---:|---:|---|",
    ]
    for r in sorted(rows, key=lambda r: (not r["breach"], r["key"])):
        mark = "**breach**" if r["breach"] else "ok"
        lines.append(
            f"| {r['key']} | {fmt(r['base'])} | {fmt(r['now'])} | {fmt(r['limit'])} | {mark} |"
        )
    return "\n".join(lines) + "\n"


def run(update_baseline: bool, smoke: bool, out: Path | None, only: list[str] | None = None) -> int:
    """Measure, then write the baseline (`update_baseline`; parts not run keep their values) or
    compare against it; 1 on a breach."""
    if smoke:
        os.environ["ML_TORCH_DEVICE"] = "cpu"
    suite = load_suite()
    measured = measure(suite, smoke, only)
    env = environment()
    stored = cast(
        dict[str, dict[str, Any]],
        json.loads(BASELINE.read_text(encoding="utf-8")) if BASELINE.is_file() else {},
    )
    section = "smoke" if smoke else "full"
    if update_baseline:
        old = stored.get(section, {"values": {}, "seconds": {}})
        stored[section] = {
            "env": env,
            **{
                kind: {k: v for k, v in old[kind].items() if of_parts(k, measured.skipped)} | new
                for kind, new in (("values", measured.values), ("seconds", measured.seconds))
            },
        }
        text = json.dumps(stored, indent=2, sort_keys=True) + "\n"
        BASELINE.write_text(text, encoding="utf-8", newline="\n")  # LF on Windows too (Biome)
        print(f"baseline ({section}, {len(measured.values)} values) -> {BASELINE}")
        return 0
    if section not in stored:
        print(f"no {section} baseline: run with --update-baseline first")
        return 1
    # CPU time in the smoke run depends on whatever else the test run is doing.
    rows = compare(suite, stored[section], measured, times=not smoke)
    text = report(rows, env, stored[section], measured.skipped)
    if not smoke:
        dest = out or RESULTS / f"{datetime.now(UTC).date().isoformat()}.md"
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(text, encoding="utf-8")
        print(f"-> {dest}")
    breaches = [r for r in rows if r["breach"]]
    for r in breaches:
        print(f"breach: {r['key']} {r['base']} -> {r['now']} (limit {r['limit']})")
    if measured.skipped:
        print(f"skipped (data not on this machine, or --only): {', '.join(measured.skipped)}")
    print("PASS" if not breaches else f"FAIL ({len(breaches)} breaches)")
    return 1 if breaches else 0
