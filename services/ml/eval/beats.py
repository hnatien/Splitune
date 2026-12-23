"""Beat grid of full songs (08 §3 "Beats"): the shipped tracker against its parts.

    uv run --no-sync python eval/beats.py build    # ASAP piano performances as audio (needs sfizz)
    uv run --no-sync python eval/beats.py cache    # beat_this activations, one .npz a song (GPU)
    uv run --no-sync python eval/beats.py report   # CPU → eval/results/beats/<date>-full-songs.*
    uv run --no-sync python eval/beats.py sweep    # the settings, on each half of the songs

Methods, all on the same cached activations (`stage_beats.track`):
- `peaks`: beat_this's minimal method, what shipped before 2026-12-23;
- `dbn`: one pass of madmom's DBN;
- `dbn+octave`: the second pass inside one tempo octave, never switching to free tempo;
- `final`: what ships, with the free-tempo rule and times between the frames.

Sets with a true beat map: `babyslakh` (20 full mixes) and `slakh-test` (24 Slakh2100 test mixes)
from their MIDI, `guitarset` (the 120 solo-guitar clips of set guitarset-mic-beats), `asap` (free
classical piano: ASAP performance MIDI rendered with the Salamander piano, first 150 s; beat_this
trained on these performances' recordings, so its peaks are flattered). Without one: `musdb`,
`salami` (live recordings) and `piano` (MAPS and SMD Disklavier recordings).
"""

from __future__ import annotations

import argparse
import csv
import os
import tempfile
from collections.abc import Callable, Iterable
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from functools import partial
from pathlib import Path
from typing import Any, cast

import numpy as np
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
from numpy.typing import NDArray
from splitune_eval import beat_grid, formats, registry
from splitune_eval.local import LocalRun
from splitune_eval.report import RESULTS_DIR, git_sha
from stage_beats import model, stage, track

DATA = Path(os.environ.get("SPLITUNE_DATASETS_DIR", "~/datasets")).expanduser()
ASAP = DATA / "asap"
ASAP_SECONDS = 150.0
ASAP_PER_COMPOSER = 3
LABELLED = ("babyslakh", "slakh-test", "guitarset", "asap")
WORKERS = 6  # the DBN's back-pointers take about 1 GB for a 15-minute song
METRICS = ("f", "cmlt", "amlt", "downbeat_f", "half_double", "odd_bars")
SETTINGS = stage.settings(stage.DEFAULTS)

Path_ = tuple[NDArray[np.float64], list[bool]]
Logits = NDArray[np.float32]


@dataclass(frozen=True)
class Song:
    set: str
    name: str
    audio: Path

    def cache(self, work: Path) -> Path:
        return work / "activations" / f"{self.set}__{self.name}.npz"


@dataclass(frozen=True)
class Row:
    song: Song
    method: str
    scores: dict[str, float]
    follows_map: bool  # False: the MIDI's beat map is not where its notes are
    free_tempo: bool


# --- songs ---------------------------------------------------------------------------------------


def songs(work: Path) -> list[Song]:
    def found(name: str, paths: Iterable[Path], label: Callable[[Path], str]) -> list[Song]:
        return [Song(name, label(p), p) for p in sorted(paths)]

    def folder(p: Path) -> str:
        return p.parent.name

    def stem(p: Path) -> str:
        return p.stem

    slakh = DATA / "slakh2100" / "slakh2100_flac_redux" / "test"
    guitarset = registry.load_set("guitarset-mic-beats")
    return [
        *found("babyslakh", (DATA / "babyslakh" / "babyslakh_16k").glob("Track*/mix.wav"), folder),
        *found("slakh-test", slakh.glob("Track*/mix.flac"), folder),
        *(
            Song("guitarset", i.id, guitarset.path(i.audio))
            for i in guitarset.resolved_items()
            if i.audio is not None
        ),
        *found("asap", (work / "asap").glob("*.wav"), stem),
        *found("musdb", (DATA / "musdb18hq-full").glob("*/mixture.wav"), folder),
        *found("musdb", (DATA / "_w3").glob("musdb-*/*.wav"), stem),
        *found("salami", (DATA / "sections" / "salami-audio").glob("*.mp3"), stem),
        *found("piano", (DATA / "maps").glob("*/MUS/*.wav"), stem),
        *found("piano", (DATA / "smd" / "wav_44100_stereo").glob("*.wav"), stem),
    ]


def reference(song: Song, duration_s: float) -> tuple[formats.BeatTimes | None, bool]:
    if song.set in {"babyslakh", "slakh-test"}:
        return beat_grid.midi_beats(song.audio.with_name("all_src.mid"), duration_s)
    if song.set == "guitarset":
        jams = song.audio.parents[1] / "annotation" / f"{song.name}.jams"
        return formats.beats(jams), True
    if song.set == "asap":
        return formats.beats(song.audio.with_suffix(".txt")), True
    return None, True


