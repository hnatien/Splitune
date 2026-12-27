"""Prototype 8: is an arrangement made from the chords good enough to practise (08 §3 P8)?

    uv run --no-sync python eval/p8.py build     # CPU: GuitarSet + drums, POP909 as a band
    uv run --no-sync python eval/p8.py predict   # GPU: decode → separate → beats → chords, resumes
    uv run --no-sync python eval/p8.py report    # → eval/results/p8/<date>-chords.md

Two sets the chord stage was never chosen or scored on. `guitarset`: the 120 comping excerpts of
progressions 2 and 3 (P6 used progression 1), real guitar under a MUSDB18-HQ test window's drums as
P6 mixes them, against the lead sheet. `pop909`: 40 pop songs (seed 8), 45 s from the first chord,
their melody, bridge and accompaniment tracks through FluidSynth with programs drawn per song and a
drum beat on the labelled beats; no bass is added, since a bass line made from the labels would
give them away. POP909's chord labels were extracted from the MIDI by its authors' algorithm, not
written by a listener. `idmt`: the 64 pieces of IDMT-SMT-Guitar part 4 (fast takes, microphone) in
eight genres, labelled per beat by its authors, under drums as above; never scored before the retry
(docs/audits/new-instruments.md §2). A piece counts when at least half of its labelled time is a
major or minor chord (power and diminished chords have no majmin answer).
"""
# pyright: reportUnknownMemberType=false, reportUnknownVariableType=false, reportUnknownArgumentType=false, reportMissingTypeStubs=false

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
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import mir_eval
import numpy as np
import pretty_midi
import pyloudnorm
import soundfile as sf
from splitune_eval import bootstrap, formats
from splitune_eval.local import LocalRun, write_json
from splitune_eval.report import RESULTS_DIR, git_sha

DATA = Path(os.environ.get("SPLITUNE_DATASETS_DIR", "~/datasets")).expanduser()
ROOT = DATA / "p8"
GUITARSET = DATA / "guitarset"
IDMT = DATA / "idmt-smt-guitar" / "IDMT-SMT-GUITAR_V2" / "dataset4" / "acoustic_mic" / "fast"
POP909 = DATA / "pop909" / "POP909"
MUSDB = DATA / "musdb18hq-p1"
FLUIDSYNTH = (
    DATA / "_tools" / "fluidsynth" / "fluidsynth-v2.6.1-win10-x64-cpp11" / "bin" / "fluidsynth.exe"
)
GM_SF2 = DATA / "sounds" / "GeneralUser-GS.sf2"
RATE = 44100
SEED = 8
SONGS = 40
WINDOW_S = 45.0
GUITAR_BELOW_DRUMS_LU = -3.0
GATE = 0.75
# General MIDI programs a pop band gives each POP909 track.
LEADS = (52, 53, 65, 73, 80)  # choir, voice, alto sax, flute, lead synth
BRIDGES = (26, 27, 48, 89)  # clean guitars, strings, pad
COMPS = (0, 4, 24, 25)  # piano, electric piano, nylon and steel guitar
METRICS = ("root", "majmin", "sevenths")
TIERS = ("guitarset", "pop909", "idmt")
# IDMT's chord names → Harte, by their first match; upper extensions don't change the seventh.
IDMT_QUALITIES = (
    ("min75b", "hdim7"), ("minmaj7", "minmaj7"), ("min7", "min7"), ("min13", "min7"),
    ("min", "min"), ("maj7", "maj7"), ("dim7", "dim7"), ("dim", "dim"), ("sus4", "sus4"),
    ("sus9", "sus2"), ("75b", "7(b5)"), ("7", "7"), ("5", "5"), ("9", "7"), ("1", "7"), ("", "maj"),
)  # fmt: skip


def loudness(audio: np.ndarray) -> float:
    return float(pyloudnorm.Meter(RATE).integrated_loudness(audio))


def guitarset_items() -> list[dict[str, Any]]:
    names = sorted(
        p.stem
        for p in (GUITARSET / "annotation").glob("*_comp.jams")
        if re.match(r"^0[0-5]_[A-Za-z]+[23]-", p.stem)
    )
    items: list[dict[str, Any]] = []
    for k, name in enumerate(names):
        out = ROOT / "items" / f"gs-{name}"
        jams = GUITARSET / "annotation" / f"{name}.jams"
        items.append({"id": f"gs-{name}", "tier": "guitarset", "ref": str(jams), "t0": 0.0})
        if (out / "mixture.wav").is_file():
            continue
        guitar, rate = sf.read(str(GUITARSET / "audio_mono-mic" / f"{name}_mic.wav"))
        assert rate == RATE
        save(out / "mixture.wav", under_drums(guitar, k))
    return items


