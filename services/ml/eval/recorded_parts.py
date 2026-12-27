"""Pilot: Mega-53's sax, brass, bowed-string and flute outputs, separated and transcribed
(docs/audits/new-instruments.md, route A).

    uv run --no-sync python eval/recorded_parts.py cut       # CPU: windows and an 8-output slice
    uv run --no-sync python eval/recorded_parts.py separate  # GPU
    uv run --no-sync python eval/recorded_parts.py notes     # GPU: transcribers on part and clean
    uv run --no-sync python eval/recorded_parts.py report    # → eval/results/p8/<date>-recorded.md

Slakh2100 test songs: up to two non-overlapping 30 s windows per song and family where the family
is -15 dB or louder against the mixture (references only, no model feedback). The family's primary
output is fixed here, before any run. Slakh's sampled patches can sound an octave from their MIDI,
so each window takes the octave that scores best on the clean part.
"""
# pyright: reportUnknownMemberType=false, reportUnknownVariableType=false, reportUnknownArgumentType=false, reportMissingTypeStubs=false

from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np
import pretty_midi
import soundfile as sf
import yaml
from splitune_eval import formats, scoring
from splitune_eval.report import RESULTS_DIR, git_sha

DATA = Path(os.environ.get("SPLITUNE_DATASETS_DIR", "~/datasets")).expanduser()
SONGS = DATA / "slakh2100" / "slakh2100_flac_redux" / "test"
ROOT = DATA / "p8" / "recorded"
MODELS = ROOT / "models"
MEGA53 = Path("~/.cache/splitune/models/mega53").expanduser()
CONFIG = MEGA53 / "mvsep_mega_model_bs_roformer_53_stems.yaml"
CKPT = MEGA53 / "mvsep_mega_model_bs_roformer_53_stems_v1.ckpt"
RATE = 44100
WINDOW = 30 * RATE
FAMILIES = {
    "sax": (range(64, 68), "saxophone"),
    "brass": (range(56, 64), "brass"),
    "bowed strings": (range(40, 45), "bowed_strings"),
    "string section": (range(48, 52), "strings"),
    "flute": (range(72, 80), "flute"),
}
HEADS = [*(h for _, h in FAMILIES.values()), "wind", "trumpet", "violin"]
TRANSCRIBERS = ("basic_pitch", "yourmt3", "kong_guitar", "sung")


def stems_of(folder: Path) -> dict[str, dict[str, Any]]:
    meta = yaml.safe_load((folder / "metadata.yaml").read_text(encoding="utf-8"))
    return {k: v for k, v in meta["stems"].items() if (folder / "stems" / f"{k}.flac").is_file()}


def cmd_cut() -> int:
    items: list[dict[str, Any]] = []
    for folder in sorted(SONGS.glob("Track*")):
        stems = stems_of(folder)
        mixture, _ = sf.read(str(folder / "mix.flac"))
        for family, (programs, _) in FAMILIES.items():
            own = [k for k, v in stems.items() if v["program_num"] in programs]
            if not own:
                continue
            part = np.zeros(len(mixture))
            for k in own:
                audio, _ = sf.read(str(folder / "stems" / f"{k}.flac"))
                n = min(len(audio), len(part))
                part[:n] += audio[:n]
            energy = np.concatenate([[0.0], np.cumsum(part**2)])
            whole = np.concatenate([[0.0], np.cumsum(mixture**2)])
            starts = np.arange(0, len(part) - WINDOW, RATE)
            e = energy[starts + WINDOW] - energy[starts]
            db = 10 * np.log10(
                np.maximum(e, 1e-12) / np.maximum(whole[starts + WINDOW] - whole[starts], 1e-12)
            )
            taken: list[int] = []
            for i in np.argsort(e)[::-1]:
                if db[i] < -15 or len(taken) == 2:
                    break
                if all(abs(starts[i] - t) >= WINDOW for t in taken):
                    taken.append(int(starts[i]))
            for t in taken:
                name = f"{folder.name}-{family.replace(' ', '_')}-{t // RATE}"
                out = ROOT / "items" / name
                out.mkdir(parents=True, exist_ok=True)
                for file, audio in (("mixture", mixture), ("part", part)):
                    cut = np.repeat(audio[t : t + WINDOW, None], 2, axis=1)
                    sf.write(str(out / f"{file}.wav"), cut, RATE, subtype="FLOAT")
                present = [
                    f
                    for f, (p, _) in FAMILIES.items()
                    if any(v["program_num"] in p for v in stems.values())
                ]
                items.append({"id": name, "song": folder.name, "family": family, "stems": own,
                              "t0": t / RATE, "present": present})  # fmt: skip
    (ROOT / "items.json").write_text(json.dumps(items, indent=1), encoding="utf-8")
    print({f: sum(i["family"] == f for i in items) for f in FAMILIES})
    cut_model()
    return 0


