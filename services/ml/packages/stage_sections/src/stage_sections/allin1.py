"""allin1 through all-in-one-infer (legacy island): one warm session per island process.

The library is imported lazily, so the workspace (and the stage's mocked tests) run without it.
Its weights are verified against the register record first, and the library reads them from
ML_MODELS_DIR/allin1: the folds through the session's cache dir, htdemucs through demucs-infer's
own checkpoint runtime pointed at the same directory (its default cache is ~/.cache/demucs-infer),
handed to allin1 as its stem provider. So a run never downloads. It runs on CUDA only (owner
decision, s41a): all-in-one-infer refuses MPS and on a CPU it takes about 20 s per minute of
audio, so without CUDA the stage fails for good and finalize writes the fallback.
"""

from __future__ import annotations

import importlib
import os
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol, cast

import numpy as np
from numpy.typing import NDArray
from splitune_ml_core import contracts, register
from splitune_ml_core.errors import StageError

from .snap import RawSegment

RECORD = "allin1"
DEVICE = "cuda"


def models_dir() -> Path:
    return Path(os.environ.get("ML_MODELS_DIR", "~/.cache/splitune/models")).expanduser()


def weights_dir() -> Path:
    return models_dir() / register.WEIGHTS_DIRS[RECORD]


def model_ref(model: str) -> contracts.ModelRef:
    record = register.model(RECORD)
    return contracts.ModelRef(
        model_id=f"allin1/{model.replace('-', '_')}",
        version=record.version,
        weights_sha256=record.weights.sha256,
        provider="self_hosted",
        register_tier=record.tier,
    )


@dataclass(frozen=True)
class Analysis:
    segments: list[RawSegment]
    boundary: NDArray[np.float64]  # allin1's boundary activation per frame
    fps: float
    seconds: float  # model wall time


class Analyzer(Protocol):
    def analyze(self, audio: Path, workdir: Path, params: dict[str, Any]) -> Analysis: ...


class _Session(Protocol):
    def load(self) -> object: ...

    def infer(self, paths: str, **kwargs: Any) -> object: ...

    def release(self) -> None: ...


def stem_provider(directory: Path, device_name: str, params: dict[str, Any]) -> object:
    """allin1's own DemucsProvider (same separation code and settings) whose htdemucs comes from
    `directory`, sha256-checked by demucs-infer."""
    stems = importlib.import_module("allin1_infer.stems")
    runtime = importlib.import_module("demucs_infer.checkpoint_runtime")

    def model(provider: Any) -> Any:
        if provider._model is None:
            loaded = runtime.CheckpointRuntime("htdemucs", cache_dir=str(directory))
            provider._model = loaded.load_registered_model().to(provider.device).eval()
        return provider._model

    local = type("LocalDemucsProvider", (stems.DemucsProvider,), {"model": property(model)})
    return local(
        model_name="htdemucs",
        device=device_name,
        demucs_overlap=float(params["demucs_overlap"]),
        demucs_fp16=bool(params["demucs_fp16"]),
    )


def require_cuda() -> None:
    from splitune_ml_core.device import torch_device

    if torch_device() != DEVICE:
        raise StageError("cuda_required", retry=False)


def parse(result: object, seconds: float) -> Analysis:
    """The library's AnalysisResult → Analysis; anything unexpected is a permanent failure."""
    raw = cast(Any, result)
    try:
        segments = [RawSegment(float(s.start), float(s.end), str(s.label)) for s in raw.segments]
        activations = cast(dict[str, Any], raw.activations)
        boundary = np.asarray(activations["segment"], dtype=np.float64).reshape(-1)
        fps = float(raw.activation_fps)
    except (AttributeError, KeyError, TypeError, ValueError) as exc:
        raise StageError("sections_output_invalid", retry=False) from exc
    if fps <= 0 or boundary.size == 0:
        raise StageError("sections_output_invalid", retry=False)
    return Analysis(segments, boundary, fps, seconds)


class Allin1:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._loaded: tuple[tuple[Any, ...], _Session, object] | None = None

    def _session(self, params: dict[str, Any]) -> tuple[_Session, object]:
        key = (params["model"], params["demucs_overlap"], params["demucs_fp16"])
        with self._lock:
            if self._loaded is None or self._loaded[0] != key:
                if self._loaded is not None:
                    self._loaded[1].release()  # other params: free the GPU before reloading
                    self._loaded = None
                require_cuda()
                directory = weights_dir()
                register.verify(register.model(RECORD), directory)
                library = importlib.import_module("allin1_infer")
                session = cast(
                    _Session,
                    library.AllInOneSession(
                        model=str(params["model"]),
                        device=DEVICE,
                        cache_dir=str(directory),
                        demucs_overlap=float(params["demucs_overlap"]),
                        demucs_fp16=bool(params["demucs_fp16"]),
                    ),
                )
                session.load()
                self._loaded = (key, session, stem_provider(directory, DEVICE, params))
            return self._loaded[1], self._loaded[2]

    def analyze(self, audio: Path, workdir: Path, params: dict[str, Any]) -> Analysis:
        session, provider = self._session(params)
        started = time.perf_counter()
        result = session.infer(
            str(audio),
            stem_provider=provider,
            include_activations=True,
            multiprocess=False,  # no worker pool inside the island process
            demix_dir=str(workdir / "demix"),
            spec_dir=str(workdir / "spec"),
            keep_byproducts=False,
        )
        # The result is already on the CPU (numpy), so the wall time includes the GPU work.
        seconds = time.perf_counter() - started
        from splitune_ml_core.device import empty_cache

        # The models stay warm, but the activations' cached blocks go back before the next stage
        # (often the next song's separation) needs the GPU.
        empty_cache()
        return parse(result, seconds)
