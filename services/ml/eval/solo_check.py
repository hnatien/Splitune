"""The piano solo check on a song-level run's own outputs (step s49, 29 §3.2).

    uv run python eval/solo_check.py --out eval/results/song-level/<date>-solo-check

Part-level piano runs decide "solo piano" from an htdemucs_6s pre-run: its drums + bass + vocals
below -15 dB of the mixture (step 24: 24/24 solo excerpts, 0/57 band excerpts). A song-level run
always runs its chain, so the same level can be read from the chain's own outputs, if the chain's
head (BS-Roformer-SW) keeps the two groups apart as htdemucs_6s does. This measures that on the P2p
items (`eval/p2p.py`: stored stems of both models per item) with the stage's own `solo_bypass`, and
writes each item's level and the gap between the groups for both models.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
import p2p
from splitune_eval.report import git_sha
from stage_separation import config
from stage_separation.separate import solo_bypass

MODELS = ("htdemucs_6s", "bs_roformer_sw")


def level(item: dict[str, Any], model: str, mixture_energy: float, frames: int) -> float | None:
    """drums + bass + vocals of `model`'s stored outputs against the mixture, in dB; None when the
    item has no stems of that model."""
    spec = config.load().models[model]
    folder = p2p.stem_dir(item, model)
    files = {n: folder / f"{n}.wav" for n in spec.outputs if (folder / f"{n}.wav").is_file()}
    if not files:
        return None
    return float(solo_bypass(spec, files, "piano", frames, mixture_energy, 0.0)["rhythm_db"])


def measure() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for item in p2p.load_items():
        mixture = Path(item["dir"]) / "mixture.wav"
        if not mixture.is_file():
            continue
        audio = p2p.read_stereo(mixture)
        energy = float(np.sum(np.square(audio, dtype=np.float64)))
        rows.append(
            {
                "id": item["id"],
                "tier": item["tier"],
                "solo": "solo" in item["tags"],
                **{model: level(item, model, energy, len(audio)) for model in MODELS},
            }
        )
    return rows


def summary(rows: list[dict[str, Any]], model: str, threshold_db: float) -> dict[str, Any]:
    measured = [r for r in rows if r[model] is not None]
    solo = sorted(float(r[model]) for r in measured if r["solo"])
    band = sorted(float(r[model]) for r in measured if not r["solo"])
    return {
        "model": model,
        "solo_items": len(solo),
        "band_items": len(band),
        "solo_max_db": solo[-1] if solo else None,
        "band_min_db": band[0] if band else None,
        "gap_db": round(band[0] - solo[-1], 1) if solo and band else None,
        "threshold_db": threshold_db,
        "solos_caught": sum(1 for v in solo if v < threshold_db),
        "wrong_bypasses": sum(1 for v in band if v < threshold_db),
    }


def report(rows: list[dict[str, Any]], summaries: list[dict[str, Any]]) -> str:
    def cell(value: float | None) -> str:
        return "n/a" if value is None else f"{value:.1f}"

    lines = [
        "# Piano solo check on the chain's own outputs (step s49)",
        "",
        f"Code: `{git_sha()}`. Items: P2p (`eval/p2p.py`), {len(rows)} with a mixture on disk. "
        "Level = energy of the model's drums + bass + vocals outputs relative to the mixture "
        "(`stage_separation.separate.solo_bypass`); a song is solo piano below the threshold.",
        "",
        "| Model | Solo items | Band items | Highest solo (dB) | Lowest band (dB) | Gap (dB) "
        "| Threshold (dB) | Solos caught | Wrong bypasses |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    lines += [
        f"| {s['model']} | {s['solo_items']} | {s['band_items']} | {cell(s['solo_max_db'])} "
        f"| {cell(s['band_min_db'])} | {cell(s['gap_db'])} | {s['threshold_db']:g} "
        f"| {s['solos_caught']} of {s['solo_items']} | {s['wrong_bypasses']} of {s['band_items']} |"
        for s in summaries
    ]
    lines += [
        "",
        "| Item | Tier | Group | htdemucs_6s (dB) | BS-Roformer-SW (dB) |",
        "|---|---|---|---|---|",
    ]
    lines += [
        f"| {r['id']} | {r['tier']} | {'solo' if r['solo'] else 'band'} "
        f"| {cell(r['htdemucs_6s'])} | {cell(r['bs_roformer_sw'])} |"
        for r in sorted(rows, key=lambda r: (not r["solo"], r["tier"], r["id"]))
    ]
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="report path without extension")
    parser.add_argument("--threshold-db", type=float, default=-15.0)
    args = parser.parse_args()
    rows = measure()
    if not rows:
        print("no P2p items on disk (eval/p2p.py build)", file=sys.stderr)
        return 1
    summaries = [summary(rows, model, args.threshold_db) for model in MODELS]
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.with_suffix(".json").write_text(
        json.dumps({"code": git_sha(), "summaries": summaries, "items": rows}, indent=2) + "\n",
        encoding="utf-8",
    )
    args.out.with_suffix(".md").write_text(report(rows, summaries), encoding="utf-8")
    for s in summaries:
        print(json.dumps(s))
    return 0


if __name__ == "__main__":
    sys.exit(main())
