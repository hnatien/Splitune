"""Prototype 2v: the sung melody, pitch curve and notes (step 23; 08 §3 P2v).

    uv run python eval/p2v.py plan             # pick excerpts → eval/sets/p2v.yaml (committed)
    uv run python eval/p2v.py build            # cut / mix every excerpt → ~/datasets/p2v
    uv run python eval/p2v.py separate --separator mel_roformer_kim_vocals   # vocal stems (timed)
    uv run python eval/p2v.py predict --chain baseline [--condition ...] [--tier ...]
    uv run python eval/p2v.py trackers         # score eval-only pitch trackers (p2v_f0.py output)
    uv run python eval/p2v.py voicing --chain game     # voicing threshold sweep on the fit split
    uv run python eval/p2v.py calibrate --chain game   # isotonic table from the fit split
    uv run python eval/p2v.py report --chain baseline game  → eval/results/p2v/<date>.md + .csv

Tiers (reported apart, never merged without saying so):
- `solo-band`: Vocadito (40 solo excerpts, 29 singers, seven languages; f0 and two annotators'
  notes) under MUSDB18-HQ accompaniment (bass + drums + other of a P1 window; tempo and key don't
  match: interference, not musical context) with the voice level with the band or 6 LU under it.
  The dry voice alone is the `clean` condition (a ceiling); references are f0 and notes.
- `real-pop`: MIR-ST500 test songs (401-500) that still download: one 30 s window of the real
  mix, the busiest in reference notes. Note references only (score pitch, whole semitones),
  moved 50 ms later (`ST500_LEAD_S`).

Conditions: `clean`, `stem` (separated by the chain's separator), `mixture`. Every prediction
runs the shipped `notes.vocals` stage in-process (`splitune_eval.local`). Splits: `fit` tunes
thresholds and fits the calibration; every table reports the held-out `report` split.
Datasets live under ~/datasets; nothing here is committed but the manifest.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import statistics
import subprocess
import sys
import tempfile
import time
from collections import Counter
from collections.abc import Iterable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, cast

import mir_eval  # pyright: ignore[reportMissingTypeStubs]
import numpy as np
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
import yaml
from p2p import fit, loudness, read_stereo, write
from splitune_eval import calibration as cal
from splitune_eval.local import LocalRun, write_json
from splitune_eval.report import git_sha

# pyright: reportUnknownMemberType=false, reportUnknownVariableType=false, reportUnknownArgumentType=false

DATA = Path(os.environ.get("SPLITUNE_DATASETS_DIR", "~/datasets")).expanduser()
ROOT = DATA / "p2v"
VOCADITO = DATA / "vocadito"
ST500 = DATA / "mir-st500"
MUSDB = DATA / "musdb18hq-p1"
EVAL = Path(__file__).resolve().parent
ML_ROOT = EVAL.parent
MANIFEST = EVAL / "sets" / "p2v.yaml"
RESULTS = EVAL / "results" / "p2v"
RATE = 44100
WINDOW_S = 30.0
TIERS = ("solo-band", "real-pop")
CONDITIONS = ("clean", "stem", "mixture")
VOICE_LEVEL_LU = {"even": 0.0, "quiet": -6.0}  # the voice relative to the band
# MIR-ST500's labels lead the audio YouTube serves today by a constant: on the fit split every
# chain, the old Basic Pitch baseline included, scores its best onset F1 with its notes moved 50
# to 70 ms earlier, against 10 to 20 ms on Vocadito. The references are moved by the difference.
ST500_LEAD_S = 0.05
KIM = "mel_roformer_kim_vocals"
SW = "bs_roformer_sw"

SUNG = {"transcriber": "sung", "params": {}}
SHIPPED_PARAMS: dict[str, Any] = {
    "notes": "game",
    "pitch": "game",
    "shift_ms": -20,
    "voicing_on": 0.5,
    "voicing_off": 0.3,
}  # notes.personal.yaml as of 2026-12-17 (the baseline the candidates are paired against)
SW_CANDIDATES: dict[str, dict[str, Any]] = {
    "base": {},
    "medium": {"game": "medium"},
    "large": {"game": "large"},
    "zh": {"language": 4},
    "en": {"language": 1},
    "sure0.4": {"pitch": "game_sure", "pitch_margin": 0.4},
    "sure0.3": {"pitch": "game_sure", "pitch_margin": 0.3},
}
CHAINS: dict[str, dict[str, Any]] = {
    # What `dev` shipped before step 23: Basic Pitch's polyphonic decoder on the Kim stem.
    "baseline": {
        "separator": KIM,
        "notes": {"transcriber": "basic_pitch", "params": {"min_freq_hz": 65, "max_freq_hz": 1400}},
    },
    "bp-mono": {
        "separator": KIM,
        "notes": {
            "transcriber": "basic_pitch_mono",
            "params": {"min_freq_hz": 65, "max_freq_hz": 1400},
        },
    },
    "curve": {"separator": KIM, "notes": {"transcriber": "sung", "params": {"notes": "curve"}}},
    "game": {"separator": KIM, "notes": SUNG},
    "game-own": {"separator": KIM, "notes": {"transcriber": "sung", "params": {"pitch": "game"}}},
    "game-untrimmed": {
        "separator": KIM,
        "notes": {"transcriber": "sung", "params": {"trim": False}},
    },
    "game-unshifted": {
        "separator": KIM,
        "notes": {"transcriber": "sung", "params": {"shift_ms": 0.0}},
    },
    "game-4": {"separator": KIM, "notes": {"transcriber": "sung", "params": {"steps": 4}}},
    "game-sw": {"separator": SW, "notes": SUNG},
    # 2026-12-17 accuracy pass: every candidate on the production (SW) stem. `sw-*` chains start
    # from the shipped params (SHIPPED_PARAMS) and change one thing.
    **{
        f"sw-{name}": {
            "separator": SW,
            "notes": {"transcriber": "sung", "params": {**SHIPPED_PARAMS, **extra}},
        }
        for name, extra in SW_CANDIDATES.items()
    },
    # YourMT3+ on the SW stem: its singing programs only, and every pitched note it writes. It was
    # trained on MIR-ST500's training songs (the real-pop tier is that set's test split).
    "sw-yourmt3": {"separator": SW, "notes": {"transcriber": "yourmt3", "params": {}}},
    "sw-yourmt3-all": {
        "separator": SW,
        "notes": {"transcriber": "yourmt3", "params": {"all_programs": True}},
    },
    # The shipped config, whatever it says.
    "final": {"separator": KIM, "notes": None},
    "final-sw": {"separator": SW, "notes": None},
    # Stored runs of the config before the 2026-12-17 pitch rule (report and compare only).
    "final.pre-game-sure": {"separator": KIM, "notes": None},
    "final-sw.pre-game-sure": {"separator": SW, "notes": None},
    # ROSVOT (its own code and M4Singer checkpoint, run outside the stage on the SW stems; the
    # notes were copied into this run folder): report and compare only.
    "sw-rosvot": {"separator": SW, "notes": None},
}


# --- plan ----------------------------------------------------------------------------------------


def vocadito_rows() -> list[dict[str, str]]:
    with (VOCADITO / "vocadito_metadata.csv").open(encoding="utf-8") as handle:
        return list(csv.DictReader(handle))


def st500_notes() -> dict[str, list[list[float]]]:
    return cast(
        dict[str, list[list[float]]],
        json.loads((ST500 / "MIR-ST500_corrected.json").read_text(encoding="utf-8")),
    )


def busiest(onsets: list[float], duration: float) -> float:
    """Start (whole seconds) of the 30 s window holding the most reference onsets."""
    best, best_n = 0.0, -1
    times = np.array(onsets)
    for start in range(0, max(1, int(duration - WINDOW_S) + 1)):
        n = int(np.sum((times >= start) & (times < start + WINDOW_S)))
        if n > best_n:
            best, best_n = float(start), n
    return best


def cmd_plan(_: argparse.Namespace) -> int:
    bands = sorted(p.name for p in MUSDB.iterdir() if (p / "bass.wav").is_file())
    entries: list[dict[str, Any]] = []
    for row in vocadito_rows():
        n = int(row["track_id"])
        pitch = int(row["average_pitch"])
        voice = "low" if pitch <= 52 else "high" if pitch >= 62 else "mid"
        level = "even" if n % 4 in (1, 2) else "quiet"
        entries.append(
            {
                "id": f"voc-{n:02d}",
                "audio": f"voc-{n:02d}/mixture.wav",
                "annotations": {
                    "notes": f"voc-{n:02d}/ref.csv",
                    "melody": f"voc-{n:02d}/ref.f0.csv",
                },
                "tags": {
                    "tier": "solo-band",
                    "split": "fit" if n % 2 else "report",
                    "labels": f"{voice} {level} {row['singer_id']}",
                },
                "p2v": {
                    "source": {"kind": "vocadito", "track": n, "band": bands[(n * 7) % len(bands)]},
                    "level": level,
                },
            }
        )
    notes = st500_notes()
    for path in sorted((ST500 / "audio").glob("*.m4a")):
        song = path.stem
        duration = float(sf.info(str(path)).duration) if path.suffix == ".wav" else probe(path)
        start = busiest([n[0] for n in notes[song]], duration)
        entries.append(
            {
                "id": f"st-{song}",
                "audio": f"st-{song}/mixture.wav",
                "annotations": {"notes": f"st-{song}/ref.csv"},
                "tags": {
                    "tier": "real-pop",
                    "split": "fit" if int(song) % 2 else "report",
                    "labels": "pop",
                },
                "p2v": {
                    "source": {"kind": "mir-st500", "song": int(song)},
                    "window": [start, start + WINDOW_S],
                },
            }
        )
    document = {
        "id": "p2v",
        "description": "Sung melody: Vocadito under MUSDB18-HQ bands, and MIR-ST500 test windows",
        "licence": "Vocadito CC-BY-4.0; MUSDB18-HQ research only; MIR-ST500 labels (audio: research"
        " evaluation only)",
        "provenance": "eval/p2v.py plan; audio built locally by `eval/p2v.py build`",
        "root": "~/datasets/p2v",
        "split": "test",
        "tasks": ["notes", "melody"],
        "items": entries,
    }
    header = "# Built locally by `eval/p2v.py build`; only this list is committed.\n"
    MANIFEST.write_text(header + yaml.safe_dump(document, sort_keys=False), encoding="utf-8")
    counts = Counter((e["tags"]["tier"], e["tags"]["split"]) for e in entries)
    print(f"{len(entries)} items: {dict(counts)}")
    return 0


def probe(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(out.stdout.strip())


def load_items(tiers: Iterable[str] = TIERS) -> list[dict[str, Any]]:
    document = cast(dict[str, Any], yaml.safe_load(MANIFEST.read_text(encoding="utf-8")))
    wanted = set(tiers)
    return [
        {
            "id": e["id"],
            "tier": e["tags"]["tier"],
            "split": e["tags"]["split"],
            "labels": str(e["tags"]["labels"]).split(),
            "source": e["p2v"]["source"],
            "level": e["p2v"].get("level"),
            "window": e["p2v"].get("window"),
            "dir": str(ROOT / e["id"]),
        }
        for e in document["items"]
        if e["tags"]["tier"] in wanted
    ]


# --- build ---------------------------------------------------------------------------------------


def write_notes(path: Path, notes: Iterable[tuple[float, float, float]]) -> None:
    path.write_text(
        "".join(f"{a:.4f},{b:.4f},{p:.3f}\n" for a, b, p in sorted(notes)), encoding="utf-8"
    )


def hz_to_midi(hz: float) -> float:
    return 69.0 + 12.0 * float(np.log2(hz / 440.0))


def build_vocadito(item: dict[str, Any], out: Path) -> None:
    n = item["source"]["track"]
    voice = read_stereo(VOCADITO / "Audio" / f"vocadito_{n}.wav")
    frames = len(voice)
    folder = MUSDB / item["source"]["band"]
    parts = [read_stereo(folder / f"{s}.wav") for s in ("bass", "drums", "other")]
    band = np.sum([fit(p, int(WINDOW_S * RATE)) for p in parts], axis=0)
    band = fit(np.tile(band, (frames // len(band) + 1, 1)), frames)
    gain_db = loudness(band) - loudness(voice) + VOICE_LEVEL_LU[item["level"]]
    voice = voice * np.float32(10 ** (gain_db / 20))
    mixture = voice + band
    scale = np.float32(min(1.0, 0.9 / float(np.max(np.abs(mixture)))))
    write(out / "vocals.wav", voice * scale)
    write(out / "mixture.wav", mixture * scale)
    for annotator in ("A1", "A2"):
        rows = np.loadtxt(
            VOCADITO / "Annotations" / "Notes" / f"vocadito_{n}_notes{annotator}.csv",
            delimiter=",",
            ndmin=2,
        )
        name = "ref.csv" if annotator == "A1" else "ref.a2.csv"
        write_notes(out / name, ((a, a + d, hz_to_midi(hz)) for a, hz, d in rows))
    f0 = np.loadtxt(VOCADITO / "Annotations" / "F0" / f"vocadito_{n}_f0.csv", delimiter=",")
    (out / "ref.f0.csv").write_text(
        "".join(f"{t:.5f},{hz:.3f}\n" for t, hz in f0), encoding="utf-8"
    )


def build_st500(item: dict[str, Any], out: Path) -> None:
    song = str(item["source"]["song"])
    t0, t1 = item["window"]
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-ss", str(t0), "-t", str(t1 - t0), "-i",
         str(ST500 / "audio" / f"{song}.m4a"), "-ar", str(RATE), "-ac", "2", "-c:a", "pcm_f32le",
         str(out / "mixture.wav")],
        check=True,
    )  # fmt: skip
    notes = [
        (max(a, t0) - t0 + ST500_LEAD_S, min(b, t1) - t0 + ST500_LEAD_S, p)
        for a, b, p in st500_notes()[song]
        if a >= t0 and a < t1 - 0.05 - ST500_LEAD_S
    ]
    write_notes(out / "ref.csv", notes)


def cmd_build(args: argparse.Namespace) -> int:
    for item in load_items(args.tier):
        out = Path(item["dir"])
        if (out / "ref.csv").is_file() and (out / "mixture.wav").is_file() and not args.force:
            continue
        out.mkdir(parents=True, exist_ok=True)
        (build_vocadito if item["tier"] == "solo-band" else build_st500)(item, out)
        print(f"built {item['id']}", flush=True)
    return 0


def built(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [i for i in items if (Path(i["dir"]) / "mixture.wav").is_file()]


def stem_dir(item: dict[str, Any], separator: str) -> Path:
    return Path(item["dir"]) / f"sep-{separator}"


def cmd_separate(args: argparse.Namespace) -> int:
    from stage_separation import config, models  # torch + audio-separator: only here

    cfg = config.load()
    for item in built(load_items(args.tier)):
        out = stem_dir(item, args.separator)
        if (out / "vocals.wav").is_file():
            continue
        result = models.separate(
            args.separator, cfg.models[args.separator], Path(item["dir"]) / "mixture.wav", out
        )
        audio_s = float(sf.info(str(Path(item["dir"]) / "mixture.wav")).duration)
        write_json(out / "timing.json", {"seconds": result.seconds, "audio_s": audio_s})
        print(f"{args.separator} {item['id']}: {result.seconds:.1f}s", flush=True)
    return 0


# --- predict -------------------------------------------------------------------------------------


def notes_config(chain: dict[str, Any], path: Path) -> None:
    base = cast(
        dict[str, Any], yaml.safe_load((ML_ROOT / "config" / "notes.personal.yaml").read_text())
    )
    if chain["notes"] is not None:
        base["instruments"]["vocals"] = chain["notes"]
    path.write_text(yaml.safe_dump(base), encoding="utf-8")


def run_path(chain: str, condition: str, item: dict[str, Any]) -> Path:
    return ROOT / "runs" / chain / condition / f"{item['id']}.json"


def cmd_predict(args: argparse.Namespace) -> int:
    chain = CHAINS[args.chain]
    with tempfile.TemporaryDirectory() as tmp:
        config = Path(tmp) / "notes.yaml"
        notes_config(chain, config)
        os.environ["ML_NOTES_CONFIG"] = str(config)
        local = LocalRun(Path(tmp) / "work")
        for item in built(load_items(args.tier)):
            base = Path(item["dir"])
            for condition in args.condition:
                dest = run_path(args.chain, condition, item)
                if dest.is_file() and not args.force:
                    continue
                if condition == "clean" and not (base / "vocals.wav").is_file():
                    continue
                decoded = local.decode(
                    base / ("vocals.wav" if condition == "clean" else "mixture.wav")
                )
                inputs: dict[str, str] = {}
                if condition == "stem":
                    sep = stem_dir(item, chain["separator"])
                    if not (sep / "vocals.wav").is_file():
                        continue
                    inputs["separation"] = str(
                        local.separation(
                            decoded,
                            {"vocals": sep / "vocals.wav"},
                            "vocals",
                            chain["separator"],
                            Path(tmp) / "separation.json",
                        )
                    )
                started = time.monotonic()
                out = local.run("notes.vocals", inputs, decoded)
                seconds = time.monotonic() - started
                local.keep(out, "notes", dest)
                write_json(
                    dest.with_suffix(".timing.json"),
                    {"seconds": seconds, "audio_s": decoded.duration_s},
                )
                print(f"{args.chain} {condition} {item['id']}: {seconds:.1f}s", flush=True)
    return 0


# --- scoring -------------------------------------------------------------------------------------


def read_ref(path: Path) -> tuple[np.ndarray, np.ndarray]:
    rows = np.loadtxt(path, delimiter=",", ndmin=2)
    if len(rows) == 0:
        return np.zeros((0, 2)), np.zeros(0)
    return rows[:, :2], np.round(rows[:, 2])  # whole semitones: what the app shows


def midi_hz(pitches: np.ndarray) -> np.ndarray:
    return 440.0 * 2.0 ** ((np.asarray(pitches, dtype=float) - 69.0) / 12.0)


def est_notes(doc: dict[str, Any]) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    notes = [n for n in doc["notes"] if n["offset_s"] > n["onset_s"]]
    intervals = np.array([[n["onset_s"], n["offset_s"]] for n in notes]).reshape(-1, 2)
    return (
        intervals,
        np.array([n["pitch_midi"] for n in notes], dtype=float),
        np.array([n["confidence"] for n in notes], dtype=float),
        np.array([n.get("confidence_raw", n["confidence"]) for n in notes], dtype=float),
    )


def overlap_rate(intervals: np.ndarray) -> float:
    """Share of sounding 10 ms frames with more than one note."""
    if len(intervals) == 0:
        return 0.0
    grid = np.zeros(int(float(intervals[:, 1].max()) * 100) + 2, dtype=np.int32)
    for a, b in intervals:
        grid[int(a * 100) : max(int(b * 100), int(a * 100) + 1)] += 1
    return float(np.sum(grid > 1) / max(1, np.sum(grid > 0)))


def f1(
    ref_i: np.ndarray, ref_p: np.ndarray, est_i: np.ndarray, est_p: np.ndarray
) -> dict[str, float]:
    if len(ref_i) == 0 or len(est_i) == 0:
        return {"con": 0.0, "conp": 0.0, "conpoff": 0.0, "conp_p": 0.0, "conp_r": 0.0}
    rh, eh = midi_hz(ref_p), midi_hz(est_p)
    con = mir_eval.transcription.onset_precision_recall_f1(ref_i, est_i, onset_tolerance=0.05)
    conp = mir_eval.transcription.precision_recall_f1_overlap(
        ref_i,
        rh,
        est_i,
        eh,
        onset_tolerance=0.05,
        pitch_tolerance=50.0,
        offset_ratio=None,  # pyright: ignore[reportArgumentType] (None = no offset rule)
    )
    conpoff = mir_eval.transcription.precision_recall_f1_overlap(
        ref_i, rh, est_i, eh, onset_tolerance=0.05, pitch_tolerance=50.0, offset_ratio=0.2
    )
    return {
        "con": float(con[2]),
        "conp": float(conp[2]),
        "conpoff": float(conpoff[2]),
        "conp_p": float(conp[0]),
        "conp_r": float(conp[1]),
    }


def correct_notes(
    ref_i: np.ndarray, ref_p: np.ndarray, est_i: np.ndarray, est_p: np.ndarray
) -> np.ndarray:
    """Per estimated note: matched a reference note on onset (±50 ms) and pitch."""
    out = np.zeros(len(est_i), dtype=bool)
    if len(ref_i) and len(est_i):
        pairs = mir_eval.transcription.match_notes(
            ref_i,
            midi_hz(ref_p),
            est_i,
            midi_hz(est_p),
            onset_tolerance=0.05,
            offset_ratio=None,  # pyright: ignore[reportArgumentType] (None = no offset rule)
        )
        out[[e for _, e in pairs]] = True
    return out


def melody(
    ref: np.ndarray, times: np.ndarray, hz: np.ndarray, voiced: np.ndarray
) -> dict[str, float]:
    """mir_eval.melody at 10 ms, 50 cents. Unvoiced estimates keep their pitch as a negative
    frequency, so RPA and RCA don't depend on the voicing threshold; OA, VR and VFA do."""
    est = np.where(voiced, hz, -np.maximum(hz, 1e-3))
    scores = mir_eval.melody.evaluate(ref[:, 0], ref[:, 1], times, est)
    return {
        "rpa": float(scores["Raw Pitch Accuracy"]),
        "rca": float(scores["Raw Chroma Accuracy"]),
        "oa": float(scores["Overall Accuracy"]),
        "vr": float(scores["Voicing Recall"]),
        "vfa": float(scores["Voicing False Alarm"]),
    }


