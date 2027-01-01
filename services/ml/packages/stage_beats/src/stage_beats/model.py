"""beat_this 1.1.0 checkpoints and warm models (kept for the island's lifetime)."""

from __future__ import annotations

import hashlib
import logging
import os
import threading
import time
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import cast

import numpy as np
import torch
from beat_this.inference import CHECKPOINT_URL, Audio2Frames  # pyright: ignore[reportMissingTypeStubs]
from numpy.typing import NDArray
from splitune_ml_core.contracts import ModelRef
from splitune_ml_core.device import synchronize, torch_device
from splitune_ml_core.errors import StageError

log = logging.getLogger("splitune.beats")

VERSION = "1.1.0"
FULL = "final0"
SMALL = "small0"  # 8 MB; the CPU fallback (06 §4)

# The checkpoints every result so far came from. A download is checked like the registered models'
# weights, so a changed or broken file never becomes the beat model unnoticed.
SHA256 = {
    FULL: "8c328b45f59d8dd3dff219253ff6a8d6482be57d0133a29140e2febbf8eb8331",
    SMALL: "6074be2c4d490c5f6101fcc374a1ec72ae93456e23bb6019783b849f5dc7d47b",
}

_lock = threading.Lock()


def checkpoint(name: str) -> Path:
    """Local checkpoint file, downloaded once into the torch hub cache."""
    path = Path(torch.hub.get_dir()) / "checkpoints" / f"beat_this-{name}.ckpt"
    if not path.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        log.info("downloading checkpoint", extra={"model": name})
        torch.hub.download_url_to_file(f"{CHECKPOINT_URL}/{name}.ckpt", str(path), progress=False)  # pyright: ignore[reportUnknownMemberType]
    return path


@cache
def weights_sha256(name: str) -> str:
    digest = hashlib.sha256()
    with checkpoint(name).open("rb") as f:
        while chunk := f.read(1 << 20):
            digest.update(chunk)
    found = digest.hexdigest()
    if found != SHA256.get(name, found):
        raise StageError("weights_mismatch", retry=False)
    return found


def model_ref(name: str) -> ModelRef:
    return ModelRef(
        model_id=f"beat_this/{name}",
        version=VERSION,
        weights_sha256=weights_sha256(name),
        provider="self_hosted",
        register_tier="green",
    )


def mps_available() -> bool:
    return torch.backends.mps.is_available()


@dataclass(frozen=True)
class Choice:
    model: str
    device: str
    fallback_reason: str | None


def choose(requested_model: str) -> Choice:
    """ML_TORCH_DEVICE=auto → accelerator (CUDA / MPS) when available, else CPU fallback.
    An explicit `cpu` keeps the requested model (benchmarks)."""
    preference = os.environ.get("ML_TORCH_DEVICE", "auto").lower()
    if preference == "cpu":
        return Choice(requested_model, "cpu", None)
    device = torch_device()
    if device in {"cuda", "mps"}:
        return Choice(requested_model, device, None)
    return Choice(SMALL, "cpu", "beats_cpu_small" if requested_model != SMALL else None)


@cache
def _frames(name: str, device: str) -> Audio2Frames:
    weights_sha256(name)
    with _lock:
        return Audio2Frames(checkpoint_path=str(checkpoint(name)), device=device, float16=False)


@dataclass(frozen=True)
class Inference:
    beat_logits: NDArray[np.float32]  # per 20 ms frame
    downbeat_logits: NDArray[np.float32]
    seconds: float  # model wall time (excluding audio loading)

    @property
    def activation(self) -> NDArray[np.float32]:
        return (1 / (1 + np.exp(-self.beat_logits.astype(np.float64)))).astype(np.float32)


def infer(signal: NDArray[np.float32], sample_rate: int, name: str, device: str) -> Inference:
    frames = _frames(name, device)
    started = time.perf_counter()
    beat_logits, downbeat_logits = cast(
        tuple[torch.Tensor, torch.Tensor], frames(signal, sample_rate)
    )
    # On the CPU from here: the DBN is not a GPU model, and MPS has no float64.
    beats, downbeats = (x.float().cpu().numpy() for x in (beat_logits, downbeat_logits))
    if device in {"cuda", "mps"}:
        synchronize()
    return Inference(beats, downbeats, time.perf_counter() - started)
