"""Section boundaries, measured (21 V3; owner gate G3 of step s41a, instead of listening).

    uv run --no-sync python eval/sections.py fetch [--songs 50]   # SALAMI audio (Internet Archive)
    uv run --no-sync python eval/sections.py predict              # shipped stages per SALAMI song
    uv run --no-sync python eval/sections.py pop909               # the fallback on POP909's chords
    uv run --no-sync python eval/sections.py report               # → results/sections

Two systems, as an analysis runs them: `allin1` (the `sections` stage in the legacy island, on the
decoded mixture, boundaries snapped to the beats stage's downbeats) and `fallback` (music-core's
`noveltySections` through its CLI, from the beats and chords stages, as finalize writes it). A
`bars8` baseline (a boundary every 8 bars of the same beat grid) shows what the grid alone gives.

Material:
- SALAMI (annotations CC0, github.com/DDMAL/salami-data-public): a seeded sample of its Internet
  Archive recordings (Live Music Archive concerts, 2 to 7 minutes). allin1 was trained on the
  Harmonix Set, so this is out of sample for it, and harder than studio pop: live sound, loose
  tempo. References are the annotators' coarse ("uppercase") segments; a song with two
  annotators scores against each and takes the mean.
- POP909 structure labels (github.com/Dsqvival/hierarchical-structure-analysis; MIDI, no audio):
  the fallback alone, from the labels' own barline-aligned chords at the file's tempo, so its
  score there has no beat or chord errors in it. References are the phrase labels (`A4B8…`, bars
  per phrase), also with repeated neighbours merged (`A4A4` → one part), which is what a
  "section" is to the fallback.

Scores (mir_eval): boundary hit rate F at ±0.5 s and ±3 s without the trivial first and last
boundaries (`trim`), pairwise-frame F and normalised conditional entropy F for the labels
(allin1's function names, the fallback's part letters). Silence at the edges of a reference joins
its neighbour, as both systems do. A system that returns nothing scores as one segment.
"""

from __future__ import annotations

import argparse
import csv
import itertools
import json
import os
import random
import re
import statistics
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, cast

import mir_eval  # pyright: ignore[reportMissingTypeStubs]
import numpy as np
from splitune_eval.local import LocalRun, write_json
from splitune_eval.report import git_sha
from splitune_ml_core import contracts
from splitune_ml_core.errors import StageError
from splitune_ml_core.islands import IslandProcess, island_env, island_python
from splitune_ml_core.stage_api import StageOutput

DATASETS = Path(os.environ.get("SPLITUNE_DATASETS_DIR", "~/datasets")).expanduser()
ROOT = DATASETS / "sections"
SALAMI = ROOT / "salami"
POP909 = ROOT / "pop909-structure" / "POP909"
AUDIO = ROOT / "salami-audio"
RUNS = ROOT / "runs"
REPO = Path(__file__).resolve().parents[3]
CLI = REPO / "packages" / "music-core" / "src" / "cli.ts"
RESULTS = Path(__file__).resolve().parent / "results" / "sections"
SEED = 41
DURATION_S = (120, 420)
SYSTEMS = ("allin1", "fallback", "bars8")
METRICS = ("hr05", "hr05_p", "hr05_r", "hr3", "pairwise", "nce")
PHRASE = re.compile(r"([A-Za-z])(\d+)")

Segments = list[tuple[float, float, str]]
MIR: Any = mir_eval  # untyped library


# --- material -------------------------------------------------------------------------------


def salami_index() -> list[dict[str, str]]:
    """Internet Archive songs with a parsed annotation, in a seeded order."""
    with (SALAMI / "metadata" / "id_index_internetarchive.csv").open(encoding="utf-8") as f:
        rows = [
            row
            for row in csv.DictReader(f)
            if DURATION_S[0] <= float(row["SONG_DURATION"] or 0) <= DURATION_S[1]
            and references(row["SONG_ID"])
        ]
    rows.sort(key=lambda row: int(row["SONG_ID"]))
    random.Random(SEED).shuffle(rows)
    return rows