def cut_model() -> None:
    import torch

    dest = MODELS / "audio-separator"
    dest.mkdir(parents=True, exist_ok=True)
    config = yaml.load(CONFIG.read_text(encoding="utf-8"), Loader=yaml.FullLoader)
    order = config["training"]["instruments"]
    config["training"]["instruments"] = HEADS
    config["model"]["num_stems"] = len(HEADS)
    (dest / "bs_roformer_pilot.yaml").write_text(yaml.dump(config), encoding="utf-8")
    state = torch.load(CKPT, map_location="cpu", weights_only=True)
    cut = {k: v for k, v in state.items() if not k.startswith("mask_estimators.")}
    for new, head in enumerate(HEADS):
        old = f"mask_estimators.{order.index(head)}."
        cut |= {
            f"mask_estimators.{new}.{k[len(old) :]}": v
            for k, v in state.items()
            if k.startswith(old)
        }
    torch.save(cut, dest / "bs_roformer_pilot.ckpt")


def manifest() -> list[dict[str, Any]]:
    return json.loads((ROOT / "items.json").read_text(encoding="utf-8"))


def cmd_separate() -> int:
    os.environ["ML_MODELS_DIR"] = str(MODELS)
    from splitune_ml_core import register
    from stage_separation import config, models

    register.verify = lambda *_a, **_k: ()  # type: ignore[assignment]  # a throwaway slice, no record
    spec = config.ModelSpec(
        record="bs-roformer-mega53-keys5",
        filename="bs_roformer_pilot.ckpt", config="bs_roformer_pilot.yaml",
        provider="bs_roformer:mega53-pilot", arch="mdxc",
        inference={"chunk": 882176, "overlap": 10.002, "autocast": True},
        outputs=dict.fromkeys(HEADS),
    )  # fmt: skip
    times = ROOT / "seconds.jsonl"
    for item in manifest():
        out = ROOT / "items" / item["id"] / "sep"
        if out.is_dir() and any(out.glob("*.wav")):
            continue
        result = models.separate("pilot", spec, out.parent / "mixture.wav", out)
        with times.open("a", encoding="utf-8") as f:
            f.write(
                json.dumps({"id": item["id"], "s": result.seconds, "mb": result.peak_mb}) + "\n"
            )
        print(item["id"], round(result.seconds, 1), flush=True)
    return 0


def cmd_notes() -> int:
    from stage_notes import transcribers

    table = {
        "basic_pitch": ("basic_pitch", {}),
        "yourmt3": ("yourmt3", {"instrument": "piano", "all_programs": True}),
        "kong_guitar": ("kong_guitar", {}),
        "sung": ("sung", {}),
    }
    for name in TRANSCRIBERS:
        key, extra = table[name]
        try:
            transcriber = transcribers.get(key)
        except Exception as exc:  # a pilot: a transcriber that does not load is left out
            print(name, "not available:", exc)
            continue
        for item in manifest():
            folder = ROOT / "items" / item["id"]
            primary = FAMILIES[item["family"]][1]
            for condition, path in (
                ("clean", folder / "part.wav"),
                ("part", folder / "sep" / f"{primary}.wav"),
            ):
                dest = folder / f"{name}.{condition}.json"
                if dest.is_file():
                    continue
                notes: list[Any] = []
                if path.is_file():
                    mono = sf.read(str(path), dtype="float32", always_2d=True)[0].mean(axis=1)
                    notes = transcriber.transcribe(mono, {**transcriber.defaults, **extra})
                dest.write_text(json.dumps([[n.onset_s, n.offset_s, n.pitch_midi] for n in notes]))
        print(name, flush=True)
    return 0