def doc_curve(doc: dict[str, Any]) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    track = doc.get("f0")
    if not track:
        return None
    hz = np.array(track["hz"], dtype=float)
    return (
        np.arange(len(hz)) * float(track["hop_s"]),
        hz,
        np.array(track["voicing_prob"], dtype=float),
    )


def scores(
    item: dict[str, Any], chain: str, condition: str, voicing: float
) -> dict[str, Any] | None:
    path = run_path(chain, condition, item)
    if not path.is_file():
        return None
    base = Path(item["dir"])
    doc = cast(dict[str, Any], json.loads(path.read_text(encoding="utf-8")))
    ref_i, ref_p = read_ref(base / "ref.csv")
    est_i, est_p, conf, raw = est_notes(doc)
    timing = json.loads(path.with_suffix(".timing.json").read_text(encoding="utf-8"))
    row: dict[str, Any] = {
        "id": item["id"],
        "tier": item["tier"],
        "split": item["split"],
        "labels": " ".join(item["labels"]),
        "chain": chain,
        "condition": condition,
        "ref_notes": len(ref_i),
        "est_notes": len(est_i),
        **f1(ref_i, ref_p, est_i, est_p),
        "overlap": overlap_rate(est_i),
        "s_per_30s": float(timing["seconds"]) * 30.0 / float(timing["audio_s"]),
        "f0_points": len(doc.get("f0", {}).get("hz", [])),
        "bytes": path.stat().st_size,
    }
    correct = correct_notes(ref_i, ref_p, est_i, est_p)
    row["_conf"] = conf.tolist()
    row["_raw"] = raw.tolist()
    row["_correct"] = correct.tolist()
    curve = doc_curve(doc)
    if curve is not None and (base / "ref.f0.csv").is_file():
        ref = np.loadtxt(base / "ref.f0.csv", delimiter=",")
        row.update(melody(ref, curve[0], curve[1], curve[2] >= voicing))
    if (base / "ref.a2.csv").is_file():
        a2_i, a2_p = read_ref(base / "ref.a2.csv")
        row.update(
            {
                f"a2_{k}": v
                for k, v in f1(ref_i, ref_p, a2_i, a2_p).items()
                if k in ("con", "conp", "conpoff")
            }
        )
    return row