def reference_files(song: str) -> list[Path]:
    parsed = SALAMI / "annotations" / song / "parsed"
    return [p for p in sorted(parsed.glob("textfile?_uppercase.txt")) if p.stat().st_size > 0]


def references(song: str) -> list[Segments]:
    out: list[Segments] = []
    for path in reference_files(song):
        marks = [line.split("\t") for line in path.read_text(encoding="utf-8").splitlines()]
        marks = [(float(m[0]), m[1].strip()) for m in marks if len(m) == 2]
        segments = [
            (t0, t1, label) for (t0, label), (t1, _) in itertools.pairwise(marks) if t1 > t0
        ]
        segments = merge_silent_edges(segments)
        if len(segments) > 1:
            out.append(segments)
    return out


def merge_silent_edges(segments: Segments) -> Segments:
    out = list(segments)
    silent = {"silence", "end"}
    while len(out) > 1 and out[0][2].lower() in silent:
        out[0:2] = [(out[0][0], out[1][1], out[1][2])]
    while len(out) > 1 and out[-1][2].lower() in silent:
        out[-2:] = [(out[-2][0], out[-1][1], out[-2][2])]
    return out


def cmd_fetch(args: argparse.Namespace) -> int:
    AUDIO.mkdir(parents=True, exist_ok=True)
    have = 0
    for row in salami_index():
        if have >= args.songs:
            break
        dest = AUDIO / f"{row['SONG_ID']}.mp3"
        if not dest.is_file():
            try:
                with urllib.request.urlopen(row["URL"], timeout=120) as response:
                    data = response.read()
            except (urllib.error.URLError, TimeoutError, OSError) as error:
                print(f"skip {row['SONG_ID']}: {type(error).__name__}", flush=True)
                continue
            if len(data) < 500_000:
                print(f"skip {row['SONG_ID']}: {len(data)} bytes", flush=True)
                continue
            dest.write_bytes(data)
            print(f"fetched {dest.name}", flush=True)
        have += 1
    print(f"{have} songs in {AUDIO}")
    return 0


# --- prediction -----------------------------------------------------------------------------


def novelty(beats: dict[str, Any], chords: dict[str, Any]) -> list[dict[str, Any]]:
    result = subprocess.run(
        ["node", str(CLI), "sections"],
        input=json.dumps({"beats": beats, "chords": chords}),
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=False,
    )
    if result.returncode != 0:
        raise RuntimeError(f"music-core sections failed: {result.stderr.strip()}")
    return cast(list[dict[str, Any]], json.loads(result.stdout)["segments"])


def cmd_predict(_: argparse.Namespace) -> int:
    island = IslandProcess("legacy", island_python("legacy"), island_env("legacy"))
    try:
        with tempfile.TemporaryDirectory() as tmp:
            local = LocalRun(Path(tmp))
            for audio in sorted(AUDIO.glob("*.mp3"), key=lambda p: int(p.stem)):
                base = RUNS / audio.stem
                if (base / "run.json").is_file():
                    continue
                started = time.perf_counter()
                decoded = local.decode(audio)
                decode_s = time.perf_counter() - started
                started = time.perf_counter()
                beats = local.keep(local.run("beats", {}, decoded), "beats", base / "beats.json")
                beats_s = time.perf_counter() - started
                started = time.perf_counter()
                out = local.run("chords", {"beats": str(beats)}, decoded)
                local.keep(out, "chords", base / "chords.json")
                chords_s = time.perf_counter() - started

                run: dict[str, Any] = {
                    "duration_s": decoded.duration_s,
                    "decode_s": round(decode_s, 2),
                    "beats_s": round(beats_s, 2),
                    "chords_s": round(chords_s, 2),
                }
                inputs = {"beats": str(beats)}
                described = island.call(
                    "describe", {"stage": "sections", "params": {}, "inputs": inputs}, 120
                )
                job = local.job("sections", described["params"], inputs, decoded)
                started = time.perf_counter()
                try:
                    reply = island.call("run", {"job": job.model_dump(mode="json")}, 900)
                    local.keep(
                        StageOutput.model_validate(reply),
                        "sections",
                        base / "sections.allin1.json",
                    )
                    run["allin1_metrics"] = reply["metrics"]
                except StageError as error:
                    run["allin1_error"] = error.code
                run["allin1_wall_s"] = round(time.perf_counter() - started, 2)

                write_json(base / "run.json", run)
                print(f"{audio.stem} {run}", flush=True)
    finally:
        island.close()
    return 0