def under_drums(guitar: np.ndarray, k: int) -> np.ndarray:
    drums = sorted(p for p in MUSDB.iterdir() if (p / "drums.wav").is_file())
    beat, _ = sf.read(str(drums[k % len(drums)] / "drums.wav"), always_2d=True)
    beat = np.resize(beat.mean(axis=1), len(guitar))
    gain = loudness(guitar) - loudness(beat) - GUITAR_BELOW_DRUMS_LU
    return guitar + beat * 10 ** (gain / 20)


def idmt_label(name: str) -> str:
    if name == "NC":
        return "N"
    found = re.match(r"^([A-G]b?)(.*?)(?:/.*)?$", name)
    if found is None:
        return "X"
    root, kind = found.groups()
    return f"{root}:{next(q for start, q in IDMT_QUALITIES if kind.startswith(start))}"


def idmt_chords(path: Path) -> formats.ChordLabels:
    """`time,bar.beat[:chord]` per beat; a beat without a name holds the chord before it."""
    rows: list[tuple[float, str]] = []
    label = "N"
    for row in path.read_text(encoding="utf-8").split():
        time, _, beat = row.partition(",")
        if "." not in beat:  # a trailer with the metre
            continue
        label = idmt_label(beat.split(":", 1)[1]) if ":" in beat else label
        rows.append((float(time), label))
    return formats.ChordLabels(
        np.array([[a, b] for (a, _), (b, _) in itertools.pairwise(rows)]),
        [c for _, c in rows[:-1]],
    )


def idmt_items() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for k, labels_path in enumerate(sorted(IDMT.glob("*/annotation/chords/*.csv"))):
        ref = idmt_chords(labels_path)
        lengths = np.diff(ref.intervals, axis=1)[:, 0]
        plain = [
            n.split(":")[-1] in ("maj", "min", "7", "maj7", "min7", "minmaj7") for n in ref.labels
        ]
        if lengths[plain].sum() < 0.5 * lengths.sum():
            continue
        name = f"idmt-{labels_path.stem}"
        items.append({"id": name, "tier": "idmt", "ref": str(labels_path), "t0": 0.0})
        out = ROOT / "items" / name / "mixture.wav"
        if out.is_file():
            continue
        guitar, rate = sf.read(
            str(labels_path.parents[2] / "audio" / f"{labels_path.stem}.wav"), always_2d=True
        )
        assert rate == RATE
        save(out, under_drums(guitar.mean(axis=1), k))
    return items


def save(path: Path, audio: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(path), audio * min(1.0, 0.9 / float(np.abs(audio).max())), RATE, subtype="FLOAT")


def labels(song: str) -> list[tuple[float, float, str]]:
    rows = (POP909 / song / "chord_midi.txt").read_text(encoding="utf-8").splitlines()
    return [(float(a), float(b), c) for a, b, c in (r.split() for r in rows if r.strip())]


def drum_track(song: str, t0: float) -> pretty_midi.Instrument:
    kit = pretty_midi.Instrument(program=0, is_drum=True)
    rows = (POP909 / song / "beat_midi.txt").read_text(encoding="utf-8").splitlines()
    beats = [float(r.split()[0]) - t0 for r in rows if r.strip()]
    for k, (a, b) in enumerate(itertools.pairwise(beats)):
        if a < 0 or a > WINDOW_S:
            continue
        hits = [(36 if k % 2 == 0 else 38, a, 100), (42, a, 70), (42, (a + b) / 2, 55)]
        kit.notes += [pretty_midi.Note(v, p, t, t + 0.1) for p, t, v in hits]
    return kit


def pop909_items() -> list[dict[str, Any]]:
    draw = random.Random(SEED)
    songs = sorted(p.name for p in POP909.iterdir() if (p / "chord_midi.txt").is_file())
    items: list[dict[str, Any]] = []
    for song in sorted(draw.sample(songs, SONGS)):
        t0 = next(a for a, _, c in labels(song) if c != "N")
        programs = {
            "MELODY": draw.choice(LEADS),
            "BRIDGE": draw.choice(BRIDGES),
            "PIANO": draw.choice(COMPS),
        }
        out = ROOT / "items" / f"pop-{song}"
        items.append(
            {"id": f"pop-{song}", "tier": "pop909", "ref": song, "t0": t0, "programs": programs}
        )
        if (out / "mixture.wav").is_file():
            continue
        source = pretty_midi.PrettyMIDI(str(POP909 / song / f"{song}.mid"))
        band = pretty_midi.PrettyMIDI()
        for track in source.instruments:
            if track.name not in programs:
                continue
            part = pretty_midi.Instrument(program=programs[track.name])
            part.notes = [
                pretty_midi.Note(n.velocity, n.pitch, n.start - t0, n.end - t0)
                for n in track.notes
                if t0 <= n.start < t0 + WINDOW_S
            ]
            band.instruments.append(part)
        band.instruments.append(drum_track(song, t0))
        out.mkdir(parents=True, exist_ok=True)
        band.write(str(out / "band.mid"))
        wav = out / "render.wav"
        subprocess.run(
            [
                str(FLUIDSYNTH),
                "-ni",
                "-q",
                "-r",
                str(RATE),
                "-g",
                "0.6",
                "-F",
                str(wav),
                str(GM_SF2),
                str(out / "band.mid"),
            ],
            check=True,
            capture_output=True,
        )
        audio, _ = sf.read(str(wav), frames=int(WINDOW_S * RATE), always_2d=True)
        save(out / "mixture.wav", audio)
        wav.unlink()
    return items


