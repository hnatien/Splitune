"""`ChordRecognizer` (06 TL;DR provider interfaces) and BTC, the network P6 chose, with two
sets of weights: the original's and ChordMini's.

It maps mono 44.1 kHz audio to per-frame probabilities over a shared vocabulary
(`fusion.labels`). The model loads once per island process.
"""

from __future__ import annotations

import os
import threading
from pathlib import Path
from typing import Protocol

import numpy as np
import torch
from numpy.typing import NDArray
from scipy.signal import resample_poly  # pyright: ignore[reportMissingTypeStubs, reportUnknownVariableType]
from splitune_ml_core import contracts, register
from splitune_ml_core.device import torch_device as _device_name
from splitune_ml_core.errors import StageError

from . import btc, fusion
from .fusion import FrameProbs, Vocabulary

Mono = NDArray[np.float32]


def models_dir() -> Path:
    return Path(os.environ.get("ML_MODELS_DIR", "~/.cache/splitune/models")).expanduser()


def torch_device() -> torch.device:
    return torch.device(_device_name())


def ref_for(record_id: str, model_id: str) -> contracts.ModelRef:
    record = register.model(record_id)
    return contracts.ModelRef(
        model_id=model_id,
        version=record.version,
        weights_sha256=record.weights.sha256,
        provider="self_hosted",
        register_tier=record.tier,
    )


def to_22k(mono: Mono) -> Mono:
    return np.asarray(resample_poly(mono, 1, 2), dtype=np.float32)


class ChordRecognizer(Protocol):
    name: str
    record: str  # register id; also the calibration table name
    vocabularies: tuple[Vocabulary, ...]

    def model_ref(self) -> contracts.ModelRef: ...

    def warm(self) -> None: ...

    def frame_probs(self, mono: Mono, vocabulary: Vocabulary, cents: float = 0.0) -> FrameProbs: ...


class BTC:
    name = "btc"
    record = "btc-large-voca"
    model_id = "btc/large_voca"
    vocabularies: tuple[Vocabulary, ...] = ("majmin", "sevenths")

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._loaded: tuple[btc.BTC, float, float, torch.device] | None = None

    def model_ref(self) -> contracts.ModelRef:
        return ref_for(self.record, self.model_id)

    def _model(self) -> tuple[btc.BTC, float, float, torch.device]:
        with self._lock:
            if self._loaded is None:
                (path,) = register.verify(
                    register.model(self.record), models_dir() / register.WEIGHTS_DIRS[self.record]
                )
                device = torch_device()
                self._loaded = (*self._load(str(path), device), device)
            return self._loaded

    def _load(self, path: str, device: torch.device) -> tuple[btc.BTC, float, float]:
        return btc.load(path, device)

    def warm(self) -> None:
        self._model()

    def frame_probs(self, mono: Mono, vocabulary: Vocabulary, cents: float = 0.0) -> FrameProbs:
        model, mean, std, device = self._model()
        native = btc.frame_probs(model, mean, std, to_22k(mono), device, cents)
        mapping = np.zeros((native.shape[1], len(fusion.labels(vocabulary))))
        for i in range(native.shape[1]):
            name = btc.label(i)
            if name in ("N", "X"):
                mapping[i, 0] = 1
            else:
                root, quality = name.split(":")
                mapping[
                    i, fusion.index_of(vocabulary, fusion.PITCH_CLASSES.index(root), quality)
                ] = 1
        probs = native.astype(np.float64) @ mapping
        return FrameProbs(times=np.arange(len(probs), dtype=np.float64) * btc.FRAME_S, probs=probs)


class BTCCL(BTC):
    name = "btc_cl"
    record = "btc-cl"
    model_id = "btc/cl"

    def _load(self, path: str, device: torch.device) -> tuple[btc.BTC, float, float]:
        return btc.load_cl(path, device)


_instances: dict[str, ChordRecognizer] = {}
_instances_lock = threading.Lock()
FACTORIES: dict[str, type[BTC]] = {"btc": BTC, "btc_cl": BTCCL}


def get(name: str) -> ChordRecognizer:
    with _instances_lock:
        if name not in _instances:
            if name not in FACTORIES:
                raise StageError("invalid_params", retry=False)
            _instances[name] = FACTORIES[name]()
        return _instances[name]
