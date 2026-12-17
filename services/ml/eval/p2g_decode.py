"""Guitab's decoding on our stems (2026-12-17 accuracy pass): the thresholds shipped are the
model authors', tuned on clean GuitarSet. This script keeps E25's posteriors of every item's
hard-band stem and decodes them over a grid, ranked on the fit split (`p2g.is_fit_id`) by the mean
of the three sources' onset F1. No A4 compensation, bends or down-tuning: the winner is then run
as a `p2g.py` variant through the shipped stage.

    uv run --no-sync python eval/p2g_decode.py [--top 15]
"""

from __future__ import annotations

import argparse
import itertools
import statistics
from typing import Any

import numpy as np
import p2g
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
from splitune_eval import formats, scoring
from stage_notes import guitab
from stage_notes.transcribers import RATE

# pyright: basic

CACHE = p2g.ROOT / "decode"
GRID: dict[str, tuple[Any, ...]] = {
    "onset_threshold": (0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55),
    "frame_threshold": (0.4, 0.5, 0.6, 0.7),
    "orphan": (False, True),
    "reattack": (0.75, 0.0),
}
SOURCES = {"guitarset": "GuitarSet", "guitarset-hex": "GuitarSet"}


def posteriors(model: guitab.Guitab, item: p2g.Item) -> tuple[np.ndarray, np.ndarray]:
    path = CACHE / f"{item.id}.npz"
    if path.is_file():
        data = np.load(path)
        return data["tab"], data["onset"]
    audio, rate = sf.read(
        str(p2g.condition_audio(item, "stem.hard", "bs_roformer_sw")),
        dtype="float32",
        always_2d=True,
    )
    assert rate == RATE
    tab, onset, _ = model.posteriors(audio.mean(axis=1), 0.0)
    CACHE.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(path, tab=tab, onset=onset)
    return tab, onset


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    parser.add_argument("--top", type=int, default=15)
    args = parser.parse_args()
    model = guitab.Guitab()
    cases: list[tuple[str, np.ndarray, np.ndarray, formats.NoteEvents]] = []
    for item in p2g.load_items():
        if not p2g.is_fit_id(item.id):
            continue
        tab, onset = posteriors(model, item)
        tier = SOURCES.get(item.source, item.source)
        cases.append((tier, tab, onset, p2g.note_events(list(item.ref().notes))))
    print(f"{len(cases)} fit items", flush=True)
    results: list[tuple[float, dict[str, Any], dict[str, float]]] = []
    for values in itertools.product(*GRID.values()):
        params = {**guitab.GUITAB_DEFAULTS, **dict(zip(GRID, values, strict=True))}
        per: dict[str, list[float]] = {}
        for tier, tab, onset, ref in cases:
            notes = model.raw_notes(tab, onset, params)
            intervals = np.array(
                [[n.start / guitab.FPS, max(n.end, n.start + 1) / guitab.FPS] for n in notes]
            ).reshape(-1, 2)
            est = formats.NoteEvents(intervals, np.array([n.pitch for n in notes], dtype=float))
            score = scoring.notes(ref, est)[0]["onset_f1"] if len(notes) else 0.0
            per.setdefault(tier, []).append(score)
        by_tier = {tier: statistics.fmean(v) for tier, v in per.items()}
        results.append(
            (statistics.fmean(by_tier.values()), dict(zip(GRID, values, strict=True)), by_tier)
        )
    results.sort(key=lambda r: -r[0])
    shipped = {k: guitab.GUITAB_DEFAULTS[k] for k in GRID}
    for score, params, by_tier in [*results[: args.top], *(r for r in results if r[1] == shipped)]:
        cells = " ".join(f"{t}={v:.3f}" for t, v in sorted(by_tier.items()))
        print(f"{score:.4f} {params} {cells}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
