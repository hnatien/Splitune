# The trackers are not installed in the workspace (see below), so their types are unknown here.
# pyright: reportMissingImports=false, reportMissingTypeStubs=false, reportUnknownMemberType=false
# pyright: reportUnknownVariableType=false, reportUnknownArgumentType=false
"""Eval-only pitch trackers for P2v (step 23 Phase 3): each writes (time s, Hz, confidence) per
10 ms or its own hop for the Vocadito excerpts of ~/datasets/p2v, for `p2v.py trackers` to score.

Runs outside the workspace, in a throwaway venv with the candidates installed (none of them is a
dependency of the service):

    uv venv D:/datasets/_tools/p2v-venv --python 3.12
    uv pip install --python D:/datasets/_tools/p2v-venv torch torchaudio \
        --index-url https://download.pytorch.org/whl/cpu
    uv pip install --python D:/datasets/_tools/p2v-venv torchfcpe torchcrepe swift-f0 \
        pesto-pitch librosa soundfile
    D:/datasets/_tools/p2v-venv/Scripts/python eval/p2v_f0.py pyin swiftf0 fcpe crepe pesto

Times are CPU seconds (this venv has no CUDA torch): a guide, not the worker's figure.
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf

ROOT = Path(os.environ.get("SPLITUNE_DATASETS_DIR", "~/datasets")).expanduser() / "p2v"
SEPARATOR = "mel_roformer_kim_vocals"
SOURCES = {
    "clean": "vocals.wav",
    "stem": f"sep-{SEPARATOR}/vocals.wav",
    "mixture": "mixture.wav",
}


def load(path: Path, rate: int) -> np.ndarray:
    audio, sr = sf.read(str(path), dtype="float32", always_2d=True)
    mono = audio.mean(axis=1)
    return mono if sr == rate else librosa.resample(mono, orig_sr=sr, target_sr=rate)


def pyin(path: Path) -> np.ndarray:
    audio = load(path, 16000)
    hz, _, prob = librosa.pyin(
        audio, fmin=65.0, fmax=1400.0, sr=16000, frame_length=1024, hop_length=160
    )
    times = np.arange(len(hz)) * 0.01
    return np.stack([times, np.nan_to_num(hz, nan=100.0), prob], axis=1)


_cache: dict[str, object] = {}


def swiftf0(path: Path) -> np.ndarray:
    from swift_f0 import SwiftF0

    model = _cache.setdefault("swift", SwiftF0())
    result = model.detect(load(path, 16000), 16000, fmin=65.0, fmax=1400.0)  # type: ignore[attr-defined]
    return np.stack(
        [result.timestamps, np.maximum(result.pitch_hz, 1.0), result.confidence], axis=1
    )


def fcpe(path: Path) -> np.ndarray:
    import torch
    from torchfcpe import spawn_bundled_infer_model

    model = _cache.setdefault("fcpe", spawn_bundled_infer_model(device="cpu"))
    audio = load(path, 16000)
    length = len(audio) // 160 + 1
    with torch.inference_mode():
        # threshold 0: every frame keeps its pitch; the harness sweeps the voicing threshold on
        # the model's own confidence, taken from a second pass at each level below.
        hz = model.infer(  # type: ignore[attr-defined]
            torch.from_numpy(audio)[None, :, None],
            sr=16000,
            decoder_mode="local_argmax",
            threshold=0.0,
            f0_min=65,
            f0_max=1400,
            interp_uv=False,
            output_interp_target_length=length,
        )[0, :, 0].numpy()
        conf = np.zeros(length, dtype=np.float32)
        for level in (
            0.003,
            0.006,
            0.012,
            0.025,
            0.05,
            0.1,
            0.2,
            0.3,
            0.4,
            0.5,
            0.6,
            0.7,
            0.8,
            0.9,
        ):
            voiced = (
                model.infer(  # type: ignore[attr-defined]
                    torch.from_numpy(audio)[None, :, None],
                    sr=16000,
                    decoder_mode="local_argmax",
                    threshold=level,
                    f0_min=65,
                    f0_max=1400,
                    interp_uv=False,
                    output_interp_target_length=length,
                )[0, :, 0].numpy()
                > 0
            )
            conf[voiced] = level
    return np.stack([np.arange(length) * 0.01, np.maximum(hz, 1.0), conf], axis=1)


def crepe(path: Path) -> np.ndarray:
    import torch
    import torchcrepe

    audio = torch.from_numpy(load(path, 16000))[None]
    hz, periodicity = torchcrepe.predict(
        audio,
        16000,
        160,
        65.0,
        1400.0,
        "full",
        batch_size=512,
        device="cpu",
        return_periodicity=True,
        decoder=torchcrepe.decode.viterbi,
    )
    hz, periodicity = hz[0].numpy(), periodicity[0].numpy()
    return np.stack([np.arange(len(hz)) * 0.01, hz, periodicity], axis=1)


def pesto(path: Path) -> np.ndarray:
    import pesto as pesto_lib
    import torch

    audio = torch.from_numpy(load(path, 16000))
    times, hz, confidence, _ = pesto_lib.predict(audio, 16000, step_size=10.0)
    return np.stack(
        [times.numpy() / 1000.0, np.maximum(hz.numpy(), 1.0), confidence.numpy()], axis=1
    )


TRACKERS = {"pyin": pyin, "swiftf0": swiftf0, "fcpe": fcpe, "crepe": crepe, "pesto": pesto}


def main() -> int:
    for name in sys.argv[1:]:
        for condition, relative in SOURCES.items():
            folder = ROOT / "f0" / name / condition
            folder.mkdir(parents=True, exist_ok=True)
            seconds = audio_s = 0.0
            for item in sorted(ROOT.glob("voc-*")):
                source = item / relative
                dest = folder / f"{item.name}.csv"
                if not source.is_file():
                    continue
                started = time.monotonic()
                curve = TRACKERS[name](source)
                seconds += time.monotonic() - started
                audio_s += float(sf.info(str(source)).duration)
                np.savetxt(dest, curve, delimiter=",", fmt="%.5f")
            if audio_s:
                (folder / "timing.json").write_text(
                    json.dumps({"s_per_30s": seconds * 30.0 / audio_s, "device": "cpu"})
                )
            print(name, condition, round(seconds, 1), "s", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