def mean(rows: list[dict[str, Any]], key: str) -> float:
    values = [float(r[key]) for r in rows if key in r]
    return statistics.fmean(values) if values else float("nan")


def fmt(x: float, digits: int = 3) -> str:
    return "n/a" if x != x else f"{x:.{digits}f}"


def ece(rows: list[dict[str, Any]]) -> float:
    conf = np.array([c for r in rows for c in r["_conf"]])
    correct = np.array([c for r in rows for c in r["_correct"]], dtype=float)
    if len(conf) == 0:
        return float("nan")
    total = 0.0
    for lo in np.arange(0.0, 1.0, 0.1):
        inside = (conf >= lo) & ((conf < lo + 0.1) | (lo >= 0.9))
        if inside.any():
            total += float(inside.mean()) * abs(
                float(conf[inside].mean()) - float(correct[inside].mean())
            )
    return total


def collect(
    chains: list[str], tiers: Iterable[str], voicing: float, split: str | None = "report"
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for item in built(load_items(tiers)):
        if split is not None and item["split"] != split:
            continue
        for chain in chains:
            for condition in CONDITIONS:
                row = scores(item, chain, condition, voicing)
                if row is not None:
                    rows.append(row)
    return rows


NOTE_COLUMNS = ("con", "conp", "conpoff", "conp_p", "conp_r", "overlap")
CURVE_COLUMNS = ("rpa", "rca", "oa", "vr", "vfa")


def table(rows: list[dict[str, Any]], keys: tuple[str, ...], group: tuple[str, ...]) -> list[str]:
    names = {
        "con": "COn", "conp": "COnP", "conpoff": "COnPOff", "conp_p": "COnP P", "conp_r": "COnP R",
        "overlap": "overlap", "rpa": "RPA", "rca": "RCA", "oa": "OA", "vr": "VR", "vfa": "VFA",
        "s_per_30s": "s / 30 s", "ece": "ECE",
    }  # fmt: skip
    out = [
        "| " + " | ".join([*group, "n", *(names[k] for k in keys)]) + " |",
        "|" + "---|" * len(group) + "---:|" * (len(keys) + 1),
    ]
    seen: dict[tuple[str, ...], list[dict[str, Any]]] = {}
    for row in rows:
        seen.setdefault(tuple(str(row[g]) for g in group), []).append(row)
    for key, members in seen.items():
        cells = [
            fmt(ece(members)) if k == "ece" else fmt(mean(members, k), 2 if k == "s_per_30s" else 3)
            for k in keys
        ]
        if all(c == "n/a" for c in cells):
            continue
        out.append("| " + " | ".join([*key, str(len(members)), *cells]) + " |")
    return out


def cmd_report(args: argparse.Namespace) -> int:
    rows = collect(args.chain, args.tier, args.voicing)
    if not rows:
        print("no runs", file=sys.stderr)
        return 1
    date = datetime.now(UTC).astimezone().strftime("%Y-%m-%d")
    stem = f"{date}-{args.name}" if args.name else date
    RESULTS.mkdir(parents=True, exist_ok=True)
    public = [k for k in rows[0] if not k.startswith("_")]
    fields = list(dict.fromkeys(k for r in rows for k in r if not k.startswith("_")))
    with (RESULTS / f"{stem}.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    del public
    order = sorted(
        rows,
        key=lambda r: (
            TIERS.index(r["tier"]),
            CONDITIONS.index(r["condition"]),
            args.chain.index(r["chain"]),
        ),
    )
    lines = [
        f"# P2v: sung melody ({stem})",
        "",
        f"Git {git_sha()}. Held-out `report` split of `eval/sets/p2v.yaml`. Notes:"
        " mir_eval.transcription,"
        " onset ±50 ms, pitch ±50 cents against references rounded to whole semitones, offset 20 %"
        " or 50 ms (COn / COnP / COnPOff are F1). Curve: mir_eval.melody, 50 cents, voicing"
        f" threshold {args.voicing}. `overlap` is the share of sounding frames with more than one"
        " note;"
        " ECE is over the notes' calibrated confidence against COnP matches. The real-pop"
        f" references are MIR-ST500's moved {ST500_LEAD_S * 1000:.0f} ms later: its labels lead"
        " the audio that downloads today by that much for every chain, the baseline included.",
        "",
        "## Notes",
        "",
        *table(order, (*NOTE_COLUMNS, "ece", "s_per_30s"), ("tier", "condition", "chain")),
        "",
        "## Pitch curve (solo-band: Vocadito f0)",
        "",
        *table([r for r in order if "rpa" in r], CURVE_COLUMNS, ("tier", "condition", "chain")),
        "",
        "## Second annotator against the first (the ceiling for notes on solo-band)",
        "",
    ]
    solo = [
        r
        for r in order
        if "a2_con" in r and r["chain"] == args.chain[0] and r["condition"] == "stem"
    ]
    lines.append(
        f"COn {fmt(mean(solo, 'a2_con'))}, COnP {fmt(mean(solo, 'a2_conp'))},"
        f" COnPOff {fmt(mean(solo, 'a2_conpoff'))} over {len(solo)} excerpts."
    )
    lines += ["", "## By label (stem condition)", ""]
    labelled: list[dict[str, Any]] = []
    for row in order:
        if row["condition"] != "stem":
            continue
        for label in row["labels"].split():
            if label in ("low", "mid", "high", "even", "quiet", "pop"):
                labelled.append({**row, "label": label})
    lines += table(labelled, ("con", "conp", "conpoff", "rpa", "oa"), ("label", "chain"))
    sizes = [r for r in order if r["f0_points"]]
    if sizes:
        per_s = statistics.fmean(r["bytes"] / 30.0 for r in sizes)
        lines += [
            "",
            f"Notes artefact with the curve: {per_s / 1024:.1f} KB per second of audio as JSON"
            f" ({per_s * 240 / 1e6:.2f} MB for four minutes, before gzip).",
        ]
    lines += [
        "",
        f"Per-item rows: `{stem}.csv`. Command: `uv run --no-sync python eval/p2v.py report"
        f" --chain {' '.join(args.chain)}`",
        "",
    ]
    (RESULTS / f"{stem}.md").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines))
    return 0


