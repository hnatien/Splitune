"""GAME's boundary model samples noise inside its graph (D3PM), so one stem gives different notes
on every run. This script draws K samples per stretch of the P2v stems (as one batch) and scores,
through the shipped `sung.with_curve`, single samples (the run-to-run spread) against boundaries
voted over the samples.

    uv run --no-sync python eval/p2v_vote.py draw --split fit [--game small] [--k 16]
    uv run --no-sync python eval/p2v_vote.py score --split fit [--game small]
    uv run --no-sync python eval/p2v_vote.py pitch --split report [--game small]
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort  # pyright: ignore[reportMissingTypeStubs]
import p2v
import soundfile as sf  # pyright: ignore[reportMissingTypeStubs]
from stage_notes import sung
from stage_notes.f0 import Curve
from stage_notes.transcribers import models_dir
from stage_notes.voice import SUNG_DEFAULTS

# pyright: basic, reportCallIssue=false, reportArgumentType=false, reportIndexIssue=false

PARAMS: dict[str, Any] = {**SUNG_DEFAULTS, **p2v.SHIPPED_PARAMS}
CHAIN = "final-sw"  # whose saved curve is read (RMVPE is deterministic)


def cache(game: str) -> Path:
    return p2v.ROOT / "vote" / game


def sessions(game: str) -> dict[str, ort.InferenceSession]:
    directory = models_dir() / f"game-{game}"
    options = ort.SessionOptions()
    options.intra_op_num_threads = 6
    return {
        name: ort.InferenceSession(
            str(directory / f"{name}.onnx"), options, providers=["CPUExecutionProvider"]
        )
        for name in ("encoder", "segmenter", "estimator", "dur2bd", "bd2dur")
    }


def curve_of(item: dict[str, Any]) -> Curve | None:
    path = p2v.run_path(CHAIN, "stem", item)
    if not path.is_file():
        return None
    track = json.loads(path.read_text(encoding="utf-8"))["f0"]
    return Curve(
        float(track["hop_s"]),
        np.array(track["hz"], dtype=np.float32),
        np.array(track["voicing_prob"], dtype=np.float32),
    )


def cmd_draw(args: argparse.Namespace) -> int:
    s = sessions(args.game)
    out = cache(args.game)
    out.mkdir(parents=True, exist_ok=True)
    for item in p2v.built(p2v.load_items(p2v.TIERS)):
        dest = out / f"{item['id']}.npz"
        curve = curve_of(item)
        if item["split"] != args.split or curve is None or dest.is_file():
            continue
        audio, rate = sf.read(
            p2v.stem_dir(item, p2v.SW) / "vocals.wav", dtype="float32", always_2d=True
        )
        assert rate == sung.GAME_RATE
        mono = audio.mean(axis=1)
        saved: dict[str, Any] = {}
        spans = sung.stretches(curve, PARAMS, len(mono) / rate)
        for n, (a, b) in enumerate(spans):
            piece = mono[round(a * rate) : round(b * rate)]
            duration = np.array([len(piece) / rate], np.float32)
            x_seg, x_est, mask_t = s["encoder"].run(
                None, {"waveform": piece[None], "duration": duration}
            )
            known = s["dur2bd"].run(None, {"durations": duration[None], "maskT": mask_t})[0]
            k = args.k
            xs, kn, mk = (np.repeat(v, k, axis=0) for v in (x_seg, known, mask_t))
            bd = kn
            for i in range(int(PARAMS["steps"])):
                bd = s["segmenter"].run(
                    None,
                    {
                        "x_seg": xs,
                        "language": np.zeros(k, np.int64),
                        "known_boundaries": kn,
                        "prev_boundaries": bd,
                        "t": np.full(k, i / int(PARAMS["steps"]), np.float32),
                        "maskT": mk,
                        "threshold": np.array(float(PARAMS["boundary_threshold"]), np.float32),
                        "radius": np.array(2, np.int64),
                    },
                )[0]
            saved[f"bd{n}"] = bd
            saved[f"xest{n}"] = x_est
            saved[f"mask{n}"] = mask_t
            saved[f"known{n}"] = known
        saved["spans"] = np.array(spans, dtype=np.float64).reshape(-1, 2)
        np.savez_compressed(dest, **saved)
        print(item["id"], len(spans), flush=True)
    return 0


def vote(samples: np.ndarray, known: np.ndarray, share: float, radius: int = 2) -> np.ndarray:
    """Boundaries most samples agree on: per frame the number of samples with a boundary within
    `radius` frames (each sample counted once), kept where that reaches `share` of the samples and
    is the first maximum within `radius`."""
    k, t = samples.shape
    near = np.zeros((k, t), dtype=bool)
    weight = np.zeros(t, dtype=np.float64)
    for shift in range(-radius, radius + 1):
        moved = np.roll(samples, shift, axis=1)
        if shift > 0:
            moved[:, :shift] = False
        elif shift < 0:
            moved[:, shift:] = False
        near |= moved
        weight += moved.sum(axis=0) * (radius + 1 - abs(shift))
    count = near.sum(axis=0)
    out = known.copy()
    order = np.argsort(-weight, kind="stable")
    taken = np.zeros(t, dtype=bool)
    for i in order:
        if count[i] < share * k:
            continue
        lo, hi = max(0, i - radius), min(t, i + radius + 1)
        if taken[lo:hi].any():
            continue
        taken[i] = True
    return out | taken


def choose(data: Any, name: str, n: int) -> np.ndarray:
    bd, known = data[f"bd{n}"], data[f"known{n}"][0]
    if name.startswith("single"):
        return bd[int(name[6:])]
    size, share = name[4:].split("@")
    return vote(bd[: int(size)], known, float(share))


def notes_from(
    s: dict[str, ort.InferenceSession], data: Any, n: int, boundaries: np.ndarray, start: float
) -> list[tuple[float, float, float]]:
    mask_t = data[f"mask{n}"]
    durations, mask_n = s["bd2dur"].run(None, {"boundaries": boundaries[None], "maskT": mask_t})
    presence, scores = s["estimator"].run(
        None,
        {
            "x_est": data[f"xest{n}"],
            "boundaries": boundaries[None],
            "maskT": mask_t,
            "maskN": mask_n,
            "threshold": np.array(float(PARAMS["presence_threshold"]), np.float32),
        },
    )
    out: list[tuple[float, float, float]] = []
    t = start + float(PARAMS["shift_ms"]) / 1000.0
    for length, present, pitch, real in zip(
        durations[0], presence[0], scores[0], mask_n[0], strict=True
    ):
        if real and present:
            out.append((max(0.0, t), max(0.0, t + float(length)), float(pitch)))
        if real:
            t += float(length)
    return out


def cmd_score(args: argparse.Namespace) -> int:
    s = sessions(args.game)
    variants: dict[str, dict[str, list[dict[str, float]]]] = {}
    for item in p2v.built(p2v.load_items(p2v.TIERS)):
        path = cache(args.game) / f"{item['id']}.npz"
        curve = curve_of(item)
        if item["split"] != args.split or curve is None or not path.is_file():
            continue
        data = np.load(path)
        ref_i, ref_p = p2v.read_ref(Path(item["dir"]) / "ref.csv")
        k = data["bd0"].shape[0] if "bd0" in data else 0

        names = [f"single{i}" for i in range(k)] + [
            f"vote{size}@{share}"
            for size in (4, 8, 16)
            if size <= k
            for share in (0.3, 0.4, 0.5, 0.6)
        ]
        for name in names:
            spans: list[tuple[float, float, float]] = []
            for n, (a, _) in enumerate(data["spans"]):
                spans.extend(notes_from(s, data, n, choose(data, name, n), float(a)))
            notes = sung.monophonic(sung.with_curve(spans, curve, PARAMS))
            est_i = np.array([[x.onset_s, x.offset_s] for x in notes]).reshape(-1, 2)
            est_p = np.array([x.pitch_midi for x in notes], dtype=float)
            variants.setdefault(name, {}).setdefault(item["tier"], []).append(
                p2v.f1(ref_i, ref_p, est_i, est_p)
            )
    singles = {n: v for n, v in variants.items() if n.startswith("single")}
    for tier in p2v.TIERS:
        for key in ("con", "conp", "conpoff"):
            means = [statistics.fmean(r[key] for r in v[tier]) for v in singles.values()]
            print(
                f"{tier} {key} single: mean {statistics.fmean(means):.4f} sd "
                f"{statistics.pstdev(means):.4f} min {min(means):.4f} max {max(means):.4f} "
                f"(n={len(next(iter(singles.values()))[tier])} items, {len(means)} draws)"
            )
    for name, v in variants.items():
        if not name.startswith("single"):
            print(
                name,
                " ".join(
                    f"{tier} {key}={statistics.fmean(r[key] for r in v[tier]):.4f}"
                    for tier in p2v.TIERS
                    for key in ("con", "conp", "conpoff")
                ),
            )
    return 0


PITCH_RULES: dict[str, dict[str, Any]] = {
    "game": {},
    "curve": {"pitch": "curve"},
    "game_sure@0.4": {"pitch": "game_sure", "pitch_margin": 0.4},
    "game_sure@0.3": {"pitch": "game_sure", "pitch_margin": 0.3},
    "game_sure@0.2": {"pitch": "game_sure", "pitch_margin": 0.2},
}


def cmd_pitch(args: argparse.Namespace) -> int:
    """The pitch rules of `sung.choose_pitch` on the same boundary draws: per item the mean of
    each figure over the draws, then the paired item bootstrap against GAME's own pitch."""
    from splitune_eval import bootstrap

    s = sessions(args.game)
    keys = ("con", "conp", "conpoff")
    per: dict[str, dict[str, list[list[float]]]] = {}
    for item in p2v.built(p2v.load_items(p2v.TIERS)):
        path = cache(args.game) / f"{item['id']}.npz"
        curve = curve_of(item)
        if item["split"] != args.split or curve is None or not path.is_file():
            continue
        data = np.load(path)
        ref_i, ref_p = p2v.read_ref(Path(item["dir"]) / "ref.csv")
        draws = data["bd0"].shape[0] if "bd0" in data else 0
        rows: dict[str, list[dict[str, float]]] = {}
        for draw in range(draws):
            spans: list[tuple[float, float, float]] = []
            for n, (a, _) in enumerate(data["spans"]):
                spans.extend(notes_from(s, data, n, data[f"bd{n}"][draw], float(a)))
            for rule, extra in PITCH_RULES.items():
                notes = sung.monophonic(sung.with_curve(spans, curve, {**PARAMS, **extra}))
                est_i = np.array([[x.onset_s, x.offset_s] for x in notes]).reshape(-1, 2)
                est_p = np.array([x.pitch_midi for x in notes], dtype=float)
                rows.setdefault(rule, []).append(p2v.f1(ref_i, ref_p, est_i, est_p))
        for rule, found in rows.items():
            per.setdefault(rule, {}).setdefault(item["tier"], []).append(
                [statistics.fmean(r[k] for r in found) for k in keys]
            )
    for tier in p2v.TIERS:
        base = np.array(per["game"][tier])
        print(f"### {tier} ({args.split} split, stem, {len(base)} items, GAME {args.game})\n")
        print("| pitch rule | COn | COnP | COnPOff |\n|---|---|---|---|")
        for rule in PITCH_RULES:
            mine = np.array(per[rule][tier])
            cells = [bootstrap.interval(mine[:, i], bootstrap.mean_of()).text() for i in range(3)]
            print(f"| {rule} | " + " | ".join(cells) + " |")
            if rule == "game":
                continue
            deltas = [
                bootstrap.paired_difference(mine[:, i], base[:, i], bootstrap.mean_of())
                for i in range(3)
            ]
            print(
                f"| Δ {rule} | "
                + " | ".join(
                    d.text(signed=True) + (" ✓" if d.excludes_zero() else "") for d in deltas
                )
                + " |"
            )
        print()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    sub = parser.add_subparsers(required=True)
    for name, run in (("draw", cmd_draw), ("score", cmd_score), ("pitch", cmd_pitch)):
        p = sub.add_parser(name)
        p.add_argument("--split", choices=["fit", "report"], default="fit")
        p.add_argument("--game", default="small")
        p.add_argument("--k", type=int, default=16)
        p.set_defaults(run=run)
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")  # pyright: ignore[reportAttributeAccessIssue]
    return int(args.run(args))


if __name__ == "__main__":
    raise SystemExit(main())
