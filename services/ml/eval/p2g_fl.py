"""P2g: can a note-only transcriber (Riley's guitar-fl CRNN) replace Guitab's notes once its notes
get a string? (2026-12-17 accuracy pass, follow-up.)

The CRNN's notes on the hard stems were saved by the candidate run as `<p2g>/runs-ext/xav-fl/
<item>.csv` (onset, offset, pitch). String assignment: each note takes Guitab E25's posterior for
the fret that plays its pitch on each string, over the note's first frames (guitab.string_probs
on a note Guitab did not extract itself), and music-core's fret DP uses it as the string cue, as
it does for Guitab's own notes. Variants (stem.hard only):

  fl-own     the CRNN's notes with that cue (weight 2, as shipped)
  fl-nocue   the CRNN's notes, fret DP alone
  fl-both    the CRNN's notes that Guitab also has, plus Guitab's own (see `merged`)
  ...

  uv run --no-sync python eval/p2g_fl.py build   # posteriors (cached) and the variants' notes
  uv run --no-sync python eval/p2g_fl.py tab
  uv run --no-sync python eval/p2g_fl.py report [--split fit|held-out]
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
from numpy.typing import NDArray

sys.path.insert(0, str(Path(__file__).parent))
import p2g
from stage_notes import guitab
from stage_notes.transcribers import get

BASE = "s27"
STAGE = "gfl"  # the chain in the stage (stage_notes/guitab_fl.py), every condition
CONDITION = "stem.hard"
EXT = p2g.ROOT / "runs-ext" / "xav-fl"
POST = p2g.ROOT / "fl" / "posteriors"
MATCH_S = 0.05

VARIANTS: dict[str, p2g.Variant] = {
    "fl-own": p2g.Variant(string_cue=2.0, cue_model="own", note="guitar-fl notes, Guitab's cue"),
    "fl-nocue": p2g.Variant(string_cue=0.0, cue_model="own", note="guitar-fl notes, fret DP alone"),
    "fl-union": p2g.Variant(
        string_cue=2.0, cue_model="own", note="Guitab's notes plus guitar-fl's"
    ),
    "fl-confirm": p2g.Variant(
        string_cue=2.0, cue_model="own", note="guitar-fl's notes; Guitab's string where it agrees"
    ),
}
p2g.VARIANTS.update(VARIANTS)


def fl_notes(item_id: str) -> list[tuple[float, float, int]]:
    with (EXT / f"{item_id}.csv").open(encoding="utf-8") as handle:
        rows = [(float(r[0]), float(r[1]), int(float(r[2]))) for r in csv.reader(handle) if r]
    return sorted(rows)


def posterior(item: p2g.Item, document: dict[str, Any]) -> tuple[NDArray[np.float32], float, int]:
    """Guitab's tab posterior on the item's hard stem, as the shipped run saw it."""
    params = document["params"]
    cents = float(params.get("a4_cents") or 0.0)
    shift = int(params.get("tuning_shift") or 0)
    path = POST / f"{item.id}.npz"
    if not path.is_file():
        mono = p2g.read(p2g.stem_path(item, "bs_roformer_sw", "hard")).mean(axis=1)
        tab, _, stretch = get("guitab").posteriors(mono.astype(np.float32), cents - 100.0 * shift)  # pyright: ignore[reportAttributeAccessIssue, reportUnknownMemberType, reportUnknownVariableType]
        path.parent.mkdir(parents=True, exist_ok=True)
        np.savez_compressed(path, tab=tab.astype(np.float16), stretch=stretch)  # pyright: ignore[reportUnknownMemberType, reportUnknownArgumentType]
    data = np.load(path)
    return data["tab"].astype(np.float32), float(data["stretch"]), shift


def cue(
    tab: NDArray[np.float32], stretch: float, shift: int, onset_s: float, pitch: int, frames: int
) -> list[float] | None:
    start = max(0, round(onset_s * guitab.FPS * stretch))
    if start >= len(tab):
        return None
    note = guitab.RawNote(0, start, start + 1, pitch + shift - guitab.OPEN_PITCH[0], 0.0, 0.0)
    probs = guitab.string_probs(tab, note, frames)
    return list(probs) if any(probs) else None


def event(
    k: int, onset: float, offset: float, pitch: int, probs: list[float] | None
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "confidence": 1.0,
        "confidence_raw": 1.0,
        "id": f"n{k:06d}",
        "onset_s": round(onset, 4),
        "offset_s": round(max(offset, onset + 0.01), 4),
        "pitch_midi": pitch,
        "velocity": 80,
        "stem_id": "guitar",
    }
    if probs is not None:
        out["string_probs"] = probs
    return out


def matched(a: tuple[float, int], notes: list[dict[str, Any]]) -> dict[str, Any] | None:
    for n in notes:
        if n["pitch_midi"] == a[1] and abs(n["onset_s"] - a[0]) <= MATCH_S:
            return n
    return None


def cmd_build(args: argparse.Namespace) -> int:
    for item in p2g.load_items():
        source = p2g.run_dir(BASE) / item.id / f"{CONDITION}.notes.json"
        if not source.is_file() or not (EXT / f"{item.id}.csv").is_file():
            continue
        document = json.loads(source.read_text(encoding="utf-8"))
        own = document["notes"]
        tab, stretch, shift = posterior(item, document)
        fl = fl_notes(item.id)
        frames = args.frames
        cues = [cue(tab, stretch, shift, on, pitch, frames) for on, _, pitch in fl]
        sets: dict[str, list[dict[str, Any]]] = {
            "fl-own": [event(k, *n, c) for k, (n, c) in enumerate(zip(fl, cues, strict=True))],
            "fl-nocue": [event(k, *n, None) for k, n in enumerate(fl)],
        }
        extra = [
            (n, c) for n, c in zip(fl, cues, strict=True) if matched((n[0], n[2]), own) is None
        ]
        union = [dict(n) for n in own] + [event(0, *n, c) for n, c in extra]
        union.sort(key=lambda n: (n["onset_s"], n["pitch_midi"]))
        sets["fl-union"] = [{**n, "id": f"n{k:06d}"} for k, n in enumerate(union)]
        confirm: list[dict[str, Any]] = []
        for k, (n, c) in enumerate(zip(fl, cues, strict=True)):
            twin = matched((n[0], n[2]), own)
            confirm.append(event(k, *n, twin["string_probs"] if twin else c))
        sets["fl-confirm"] = confirm
        for variant, notes in sets.items():
            dest = p2g.run_dir(variant) / item.id / f"{CONDITION}.notes.json"
            dest.parent.mkdir(parents=True, exist_ok=True)
            for stale in dest.parent.glob(f"{CONDITION}.tab.*.json"):
                stale.unlink()
            p2g.write_json(dest, {**document, "notes": notes})
        print(f"build {item.id}", flush=True)
    return 0


def cmd_tab(args: argparse.Namespace) -> int:
    for variant in args.only or VARIANTS:
        p2g.cmd_tab(argparse.Namespace(variant=variant, tuning=["suggested"]))
    return 0


KEYS = (
    "onset_f1",
    "onset_offset_f1",
    "onset_precision",
    "onset_recall",
    "tab_f1.easiest.suggested",
    "tab_f1.as_played.suggested",
)


def cmd_report(args: argparse.Namespace) -> int:
    rng = np.random.default_rng(27)
    fit = args.split == "fit"
    base = {r["item"]: r for r in p2g.score_rows(BASE) if r["condition"] == args.condition}
    lines = [f"split: {args.split}; condition {args.condition}; Δ against `{BASE}` (paired, 95 %)"]
    for variant in [BASE, *(args.only or [STAGE, *VARIANTS])]:
        rows = {r["item"]: r for r in p2g.score_rows(variant) if r["condition"] == args.condition}
        for tier, sources in p2g.HELD_OUT_TIERS:
            ids = [
                i
                for i, r in rows.items()
                if r["source"] in sources and p2g.is_fit_id(i) == fit and i in base
            ]
            cells: list[str] = []
            for key in KEYS:
                both = [i for i in ids if key in rows[i] and key in base[i]]
                if not both:
                    cells.append("-")
                    continue
                new = np.array([rows[i][key] for i in both])
                d = new - np.array([base[i][key] for i in both])
                boot = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(2000)]
                lo, hi = np.percentile(boot, [2.5, 97.5])
                mark = " ✓" if lo > 0 or hi < 0 else ""
                delta = (
                    "" if variant == BASE else f" ({d.mean():+.3f} [{lo:+.3f}, {hi:+.3f}]{mark})"
                )
                cells.append(f"{new.mean():.3f}{delta} n={len(both)}")
            lines.append(f"| {variant} | {tier} | " + " | ".join(cells) + " |")
    print("\n".join(lines))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)
    build = sub.add_parser("build")
    build.add_argument("--frames", type=int, default=3)
    tab = sub.add_parser("tab")
    tab.add_argument("--only", nargs="*", choices=tuple(VARIANTS))
    report = sub.add_parser("report")
    report.add_argument("--only", nargs="*", choices=(STAGE, *VARIANTS))
    report.add_argument("--condition", default=CONDITION)
    report.add_argument("--split", choices=("fit", "held-out"), default="fit")
    return {"build": cmd_build, "tab": cmd_tab, "report": cmd_report}[parser.parse_args().cmd](
        parser.parse_args()
    )


if __name__ == "__main__":
    raise SystemExit(main())