def compare_lines(
    chains: list[str], split: str, condition: str = "stem", voicing: float = 0.5
) -> list[str]:
    """Per tier: each chain's item mean with a 95 % item-bootstrap interval, and from the second
    chain on its paired difference to the first (✓ = the interval excludes 0)."""
    from splitune_eval import bootstrap

    rows = [r for r in collect(chains, TIERS, voicing, split) if r["condition"] == condition]
    out: list[str] = []
    for tier in TIERS:
        per = {
            chain: {r["id"]: r for r in rows if r["tier"] == tier and r["chain"] == chain}
            for chain in chains
        }
        ids = sorted(set.intersection(*(set(v) for v in per.values()))) if per else []
        if not ids:
            continue
        out += [
            f"### {tier} ({split} split, {condition}, {len(ids)} items)",
            "",
            "| chain | COn | COnP | COnPOff |",
            "|---|---|---|---|",
        ]
        keys = ("con", "conp", "conpoff")
        for chain in chains:
            cells = [
                bootstrap.interval([per[chain][i][k] for i in ids], bootstrap.mean_of()).text()
                for k in keys
            ]
            out.append(f"| {chain} | " + " | ".join(cells) + " |")
            if chain == chains[0]:
                continue
            deltas: list[str] = []
            for k in keys:
                d = bootstrap.paired_difference(
                    [per[chain][i][k] for i in ids],
                    [per[chains[0]][i][k] for i in ids],
                    bootstrap.mean_of(),
                )
                deltas.append(d.text(signed=True) + (" ✓" if d.excludes_zero() else ""))
            out.append(f"| Δ {chain} | " + " | ".join(deltas) + " |")
        out.append("")
    return out


