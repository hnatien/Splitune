"""Chords on full band mixes (08 §3 P6): the bass-root rule and the change penalty on and off.

    uv run --no-sync python eval/chords_full.py run      # GPU, about 10 min: 24 songs, 90 s each
    uv run --no-sync python eval/chords_full.py report   # → eval/results/p6/<date>-full-mix.md

Slakh2100 test songs through the shipped decode → separate → beats → chords, against the triads of
their MIDI (`splitune_eval.chord_refs`). It ranks settings on the same songs; it is no measure of
accuracy against a musician's chart.
"""

from __future__ import annotations

import argparse
import json
import os
import statistics
import tempfile
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
from splitune_eval import bootstrap, chord_refs, formats, scoring
from splitune_eval.local import LocalRun
from splitune_eval.report import RESULTS_DIR, git_sha

DATA = Path(os.environ.get("SPLITUNE_DATASETS_DIR", "~/datasets")).expanduser()
SONGS = DATA / "slakh2100" / "slakh2100_flac_redux" / "test"
WORK = DATA / "slakh2100" / "chords-full"
SECONDS = 90.0
SETTINGS = [
    {"bass_root_weight": w, "change_penalty": p}
    for w, p in ((0.5, 3.0), (0.0, 3.0), (0.25, 3.0), (1.0, 3.0), (0.5, 1.5), (0.5, 6.0))
]


def name(setting: dict[str, float]) -> str:
    return f"bass {setting['bass_root_weight']:g}, change {setting['change_penalty']:g}"


def cmd_run() -> int:
    for folder in sorted(SONGS.glob("Track*")):
        dest = WORK / folder.name
        if all((dest / f"{name(s)}.json").is_file() for s in SETTINGS):
            continue
        with tempfile.TemporaryDirectory() as tmp:
            run = LocalRun(Path(tmp))
            clip = Path(tmp) / "mix.wav"
            chord_refs.first_seconds(folder / "mix.flac", clip, SECONDS)
            decoded = run.decode(clip)
            separation = run.run("separate", {"source": str(clip)}, decoded, {"scope": "song"})
            beats = run.run("beats", {}, decoded)
            inputs = {
                "separation": separation.files["separation"],
                "beats": beats.files["beats"],
            }
            for setting in SETTINGS:
                out = run.run("chords", inputs, decoded, dict(setting))
                run.keep(out, "chords", dest / f"{name(setting)}.json")
        print(folder.name, flush=True)
    return 0


def cmd_report() -> int:
    songs = [d.name for d in sorted(WORK.glob("Track*"))]
    refs = {s: chord_refs.from_midi(SONGS / s / "all_src.mid", SECONDS) for s in songs}
    rows: dict[str, dict[str, list[float]]] = {}
    for setting in SETTINGS:
        cells = rows.setdefault(name(setting), {"root": [], "majmin": [], "changes": []})
        for song in songs:
            est = formats.chords(WORK / song / f"{name(setting)}.json")
            metrics, _ = scoring.chords(refs[song], est)
            cells["root"].append(metrics["root"])
            cells["majmin"].append(metrics["majmin"])
            cells["changes"].append(len(est.labels) * 60 / SECONDS)
    shipped = rows[name(SETTINGS[0])]
    lines = [
        "# Chords on full band mixes",
        "",
        f"git `{git_sha()}`; {len(songs)} Slakh2100 test songs, first {SECONDS:g} s; "
        "`splitune_eval.chord_refs` says how the reference is made. The first row ships. "
        "Differences are paired per song, with a 95 % bootstrap interval.",
        "",
        "| setting | root | majmin | chords a minute | majmin against the first row |",
        "|---|---:|---:|---:|---|",
    ]
    for key, cells in rows.items():
        deltas = np.subtract(cells["majmin"], shipped["majmin"])
        spread = bootstrap.interval([[d] for d in deltas.tolist()], bootstrap.mean_of())
        lines.append(
            f"| {key} | {statistics.fmean(cells['root']):.3f} | "
            f"{statistics.fmean(cells['majmin']):.3f} | {statistics.fmean(cells['changes']):.0f} | "
            f"{spread.value:+.3f} ({spread.low:+.3f} to {spread.high:+.3f}) |"
        )
    dest = RESULTS_DIR / "p6" / f"{datetime.now(UTC).date().isoformat()}-full-mix.md"
    dest.write_text("\n".join(lines) + "\n", encoding="utf-8")
    dest.with_suffix(".csv").write_text(
        "song,setting,root,majmin\n"
        + "".join(
            f'{song},"{key}",{c["root"][i]:.4f},{c["majmin"][i]:.4f}\n'
            for key, c in rows.items()
            for i, song in enumerate(songs)
        ),
        encoding="utf-8",
    )
    print("\n".join(lines))
    print(json.dumps({"report": str(dest)}))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    parser.add_argument("command", choices=("run", "report"))
    return cmd_run() if parser.parse_args().command == "run" else cmd_report()


if __name__ == "__main__":
    raise SystemExit(main())