def reference(item: dict[str, Any]) -> list[tuple[float, float, float]]:
    rows: list[tuple[float, float, float]] = []
    for stem in item["stems"]:
        midi = pretty_midi.PrettyMIDI(str(SONGS / item["song"] / "MIDI" / f"{stem}.mid"))
        rows += [
            (n.start - item["t0"], n.end - item["t0"], float(n.pitch))
            for i in midi.instruments
            for n in i.notes
            if 0 <= n.start - item["t0"] < 30
        ]
    return sorted(rows)


def events(rows: list[Any], octave: int = 0) -> formats.NoteEvents:
    if not rows:
        return formats.NoteEvents(np.zeros((0, 2)), np.zeros(0))
    data = np.array(rows, dtype=np.float64)
    ends = np.maximum(data[:, 1], data[:, 0] + 0.02)
    return formats.NoteEvents(np.stack([data[:, 0], ends], axis=1), data[:, 2] + 12 * octave)


def note_f1(path: Path, ref: list[tuple[float, float, float]], octave: int) -> float:
    est = json.loads(path.read_text())
    return float(scoring.notes(events(ref, octave), events(est))[0]["onset_f1"])


def stereo(path: Path) -> np.ndarray:
    return np.asarray(sf.read(str(path), dtype="float32", always_2d=True)[0], dtype=np.float32)


def cmd_report() -> int:
    from stage_separation import dsp, presence

    items = manifest()
    seconds = [json.loads(x)["s"] for x in (ROOT / "seconds.jsonl").read_text().splitlines()]
    sdr: dict[str, list[float]] = {f: [] for f in FAMILIES}
    f1: dict[tuple[str, str, str], list[float]] = {}
    false: dict[str, list[bool]] = {f: [] for f in FAMILIES}
    for item in items:
        folder = ROOT / "items" / item["id"]
        mixture = stereo(folder / "mixture.wav")
        energy = dsp.energy(mixture)
        for family, (_, head) in FAMILIES.items():
            path = folder / "sep" / f"{head}.wav"
            est = stereo(path) if path.is_file() else np.zeros_like(mixture)
            if family == item["family"]:
                part = stereo(folder / "part.wav").astype(np.float64)
                sdr[family].append(scoring.usdr(part, est.astype(np.float64)))
            elif family not in item["present"]:
                false[family].append(not presence.measure(est, mixture, energy).empty)
        ref = reference(item)
        for name in TRANSCRIBERS:
            clean = folder / f"{name}.clean.json"
            if not clean.is_file() or not ref:
                continue

            octave = max((-1, 0, 1), key=lambda o, c=clean, r=ref: note_f1(c, r, o))
            for condition in ("clean", "part"):
                score = note_f1(folder / f"{name}.{condition}.json", ref, octave)
                f1.setdefault((item["family"], name, condition), []).append(score)
    lines = [
        "# Mega-53's melody instruments on Slakh2100 (pilot)", "",
        f"git `{git_sha()}`; 30 s windows, primary output per family fixed before the run; "
        f"{statistics.fmean(seconds):.1f} s per 30 s window for eight outputs (fp16, RTX 3060).",
        "",
        "| family | windows | median uSDR dB | false part in windows without it | "
        + " | ".join(f"{t} F1 clean → separated" for t in TRANSCRIBERS) + " |",
        "|---|---:|---:|---:|" + "---:|" * len(TRANSCRIBERS),
    ]  # fmt: skip
    for family in FAMILIES:
        if not sdr[family]:
            continue
        cells = []
        for name in TRANSCRIBERS:
            a, b = f1.get((family, name, "clean")), f1.get((family, name, "part"))
            cells.append(
                f"{statistics.fmean(a):.2f} → {statistics.fmean(b):.2f}" if a and b else "n/a"
            )
        heard = false[family]
        lines.append(
            f"| {family} | {len(sdr[family])} | {statistics.median(sdr[family]):.1f} | "
            f"{sum(heard)}/{len(heard)} | " + " | ".join(cells) + " |"
        )
    dest = RESULTS_DIR / "p8" / f"{datetime.now(UTC).date().isoformat()}-recorded.md"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text("\n".join(lines) + "\n", encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    print("\n".join(lines))
    return 0


COMMANDS = {"cut": cmd_cut, "separate": cmd_separate, "notes": cmd_notes, "report": cmd_report}


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    parser.add_argument("command", choices=tuple(COMMANDS))
    return COMMANDS[parser.parse_args().command]()


if __name__ == "__main__":
    raise SystemExit(main())