def cmd_compare(args: argparse.Namespace) -> int:
    lines = compare_lines(args.chain, args.split, args.condition)
    text = "\n".join(lines)
    if args.name:
        date = datetime.now(UTC).astimezone().strftime("%Y-%m-%d")
        path = RESULTS / f"{date}-{args.name}.md"
        head = (
            f"# P2v: candidates against `{args.chain[0]}` ({date})\n\nGit {git_sha()}. "
            "mir_eval.transcription note F1, onset ±50 ms, pitch ±50 cents (COnP; COn leaves the "
            "pitch out, COnPOff adds the offset at 20 % or 50 ms), item mean with a 95 % interval "
            "from 2000 item resamples; Δ is paired on the same items.\n\n"
        )
        path.write_text(head + text + "\n", encoding="utf-8")
        print(path)
    else:
        sys.stdout.reconfigure(encoding="utf-8")  # pyright: ignore[reportAttributeAccessIssue]
        print(text)
    return 0


def cmd_voicing(args: argparse.Namespace) -> int:
    """Overall accuracy of the curve by voicing threshold, fit split."""
    for threshold in (0.03, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7):
        rows = [r for r in collect([args.chain], ("solo-band",), threshold, "fit") if "oa" in r]
        for condition in CONDITIONS:
            sub = [r for r in rows if r["condition"] == condition]
            if sub:
                print(
                    f"{threshold:.2f} {condition:8s} OA {mean(sub, 'oa'):.3f}"
                    f" VR {mean(sub, 'vr'):.3f} VFA {mean(sub, 'vfa'):.3f}"
                    f" RPA {mean(sub, 'rpa'):.3f}"
                )
    return 0