# --- scoring --------------------------------------------------------------------------------


def arrays(segments: Segments, duration: float) -> tuple[Any, list[str]]:
    """mir_eval intervals and labels over [0, duration]."""
    if not segments:
        segments = [(0.0, duration, "all")]
    intervals = np.array([[t0, t1] for t0, t1, _ in segments], dtype=float)
    labels = [label for _, _, label in segments]
    adjusted = MIR.util.adjust_intervals(intervals, labels, t_min=0.0, t_max=duration)
    return cast(tuple[Any, list[str]], adjusted)


def score(reference: Segments, estimate: Segments, duration: float) -> dict[str, float]:
    ref_i, ref_l = arrays(reference, duration)
    est_i, est_l = arrays(estimate, duration)
    segment = MIR.segment
    detect = segment.detection
    precision, recall, f_half = detect(ref_i, est_i, window=0.5, trim=True)
    return {
        "hr05": float(f_half),
        "hr05_p": float(precision),
        "hr05_r": float(recall),
        "hr3": float(detect(ref_i, est_i, window=3.0, trim=True)[2]),
        "pairwise": float(segment.pairwise(ref_i, ref_l, est_i, est_l)[2]),
        "nce": float(segment.nce(ref_i, ref_l, est_i, est_l)[2]),
        "segments": float(len(estimate)),
        "reference_segments": float(len(reference)),
    }


def mean_score(refs: list[Segments], estimate: Segments, duration: float) -> dict[str, float]:
    scores = [score(reference, estimate, duration) for reference in refs]
    return {key: statistics.fmean(s[key] for s in scores) for key in scores[0]}


def contract_segments(document: dict[str, Any], fallback: bool) -> Segments:
    return [
        (
            float(s["t0"]),
            float(s["t1"]),
            # The fallback's letter is in its id (part-a1 → a); allin1 names the function.
            re.sub(r"^part-([a-z]+)\d+$", r"\1", s["id"]) if fallback else str(s["label"]),
        )
        for s in document["segments"]
    ]


def every_eight_bars(beats: contracts.Beats, duration: float) -> Segments:
    downbeats = [b.t for b in beats.beats if b.is_downbeat][::8]
    edges = [0.0, *[t for t in downbeats[1:] if t < duration], duration]
    return [(a, b, f"p{i}") for i, (a, b) in enumerate(itertools.pairwise(edges))]


