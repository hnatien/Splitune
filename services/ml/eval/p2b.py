"""Prototype 2b: bass on real recordings (2026-12-17 accuracy pass; 08 §3 P2b).

P2's bass figure is BabySlakh, rendered from MIDI. This set is real bass playing, public data only,
in two tiers reported apart (odd items `fit`, even items `report`):

- `real-electric`: the 17 lines of IDMT-SMT-Bass-Single-Track (one electric bass, DI, plucked,
  picked, muted and slapped, per-note onset/offset/pitch), each put in place of the bass of a
  MUSDB18-HQ test window at that bass's loudness. Conditions `clean`, `stem` (BS-Roformer-SW's
  bass stem of the mixture, the production path) and `mixture`.
- `real-upright`: FiloBass, 48 jazz recordings' double-bass stems as its authors separated them
  with Demucs (the mixtures are not public), the busiest 30 s of each against its aligned MIDI.
  One condition, `stem`: a separated stem, though not our separator's.

    uv run --no-sync python eval/p2b.py build
    uv run --no-sync python eval/p2b.py separate
    uv run --no-sync python eval/p2b.py predict --chain shipped
    uv run --no-sync python eval/p2b.py sweep                     # Basic Pitch decoding, fit split
    uv run --no-sync python eval/p2b.py external --chain NAME --python VENV_PYTHON --script S ...
    uv run --no-sync python eval/p2b.py report --chain shipped ... [--name NAME]

Every `predict` chain runs the shipped `notes.bass` stage in-process with the chain's config, so
the scored code is the production code. `external` chains are eval-only models run from their own
venv; they write (onset, offset, pitch) CSVs into the same run folders.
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
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, cast

import numpy as np
import pretty_midi  # pyright: ignore[reportMissingTypeStubs]
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
import yaml
from p2 import fit_length, loudness, read, write, write_ref
from splitune_eval import bootstrap, formats, scoring
from splitune_eval.local import LocalRun, write_json
from splitune_eval.report import git_sha

# pyright: reportUnknownMemberType=false, reportUnknownVariableType=false, reportUnknownArgumentType=false

DATA = Path(os.environ.get("SPLITUNE_DATASETS_DIR", "~/datasets")).expanduser()
ROOT = DATA / "p2b"
IDMT = DATA / "idmt-smt-bass-single"
FILOBASS = DATA / "filobass" / "FiloBass ISMIR Publication"
MUSDB = DATA / "musdb18hq-p1"
EVAL = Path(__file__).resolve().parent
ML_ROOT = EVAL.parent
RESULTS = EVAL / "results" / "p2b"
RATE = 44100
WINDOW_S = 30.0
SEPARATOR = "bs_roformer_sw"
TIERS = ("real-electric", "real-upright")
CONDITIONS = ("clean", "stem", "mixture")
EMPTY = formats.NoteEvents(np.zeros((0, 2)), np.zeros(0))
KEYS = ("onset_f1", "onset_precision", "onset_recall", "onset_offset_f1", "onset_f1_pitch_class")

BP = "basic_pitch"
BASS_RANGE = {"min_freq_hz": 30, "max_freq_hz": 600}
CHAINS: dict[str, dict[str, Any] | None] = {
    # The shipped config, whatever it says.
    "shipped": None,
    # notes.personal.yaml as of 2026-12-17 (thresholds from the BabySlakh sweep).
    "bp-slakh": {
        "transcriber": BP,
        "params": {**BASS_RANGE, "onset_threshold": 0.7, "frame_threshold": 0.5},
    },
    "bp-defaults": {"transcriber": BP, "params": BASS_RANGE},
    "bp-mono": {"transcriber": "basic_pitch_mono", "params": BASS_RANGE},
    "yourmt3": {"transcriber": "yourmt3", "params": {}},
    # The FiloBass-trained CRNN in the stage (stage_notes/kong.py), with and without the range.
    "kong": {"transcriber": "kong", "params": BASS_RANGE},
    "kong-open": {"transcriber": "kong", "params": {}},
    # The fit split's best decoding of each kind (`sweep`, 2026-12-17).
    "bp-mono-fit": {
        "transcriber": "basic_pitch_mono",
        "params": {
            **BASS_RANGE,
            "onset_threshold": 0.6,
            "frame_threshold": 0.5,
            "min_note_ms": 58.0,
        },
    },
    "bp-poly-fit": {
        "transcriber": BP,
        "params": {
            **BASS_RANGE,
            "onset_threshold": 0.6,
            "frame_threshold": 0.5,
            "min_note_ms": 90.0,
        },
    },
}
EXTERNAL = ("xavriley-filobass", "muscriptor-medium")


def chain_names() -> list[str]:
    swept = sorted(p.name for p in (ROOT / "runs").glob("*") if p.is_dir()) if ROOT.is_dir() else []
    return list(dict.fromkeys([*CHAINS, *EXTERNAL, *swept]))


# --- build ---------------------------------------------------------------------------------------


def idmt_notes(path: Path) -> list[tuple[float, float, int]]:
    events = ET.parse(path).getroot().iter("event")
    return [
        (
            float(e.findtext("onsetSec", "0")),
            float(e.findtext("offsetSec", "0")),
            int(e.findtext("pitch", "0")),
        )
        for e in events
    ]


def busiest(onsets: list[float], duration: float) -> float:
    """Start of the 30 s window with the most note onsets (whole seconds)."""
    best, at = -1, 0.0
    for start in range(0, max(1, int(duration - WINDOW_S) + 1)):
        count = sum(1 for o in onsets if start <= o < start + WINDOW_S)
        if count > best:
            best, at = count, float(start)
    return at


def cmd_build(_: argparse.Namespace) -> int:
    items: list[dict[str, Any]] = []
    windows = sorted(p for p in MUSDB.iterdir() if (p / "bass.wav").is_file())
    for k, wav in enumerate(sorted((IDMT / "audio").glob("*.wav"))):
        out = ROOT / f"electric-{wav.stem}"
        notes = idmt_notes(IDMT / "annotation" / f"{wav.stem}.xml")
        if not (out / "mixture.wav").is_file():
            bass = read(wav)
            window = windows[(k * 3) % len(windows)]
            band = sum(read(window / f"{s}.wav") for s in ("drums", "vocals", "other"))
            band = fit_length(np.asarray(band, dtype=np.float32), len(bass))
            theirs = fit_length(read(window / "bass.wav"), len(bass))
            gain = 10 ** ((loudness(theirs) - loudness(bass)) / 20)
            bass = (bass * np.float32(gain)).astype(np.float32)
            mixture = bass + band
            scale = np.float32(min(1.0, 0.9 / float(np.max(np.abs(mixture)))))
            write(out / "mixture.wav", mixture * scale)
            write(out / "bass.wav", bass * scale)
            write_ref(out / "ref.csv", notes)
            write_json(out / "band.json", {"window": window.name})
        items.append({"id": out.name, "tier": "real-electric", "n": k})
        print(out.name, len(notes), flush=True)
    for k, mp3 in enumerate(sorted((FILOBASS / "audio_bass_stems").glob("*.mp3"))):
        out = ROOT / f"upright-{k:02d}"
        if not (out / "stem.wav").is_file():
            midi = pretty_midi.PrettyMIDI(str(FILOBASS / "midi_fully_aligned" / f"{mp3.stem}.mid"))
            notes = [(n.start, n.end, n.pitch) for i in midi.instruments for n in i.notes]
            audio, rate = sf.read(str(mp3), dtype="float32", always_2d=True)
            start = busiest([n[0] for n in notes], len(audio) / rate)
            a, b = round(start * rate), round((start + WINDOW_S) * rate)
            out.mkdir(parents=True, exist_ok=True)
            sf.write(str(out / "stem.wav"), audio[a:b], rate, subtype="FLOAT")
            write_ref(
                out / "ref.csv",
                [
                    (n[0] - start, min(n[1], start + WINDOW_S) - start, n[2])
                    for n in sorted(notes)
                    if start <= n[0] < start + WINDOW_S
                ],
            )
            write_json(out / "source.json", {"track": mp3.stem, "start_s": start})
        items.append({"id": out.name, "tier": "real-upright", "n": k})
        print(out.name, flush=True)
    for item in items:
        item["split"] = "fit" if item["n"] % 2 else "report"
    write_json(ROOT / "manifest.json", items)
    return 0


def load_items() -> list[dict[str, Any]]:
    path = ROOT / "manifest.json"
    if not path.is_file():
        return []
    items = cast(list[dict[str, Any]], json.loads(path.read_text(encoding="utf-8")))
    return [{**i, "dir": str(ROOT / i["id"])} for i in items]


def conditions(item: dict[str, Any]) -> tuple[str, ...]:
    return CONDITIONS if item["tier"] == "real-electric" else ("stem",)


def source(item: dict[str, Any], condition: str) -> Path:
    base = Path(item["dir"])
    if item["tier"] == "real-upright":
        return base / "stem.wav"
    return {
        "clean": base / "bass.wav",
        "mixture": base / "mixture.wav",
        "stem": base / f"sep-{SEPARATOR}" / "bass.wav",
    }[condition]


def cmd_separate(_: argparse.Namespace) -> int:
    from stage_separation import config, models  # torch + audio-separator: only here

    spec = config.load().models[SEPARATOR]
    for item in load_items():
        out = Path(item["dir"]) / f"sep-{SEPARATOR}"
        if item["tier"] != "real-electric" or (out / "bass.wav").is_file():
            continue
        result = models.separate(SEPARATOR, spec, Path(item["dir"]) / "mixture.wav", out)
        print(f"{SEPARATOR} {item['id']}: {result.seconds:.1f}s", flush=True)
    return 0


# --- predict -------------------------------------------------------------------------------------


def run_path(chain: str, condition: str, item: dict[str, Any], suffix: str = ".json") -> Path:
    return ROOT / "runs" / chain / condition / f"{item['id']}{suffix}"


def predict(
    chain: str, spec: dict[str, Any] | None, only: tuple[str, ...], split: str | None
) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        base = cast(
            dict[str, Any], yaml.safe_load((ML_ROOT / "config" / "notes.personal.yaml").read_text())
        )
        if spec is not None:
            base["instruments"]["bass"] = spec
        config = Path(tmp) / "notes.yaml"
        config.write_text(yaml.safe_dump(base), encoding="utf-8")
        os.environ["ML_NOTES_CONFIG"] = str(config)
        from stage_notes import transcribers

        transcribers.load_config.cache_clear()
        local = LocalRun(Path(tmp) / "work")
        for item in load_items():
            if split is not None and item["split"] != split:
                continue
            for condition in conditions(item):
                dest = run_path(chain, condition, item)
                if condition not in only or dest.is_file() or not source(item, condition).is_file():
                    continue
                inputs: dict[str, str] = {}
                if condition == "stem":
                    mixture = Path(item["dir"]) / "mixture.wav"
                    decoded = local.decode(
                        mixture if mixture.is_file() else source(item, condition)
                    )
                    inputs["separation"] = str(
                        local.separation(
                            decoded,
                            {"bass": source(item, condition)},
                            "bass",
                            SEPARATOR,
                            Path(tmp) / "separation.json",
                        )
                    )
                else:
                    decoded = local.decode(source(item, condition))
                started = time.monotonic()
                out = local.run("notes.bass", inputs, decoded)
                seconds = time.monotonic() - started
                local.keep(out, "notes", dest)
                write_json(
                    dest.with_suffix(".timing.json"),
                    {"seconds": seconds, "audio_s": decoded.duration_s},
                )
                print(f"{chain} {condition} {item['id']}: {seconds:.1f}s", flush=True)


def cmd_predict(args: argparse.Namespace) -> int:
    predict(args.chain, CHAINS[args.chain], tuple(args.condition), None)
    return 0


SWEEP = {
    "onset_threshold": (0.3, 0.4, 0.5, 0.6, 0.7),
    "frame_threshold": (0.2, 0.3, 0.4, 0.5),
    "min_note_ms": (58.0, 90.0, 127.7),
}


def cmd_sweep(args: argparse.Namespace) -> int:
    """Basic Pitch's decoding on the fit split's stems: every combination runs the shipped stage,
    ranked by the mean of the two tiers' onset F1."""
    import itertools

    results: list[tuple[float, str, dict[str, float]]] = []
    for transcriber in ("basic_pitch", "basic_pitch_mono"):
        for values in itertools.product(*SWEEP.values()):
            params = dict(zip(SWEEP, values, strict=True))
            tag = "-".join(f"{v:g}" for v in values)
            name = f"sweep-{'mono' if transcriber.endswith('mono') else 'poly'}-{tag}"
            predict(
                name,
                {"transcriber": transcriber, "params": {**BASS_RANGE, **params}},
                ("stem",),
                "fit",
            )
            rows = [r for r in collect([name], "fit") if r["condition"] == "stem"]
            by_tier = {
                tier: statistics.fmean(r["onset_f1"] for r in rows if r["tier"] == tier)
                for tier in TIERS
            }
            results.append((statistics.fmean(by_tier.values()), name, by_tier))
    results.sort(key=lambda r: -r[0])
    for score, name, by_tier in results[: args.top]:
        print(f"{score:.4f} {name} " + " ".join(f"{t}={v:.3f}" for t, v in by_tier.items()))
    return 0