def cmd_calibrate(args: argparse.Namespace) -> int:
    """Isotonic table for the chain's transcriber from the fit split's stem and clean notes."""
    from splitune_ml_core import register

    rows = [
        r for r in collect([args.chain], TIERS, 0.5, "fit") if r["condition"] in ("stem", "clean")
    ]
    raw = [float(c) for r in rows for c in r["_raw"]]
    correct = [int(c) for r in rows for c in r["_correct"]]
    knots = cal.fit_isotonic(raw, correct)
    record = register.model(args.record)
    path = ML_ROOT / "config" / "calibration" / f"{record.id}@{record.version}.vocals.json"
    path.write_text(
        json.dumps(
            {
                "model_id": record.id,
                "version": record.version,
                "method": "isotonic",
                "knots": [[round(a, 6), round(b, 6)] for a, b in knots],
                "bands": {"high": args.high, "medium": args.medium},
                "fitted_on": f"p2v-fit-{args.chain}-stem+clean",
            }
        )
        + "\n",
        encoding="utf-8",
    )
    print(
        f"{path.name}: {len(raw)} notes, {sum(correct) / max(len(correct), 1):.3f} correct,"
        f" {len(knots)} knots"
    )
    return 0


SWEEP_GRID: dict[str, tuple[Any, ...]] = {
    "split_semitones": (0.7, 0.8, 1.0),
    "hold_ms": (40.0, 60.0),
    "min_note_ms": (80.0, 110.0, 140.0),
    "tuning": (False, True),
    "settle": ("median", "late", "mode"),
}