def salami_rows() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for base in sorted(RUNS.glob("*/run.json"), key=lambda p: int(p.parent.name)):
        song = base.parent.name
        run = json.loads(base.read_text(encoding="utf-8"))
        duration = float(run["duration_s"])
        refs = [
            [(t0, min(t1, duration), label) for t0, t1, label in ref if t0 < duration]
            for ref in references(song)
        ]
        beats = contracts.Beats.model_validate_json(
            (base.parent / "beats.json").read_text(encoding="utf-8")
        )
        allin1_path = base.parent / "sections.allin1.json"
        estimates: dict[str, Segments] = {
            "allin1": contract_segments(
                json.loads(allin1_path.read_text(encoding="utf-8")), fallback=False
            )
            if allin1_path.is_file()
            else [],
            # The fallback is computed here, from the kept beats and chords, so a change to
            # music-core shows without running the models again.
            "fallback": contract_segments(
                {
                    "segments": novelty(
                        json.loads((base.parent / "beats.json").read_text(encoding="utf-8")),
                        json.loads((base.parent / "chords.json").read_text(encoding="utf-8")),
                    )
                },
                fallback=True,
            ),
            "bars8": every_eight_bars(beats, duration),
        }
        downbeats = {round(b.t, 4) for b in beats.beats if b.is_downbeat}
        for system, estimate in estimates.items():
            interior = [t0 for t0, _, _ in estimate[1:]]
            rows.append(
                {
                    "set": "salami-ia",
                    "song": song,
                    "system": system,
                    "reference": "uppercase",
                    "duration_s": round(duration, 2),
                    "annotators": len(refs),
                    "on_downbeat": all(round(t, 4) in downbeats for t in interior),
                    **{k: round(v, 4) for k, v in mean_score(refs, estimate, duration).items()},
                }
            )
    return rows


# --- POP909 ---------------------------------------------------------------------------------