def cmd_external(args: argparse.Namespace) -> int:
    """Runs an eval-only model from its own venv: the script gets a JSON list of
    [audio path, CSV path] and writes (onset s, offset s, MIDI pitch) rows."""
    jobs: list[list[str]] = []
    for item in load_items():
        for condition in conditions(item):
            dest = run_path(args.chain, condition, item, ".csv")
            if (
                condition in args.condition
                and not dest.is_file()
                and source(item, condition).is_file()
            ):
                dest.parent.mkdir(parents=True, exist_ok=True)
                jobs.append([str(source(item, condition)), str(dest)])
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "jobs.json"
        path.write_text(json.dumps(jobs), encoding="utf-8")
        return subprocess.run(
            [args.python, args.script, *args.args, str(path)], check=False
        ).returncode


# --- scoring -------------------------------------------------------------------------------------


def fold(notes: formats.NoteEvents) -> formats.NoteEvents:
    return formats.NoteEvents(notes.intervals, notes.pitches_midi % 12 + 60)


def collect(chains: list[str], split: str | None = "report") -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for item in load_items():
        if split is not None and item["split"] != split:
            continue
        ref = formats.notes(Path(item["dir"]) / "ref.csv")
        for chain in chains:
            for condition in conditions(item):
                path = run_path(chain, condition, item)
                if not path.is_file():
                    path = path.with_suffix(".csv")
                if not path.is_file():
                    continue
                est = formats.notes(path)
                metrics, _ = scoring.notes(ref, est)
                folded, _ = scoring.notes(fold(ref), fold(est))
                timing = path.with_suffix(".timing.json")
                seconds = (
                    json.loads(timing.read_text(encoding="utf-8")) if timing.is_file() else None
                )
                rows.append(
                    {
                        "id": item["id"],
                        "tier": item["tier"],
                        "split": item["split"],
                        "chain": chain,
                        "condition": condition,
                        "ref_notes": len(ref.pitches_midi),
                        "est_notes": len(est.pitches_midi),
                        **metrics,
                        "onset_f1_pitch_class": folded["onset_f1"],
                        "s_per_30s": seconds["seconds"] * 30.0 / seconds["audio_s"]
                        if seconds
                        else float("nan"),
                    }
                )
    return rows