def cmd_build(args: argparse.Namespace) -> int:
    import p2p  # pyright: ignore[reportMissingImports, reportUnknownVariableType]

    p2p_: Any = p2p
    out = Path(args.work) / "asap"
    out.mkdir(parents=True, exist_ok=True)
    first: dict[tuple[str, str], dict[str, str]] = {}
    with (ASAP / "metadata.csv").open(encoding="utf-8") as f:
        for row in sorted(csv.DictReader(f), key=lambda r: (r["title"], r["midi_performance"])):
            if (ASAP / row["performance_annotations"]).is_file():
                first.setdefault((row["composer"], row["title"]), row)
    pieces = list(first.values())
    by_composer: dict[str, list[dict[str, str]]] = {}
    order = cast(list[int], np.random.default_rng(0).permutation(len(pieces)).tolist())
    for i in order:
        by_composer.setdefault(pieces[i]["composer"], []).append(pieces[i])
    for row in (r for c in sorted(by_composer) for r in by_composer[c][:ASAP_PER_COMPOSER]):
        name = f"{row['composer']}_{row['title']}".replace("/", "-").replace(" ", "_")
        if (out / f"{name}.wav").is_file():
            continue
        beats, down = p2p_.asap_annotations(ASAP / row["performance_annotations"])
        midi = p2p_.pretty_midi.PrettyMIDI(str(ASAP / row["midi_performance"]))
        seconds = min(ASAP_SECONDS, beats[-1] + 3)
        notes = p2p_.window_notes(p2p_.midi_notes(midi), 0.0, seconds)
        pedal = p2p_.window_pedal(p2p_.midi_pedal(midi), 0.0, seconds)
        audio = p2p_.render(notes, pedal, "salamander", seconds)
        lines = [f"{t} {1 if d else 2}" for t, d in zip(beats, down, strict=True) if t < seconds]
        (out / f"{name}.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
        p2p_.write(out / f"{name}.wav", audio)
        print(name)
    return 0


def cmd_cache(args: argparse.Namespace) -> int:
    choice = model.choose(model.FULL)
    for song in songs(Path(args.work)):
        dest = song.cache(Path(args.work))
        if dest.is_file():
            continue
        with tempfile.TemporaryDirectory() as tmp:
            decoded = LocalRun(Path(tmp)).decode(song.audio)
            audio, rate = sf.read(decoded.path, dtype="float32", always_2d=True)
            out = model.infer(
                np.asarray(audio, dtype=np.float32), int(rate), choice.model, choice.device
            )
        dest.parent.mkdir(parents=True, exist_ok=True)
        np.savez(
            dest, beat=out.beat_logits, downbeat=out.downbeat_logits, seconds=decoded.duration_s
        )
        print(song.set, song.name, round(decoded.duration_s))
    return 0


# --- scoring -------------------------------------------------------------------------------------


def methods(beat: Logits, downbeat: Logits) -> dict[str, tuple[Path_, bool]]:
    final = track.track(beat, downbeat, SETTINGS)
    steady = track.track(beat, downbeat, replace(SETTINGS, free_explained=0.0))
    return {
        "peaks": (track.peaks(beat, downbeat), False),
        "dbn": (track.dbn(beat, downbeat, SETTINGS), False),
        "dbn+octave": ((steady.times, steady.is_downbeat), False),
        "final": ((final.times, final.is_downbeat), final.free_tempo),
    }


def sweep_methods(beat: Logits, downbeat: Logits) -> dict[str, tuple[Path_, bool]]:
    options = {
        **{f"window {w}": replace(SETTINGS, tempo_window=w) for w in (1.5, 1.7, 1.8, 1.9)},
        **{f"lambda {n}": replace(SETTINGS, transition_lambda=n) for n in (20, 50, 100, 300)},
        **{
            f"free <{e} >{d}": replace(SETTINGS, free_explained=e, free_drift=d)
            for e in (0.0, 0.75, 0.85, 0.95)
            for d in (0.1, 0.2, 0.3)
            if e or d == 0.2
        },
    }
    done = {name: track.track(beat, downbeat, s) for name, s in options.items()}
    return {n: ((t.times, t.is_downbeat), t.free_tempo) for n, t in done.items()}


def score(
    song: Song, work: Path, run: Callable[[Logits, Logits], dict[str, tuple[Path_, bool]]]
) -> list[Row]:
    data = np.load(song.cache(work))
    ref, follows = reference(song, float(data["seconds"]))
    rows: list[Row] = []
    for method, ((times, down), free) in run(data["beat"], data["downbeat"]).items():
        scores = beat_grid.steadiness(times, down)
        if ref is not None:
            scores |= beat_grid.accuracy(ref, times, down)
        rows.append(Row(song, method, scores, follows, free))
    return rows


def score_all(
    work: Path,
    run: Callable[[Logits, Logits], dict[str, tuple[Path_, bool]]],
    sets: tuple[str, ...] | None = None,
) -> list[Row]:
    ready = [s for s in songs(work) if s.cache(work).is_file() and (not sets or s.set in sets)]
    with ProcessPoolExecutor(min(WORKERS, os.cpu_count() or 1)) as pool:
        return [r for rows in pool.map(partial(score, work=work, run=run), ready) for r in rows]


def table(rows: list[Row], title: str) -> list[str]:
    """One line per method; free = songs the final method leaves in free tempo."""
    if not rows:
        return []
    names = list(dict.fromkeys(r.method for r in rows))
    lines = [
        f"### {title} (n = {len(rows) // len(names)})",
        "",
        "| Method | Beat F | CMLt | AMLt | Downbeat F | Half/double % | Odd bars % "
        "| Songs > 10 % half/double | Songs > 20 % odd bars | Free tempo |",
        "|---|---|---|---|---|---|---|---|---|---|",
    ]
    for method in names:
        own = [r for r in rows if r.method == method]

        def mean(key: str, digits: int, own: list[Row] = own) -> str:
            values = [r.scores[key] for r in own if key in r.scores]
            return f"{np.mean(values):.{digits}f}" if values else "-"

        cells = [mean(m, 3 if i < 4 else 1) for i, m in enumerate(METRICS)]
        cells += [
            str(sum(r.scores.get("half_double", 0.0) > 10 for r in own)),
            str(sum(r.scores.get("odd_bars", 0.0) > 20 for r in own)),
            str(sum(r.free_tempo for r in own)),
        ]
        lines.append(f"| {method} | " + " | ".join(cells) + " |")
    return [*lines, ""]


def cmd_report(args: argparse.Namespace) -> int:
    rows = score_all(Path(args.work), methods)
    ref = model.model_ref(model.FULL)

    def of(name: str) -> list[Row]:
        return [r for r in rows if r.song.set == name]

    lines: list[str] = []
    for name in ("babyslakh", "slakh-test"):
        lines += table(of(name), f"{name}: all songs")
        lines += table([r for r in of(name) if r.follows_map], f"{name}: usable beat maps only")
    for style in ("comp", "solo"):
        own = [r for r in of("guitarset") if r.song.name.endswith(style)]
        lines += table(own, f"guitarset: {style}")
    for name in ("asap", "musdb", "salami", "piano"):
        lines += table(of(name), name)
    unusable = sorted({f"{r.song.set} {r.song.name}" for r in rows if not r.follows_map})
    free = sorted({f"{r.song.set} {r.song.name}" for r in rows if r.free_tempo})
    out = RESULTS_DIR / "beats" / f"{datetime.now(UTC).date().isoformat()}-full-songs.md"
    text = [
        f"# Beats: full songs ({datetime.now(UTC).date().isoformat()})",
        "",
        f"- Git: `{git_sha()}`; model `{ref.model_id}@{ref.version}` "
        f"(weights {ref.weights_sha256[:12]})",
        f"- Metrics: {beat_grid.VARIANT}",
        f"- Settings: `{SETTINGS}`",
        f"- Beat maps that do not follow their own notes: {', '.join(unusable) or 'none'}",
        f"- Left in free tempo: {', '.join(free) or 'none'}",
        "- Command: `uv run --no-sync python eval/beats.py report`",
        "",
        *lines,
    ]
    out.write_text("\n".join(text), encoding="utf-8", newline="\n")
    with out.with_suffix(".csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["set", "song", "method", "follows_map", "free_tempo", *METRICS])
        for r in rows:
            values = [f"{r.scores[m]:.4f}" if m in r.scores else "" for m in METRICS]
            head = [r.song.set, r.song.name, r.method, r.follows_map, r.free_tempo]
            writer.writerow([*head, *values])
    print("\n".join(lines))
    print(f"-> {out}")
    return 0


def cmd_sweep(args: argparse.Namespace) -> int:
    """Every setting on both halves (alternate songs of a set): one half confirms the other."""
    rows = [r for r in score_all(Path(args.work), sweep_methods, LABELLED) if r.follows_map]
    # GuitarSet alternates comping and solo, so its halves go by player.
    halves = {
        s: int(s.name[:2]) % 2 if s.set == "guitarset" else i % 2
        for i, s in enumerate(dict.fromkeys(r.song for r in rows))
    }
    for name in LABELLED:
        for half in (0, 1):
            own = [r for r in rows if r.song.set == name and halves[r.song] == half]
            print("\n".join(table(own, f"{name}, half {half + 1}")))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    commands = {"build": cmd_build, "cache": cmd_cache, "report": cmd_report, "sweep": cmd_sweep}
    parser.add_argument("command", choices=list(commands))
    parser.add_argument(
        "--work", default=str(DATA / "beats"), help="rendered audio and activations"
    )
    args = parser.parse_args()
    return commands[args.command](args)


if __name__ == "__main__":
    raise SystemExit(main())