def pop909_song(folder: Path) -> tuple[dict[str, Any], dict[str, Any], list[Segments]] | None:
    """Beats and chords documents from the labels' own chords, and the references in seconds."""
    labels = [
        PHRASE.findall(path.read_text(encoding="utf-8").strip())
        for path in sorted(folder.glob("human_label?.txt"))
    ]
    labels = [phrases for phrases in labels if phrases]
    chord_path = folder / "finalized_chord.txt"
    if not labels or not chord_path.is_file() or not (folder / "tempo.txt").is_file():
        return None
    chord_rows = [
        (line.split()[0], float(line.split()[-1]))
        for line in chord_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    total_beats = sum(beats for _, beats in chord_rows)

    # The labels count bars and the chords count beats: an annotator is kept when both describe
    # the same length (within a bar).
    def beats_per_bar(phrases: list[tuple[str, str]]) -> int | None:
        bars = sum(int(n) for _, n in phrases)
        per_bar = round(total_beats / bars) if bars else 0
        fits = per_bar in (2, 3, 4, 6) and abs(total_beats - per_bar * bars) <= per_bar
        return per_bar if fits else None

    meters = [beats_per_bar(phrases) for phrases in labels]
    per_bar = next((m for m in meters if m is not None), None)
    if per_bar is None:
        return None
    labels = [phrases for phrases, m in zip(labels, meters, strict=True) if m == per_bar]
    bars = max(sum(int(n) for _, n in phrases) for phrases in labels)
    period = 60.0 / float((folder / "tempo.txt").read_text(encoding="utf-8").split()[0])
    count = max(round(total_beats), per_bar * bars)
    duration = round(count * period, 4)
    header: dict[str, Any] = {
        "schema_version": contracts.SCHEMA_VERSION,
        "artefact_version": 1,
        "analysis_id": "00000000-0000-0000-0000-000000000000",
        "user_id": "eval",
        "audio_hash": "0" * 64,
        "sample_rate": 44100,
        "duration_s": duration,
        "models": [],
        "params": {},
        "created_at": "2026-11-28T00:00:00Z",
    }
    beats = {
        **header,
        "artefact": "beats",
        "beats": [
            {
                "id": f"b{i:04d}",
                "t": round(i * period, 4),
                "activation": 1.0,
                "is_downbeat": i % per_bar == 0,
                "bar_index": i // per_bar,
                "beat_in_bar": i % per_bar + 1,
            }
            for i in range(count)
        ],
        "bpm": round(60.0 / period, 2),
        "meter": {"numerator": per_bar, "denominator": 4},
        "tempo_octave_ambiguous": False,
        "first_downbeat_t": 0.0,
    }
    segments: list[dict[str, Any]] = []
    at = 0.0
    for name, length in chord_rows:
        segments.append(
            {
                "id": f"c{len(segments):04d}",
                "t0": round(at * period, 4),
                "t1": round((at + length) * period, 4),
                "label": name.split("/")[0],
                "confidence": 1.0,
                "top_k": [],
                "beat_aligned": True,
            }
        )
        at += length
    chords = {
        **header,
        "artefact": "chords",
        "vocabulary": "sevenths",
        "segments": segments,
        "key": {"tonic": "C", "mode": "major", "confidence": 0.0},
        "inputs_fused": ["mixture"],
    }
    refs: list[Segments] = []
    for phrases in labels:
        reference: Segments = []
        bar = 0
        for letter, n in phrases:
            t0 = bar * per_bar * period
            bar += int(n)
            reference.append(
                (round(t0, 4), round(min(duration, bar * per_bar * period), 4), letter)
            )
        reference[-1] = (reference[-1][0], duration, reference[-1][2])
        refs.append(reference)
    return beats, chords, refs


def merge_repeats(segments: Segments) -> Segments:
    out: Segments = []
    for t0, t1, label in segments:
        if out and out[-1][2] == label:
            out[-1] = (out[-1][0], t1, label)
        else:
            out.append((t0, t1, label))
    return out


def cmd_pop909(args: argparse.Namespace) -> int:
    rows: list[dict[str, Any]] = []
    skipped = 0
    folders = sorted(p for p in POP909.iterdir() if p.is_dir())[: args.songs]
    for folder in folders:
        song = pop909_song(folder)
        if song is None:
            skipped += 1
            continue
        beats, chords, refs = song
        duration = float(beats["duration_s"])
        estimates: dict[str, Segments] = {
            "fallback": contract_segments({"segments": novelty(beats, chords)}, fallback=True),
            "bars8": every_eight_bars(contracts.Beats.model_validate(beats), duration),
        }
        views = {"phrases": refs, "merged": [merge_repeats(ref) for ref in refs]}
        for system, estimate in estimates.items():
            for view, references_ in views.items():
                usable = [ref for ref in references_ if len(ref) > 1]
                if not usable:
                    continue
                rows.append(
                    {
                        "set": "pop909",
                        "song": folder.name,
                        "system": system,
                        "reference": view,
                        "duration_s": duration,
                        "annotators": len(usable),
                        "on_downbeat": True,
                        **{
                            k: round(v, 4)
                            for k, v in mean_score(usable, estimate, duration).items()
                        },
                    }
                )
        print(f"{folder.name} {len(estimates['fallback'])} parts", flush=True)
    write_json(RUNS / "pop909.json", {"rows": rows, "skipped": skipped})
    print(f"{len(folders) - skipped} songs scored, {skipped} skipped (labels and chords differ)")
    return 0


# --- report ---------------------------------------------------------------------------------


def summarise(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    groups: dict[tuple[str, str, str], list[dict[str, Any]]] = {}
    for row in rows:
        groups.setdefault((row["set"], row["reference"], row["system"]), []).append(row)
    out: list[dict[str, Any]] = []
    for (name, reference, system), members in groups.items():
        out.append(
            {
                "set": name,
                "reference": reference,
                "system": system,
                "songs": len(members),
                "none": sum(1 for m in members if m["segments"] == 0),
                "segments_median": statistics.median(m["segments"] for m in members),
                "reference_median": statistics.median(m["reference_segments"] for m in members),
                "on_downbeat": sum(1 for m in members if m["on_downbeat"]),
                **{k: round(statistics.fmean(m[k] for m in members), 3) for k in METRICS},
            }
        )
    return out


def timing() -> dict[str, Any] | None:
    runs = [
        json.loads(path.read_text(encoding="utf-8")) for path in sorted(RUNS.glob("*/run.json"))
    ]
    timed = [r for r in runs if "allin1_metrics" in r]
    if not timed:
        return None
    seconds = [float(r["allin1_wall_s"]) for r in timed]
    return {
        "songs": len(timed),
        "failed": {
            code: sum(1 for r in runs if r.get("allin1_error") == code)
            for code in sorted({str(r["allin1_error"]) for r in runs if "allin1_error" in r})
        },
        "device": "cuda" if "gpu_s" in timed[0]["allin1_metrics"] else "cpu",
        "wall_s_median": round(statistics.median(seconds), 1),
        "wall_s_max": round(max(seconds), 1),
        "per_audio_minute_s": round(
            60 * sum(seconds) / sum(float(r["duration_s"]) for r in timed), 2
        ),
        "audio_s_median": round(statistics.median(float(r["duration_s"]) for r in timed), 1),
    }


def cmd_report(_: argparse.Namespace) -> int:
    rows = salami_rows()
    pop909_path = RUNS / "pop909.json"
    skipped = 0
    if pop909_path.is_file():
        pop909 = json.loads(pop909_path.read_text(encoding="utf-8"))
        rows += pop909["rows"]
        skipped = int(pop909["skipped"])
    if not rows:
        print("nothing to report: run predict and pop909 first", file=sys.stderr)
        return 1
    summary = summarise(rows)
    stamp = datetime.now(UTC).strftime("%Y-%m-%d")
    RESULTS.mkdir(parents=True, exist_ok=True)
    with (RESULTS / f"{stamp}.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    lines = [
        f"# Sections: boundary accuracy ({stamp})",
        "",
        f"Commit `{git_sha()}`. Systems, material and scores: the docstring of `eval/sections.py`.",
        "Scores are means over songs; F, P and R at ±0.5 s and F at ±3 s are boundary hit rates,",
        "without the first and last boundary.",
        "",
        "| Set | Reference | System | Songs | No sections | Segments (median) | Reference (median) "
        "| F ±0.5 s | P ±0.5 s | R ±0.5 s | F ±3 s | Pairwise F | NCE F |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    lines += [
        f"| {s['set']} | {s['reference']} | {s['system']} | {s['songs']} | {s['none']} "
        f"| {s['segments_median']:g} | {s['reference_median']:g} | {s['hr05']:.3f} "
        f"| {s['hr05_p']:.3f} | {s['hr05_r']:.3f} | {s['hr3']:.3f} "
        f"| {s['pairwise']:.3f} | {s['nce']:.3f} |"
        for s in summary
    ]
    off = [s for s in summary if s["on_downbeat"] != s["songs"]]
    lines += [
        "",
        "Every interior boundary is on a downbeat of the beat grid in "
        + ("every song of every system." if not off else "all but: " + json.dumps(off)),
    ]
    if skipped:
        lines += ["", f"POP909: {skipped} songs left out (labels and chords differ in length)."]
    clock = timing()
    if clock is not None:
        lines += [
            "",
            "## Time of the `sections` stage",
            "",
            f"{clock['songs']} songs on {clock['device']}, wall time of one `run` call in the warm "
            f"island: median {clock['wall_s_median']} s (songs of median "
            f"{clock['audio_s_median']} s), longest {clock['wall_s_max']} s, "
            f"{clock['per_audio_minute_s']} s per minute of audio. "
            f"Failures: {clock['failed'] or 'none'}.",
        ]
    (RESULTS / f"{stamp}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    write_json(RESULTS / f"{stamp}.json", {"summary": summary, "timing": clock})
    print("\n".join(lines))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    fetch = commands.add_parser("fetch")
    fetch.add_argument("--songs", type=int, default=50)
    fetch.set_defaults(run=cmd_fetch)
    commands.add_parser("predict").set_defaults(run=cmd_predict)
    pop909 = commands.add_parser("pop909")
    pop909.add_argument("--songs", type=int, default=909)
    pop909.set_defaults(run=cmd_pop909)
    commands.add_parser("report").set_defaults(run=cmd_report)
    args = parser.parse_args()
    return int(args.run(args))


if __name__ == "__main__":
    raise SystemExit(main())