def cmd_sweep(args: argparse.Namespace) -> int:
    """The curve segmenter's params on the fit split, from the curves a `sung` chain saved (no
    model runs): mean COnP over both tiers' stems decides; the best rows are printed."""
    import itertools

    from stage_notes import sung
    from stage_notes.f0 import Curve
    from stage_notes.voice import SUNG_DEFAULTS

    cases: list[tuple[str, Curve, np.ndarray, np.ndarray]] = []
    for item in built(load_items(TIERS)):
        path = run_path(args.chain, "stem", item)
        if item["split"] != "fit" or not path.is_file():
            continue
        track = json.loads(path.read_text(encoding="utf-8"))["f0"]
        curve = Curve(
            float(track["hop_s"]),
            np.array(track["hz"], dtype=np.float32),
            np.array(track["voicing_prob"], dtype=np.float32),
        )
        ref_i, ref_p = read_ref(Path(item["dir"]) / "ref.csv")
        cases.append((item["tier"], curve, ref_i, ref_p))
    results: list[tuple[float, dict[str, Any], dict[str, float]]] = []
    for values in itertools.product(*SWEEP_GRID.values()):
        params = {**SUNG_DEFAULTS, **dict(zip(SWEEP_GRID, values, strict=True))}
        params["voicing_off"] = min(float(params["voicing_off"]), float(params["voicing_on"]))
        per: dict[str, list[dict[str, float]]] = {}
        for tier, curve, ref_i, ref_p in cases:
            notes = sung.monophonic(sung.segment(curve, params))
            est_i = np.array([[n.onset_s, n.offset_s] for n in notes]).reshape(-1, 2)
            est_p = np.array([n.pitch_midi for n in notes], dtype=float)
            per.setdefault(tier, []).append(f1(ref_i, ref_p, est_i, est_p))
        by_tier = {
            f"{tier} {k}": statistics.fmean(r[k] for r in rows)
            for tier, rows in per.items()
            for k in ("con", "conp", "conpoff")
        }
        score = statistics.fmean(v for k, v in by_tier.items() if k.endswith(" conp"))
        results.append((score, dict(zip(SWEEP_GRID, values, strict=True)), by_tier))
    results.sort(key=lambda r: -r[0])
    for score, params, by_tier in results[: args.top]:
        cells = " ".join(f"{k}={v:.3f}" for k, v in by_tier.items())
        print(f"{score:.4f} {params} {cells}")
    return 0