def cmd_report(args: argparse.Namespace) -> int:
    rows = collect(args.chain, None)
    if not rows:
        print("no runs", file=sys.stderr)
        return 1
    date = datetime.now(UTC).astimezone().strftime("%Y-%m-%d")
    stem = f"{date}-{args.name}" if args.name else date
    RESULTS.mkdir(parents=True, exist_ok=True)
    with (RESULTS / f"{stem}.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    lines = [
        f"# P2b: bass on real recordings ({stem})",
        "",
        f"Git {git_sha()}. {scoring.notes(EMPTY, EMPTY)[1]}; "
        "pitch-class F1 = onset F1 with octaves folded. Item means with a 95 % interval from "
        "2000 item resamples; Δ is the paired difference to the first chain on the same items "
        "(✓ = the interval excludes 0). `real-upright` stems are FiloBass's own Demucs stems.",
        "",
    ]
    for split, title in (("report", "Held out"), ("fit", "Fit split")):
        lines += [f"## {title}", ""]
        for tier in TIERS:
            for condition in CONDITIONS:
                per = {
                    chain: {
                        r["id"]: r
                        for r in rows
                        if (r["chain"], r["tier"], r["condition"], r["split"])
                        == (chain, tier, condition, split)
                    }
                    for chain in args.chain
                }
                present = [c for c in args.chain if per[c]]
                if not present:
                    continue
                ids = sorted(set.intersection(*(set(per[c]) for c in present)))
                lines += [
                    f"### {tier} · {condition} ({len(ids)} items)",
                    "",
                    "| chain | onset F1 | P | R | onset+offset F1 | pitch-class F1 | s / 30 s |",
                    "|---|---|---|---|---|---|---|",
                ]
                for chain in present:
                    got = [per[chain][i] for i in ids]
                    cells = [
                        bootstrap.interval(
                            [r["onset_f1"] for r in got], bootstrap.mean_of()
                        ).text(),
                        *(f"{statistics.fmean(r[k] for r in got):.3f}" for k in KEYS[1:]),
                        f"{statistics.fmean(r['s_per_30s'] for r in got):.2f}",
                    ]
                    lines.append(f"| {chain} | " + " | ".join(cells) + " |")
                    if chain != present[0]:
                        d = bootstrap.paired_difference(
                            [r["onset_f1"] for r in got],
                            [per[present[0]][i]["onset_f1"] for i in ids],
                            bootstrap.mean_of(),
                        )
                        mark = " ✓" if d.excludes_zero() else ""
                        lines.append(f"| Δ {chain} | {d.text(signed=True)}{mark} | | | | | |")
                lines.append("")
    lines.append(f"Per-item rows: `{stem}.csv`. Command: `{' '.join(['p2b.py', *sys.argv[1:]])}`")
    (RESULTS / f"{stem}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(RESULTS / f"{stem}.md")
    return 0


def cmd_calibrate(args: argparse.Namespace) -> int:
    """The chain's isotonic confidence table for bass: fitted on the stems of the real-electric fit
    split and BabySlakh tracks 01-10 (`p2.py predict --transcriber <name> --set slakh`), checked on
    real-electric held out and tracks 11-20. The upright tier is left out: a model trained on
    FiloBass is right there more often than anywhere else."""
    import p2
    from splitune_ml_core import calibration, contracts, register
    from stage_notes import transcribers

    transcriber = transcribers.get(args.chain)
    record = register.model(transcriber.record)
    data: dict[str, tuple[list[float], list[int]]] = {"fit": ([], []), "report": ([], [])}
    for item in load_items():
        path = run_path(args.chain, "stem", item)
        if item["tier"] == "real-electric" and path.is_file():
            conf, ok = p2.matched_labels(formats.notes(Path(item["dir"]) / "ref.csv"), path)
            data[item["split"]][0].extend(conf)
            data[item["split"]][1].extend(ok)
    for item in p2.all_items(("slakh",)):
        path = p2.run_dir(args.chain, "stem") / f"{item['id']}.bass.json"
        if "bass" in item["instruments"] and path.is_file():
            conf, ok = p2.matched_labels(p2.reference(item["instruments"]["bass"]), path)
            split = "fit" if p2.is_fit(item) else "report"
            data[split][0].extend(conf)
            data[split][1].extend(ok)
    (fx, fy), (tx, ty) = data["fit"], data["report"]
    table = contracts.CalibrationTable(
        model_id=record.id,
        version=record.version,
        method="isotonic",
        knots=p2.fit_isotonic(fx, fy),
        bands=contracts.Bands(high=0.7, medium=0.4),
        fitted_on="p2b-real-electric-fit-and-babyslakh-01-10-stems",
    )
    path = p2.CALIBRATION_DIR / f"{table.model_id}@{table.version}.bass.json"
    path.write_text(contracts.dump_json(table) + "\n", encoding="utf-8")
    raw = p2.reliability(tx, ty)
    calibrated = p2.reliability([calibration.calibrate(x, table) for x in tx], ty)
    print(
        f"{path.name}: fitted on {len(fx)} notes ({np.mean(fy):.3f} correct), {len(table.knots)} "
        f"knots; held out {len(tx)} notes ({np.mean(ty):.3f} correct), ECE raw {raw.ece:.3f} → "
        f"calibrated {calibrated.ece:.3f}"
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    sub = parser.add_subparsers(required=True)
    sub.add_parser("build").set_defaults(run=cmd_build)
    sub.add_parser("separate").set_defaults(run=cmd_separate)
    p = sub.add_parser("predict")
    p.add_argument("--chain", choices=list(CHAINS), required=True)
    p.add_argument("--condition", nargs="+", choices=CONDITIONS, default=list(CONDITIONS))
    p.set_defaults(run=cmd_predict)
    p = sub.add_parser("sweep")
    p.add_argument("--top", type=int, default=15)
    p.set_defaults(run=cmd_sweep)
    p = sub.add_parser("external")
    p.add_argument("--chain", choices=EXTERNAL, required=True)
    p.add_argument("--python", required=True)
    p.add_argument("--script", required=True)
    p.add_argument("--condition", nargs="+", choices=CONDITIONS, default=["stem"])
    p.add_argument("args", nargs="*")
    p.set_defaults(run=cmd_external)
    p = sub.add_parser("calibrate")
    p.add_argument("--chain", choices=["kong"], default="kong")
    p.set_defaults(run=cmd_calibrate)
    p = sub.add_parser("report")
    p.add_argument("--chain", nargs="+", choices=chain_names(), required=True)
    p.add_argument("--name")
    p.set_defaults(run=cmd_report)
    args = parser.parse_args()
    return int(args.run(args))


if __name__ == "__main__":
    raise SystemExit(main())