def cmd_build() -> int:
    items = [*pop909_items(), *guitarset_items(), *idmt_items()]
    write_json(ROOT / "items.json", items)
    print(f"{len(items)} items")
    return 0


def manifest() -> list[dict[str, Any]]:
    return json.loads((ROOT / "items.json").read_text(encoding="utf-8"))


def cmd_predict() -> int:
    for item in manifest():
        folder = ROOT / "items" / item["id"]
        dest = folder / "chords.json"
        if dest.is_file():
            continue
        with tempfile.TemporaryDirectory() as tmp:
            run = LocalRun(Path(tmp))
            source = folder / "mixture.wav"
            decoded = run.decode(source)
            separation = run.run("separate", {"source": str(source)}, decoded, {"scope": "song"})
            beats = run.run("beats", {}, decoded)
            inputs = {
                "separation": separation.files["separation"],
                "beats": beats.files["beats"],
            }
            run.keep(run.run("chords", inputs, decoded), "chords", dest)
        print(item["id"], flush=True)
    return 0


def reference(item: dict[str, Any]) -> formats.ChordLabels:
    if item["tier"] == "guitarset":
        return formats.chords(Path(item["ref"]))
    if item["tier"] == "idmt":
        return idmt_chords(Path(item["ref"]))
    rows = [
        (max(a - item["t0"], 0.0), min(b - item["t0"], WINDOW_S), c)
        for a, b, c in labels(item["ref"])
        if b > item["t0"] and a < item["t0"] + WINDOW_S
    ]
    return formats.ChordLabels(np.array([[a, b] for a, b, _ in rows]), [c for *_, c in rows])


def scores(item: dict[str, Any]) -> dict[str, float]:
    ref = reference(item)
    est = formats.chords(ROOT / "items" / item["id"] / "chords.json")
    lo, hi = float(ref.intervals.min()), float(ref.intervals.max())
    intervals, names = mir_eval.util.adjust_intervals(est.intervals, est.labels, lo, hi, "N", "N")
    result = mir_eval.chord.evaluate(ref.intervals, ref.labels, intervals, names)
    return {m: float(result[m]) for m in METRICS}


def cmd_report() -> int:
    items = [i for i in manifest() if (ROOT / "items" / i["id"] / "chords.json").is_file()]
    rows = [{"item": i["id"], "tier": i["tier"], **scores(i)} for i in items]
    lines = [
        "# P8: chords an arrangement is made from",
        "",
        f"git `{git_sha()}`; shipped decode → separate → beats → chords; mir_eval WCSR per item, "
        f"then the mean with a 95 % bootstrap interval. Gate: majmin ≥ {GATE:.2f} on each tier.",
        "",
        "| tier | items | root | majmin | sevenths | items under 0.5 majmin | gate |",
        "|---|---:|---:|---:|---:|---:|---|",
    ]
    for tier in TIERS:
        own = [r for r in rows if r["tier"] == tier]
        if not own:
            continue
        cells = [bootstrap.interval([[r[m]] for r in own], bootstrap.mean_of()) for m in METRICS]
        shown = " | ".join(f"{c.value:.3f} ({c.low:.3f} to {c.high:.3f})" for c in cells)
        low = sum(r["majmin"] < 0.5 for r in own)
        passed = statistics.fmean(r["majmin"] for r in own) >= GATE
        lines.append(f"| {tier} | {len(own)} | {shown} | {low} | {'pass' if passed else 'FAIL'} |")
    dest = RESULTS_DIR / "p8" / f"{datetime.now(UTC).date().isoformat()}-chords.md"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text("\n".join(lines) + "\n", encoding="utf-8")
    with dest.with_suffix(".csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    print("\n".join(lines))
    return 0


COMMANDS = {"build": cmd_build, "predict": cmd_predict, "report": cmd_report}


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    parser.add_argument("command", choices=tuple(COMMANDS))
    return COMMANDS[parser.parse_args().command]()


if __name__ == "__main__":
    raise SystemExit(main())