def cmd_trackers(args: argparse.Namespace) -> int:
    """Eval-only pitch trackers: CSVs (time, hz, confidence) under ~/datasets/p2v/f0/<tracker>/
    <condition>/<id>.csv written by eval/p2v_f0.py; each tracker's voicing threshold is the best
    of its fit split."""
    items = [i for i in built(load_items(("solo-band",)))]
    lines = [
        "| tracker | condition | n | RPA | RCA | OA | VR | VFA | threshold | s / 30 s |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for tracker in sorted(p.name for p in (ROOT / "f0").iterdir() if p.is_dir()):
        for condition in CONDITIONS:
            folder = ROOT / "f0" / tracker / condition

            def rows_at(threshold: float, split: str) -> list[dict[str, float]]:
                out: list[dict[str, float]] = []
                for item in items:
                    path = folder / f"{item['id']}.csv"  # noqa: B023
                    if item["split"] != split or not path.is_file():
                        continue
                    est = np.loadtxt(path, delimiter=",", ndmin=2)
                    ref = np.loadtxt(Path(item["dir"]) / "ref.f0.csv", delimiter=",")
                    out.append(melody(ref, est[:, 0], est[:, 1], est[:, 2] >= threshold))
                return out

            grid = (0.03, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9)
            fits = {t: rows_at(t, "fit") for t in grid}
            if not fits[grid[0]]:
                continue
            best = max(grid, key=lambda t: statistics.fmean(r["oa"] for r in fits[t]))
            held = rows_at(best, "report")
            timing_path = folder / "timing.json"
            per30 = (
                json.loads(timing_path.read_text())["s_per_30s"]
                if timing_path.is_file()
                else float("nan")
            )
            cells = [fmt(statistics.fmean(r[k] for r in held)) for k in CURVE_COLUMNS]
            lines.append(
                f"| {tracker} | {condition} | {len(held)} | "
                + " | ".join(cells)
                + f" | {best} | {fmt(per30, 2)} |"
            )
    text = "\n".join(lines)
    if args.name:
        RESULTS.mkdir(parents=True, exist_ok=True)
        (RESULTS / f"{args.name}.md").write_text(text + "\n", encoding="utf-8")
    print(text)
    return 0


def cmd_export(args: argparse.Namespace) -> int:
    """The shipped chain's curve as tracker CSVs, so `trackers` scores it beside the others."""
    for item in built(load_items(("solo-band",))):
        for condition in CONDITIONS:
            path = run_path(args.chain, condition, item)
            if not path.is_file():
                continue
            curve = doc_curve(json.loads(path.read_text(encoding="utf-8")))
            if curve is None:
                continue
            dest = ROOT / "f0" / args.as_name / condition / f"{item['id']}.csv"
            dest.parent.mkdir(parents=True, exist_ok=True)
            np.savetxt(dest, np.stack(curve, axis=1), delimiter=",", fmt="%.5f")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("plan").set_defaults(run=cmd_plan)
    tiers: dict[str, Any] = {"nargs": "+", "choices": TIERS, "default": list(TIERS)}
    p = sub.add_parser("build")
    p.add_argument("--tier", **tiers)
    p.add_argument("--force", action="store_true")
    p.set_defaults(run=cmd_build)
    p = sub.add_parser("separate")
    p.add_argument("--separator", default=KIM)
    p.add_argument("--tier", **tiers)
    p.set_defaults(run=cmd_separate)
    p = sub.add_parser("predict")
    p.add_argument("--chain", choices=list(CHAINS), required=True)
    p.add_argument("--tier", **tiers)
    p.add_argument("--condition", nargs="+", choices=CONDITIONS, default=list(CONDITIONS))
    p.add_argument("--force", action="store_true")
    p.set_defaults(run=cmd_predict)
    p = sub.add_parser("report")
    p.add_argument("--chain", nargs="+", choices=list(CHAINS), required=True)
    p.add_argument("--tier", **tiers)
    p.add_argument("--voicing", type=float, default=0.5)
    p.add_argument("--name")
    p.set_defaults(run=cmd_report)
    p = sub.add_parser("compare")
    p.add_argument("--chain", nargs="+", choices=list(CHAINS), required=True)
    p.add_argument("--split", choices=["fit", "report"], default="report")
    p.add_argument("--condition", choices=CONDITIONS, default="stem")
    p.add_argument("--name")
    p.set_defaults(run=cmd_compare)
    p = sub.add_parser("voicing")
    p.add_argument("--chain", choices=list(CHAINS), required=True)
    p.set_defaults(run=cmd_voicing)
    p = sub.add_parser("calibrate")
    p.add_argument("--chain", choices=list(CHAINS), required=True)
    p.add_argument("--record", default="rmvpe")
    p.add_argument("--high", type=float, default=0.7)
    p.add_argument("--medium", type=float, default=0.4)
    p.set_defaults(run=cmd_calibrate)
    p = sub.add_parser("sweep")
    p.add_argument("--chain", choices=list(CHAINS), default="curve")
    p.add_argument("--top", type=int, default=12)
    p.set_defaults(run=cmd_sweep)
    p = sub.add_parser("trackers")
    p.add_argument("--name")
    p.set_defaults(run=cmd_trackers)
    p = sub.add_parser("export")
    p.add_argument("--chain", choices=list(CHAINS), required=True)
    p.add_argument("--as-name", required=True)
    p.set_defaults(run=cmd_export)
    args = parser.parse_args()
    return int(args.run(args))


if __name__ == "__main__":
    sys.exit(main())
