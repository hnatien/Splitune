"""The chord stage before and after P8's settings, song by song (docs/audits/new-instruments.md §7).

usage: uv run --no-sync python eval/chords_compare.py run | report

P8 asks whether chords are good enough to arrange from. This asks something else: whether the
settings tuned for its retry may stay for every other song. Rule, fixed before the run: they stay
if no set's paired difference is below zero with a 95 % interval that excludes it, and at least one
is above zero the same way. GuitarSet and POP909 come from P8's two runs (`chords-1.json`,
`chords.json`); IDMT and Slakh are decoded both ways here from one separation and one beat grid.
"""

# pyright: reportUnknownMemberType=false, reportUnknownVariableType=false, reportUnknownArgumentType=false, reportMissingTypeStubs=false
from __future__ import annotations

import argparse
import statistics
import sys
import tempfile
from datetime import UTC, datetime
from pathlib import Path

import chords_full
import mir_eval
import p8
from splitune_eval import bootstrap, chord_refs, formats
from splitune_eval.local import LocalRun
from splitune_eval.report import RESULTS_DIR, git_sha

WORK = p8.ROOT / "compare"
BEFORE = {"inputs": ["no_drums"], "no_chord_weight": 1.0, "key_weight": 0.0}
METRICS = ("majmin", "sevenths")
IDMT = "IDMT-SMT-Guitar, guitar under drums"
SLAKH = "Slakh2100, full bands"


def cmd_run() -> int:
    todo = [(i["id"], p8.ROOT / "items" / i["id"] / "mixture.wav", 0.0) for i in p8.manifest()]
    todo = [t for t in todo if t[0].startswith("idmt-")]
    songs = sorted(chords_full.SONGS.glob("Track*"))
    todo += [(s.name, s / "mix.flac", chords_full.SECONDS) for s in songs]
    for name, source, seconds in todo:
        dest = WORK / name
        if (dest / "after.json").is_file():
            continue
        with tempfile.TemporaryDirectory() as tmp:
            run = LocalRun(Path(tmp))
            clip = source
            if seconds:
                clip = Path(tmp) / "mix.wav"
                chord_refs.first_seconds(source, clip, seconds)
            decoded = run.decode(clip)
            separation = run.run("separate", {"source": str(clip)}, decoded, {"scope": "song"})
            beats = run.run("beats", {}, decoded)
            inputs = {
                "separation": separation.files["separation"],
                "beats": beats.files["beats"],
            }
            for label, params in (("before", BEFORE), ("after", {})):
                out = run.run("chords", inputs, decoded, params)
                run.keep(out, "chords", dest / f"{label}.json")
        print(name, flush=True)
    return 0


def wcsr(ref: formats.ChordLabels, path: Path) -> list[float]:
    est = formats.chords(path)
    lo, hi = float(ref.intervals.min()), float(ref.intervals.max())
    intervals, names = mir_eval.util.adjust_intervals(est.intervals, est.labels, lo, hi, "N", "N")
    result = mir_eval.chord.evaluate(ref.intervals, ref.labels, intervals, names)
    return [float(result[m]) for m in METRICS]


def cmd_report() -> int:
    pairs: dict[str, list[tuple[list[float], list[float]]]] = {}
    titles = {"guitarset": "GuitarSet, guitar under drums", "pop909": "POP909 as a band"}
    for item in p8.manifest():
        ref, folder = p8.reference(item), p8.ROOT / "items" / item["id"]
        if item["tier"] == "idmt":
            pair = (WORK / item["id"] / "before.json", WORK / item["id"] / "after.json")
        else:
            pair = (folder / "chords-1.json", folder / "chords.json")
        title = titles.get(item["tier"], IDMT)
        pairs.setdefault(title, []).append((wcsr(ref, pair[0]), wcsr(ref, pair[1])))
    for song in sorted(WORK.glob("Track*")):
        midi = chords_full.SONGS / song.name / "all_src.mid"
        ref = chord_refs.from_midi(midi, chords_full.SECONDS)
        scored = (wcsr(ref, song / "before.json"), wcsr(ref, song / "after.json"))
        pairs.setdefault(SLAKH, []).append(scored)
    lines = [
        "# The chord stage before and after P8's settings",
        "",
        f"git `{git_sha()}`; mir_eval WCSR per song; differences are paired per song, with a 95 % "
        "bootstrap interval. The rule is in `eval/chords_compare.py`.",
        "",
        "| set | songs | majmin | difference | sevenths | difference |",
        "|---|---:|---|---|---|---|",
    ]
    for title, rows in pairs.items():
        cells: list[str] = []
        for k in range(len(METRICS)):
            old, new = [a[k] for a, _ in rows], [b[k] for _, b in rows]
            delta = [[b - a] for a, b in zip(old, new, strict=True)]
            spread = bootstrap.interval(delta, bootstrap.mean_of())
            cells.append(f"{statistics.fmean(old):.3f} → {statistics.fmean(new):.3f}")
            cells.append(f"{spread.value:+.3f} ({spread.low:+.3f} to {spread.high:+.3f})")
        lines.append(f"| {title} | {len(rows)} | " + " | ".join(cells) + " |")
    today = datetime.now(UTC).date().isoformat()
    dest = RESULTS_DIR / "p8" / f"{today}-chords-before-after.md"
    dest.write_text("\n".join(lines) + "\n", encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    print("\n".join(lines))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    parser.add_argument("command", choices=("run", "report"))
    return cmd_run() if parser.parse_args().command == "run" else cmd_report()


if __name__ == "__main__":
    raise SystemExit(main())
